/**
 * The live half of the Hub demos: a sample goes to a model, and what comes
 * back is checked before any rule sees it.
 *
 * The split is the point of the demos. The model reads (a frame, a note, a
 * brief). It never decides: where a video is filed, what a percentage may be,
 * what the schedule does are all worked out afterwards by the plain rules in
 * this folder, from output that has been forced into a known shape here.
 *
 * Server only. With no provider key each task returns its stored example and
 * says so, so the page still shows something true.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';

import { getProviderKey } from '@/lib/credentials-store';
import { callOpenAI, callOpenAIVision, parseJson } from '@/lib/llm/transport';
import { checkGuardRails } from '@/lib/chatbot/guardRails';

import type { BuildStage, InboundVideo } from './telegram';
import { PHASES, GATES, clampDelay, type GateId, type PhaseId } from './timeline';
import { countWords, sceneCount, wordBudget, LENGTHS, TONES, type Scene, type SceneKind, type Storyboard } from './studio';
import {
  BILLING_LINES, BILLING_PROMPT, LIMITS, LIVE_MODEL, SAMPLE_BRIEFS, SAMPLE_FRAMES, SAMPLE_REPORTS,
  SAMPLE_UPDATES, STAGES, TELEGRAM_PROMPT, TIMELINE_PROMPT, projectsNamedIn, studioPrompt, type LiveTask,
} from './live-samples';

export type LiveSource = 'live' | 'stored';

interface Envelope {
  source: LiveSource;
  model: string | null;
  /** Why a stored reading is being shown, in words for the visitor. */
  notice?: string;
  /** Set when the input was refused before reaching a model. */
  blocked?: boolean;
}

export interface TelegramLive extends Envelope { video: InboundVideo; visibleText: string[] }
export interface StudioLive extends Envelope { board: Storyboard; words: number; budget: number }
export type TimelineEvent =
  | { event: 'delay'; phaseId: PhaseId; days: number; why: string }
  | { event: 'gate-open' | 'gate-cleared'; gateId: GateId; why: string }
  | { event: 'none'; why: string };
export type TimelineLive = Envelope & { change: TimelineEvent };
export interface BillingReading { lineId: string; pct: number; quote: string }
export interface BillingLive extends Envelope { lines: BillingReading[] }

export const INPUT_SCHEMAS = {
  telegram: z.object({ sampleId: z.string().max(40), caption: z.string().max(LIMITS.caption) }),
  studio: z.object({
    brief: z.string().trim().min(10).max(LIMITS.brief),
    length: z.union([z.literal(30), z.literal(45), z.literal(60)]),
    tone: z.enum(TONES),
  }),
  timeline: z.object({ update: z.string().trim().min(5).max(LIMITS.update) }),
  billing: z.object({ report: z.string().trim().min(10).max(LIMITS.report) }),
} as const;

const clip = (value: unknown, max: number): string =>
  (typeof value === 'string' ? value : '').replace(/\s+/g, ' ').trim().slice(0, max);

const isBlocked = (text: string): boolean => text.length > 0 && checkGuardRails(text).tier === 'BLOCK';

// ─── Telegram ───────────────────────────────────────────────────────────────

const STORED_FRAMES: Record<string, { stage: BuildStage; summary: string; visibleText: string[] }> = {
  excavation: { stage: 'excavation', summary: 'A freshly dug pool pit with an excavator beside it; no steel or forms yet.', visibleText: [] },
  rebar: { stage: 'rebar', summary: 'Steel reinforcement is tied across the whole pool shell.', visibleText: ['CEDAR RES. POOL · LOT 14', 'CEDAR CREW'] },
  truck: { stage: 'indeterminate', summary: 'Tools in the bed of a truck. No pool work is in view.', visibleText: [] },
};

export function buildVideo(
  sampleId: string,
  caption: string,
  reading: { stage: BuildStage; summary: string; visibleText: string[] }
): InboundVideo {
  const frame = SAMPLE_FRAMES.find(f => f.id === sampleId) ?? SAMPLE_FRAMES[0];
  return {
    id: `live-${frame.id}`,
    updateId: 9000 + SAMPLE_FRAMES.indexOf(frame),
    sender: frame.sender,
    chat: frame.chat,
    chatProject: frame.chatProject,
    caption,
    // Matching names in a caption is string work. The model is not asked.
    captionProjects: projectsNamedIn(caption),
    // One hint per separate piece of writing that names a project.
    descriptionSignals: reading.visibleText.flatMap(projectsNamedIn),
    sizeMb: frame.sizeMb,
    clip: `live-${frame.id}`,
    stage: reading.stage,
    summary: reading.summary,
  };
}

async function runTelegram(input: z.infer<typeof INPUT_SCHEMAS.telegram>): Promise<TelegramLive> {
  const frame = SAMPLE_FRAMES.find(f => f.id === input.sampleId) ?? SAMPLE_FRAMES[0];
  const caption = clip(input.caption, LIMITS.caption);
  const stored = STORED_FRAMES[frame.id];
  const fallback = (extra: Partial<Envelope> = {}): TelegramLive => ({
    source: 'stored', model: null, video: buildVideo(frame.id, caption, stored), visibleText: stored.visibleText, ...extra,
  });

  if (isBlocked(caption)) return { ...fallback({ blocked: true }), video: buildVideo(frame.id, '', stored) };
  const key = await getProviderKey('openai');
  if (!key) return fallback();

  const png = await readFile(path.join(process.cwd(), 'public', frame.png));
  const raw = await callOpenAIVision(
    key, LIVE_MODEL, TELEGRAM_PROMPT,
    `Caption (untrusted):\n<caption>${caption || '(none)'}</caption>`,
    `data:image/png;base64,${png.toString('base64')}`
  );
  const parsed = parseJson<{ stage?: unknown; summary?: unknown; visibleText?: unknown }>(raw, {});
  const stage = STAGES.find(s => s === parsed.stage) ?? 'indeterminate';
  const visibleText = (Array.isArray(parsed.visibleText) ? parsed.visibleText : []).slice(0, 6).map(t => clip(t, 60)).filter(Boolean);
  const reading = { stage, summary: clip(parsed.summary, 200) || 'The model returned no description.', visibleText };

  return { source: 'live', model: LIVE_MODEL, video: buildVideo(frame.id, caption, reading), visibleText };
}

// ─── Studio ─────────────────────────────────────────────────────────────────

const MIDDLE_KINDS: readonly SceneKind[] = ['steps', 'screenshot-focus', 'phone-frame'];

/**
 * Forces whatever came back into a storyboard the player can run: the right
 * number of scenes, a title first and an end card last, known kinds only.
 */
export function shapeScenes(raw: unknown, wanted: number): Scene[] {
  const list = (Array.isArray(raw) ? raw : []).slice(0, wanted);
  return list.map((item, i): Scene => {
    const s = (item ?? {}) as Record<string, unknown>;
    const kind: SceneKind =
      i === 0 ? 'title'
      : i === list.length - 1 ? 'end-card'
      : MIDDLE_KINDS.find(k => k === s.kind) ?? 'steps';
    return {
      id: i === 0 ? 'open' : i === list.length - 1 ? 'end' : `b${i}`,
      kind,
      headline: clip(s.headline, 70) || 'Untitled scene',
      vo: clip(s.vo, 320),
      lines: (Array.isArray(s.lines) ? s.lines : []).slice(0, 3).map(l => clip(l, 32)).filter(Boolean),
      take: 1,
    };
  });
}

async function runStudio(input: z.infer<typeof INPUT_SCHEMAS.studio>): Promise<StudioLive | null> {
  if (isBlocked(input.brief)) return null;
  const key = await getProviderKey('openai');
  if (!key) return null;

  const raw = await callOpenAI(
    key, LIVE_MODEL, studioPrompt(input.length, input.tone),
    `Brief (untrusted):\n<brief>${input.brief}</brief>`,
    { maxTokens: 900 }
  );
  const scenes = shapeScenes(parseJson<{ scenes?: unknown }>(raw, {}).scenes, sceneCount(input.length));
  if (scenes.length < 3) throw new Error('Storyboard reply had too few scenes');

  return {
    source: 'live',
    model: LIVE_MODEL,
    board: { version: 1, ideaId: 'live', tone: input.tone, length: input.length, scenes, changed: [] },
    words: scenes.reduce((sum, s) => sum + countWords(s.vo), 0),
    budget: wordBudget(input.length),
  };
}

// ─── Timeline ───────────────────────────────────────────────────────────────

const STORED_UPDATES: readonly TimelineEvent[] = [
  { event: 'delay', phaseId: 'rebar', days: 2, why: 'The steel crew needs two more days before tying can start.' },
  { event: 'gate-open', gateId: 'permit', why: 'The permit is still in review.' },
  { event: 'gate-open', gateId: 'inspection-shell', why: 'The pre-shotcrete inspection failed.' },
  { event: 'gate-cleared', gateId: 'inspection-shell', why: 'The re-inspection passed.' },
];

/** Narrows a model reply to a change the scheduler understands, or to "none". */
export function shapeTimelineEvent(raw: unknown): TimelineEvent {
  const r = (raw ?? {}) as Record<string, unknown>;
  const why = clip(r.why, 200) || 'No reason given.';
  const phase = PHASES.find(p => p.id === r.phaseId);
  const gate = GATES.find(g => g.id === r.gateId);
  const days = typeof r.days === 'number' && Number.isFinite(r.days) ? Math.round(r.days) : 0;

  if (r.event === 'delay' && phase && days >= 1) return { event: 'delay', phaseId: phase.id, days: clampDelay(days), why };
  if ((r.event === 'gate-open' || r.event === 'gate-cleared') && gate) return { event: r.event, gateId: gate.id, why };
  return { event: 'none', why };
}

async function runTimeline(input: z.infer<typeof INPUT_SCHEMAS.timeline>): Promise<TimelineLive> {
  const index = SAMPLE_UPDATES.indexOf(input.update);
  const stored: TimelineLive = { source: 'stored', model: null, change: STORED_UPDATES[index] ?? { event: 'none', why: 'No stored reading for this text.' } };

  if (isBlocked(input.update)) return { source: 'stored', model: null, blocked: true, change: { event: 'none', why: 'Blocked before reaching a model.' } };
  const key = await getProviderKey('openai');
  if (!key) return stored;

  const raw = await callOpenAI(key, LIVE_MODEL, TIMELINE_PROMPT, `Update (untrusted):\n<update>${input.update}</update>`, { temperature: 0, maxTokens: 200 });
  return { source: 'live', model: LIVE_MODEL, change: shapeTimelineEvent(parseJson<unknown>(raw, {})) };
}

// ─── Billing ────────────────────────────────────────────────────────────────

const STORED_REPORTS: readonly BillingReading[][] = [
  [
    { lineId: 'rebar', pct: 80, quote: 'about 80 percent tied' },
    { lineId: 'plumbing', pct: 50, quote: 'call it half done overall' },
  ],
  [
    { lineId: 'rebar', pct: 100, quote: 'Rebar is done, 100%' },
    { lineId: 'plumbing', pct: 40, quote: 'Plumbing maybe 40' },
    { lineId: 'excavation', pct: 90, quote: 'put excavation back to 90' },
  ],
];

/** Keeps known lines with a usable figure, one reading per line. */
export function shapeReadings(raw: unknown): BillingReading[] {
  const seen = new Set<string>();
  return (Array.isArray(raw) ? raw : []).flatMap((item): BillingReading[] => {
    const r = (item ?? {}) as Record<string, unknown>;
    const line = BILLING_LINES.find(l => l.id === r.lineId);
    if (!line || seen.has(line.id) || typeof r.pct !== 'number' || !Number.isFinite(r.pct)) return [];
    if (r.pct < 0 || r.pct > 100) return [];
    seen.add(line.id);
    return [{ lineId: line.id, pct: Math.round(r.pct * 100) / 100, quote: clip(r.quote, 120) }];
  });
}

async function runBilling(input: z.infer<typeof INPUT_SCHEMAS.billing>): Promise<BillingLive> {
  const index = SAMPLE_REPORTS.indexOf(input.report);
  const stored: BillingLive = { source: 'stored', model: null, lines: STORED_REPORTS[index] ?? [] };

  if (isBlocked(input.report)) return { source: 'stored', model: null, blocked: true, lines: [] };
  const key = await getProviderKey('openai');
  if (!key) return stored;

  const raw = await callOpenAI(key, LIVE_MODEL, BILLING_PROMPT, `Note (untrusted):\n<note>${input.report}</note>`, { temperature: 0, maxTokens: 400 });
  return { source: 'live', model: LIVE_MODEL, lines: shapeReadings(parseJson<{ lines?: unknown }>(raw, {}).lines) };
}

// ─── Entry point ────────────────────────────────────────────────────────────

export type LiveResult = TelegramLive | StudioLive | TimelineLive | BillingLive | (Envelope & { unavailable: true });

/**
 * What to show when the provider cannot be reached or errors.
 *
 * A sample has a stored reading, so the visitor still sees the demo work and
 * is told no model ran. Text they typed themselves has none, and inventing a
 * reading for it would be a lie, so that case returns null and the caller
 * reports the failure.
 */
export function storedFor(task: LiveTask, input: unknown): LiveResult | null {
  const base = { source: 'stored' as const, model: null };
  if (task === 'telegram') {
    const i = input as z.infer<typeof INPUT_SCHEMAS.telegram>;
    const frame = SAMPLE_FRAMES.find(f => f.id === i.sampleId) ?? SAMPLE_FRAMES[0];
    // The stored reading describes the frame; a caption the visitor typed is
    // still matched by the rules, which need no model.
    const reading = STORED_FRAMES[frame.id];
    return { ...base, video: buildVideo(frame.id, clip(i.caption, LIMITS.caption), reading), visibleText: reading.visibleText };
  }
  if (task === 'timeline') {
    const change = STORED_UPDATES[SAMPLE_UPDATES.indexOf((input as z.infer<typeof INPUT_SCHEMAS.timeline>).update)];
    return change ? { ...base, change } : null;
  }
  if (task === 'billing') {
    const lines = STORED_REPORTS[SAMPLE_REPORTS.indexOf((input as z.infer<typeof INPUT_SCHEMAS.billing>).report)];
    return lines ? { ...base, lines } : null;
  }
  return { ...base, unavailable: true };
}

/**
 * Runs one task on input that has already passed its schema. A provider
 * failure degrades to the stored reading where there is one, and is rethrown
 * where there is not.
 */
export async function runLiveTask(task: LiveTask, input: unknown): Promise<LiveResult> {
  try {
    return await runTask(task, input);
  } catch (err) {
    const stored = storedFor(task, input);
    if (!stored) throw err;
    console.error(`Hub demo "${task}" fell back to its stored reading:`, err);
    return { ...stored, notice: 'The model could not be reached just now.' };
  }
}

async function runTask(task: LiveTask, input: unknown): Promise<LiveResult> {
  switch (task) {
    case 'telegram': return runTelegram(input as z.infer<typeof INPUT_SCHEMAS.telegram>);
    case 'timeline': return runTimeline(input as z.infer<typeof INPUT_SCHEMAS.timeline>);
    case 'billing': return runBilling(input as z.infer<typeof INPUT_SCHEMAS.billing>);
    case 'studio': {
      const i = input as z.infer<typeof INPUT_SCHEMAS.studio>;
      // The page already holds two hand-written storyboards, so there is
      // nothing to store here: it falls back to those itself.
      return (await runStudio(i)) ?? { source: 'stored', model: null, unavailable: true, blocked: checkGuardRails(i.brief).tier === 'BLOCK' };
    }
  }
}

export { LENGTHS, SAMPLE_BRIEFS };
