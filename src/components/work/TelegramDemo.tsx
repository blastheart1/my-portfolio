'use client';

import * as React from 'react';
import { ArrowRight, Check, CircleDashed, Copy, Film, Hand, Inbox, RotateCcw } from 'lucide-react';

import {
  EMPTY_MEMORY,
  INBOX,
  LARGE_FILE_MB,
  PROJECTS,
  TRAY_REASON_LABEL,
  fileVideo,
  runBatch,
  type BuildStage,
  type Decision,
  type InboundVideo,
  type StepResult,
} from '@/lib/demo/hub/telegram';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { LIMITS, SAMPLE_FRAMES, TELEGRAM_PROMPT } from '@/lib/demo/hub/live-samples';
import type { TelegramLive } from '@/lib/demo/hub/live';
import DemoIntro, { type DemoIntroProps } from './DemoIntro';
import { useLiveRun } from './LiveRun';
import PipelineStages, { type Stage } from './PipelineStages';
import TelegramChat, { type SendPhase, type SentMessage } from './TelegramChat';
import Tag, { type TagTone } from './Tag';

/**
 * Telegram Pipeline demo.
 *
 * Seven invented job-site videos, each run through the same filing rules. The
 * trace shows which evidence was tried, in what order, and where it stopped.
 * What a visitor should leave with: the system files when it is sure and
 * hands over when it is not, and it can say which of the two happened and why.
 */

export const TELEGRAM_INTRO: DemoIntroProps = {
  disclaimers: [
    'This is a portfolio demonstration of a media pipeline built for a construction business.',
    'Projects, senders, chats and captions are invented, and the sample frames are drawings. No real messages or videos are shown or loaded.',
    'Analysing a frame sends that drawing and the caption you typed to OpenAI. Runs are limited per visitor and per day.',
    'Nothing here talks to Telegram. Where a video is filed is decided by fixed rules, not by the model.',
  ],
  steps: [
    'Attach a clip in the chat and send it, the way a crew member would.',
    'Watch it move through the pipeline: delivered, analysed, filed.',
    'Change the caption and send again to see a different rule decide.',
  ],
};

const STEP_MS = 420;
/** How long the message shows as sending, and how long each later stage takes to show. */
const UPLOAD_MS = 700;
const STAGE_MS = 650;
const STAGE_COUNT = 4;

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

const projectName = (id: string) => PROJECTS.find(p => p.id === id)?.name ?? id;

const RESULT_WORD: Record<StepResult, string> = {
  pass: 'Passed',
  match: 'Match',
  none: 'Nothing found',
  stop: 'Stopped here',
};

const RESULT_TONE: Record<StepResult, TagTone> = {
  pass: 'neutral',
  match: 'good',
  none: 'neutral',
  stop: 'stop',
};

/** Stage ids are lower-case data. On screen they read like every other tag. */
const STAGE_LABEL: Record<BuildStage, string> = {
  excavation: 'Excavation',
  rebar: 'Rebar',
  shell: 'Shell',
  decking: 'Decking',
  plaster: 'Plaster',
  indeterminate: 'Unclear',
};

function outcomeLine(decision: Decision, assigned?: string): { icon: React.ReactNode; text: string } {
  const cls = 'size-4 shrink-0';
  const o = decision.outcome;
  if (assigned) return { icon: <Hand className={cls} aria-hidden="true" />, text: `Filed on ${projectName(assigned)} by a person` };
  if (o.kind === 'filed') return { icon: <Check className={cls} aria-hidden="true" />, text: `Filed on ${projectName(o.projectId)} via ${o.via}` };
  if (o.kind === 'duplicate') return { icon: <Copy className={cls} aria-hidden="true" />, text: 'Duplicate. Linked to the original, not filed again' };
  if (o.kind === 'redelivery') return { icon: <Copy className={cls} aria-hidden="true" />, text: 'Redelivered update. Skipped' };
  return { icon: <Inbox className={cls} aria-hidden="true" />, text: `Review tray · ${TRAY_REASON_LABEL[o.reason]}` };
}

function Thumb({ video }: { video: InboundVideo }) {
  return (
    <span className="flex h-12 w-16 shrink-0 flex-col items-center justify-center rounded-md bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-500" aria-hidden="true">
      <Film className="size-4" />
      <span className="mt-0.5 text-[10px] tabular-nums">{video.sizeMb} MB</span>
    </span>
  );
}

/** What the bot posts back in the chat, in a sentence a crew member would understand. */
function botReply(decision: Decision, stage: BuildStage): string {
  const o = decision.outcome;
  if (o.kind === 'filed') return `Filed on ${projectName(o.projectId)} · ${STAGE_LABEL[stage]}. Matched by ${o.via}.`;
  if (o.kind === 'tray') return `I could not tell which job this is (${TRAY_REASON_LABEL[o.reason].toLowerCase()}). Sent to the office to file.`;
  return 'Already have this one. Nothing filed twice.';
}

const RULE_STEPS = ['duplicate', 'chat', 'caption', 'alias', 'description', 'tray'];

export default function TelegramDemo() {
  const decisions = React.useMemo(() => runBatch([...INBOX]), []);
  const reducedMotion = usePrefersReducedMotion();

  const [selectedId, setSelectedId] = React.useState(INBOX[0].id);
  const [assigned, setAssigned] = React.useState<Record<string, string>>({});
  const [revealed, setRevealed] = React.useState(99);

  // The live run: the visitor sends a clip in the chat, a model looks at one
  // frame of it, and the reading is filed by the same rules as the stored seven.
  const live = useLiveRun<TelegramLive>('telegram');
  const [frameId, setFrameId] = React.useState(SAMPLE_FRAMES[1].id);
  const [caption, setCaption] = React.useState(SAMPLE_FRAMES[1].caption);
  const [phase, setPhase] = React.useState<SendPhase>('idle');
  const [sent, setSent] = React.useState<SentMessage | null>(null);
  const [reading, setReading] = React.useState<TelegramLive | null>(null);
  /** How many of the four pipeline stages have finished for the sent clip. */
  const [stagesDone, setStagesDone] = React.useState(0);
  const [sending, setSending] = React.useState(false);

  const frame = SAMPLE_FRAMES.find(f => f.id === frameId) ?? SAMPLE_FRAMES[0];
  const liveDecision = React.useMemo(
    () => (reading ? fileVideo(reading.video, EMPTY_MEMORY).decision : null),
    [reading]
  );
  const landed = reading !== null && liveDecision !== null && stagesDone >= STAGE_COUNT;

  const selected = INBOX.find(v => v.id === selectedId) ?? INBOX[0];
  const decision = decisions[selected.id];
  const steps = decision.trace;
  const finished = revealed >= steps.length;

  // Steps appear one at a time so the order reads as an order. With reduced
  // motion the whole trace is simply there.
  React.useEffect(() => {
    if (reducedMotion || finished) return;
    const timer = setTimeout(() => setRevealed(n => n + 1), STEP_MS);
    return () => clearTimeout(timer);
  }, [revealed, finished, reducedMotion]);

  // Once the model has answered, the rules and the filing show one after the
  // other. They are instant in reality; the pause is there so they can be read.
  React.useEffect(() => {
    if (!reading || stagesDone < 2 || stagesDone >= STAGE_COUNT) return;
    if (reducedMotion) { setStagesDone(STAGE_COUNT); return; }
    const timer = setTimeout(() => setStagesDone(n => n + 1), STAGE_MS);
    return () => clearTimeout(timer);
  }, [reading, stagesDone, reducedMotion]);

  function pickFrame(id: string) {
    const next = SAMPLE_FRAMES.find(f => f.id === id) ?? SAMPLE_FRAMES[0];
    setFrameId(next.id);
    setCaption(next.caption);
  }

  async function send() {
    if (sending) return;
    setSending(true);
    setReading(null);
    setStagesDone(0);
    setSent({ frame, caption: caption.trim() });
    setPhase('uploading');
    if (!reducedMotion) await wait(UPLOAD_MS);
    setPhase('delivered');
    setStagesDone(1);
    const result = await live.run({ sampleId: frame.id, caption });
    setSending(false);
    if (!result) return;
    setReading(result);
    setStagesDone(2);
  }

  function select(id: string) {
    setSelectedId(id);
    setRevealed(reducedMotion ? 99 : 1);
  }

  // The clip the visitor sent joins the stored seven once it has been filed.
  const liveVideo = landed ? reading.video : null;
  const everything: InboundVideo[] = liveVideo ? [liveVideo, ...INBOX] : [...INBOX];
  const decisionOf = (v: InboundVideo) => (liveVideo && v.id === liveVideo.id ? liveDecision! : decisions[v.id]);
  const lanes = PROJECTS.map(project => ({
    project,
    videos: everything.filter(v => {
      const o = decisionOf(v).outcome;
      return assigned[v.id] === project.id || (o.kind === 'filed' && o.projectId === project.id);
    }),
  }));
  const tray = everything.filter(v => decisionOf(v).outcome.kind === 'tray' && !assigned[v.id]);
  const summary = outcomeLine(decision, assigned[selected.id]);

  const large = (sent?.frame.sizeMb ?? 0) > LARGE_FILE_MB;
  const ruleSteps = liveDecision?.trace.filter(s => RULE_STEPS.includes(s.id)) ?? [];
  const namesIn = (ids: string[]) =>
    ids.length === 0 ? 'none' : [...new Set(ids)].map(projectName).join(', ');

  const stages: Stage[] = [
    {
      id: 'deliver',
      title: 'Telegram hands it to the Hub',
      hint: 'A bot in the chat receives every message. A repeat delivery of the same message is recognised and skipped.',
      result: sent && (
        <>
          Message received from {sent.frame.sender} in {sent.frame.chat}.{' '}
          {large
            ? `At ${sent.frame.sizeMb} MB the clip is over the ${LARGE_FILE_MB} MB bot limit, so a separate worker fetches it.`
            : `At ${sent.frame.sizeMb} MB the bot fetches the clip itself.`}{' '}
          It is stored before anything else happens.
        </>
      ),
    },
    {
      id: 'analyse',
      title: 'AI looks at the video',
      hint: 'A vision model reports the build stage and any writing it can read. It is not asked which project this is.',
      result: reading && (
        <>
          <span className="flex flex-wrap items-center gap-2">
            <Tag among={Object.values(STAGE_LABEL)}>{STAGE_LABEL[reading.video.stage]}</Tag>
            {live.source === 'live' ? <Tag tone="live">Live · {live.model}</Tag> : <Tag>Stored reading</Tag>}
          </span>
          <span className="mt-1.5 block">{reading.video.summary}</span>
          {reading.visibleText.length > 0 && (
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-gray-500 dark:text-gray-400">
              Writing it read: {reading.visibleText.map(t => <Tag key={t}>{t}</Tag>)}
            </span>
          )}
          {reading.blocked && <span className="mt-1.5 block">The caption was blocked before it reached the model.</span>}
          {live.source === 'stored' && (
            <span className="mt-1.5 block text-gray-500 dark:text-gray-400">
              {live.notice ?? 'No model was called for this one.'} This is the stored reading for the clip, and it did not use one of your runs.
            </span>
          )}
        </>
      ),
    },
    {
      id: 'rules',
      title: 'Fixed rules work out the project',
      hint: 'Evidence is tried strongest first: the chat it was posted in, the caption, a saved nickname, then what the video shows.',
      result: reading && (
        <>
          <span className="block text-gray-500 dark:text-gray-400">
            Projects named in the caption: {namesIn(reading.video.captionProjects)}. In the video: {namesIn(reading.video.descriptionSignals)}.
          </span>
          <ul className="mt-2 space-y-1.5">
            {ruleSteps.map(step => (
              <li key={step.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <Tag tone={RESULT_TONE[step.result]} among={Object.values(RESULT_WORD)}>{RESULT_WORD[step.result]}</Tag>
                <span className="font-medium text-gray-900 dark:text-gray-100">{step.label}</span>
                <span className="basis-full text-gray-600 dark:text-gray-300 sm:basis-auto sm:flex-1">{step.detail}</span>
              </li>
            ))}
          </ul>
        </>
      ),
    },
    {
      id: 'file',
      title: 'Filed, or handed to a person',
      hint: 'A sure match goes on that project’s timeline. Anything weaker waits in a review tray for a click.',
      result: liveDecision && reading && (
        <span className="flex items-center gap-2 font-medium text-gray-900 dark:text-gray-100">
          {outcomeLine(liveDecision).icon}
          {outcomeLine(liveDecision).text}
        </span>
      ),
    },
  ];

  return (
    <div>
      <DemoIntro {...TELEGRAM_INTRO} />

      <section className="border-b border-gray-200 px-5 py-4 dark:border-gray-700">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
          <div>
            <h3 className="text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">1 · Send a video to the crew chat</h3>
            <div className="mt-3">
              <TelegramChat
                frame={frame}
                caption={caption}
                onCaption={setCaption}
                onPickFrame={pickFrame}
                onSend={send}
                phase={phase}
                sent={sent}
                reply={landed ? botReply(liveDecision, reading.video.stage) : null}
                busy={sending}
              />
            </div>
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
              Projects on file: {PROJECTS.map(p => p.name).join(', ')}.
              {live.quota && ` ${live.quota.remaining} of ${live.quota.limit} live runs left today.`}
            </p>
          </div>

          <div className="min-w-0">
            <h3 className="text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">2 · What happens to it</h3>
            <div className="mt-3">
              <PipelineStages stages={stages} done={stagesDone} working={sending || (reading !== null && stagesDone < STAGE_COUNT)} label="What happens to the video" />
            </div>
            {live.error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{live.error}</p>}
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200">
                Show the prompt the model gets
              </summary>
              <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-gray-50 p-3 font-mono text-xs leading-relaxed text-gray-700 dark:bg-gray-800 dark:text-gray-300">
                {TELEGRAM_PROMPT}
              </pre>
            </details>
          </div>
        </div>
      </section>

      {/* Where everything ended up */}
      <div className="px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">3 · Where it ends up</h3>
          {Object.keys(assigned).length > 0 && (
            <button
              type="button"
              onClick={() => setAssigned({})}
              className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Reset the tray
            </button>
          )}
        </div>

        <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {lanes.map(({ project, videos }) => (
            <section key={project.id} aria-label={`${project.name} timeline`} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
              <h4 className="text-sm font-medium text-gray-900 dark:text-gray-100">{project.name}</h4>
              <p className="text-xs text-gray-400 dark:text-gray-500">Project timeline</p>
              <ul className="mt-2 space-y-2">
                {videos.length === 0 && <li className="text-sm text-gray-400 dark:text-gray-500">Nothing filed.</li>}
                {videos.map(v => (
                  <li key={v.id} className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
                    <Film className="size-3.5 shrink-0 text-gray-400" aria-hidden="true" />
                    <span className="truncate">{v.sender}{liveVideo?.id === v.id && <span className="ml-1.5 font-medium text-[var(--color-brand)]">· your clip</span>}</span>
                    <Tag className="ml-auto" among={[...Object.values(STAGE_LABEL), 'By a person']}>{assigned[v.id] ? 'By a person' : STAGE_LABEL[v.stage]}</Tag>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          <section aria-label="Review tray" className="rounded-lg border border-dashed border-gray-300 p-3 dark:border-gray-600">
            <h4 className="text-sm font-medium text-gray-900 dark:text-gray-100">Review tray</h4>
            <p className="text-xs text-gray-400 dark:text-gray-500">Nothing is filed from here without a click</p>
            <ul className="mt-2 space-y-3">
              {tray.length === 0 && <li className="text-sm text-gray-400 dark:text-gray-500">Nothing waiting.</li>}
              {tray.map(v => {
                const o = decisionOf(v).outcome;
                if (o.kind !== 'tray') return null;
                return (
                  <li key={v.id} className="text-sm">
                    <span className="flex items-center gap-2 text-gray-700 dark:text-gray-200">
                      <span className="truncate">{v.sender}{liveVideo?.id === v.id && <span className="ml-1.5 font-medium text-[var(--color-brand)]">· your clip</span>}</span>
                      <Tag tone="attention" className="ml-auto" among={Object.values(TRAY_REASON_LABEL)}>{TRAY_REASON_LABEL[o.reason]}</Tag>
                    </span>
                    {o.suggestion ? (
                      <button
                        type="button"
                        onClick={() => setAssigned(a => ({ ...a, [v.id]: o.suggestion as string }))}
                        className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-gray-900 px-2 py-1 text-xs text-white dark:bg-gray-100 dark:text-gray-900"
                      >
                        Confirm {projectName(o.suggestion)}
                        <ArrowRight className="size-3" aria-hidden="true" />
                      </button>
                    ) : (
                      <label className="mt-1.5 block">
                        <span className="sr-only">Assign the video from {v.sender} to a project</span>
                        <select
                          value=""
                          onChange={e => e.target.value && setAssigned(a => ({ ...a, [v.id]: e.target.value }))}
                          className="w-full rounded-md border border-gray-200 bg-white px-2 py-1 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
                        >
                          <option value="">Assign to…</option>
                          {PROJECTS.map(p => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                              {o.candidates.includes(p.id) ? ' (named)' : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>


      <div className="border-t border-gray-200 px-5 pt-4 dark:border-gray-700">
        <h3 className="text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">The same rules on seven stored videos</h3>
        <p className="mt-1 max-w-2xl text-sm text-gray-500 dark:text-gray-400">
          Each one is a case the rules have to get right: a duplicate, two projects in one caption, no caption at all. Pick one to read its trace.
        </p>
      </div>
      <div className="grid lg:grid-cols-[22rem_minmax(0,1fr)]">
        {/* Inbox */}
        <div className="border-b border-gray-200 lg:border-b-0 lg:border-r dark:border-gray-700">
          <h4 className="sr-only">Seven stored videos</h4>
          <ul className="mt-2 pb-2">
            {INBOX.map(video => {
              const active = video.id === selectedId;
              const line = outcomeLine(decisions[video.id], assigned[video.id]);
              return (
                <li key={video.id}>
                  <button
                    type="button"
                    onClick={() => select(video.id)}
                    aria-pressed={active}
                    className={`flex w-full items-start gap-3 px-5 py-3 text-left transition-colors ${
                      active ? 'bg-gray-100 dark:bg-gray-800' : 'hover:bg-gray-50 dark:hover:bg-gray-800/50'
                    }`}
                  >
                    <Thumb video={video} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-gray-900 dark:text-gray-100">
                        {video.sender}
                        <span className="font-normal text-gray-400 dark:text-gray-500"> in {video.chat}</span>
                      </span>
                      <span className="block truncate text-sm text-gray-600 dark:text-gray-300">
                        {video.caption ? `“${video.caption}”` : 'No caption'}
                      </span>
                      <span className="mt-1 flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                        {line.icon}
                        <span className="truncate">{line.text}</span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Trace */}
        <div className="min-w-0 px-5 py-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">
              Decision trace · {selected.sender} in {selected.chat}
            </h3>
            <p className="text-xs text-gray-400 dark:text-gray-500">
              Over {LARGE_FILE_MB} MB takes a separate lane, same rules
            </p>
          </div>

          <ol className="mt-3" aria-live="polite">
            {steps.slice(0, revealed).map((step, i) => (
              <li
                key={step.id}
                className="relative border-l border-gray-200 pb-4 pl-5 last:pb-0 dark:border-gray-700"
              >
                <span
                  aria-hidden="true"
                  className={`absolute -left-[5px] top-1.5 size-[9px] rounded-full ${
                    step.result === 'match'
                      ? 'bg-emerald-600'
                      : step.result === 'stop'
                        ? 'bg-orange-500'
                        : 'bg-gray-300 dark:bg-gray-600'
                  }`}
                />
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-xs tabular-nums text-gray-400 dark:text-gray-500">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="text-sm font-medium text-gray-900 dark:text-gray-100">{step.label}</span>
                  <Tag tone={RESULT_TONE[step.result]} among={Object.values(RESULT_WORD)}>{RESULT_WORD[step.result]}</Tag>
                </span>
                <span className="mt-1 block max-w-2xl text-sm leading-relaxed text-gray-600 dark:text-gray-300">
                  {step.detail}
                </span>
              </li>
            ))}
            {!finished && (
              <li className="flex items-center gap-2 border-l border-gray-200 pl-5 text-sm text-gray-400 dark:border-gray-700">
                <CircleDashed className="size-4 animate-spin" aria-hidden="true" />
                Working…
              </li>
            )}
          </ol>

          {finished && (
            <p className="mt-4 flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-medium text-gray-900 dark:border-gray-700 dark:text-gray-100">
              {summary.icon}
              {summary.text}
            </p>
          )}
        </div>
      </div>

    </div>
  );
}
