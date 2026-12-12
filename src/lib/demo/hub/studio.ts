/**
 * Video Studio demo: storyboard budgeting, the run state machine and
 * revisions, with no UI.
 *
 * The real tool turns an idea into a narrated explainer video: a model writes
 * a storyboard, each scene is voiced, frames are rendered, and feedback
 * produces a new version that re-voices only what changed. Nothing is
 * generated here. The storyboards are written by hand and the run is a
 * simulation of the same steps.
 */

export const LENGTHS = [30, 45, 60] as const;
export type Length = (typeof LENGTHS)[number];

export const TONES = ['Training', 'Energetic', 'Calm'] as const;
export type Tone = (typeof TONES)[number];

export const WORDS_PER_SECOND = 2.1;

/** How many narrated words fit in a video of this length. */
export function wordBudget(seconds: number): number {
  return Math.round(seconds * WORDS_PER_SECOND);
}

/** Roughly one scene every nine seconds, never fewer than 3 or more than 12. */
export function sceneCount(seconds: number): number {
  return Math.min(12, Math.max(3, Math.round(seconds / 9)));
}

export type SceneKind = 'title' | 'screenshot-focus' | 'steps' | 'phone-frame' | 'end-card';

export const SCENE_KIND_LABEL: Record<SceneKind, string> = {
  title: 'Title card',
  'screenshot-focus': 'Screenshot focus',
  steps: 'Steps',
  'phone-frame': 'Phone frame',
  'end-card': 'End card',
};

export interface Scene {
  id: string;
  kind: SceneKind;
  headline: string;
  /** Narration. Scene length comes from this, not from a fixed duration. */
  vo: string;
  /** Extra on-screen lines: steps, bullets, chips. */
  lines?: string[];
  /** Bumped each time the scene is re-voiced. */
  take: number;
}

export interface Storyboard {
  version: number;
  ideaId: string;
  tone: Tone;
  length: Length;
  scenes: Scene[];
  /** Scenes re-voiced to make this version. Empty for v1. */
  changed: string[];
}

export const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** Seconds a scene runs, from its narration. */
export function sceneSeconds(scene: Scene): number {
  return Math.max(2, Math.round((countWords(scene.vo) / WORDS_PER_SECOND) * 10) / 10);
}

export function totalSeconds(board: Storyboard): number {
  return Math.round(board.scenes.reduce((sum, s) => sum + sceneSeconds(s), 0) * 10) / 10;
}

/** Start offset of each scene, in seconds. */
export function sceneOffsets(board: Storyboard): number[] {
  const out: number[] = [];
  let at = 0;
  for (const scene of board.scenes) {
    out.push(Math.round(at * 10) / 10);
    at += sceneSeconds(scene);
  }
  return out;
}

export interface Idea {
  id: string;
  title: string;
  idea: string;
  opener: Omit<Scene, 'take'>;
  /** Middle scenes in priority order. Longer videos take more of them. */
  body: Omit<Scene, 'take'>[];
  closer: Omit<Scene, 'take'>;
}

export const IDEAS: readonly Idea[] = [
  {
    id: 'daily-video',
    title: 'Posting a daily site video',
    idea: 'Show crews how to post one short video per site, per day.',
    opener: { id: 'open', kind: 'title', headline: 'One video. Every site. Every day.', vo: 'One short video from each site keeps the office and the homeowner on the same page.', lines: ['Field crews', 'Under a minute'] },
    body: [
      { id: 'b1', kind: 'steps', headline: 'Three steps', vo: 'Open the project chat, record a slow walk around the work, and say what was finished today.', lines: ['Open the project chat', 'Record a slow walk-around', 'Say what was finished'] },
      { id: 'b2', kind: 'phone-frame', headline: 'Use the project chat', vo: 'Posting in the project chat files the video on the right job with no typing.', lines: ['Right chat, right job', 'No caption needed'] },
      { id: 'b3', kind: 'screenshot-focus', headline: 'Where it lands', vo: 'Minutes later it appears on the project timeline, next to the phase it shows.', lines: ['Timeline', 'Today'] },
      { id: 'b4', kind: 'steps', headline: 'If you are in a shared chat', vo: 'In a shared chat, name the project in the caption so nobody has to guess.', lines: ['Name the project', 'One project per video'] },
      { id: 'b5', kind: 'screenshot-focus', headline: 'What the office sees', vo: 'The office sees the stage, what is still outstanding, and anything flagged as a problem.', lines: ['Stage', 'Outstanding', 'Flags'] },
    ],
    closer: { id: 'end', kind: 'end-card', headline: 'Record it before you leave site', vo: 'Record it before you leave. It takes less than a minute.', lines: ['Post today'] },
  },
  {
    id: 'progress-billing',
    title: 'Recording vendor progress',
    idea: 'Explain to project managers how progress turns into a vendor payment.',
    opener: { id: 'open', kind: 'title', headline: 'Progress in. Payment out.', vo: 'Vendors are paid for what is finished. Here is how that figure gets recorded.', lines: ['Project managers', 'Vendor billing'] },
    body: [
      { id: 'b1', kind: 'screenshot-focus', headline: 'Record progress', vo: 'Press record progress and set the percentage complete on each awarded line.', lines: ['% Progress', 'Awarded lines'] },
      { id: 'b2', kind: 'steps', headline: 'Entered, then approved', vo: 'Your figures are saved as entered. Accounting approves them, and only then are they billable.', lines: ['You enter', 'Accounting approves', 'Vendor bills'] },
      { id: 'b3', kind: 'screenshot-focus', headline: 'It never goes backwards', vo: 'Approved progress is a floor. You can add to it, but you cannot go below it.', lines: ['Approved floor', 'Add only'] },
      { id: 'b4', kind: 'steps', headline: 'One date at a time', vo: 'Finish one date before opening another, so there is never a half recorded week.', lines: ['One open date', 'Approve, then move on'] },
      { id: 'b5', kind: 'phone-frame', headline: 'Check it on site', vo: 'You can check the totals from your phone before you leave the site.', lines: ['Completed to date', 'Billed to date'] },
    ],
    closer: { id: 'end', kind: 'end-card', headline: 'Record weekly, approve weekly', vo: 'Record every week, and vendors get paid on time.', lines: ['Record progress'] },
  },
];

export function findIdea(id: string): Idea {
  return IDEAS.find(i => i.id === id) ?? IDEAS[0];
}

/** Builds the first version of a storyboard for an idea. */
export function writeStoryboard(ideaId: string, length: Length, tone: Tone): Storyboard {
  const idea = findIdea(ideaId);
  const middle = sceneCount(length) - 2;
  const scenes = [idea.opener, ...idea.body.slice(0, middle), idea.closer].map(s => ({ ...s, take: 1 }));
  return { version: 1, ideaId: idea.id, tone, length, scenes, changed: [] };
}

export interface Note {
  id: string;
  text: string;
  /** Seconds into the video. Null means the note is about the whole thing. */
  at: number | null;
}

export const MAX_NOTE = 240;

/** Parses "m:ss". Returns null for anything else. */
export function parseTimestamp(raw: string): number | null {
  const match = raw.trim().match(/^(\d{1,2}):([0-5]\d)$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function formatTimestamp(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** Which scene is on screen at a given second. */
export function sceneAt(board: Storyboard, seconds: number): Scene {
  const offsets = sceneOffsets(board);
  let index = 0;
  for (let i = 0; i < offsets.length; i++) if (seconds >= offsets[i]) index = i;
  return board.scenes[index];
}

/**
 * Makes the next version from the ticked notes.
 *
 * A timestamped note re-voices only the scene it points at. A note with no
 * timestamp is about the whole video, so every scene is re-voiced. With no
 * notes there is nothing to revise and the same board is returned.
 */
export function reviseStoryboard(board: Storyboard, notes: Note[]): Storyboard {
  const usable = notes.filter(n => n.text.trim().length > 0);
  if (usable.length === 0) return board;

  const whole = usable.some(n => n.at === null);
  const changed = whole
    ? board.scenes.map(s => s.id)
    : [...new Set(usable.map(n => sceneAt(board, n.at as number).id))];

  return {
    ...board,
    version: board.version + 1,
    changed,
    scenes: board.scenes.map(s => (changed.includes(s.id) ? { ...s, take: s.take + 1 } : s)),
  };
}

// ─── The run ────────────────────────────────────────────────────────────────

/** The order the real tool works in. Each stage only starts from the one before it. */
export const RUN_STEPS = ['script', 'storyboard', 'voice', 'captions', 'render'] as const;
export type RunStep = (typeof RUN_STEPS)[number];

export const RUN_STEP_LABEL: Record<RunStep, string> = {
  script: 'Script',
  storyboard: 'Storyboard',
  voice: 'Narration',
  captions: 'Captions',
  render: 'Render',
};

export type RunStatus = 'queued' | 'running' | 'failed' | 'succeeded';

export interface Run {
  step: RunStep;
  status: RunStatus;
  /** 0 to 100 within the current step. */
  progress: number;
  attempt: number;
}

export const NEW_RUN: Run = { step: 'script', status: 'queued', progress: 0, attempt: 1 };

/**
 * Advances a run by one tick.
 *
 * The run is plain data and this is a pure function of it, which is what lets
 * the real thing survive a closed tab: whoever calls next, the page or a
 * scheduled job, picks up from the stored row.
 */
export function advanceRun(run: Run, tick = 25): Run {
  if (run.status === 'succeeded' || run.status === 'failed') return run;
  if (run.status === 'queued') return { ...run, status: 'running' };

  const progress = Math.min(100, run.progress + tick);
  if (progress < 100) return { ...run, progress };

  const next = RUN_STEPS[RUN_STEPS.indexOf(run.step) + 1];
  if (!next) return { ...run, progress: 100, status: 'succeeded' };
  return { ...run, step: next, progress: 0 };
}

export function failRun(run: Run): Run {
  return run.status === 'running' ? { ...run, status: 'failed' } : run;
}

/** Retries from the step that stopped, not from the beginning. */
export function retryRun(run: Run): Run {
  if (run.status !== 'failed') return run;
  return { ...run, status: 'running', progress: 0, attempt: run.attempt + 1 };
}

export function stepState(run: Run, step: RunStep): 'done' | 'current' | 'failed' | 'waiting' {
  const at = RUN_STEPS.indexOf(run.step);
  const index = RUN_STEPS.indexOf(step);
  if (run.status === 'succeeded' || index < at) return 'done';
  if (index > at) return 'waiting';
  return run.status === 'failed' ? 'failed' : 'current';
}

// ─── Narration: one clip per scene, checked before it is kept ───────────────

export interface ClipReport {
  sceneId: string;
  seconds: number;
  /** How many times the clip was made. More than one means a check failed. */
  takes: number;
  /** A clip carried over unchanged from the previous version. */
  reused: boolean;
}

/**
 * What the narration stage reports for a storyboard.
 *
 * The real stage makes one speech clip per scene and measures each one: a
 * clip whose pitch drifts away from the rest is made again. There is no audio
 * in the demo, so exactly one clip of a first version is marked as having
 * failed that check once, chosen from the script itself so the same script
 * always gives the same report. In a revision only the changed scenes are
 * voiced; the rest are reused.
 */
export function narrationReport(board: Storyboard): ClipReport[] {
  const words = board.scenes.reduce((sum, s) => sum + countWords(s.vo), 0);
  const retried = board.scenes.length > 0 ? words % board.scenes.length : -1;
  return board.scenes.map((scene, i) => {
    const reused = board.version > 1 && !board.changed.includes(scene.id);
    return {
      sceneId: scene.id,
      seconds: sceneSeconds(scene),
      takes: !reused && board.version === 1 && i === retried ? 2 : 1,
      reused,
    };
  });
}

// ─── Captions: the script, timed against the voice ──────────────────────────

export interface Cue {
  start: number;
  end: number;
  text: string;
}

/** Sentences, keeping their punctuation. */
export function splitSentences(vo: string): string[] {
  return (vo.match(/[^.!?]+[.!?]*/g) ?? []).map(s => s.trim()).filter(Boolean);
}

/**
 * Caption cues for the whole video.
 *
 * Captions are never transcribed back from the audio: the words are already
 * known, so the only question is when each sentence is spoken. The real stage
 * answers it by finding the pauses in each clip. Here a sentence takes the
 * share of its scene that its length takes of the narration.
 */
export function buildCues(board: Storyboard): Cue[] {
  const offsets = sceneOffsets(board);
  return board.scenes.flatMap((scene, i) => {
    const sentences = splitSentences(scene.vo);
    const total = sentences.reduce((sum, s) => sum + s.length, 0) || 1;
    const seconds = sceneSeconds(scene);
    let at = offsets[i];
    return sentences.map(text => {
      const start = at;
      at = Math.round((at + (text.length / total) * seconds) * 10) / 10;
      return { start: Math.round(start * 10) / 10, end: at, text };
    });
  });
}

/** 12.4 becomes "00:12.4", the way a caption file writes it. */
export function formatCueTime(seconds: number): string {
  const whole = Math.floor(seconds);
  const tenth = Math.round((seconds - whole) * 10);
  const carry = tenth === 10 ? 1 : 0;
  const s = whole + carry;
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.${carry ? 0 : tenth}`;
}

/** The cue being spoken at a moment, if any. */
export function cueAt(cues: readonly Cue[], seconds: number): Cue | null {
  return cues.find(c => seconds >= c.start && seconds < c.end) ?? cues[cues.length - 1] ?? null;
}
