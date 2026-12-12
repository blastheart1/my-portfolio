'use client';

import * as React from 'react';
import { Pause, Play, RotateCcw, Smartphone } from 'lucide-react';

import {
  IDEAS,
  LENGTHS,
  MAX_NOTE,
  NEW_RUN,
  RUN_STEPS,
  RUN_STEP_LABEL,
  SCENE_KIND_LABEL,
  TONES,
  advanceRun,
  failRun,
  formatTimestamp,
  retryRun,
  reviseStoryboard,
  sceneAt,
  sceneCount,
  sceneOffsets,
  sceneSeconds,
  totalSeconds,
  wordBudget,
  writeStoryboard,
  buildCues,
  cueAt,
  formatCueTime,
  narrationReport,
  type Length,
  type Note,
  type Run,
  type Scene,
  type Storyboard,
  type Tone,
} from '@/lib/demo/hub/studio';
import { LIMITS, SAMPLE_BRIEFS, studioPrompt } from '@/lib/demo/hub/live-samples';
import type { StudioLive } from '@/lib/demo/hub/live';
import { useLiveRun } from './LiveRun';
import Tag from './Tag';
import PipelineStages, { type Stage } from './PipelineStages';
import DemoIntro, { type DemoIntroProps } from './DemoIntro';

/**
 * Video Studio demo.
 *
 * The real tool turns an idea into a narrated explainer video. This shows its
 * shape without generating anything: a brief becomes a storyboard, a run moves
 * through four steps and can resume from the one that failed, and a note with
 * a timestamp re-voices only the scene it points at.
 */

export const STUDIO_INTRO: DemoIntroProps = {
  disclaimers: [
    'This is a portfolio demonstration of a video tool built for a construction business.',
    'Generating sends the brief you typed to OpenAI, which writes the script and storyboard. Runs are limited per visitor and per day.',
    'Only the script is live. There is no audio or rendered video here: narration, captions and render are a simulation of the real stages, and say so.',
    'When no live run is available you get one of two hand-written storyboards, and it is labelled.',
  ],
  steps: [
    'Write a brief, pick a length, then generate.',
    'Approve the script, then watch narration, captions and render run.',
    'Play the result.',
    'Leave a note at a moment and make a revised version.',
  ],
};

const TICK_MS = 260;

interface DraftNote extends Note {
  checked: boolean;
}

function SceneCard({ scene }: { scene: Scene }) {
  const lines = scene.lines ?? [];
  const headline = 'font-display font-light uppercase leading-[1.05] tracking-[-0.01em] text-gray-900 dark:text-gray-100';

  if (scene.kind === 'title') {
    return (
      <div className="flex h-full flex-col justify-center px-[8%]">
        <div className="flex flex-wrap gap-2">
          {lines.map(l => (
            <Tag key={l}>{l}</Tag>
          ))}
        </div>
        <p className={`mt-3 text-2xl sm:text-4xl ${headline}`}>{scene.headline}</p>
      </div>
    );
  }

  if (scene.kind === 'steps') {
    return (
      <div className="flex h-full flex-col justify-center px-[8%]">
        <p className={`text-lg sm:text-2xl ${headline}`}>{scene.headline}</p>
        <ol className="mt-3 space-y-1.5">
          {lines.map((l, i) => (
            <li key={l} className="flex items-center gap-2 text-sm text-gray-700 sm:text-base dark:text-gray-200">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-gray-900 text-[11px] text-white dark:bg-gray-100 dark:text-gray-900">
                {i + 1}
              </span>
              {l}
            </li>
          ))}
        </ol>
      </div>
    );
  }

  if (scene.kind === 'phone-frame') {
    return (
      <div className="flex h-full items-center gap-[6%] px-[8%]">
        <div className="flex aspect-[9/18] h-[78%] flex-col items-center justify-center rounded-2xl border-2 border-gray-900 bg-white p-2 dark:border-gray-100 dark:bg-gray-900" aria-hidden="true">
          <Smartphone className="size-5 text-gray-300 dark:text-gray-600" />
          <span className="mt-2 h-1.5 w-8 rounded bg-gray-200 dark:bg-gray-700" />
          <span className="mt-1 h-1.5 w-10 rounded bg-gray-200 dark:bg-gray-700" />
        </div>
        <div className="min-w-0">
          <p className={`text-lg sm:text-2xl ${headline}`}>{scene.headline}</p>
          <ul className="mt-2 space-y-1 text-sm text-gray-700 sm:text-base dark:text-gray-200">
            {lines.map(l => (
              <li key={l}>· {l}</li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  if (scene.kind === 'screenshot-focus') {
    return (
      <div className="flex h-full flex-col justify-center px-[8%]">
        <p className={`text-lg sm:text-2xl ${headline}`}>{scene.headline}</p>
        <div className="mt-3 rounded-lg border border-gray-300 bg-white p-2 dark:border-gray-600 dark:bg-gray-900" aria-hidden="true">
          <div className="flex gap-1">
            <span className="size-1.5 rounded-full bg-gray-300 dark:bg-gray-600" />
            <span className="size-1.5 rounded-full bg-gray-300 dark:bg-gray-600" />
          </div>
          <div className="mt-2 flex gap-2">
            {lines.map((l, i) => (
              <span
                key={l}
                className={`flex-1 rounded px-2 py-2 text-center text-[11px] ${
                  i === 0
                    ? 'ring-2 ring-[var(--color-brand)] text-gray-900 dark:text-gray-100'
                    : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                }`}
              >
                {l}
              </span>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col items-center justify-center px-[8%] text-center">
      <p className={`text-xl sm:text-3xl ${headline}`}>{scene.headline}</p>
      {lines[0] && (
        <span className="mt-3 rounded-lg bg-gray-900 px-4 py-1.5 text-sm text-white dark:bg-gray-100 dark:text-gray-900">
          {lines[0]}
        </span>
      )}
    </div>
  );
}

export default function StudioDemo() {
  const [brief, setBrief] = React.useState(SAMPLE_BRIEFS[0]);
  // Only the script is written live. Voice and render stay simulated.
  const live = useLiveRun<StudioLive>('studio');
  const [script, setScript] = React.useState<{ live: boolean; words?: number; budget?: number } | null>(null);
  const [length, setLength] = React.useState<Length>(45);
  const [tone, setTone] = React.useState<Tone>('Training');
  const [failRender, setFailRender] = React.useState(false);
  /** True until the forced failure has happened once for this video. */
  const [failArmed, setFailArmed] = React.useState(false);

  const [run, setRun] = React.useState<Run | null>(null);
  const [versions, setVersions] = React.useState<Storyboard[]>([]);
  /** Built when a run starts, published to `versions` only when it succeeds. */
  const [pending, setPending] = React.useState<Storyboard | null>(null);
  /** The run stops after the script until a person says it is right. */
  const [awaitingOk, setAwaitingOk] = React.useState(false);
  const [versionIndex, setVersionIndex] = React.useState(0);

  const [time, setTime] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);

  const [notes, setNotes] = React.useState<DraftNote[]>([]);
  const [noteText, setNoteText] = React.useState('');
  const [pin, setPin] = React.useState(true);

  const board = versions[versionIndex] ?? null;
  const running = run !== null && (run.status === 'queued' || run.status === 'running');
  const busy = running || live.running;

  // The run advances on a timeout chain. Each tick is a pure function of the
  // stored run, which is the property that lets the real one resume anywhere.
  React.useEffect(() => {
    if (!run || !running || awaitingOk) return;
    const timer = setTimeout(() => {
      const shouldFail = failArmed && run.step === 'render' && run.progress >= 50;
      const next = shouldFail ? failRun(run) : advanceRun(run);
      if (shouldFail) setFailArmed(false);
      if (run.step === 'script' && next.step === 'storyboard') setAwaitingOk(true);
      setRun(next);
      if (next.status === 'succeeded' && pending) {
        setVersions(v => [...v, pending]);
        setVersionIndex(versions.length);
        setPending(null);
        setTime(0);
      }
    }, TICK_MS);
    return () => clearTimeout(timer);
  }, [run, running, awaitingOk, failArmed, pending, versions.length]);

  const duration = board ? totalSeconds(board) : 0;

  React.useEffect(() => {
    if (!playing || !board) return;
    const timer = setInterval(() => {
      setTime(t => {
        const next = Math.round((t + 0.2) * 10) / 10;
        if (next >= duration) {
          setPlaying(false);
          return duration;
        }
        return next;
      });
    }, 200);
    return () => clearInterval(timer);
  }, [playing, board, duration]);

  async function generate() {
    setVersions([]);
    setNotes([]);
    setPlaying(false);
    setRun(null);
    setAwaitingOk(false);
    const result = await live.run({ brief: brief.trim(), length, tone });
    // Any reason there is no live script (no key, limit reached, offline)
    // ends the same way: a hand-written storyboard, labelled as one.
    const written = result && 'board' in result && result.board ? result : null;
    const stored = IDEAS[SAMPLE_BRIEFS.indexOf(brief)] ?? IDEAS[0];
    setScript(written ? { live: true, words: written.words, budget: written.budget } : { live: false });
    setPending(written ? written.board : writeStoryboard(stored.id, length, tone));
    setFailArmed(failRender);
    setRun(NEW_RUN);
  }

  function addNote() {
    const text = noteText.trim().slice(0, MAX_NOTE);
    if (!text) return;
    setNotes(n => [...n, { id: `n${Date.now()}`, text, at: pin ? Math.floor(time) : null, checked: true }]);
    setNoteText('');
  }

  function revise() {
    if (!board) return;
    const next = reviseStoryboard(board, notes.filter(n => n.checked));
    if (next === board) return;
    setPlaying(false);
    setPending(next);
    setNotes(n => n.filter(note => !note.checked));
    // The script is already written; a revision restarts at voice.
    setRun({ step: 'voice', status: 'running', progress: 0, attempt: 1 });
  }

  const scene = board ? sceneAt(board, Math.min(time, Math.max(0, duration - 0.01))) : null;
  const offsets = board ? sceneOffsets(board) : [];
  const ticked = notes.filter(n => n.checked).length;

  // What each stage produced, read from the storyboard being made.
  const draft = pending ?? board;
  const cues = React.useMemo(() => (draft ? buildCues(draft) : []), [draft]);
  const clips = React.useMemo(() => (draft ? narrationReport(draft) : []), [draft]);
  const playCues = React.useMemo(() => (board ? buildCues(board) : []), [board]);
  const caption = cueAt(playCues, time);
  const stepIndex = run ? RUN_STEPS.indexOf(run.step) : 0;
  const stagesDone = live.running || !run ? 0 : run.status === 'succeeded' ? RUN_STEPS.length : stepIndex;
  const box = 'max-h-44 space-y-1.5 overflow-y-auto pr-1';

  const stages: Stage[] = [
    {
      id: 'script',
      title: 'Script',
      hint: `A model turns the brief into narration, scene by scene, inside a word budget: ${wordBudget(length)} words for ${length} seconds. Then it stops for your OK.`,
      result: draft && (
        <>
          <span className="flex flex-wrap items-center gap-2">
            {script?.live && <Tag tone="live">Script written live · {live.model}</Tag>}
            {script && !script.live && <Tag>Stored storyboard</Tag>}
            {script?.live && script.words !== undefined && (
              <Tag tone={script.words <= (script.budget ?? 0) ? 'good' : 'attention'}>
                {script.words} of {script.budget} words
              </Tag>
            )}
          </span>
          <ol className={`mt-2 list-decimal pl-5 ${box}`}>
            {draft.scenes.map(s => <li key={s.id}>{s.vo}</li>)}
          </ol>
          {awaitingOk && (
            <span className="mt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setAwaitingOk(false)}
                className="rounded-lg bg-gray-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-gray-700 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-gray-300"
              >
                Approve the script
              </button>
              <span className="text-gray-500 dark:text-gray-400">Nothing is voiced until the words are right. Voice costs money; a script does not.</span>
            </span>
          )}
        </>
      ),
    },
    {
      id: 'storyboard',
      title: 'Storyboard',
      hint: 'Each piece of narration gets a scene layout: a title card, a screenshot with a focus ring, numbered steps, a phone frame, an end card.',
      result: draft && (
        <ol className={box}>
          {draft.scenes.map((s, i) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2">
              <span className="w-4 tabular-nums text-gray-400">{i + 1}</span>
              <Tag among={Object.values(SCENE_KIND_LABEL)}>{SCENE_KIND_LABEL[s.kind]}</Tag>
              <span className="min-w-0 flex-1 truncate">{s.headline}</span>
            </li>
          ))}
        </ol>
      ),
    },
    {
      id: 'voice',
      title: 'Narration',
      hint: 'Text to speech makes one clip per scene, two at a time. Each clip is measured, and one whose voice drifts from the rest is made again.',
      result: draft && (
        <>
          <ol className={box}>
            {clips.map((c, i) => (
              <li key={c.sceneId} className="flex flex-wrap items-center gap-2">
                <span className="w-4 tabular-nums text-gray-400">{i + 1}</span>
                <Tag tone={c.reused ? 'neutral' : c.takes > 1 ? 'attention' : 'good'} among={['Reused', 'Made again', 'Clean']}>
                  {c.reused ? 'Reused' : c.takes > 1 ? 'Made again' : 'Clean'}
                </Tag>
                <span className="tabular-nums">{c.seconds}s</span>
                {c.takes > 1 && <span className="text-gray-500 dark:text-gray-400">failed the voice check once, take {c.takes} kept</span>}
              </li>
            ))}
          </ol>
          <span className="mt-2 block text-gray-500 dark:text-gray-400">Simulated: no audio is made in this demo. Scene length comes from the narration, not a fixed duration.</span>
        </>
      ),
    },
    {
      id: 'captions',
      title: 'Captions',
      hint: 'Nothing is transcribed. The words are already known, so the pauses in each clip are found and matched to the sentence breaks, which gives every sentence its start and end.',
      result: draft && (
        <ol className={`font-mono text-xs ${box}`}>
          {cues.map(c => (
            <li key={`${c.start}-${c.text}`} className="flex gap-3">
              <span className="shrink-0 tabular-nums text-gray-400">{formatCueTime(c.start)} → {formatCueTime(c.end)}</span>
              <span className="min-w-0">{c.text}</span>
            </li>
          ))}
        </ol>
      ),
    },
    {
      id: 'render',
      title: 'Render',
      hint: 'Every scene is drawn frame by frame in an isolated machine, joined with the clips and the caption file, and stored. A stopped render resumes without redoing the voice.',
      result: board && <>Version {board.version} is ready: {board.scenes.length} scenes, {formatTimestamp(duration)}, {playCues.length} caption cues. Play it below.</>,
    },
  ];

  const field = 'rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100';
  const label = 'block text-xs text-gray-400 dark:text-gray-500';

  return (
    <div>
      <DemoIntro {...STUDIO_INTRO} />

      <div className="grid lg:grid-cols-[20rem_minmax(0,1fr)]">
        {/* Brief */}
        <div className="border-b border-gray-200 px-5 py-4 lg:border-b-0 lg:border-r dark:border-gray-700">
          <h3 className="text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">New video</h3>

          <label className="mt-3 block">
            <span className={label}>Brief</span>
            <textarea
              value={brief}
              maxLength={LIMITS.brief}
              rows={4}
              onChange={e => setBrief(e.target.value)}
              disabled={busy}
              className={`mt-1 w-full ${field}`}
            />
          </label>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Sample briefs">
            {SAMPLE_BRIEFS.map((sample, i) => (
              <button
                key={sample}
                type="button"
                onClick={() => setBrief(sample)}
                disabled={busy}
                aria-pressed={sample === brief}
                className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                  sample === brief
                    ? 'border-gray-900 text-gray-900 dark:border-gray-100 dark:text-gray-100'
                    : 'border-gray-200 text-gray-600 hover:border-gray-400 dark:border-gray-700 dark:text-gray-300'
                }`}
              >
                Sample {i + 1}
              </button>
            ))}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3">
            <label>
              <span className={label}>Tone</span>
              <select value={tone} onChange={e => setTone(e.target.value as Tone)} disabled={busy} className={`mt-1 w-full ${field}`}>
                {TONES.map(t => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              <span className={label}>Length</span>
              <select
                value={length}
                onChange={e => setLength(Number(e.target.value) as Length)}
                disabled={busy}
                className={`mt-1 w-full ${field}`}
              >
                {LENGTHS.map(l => (
                  <option key={l} value={l}>
                    {l} seconds
                  </option>
                ))}
              </select>
            </label>
          </div>

          <p className="mt-3 text-sm tabular-nums text-gray-500 dark:text-gray-400">
            Budget: {sceneCount(length)} scenes, up to {wordBudget(length)} narrated words.
          </p>

          <label className="mt-3 flex items-start gap-2 text-sm text-gray-600 dark:text-gray-300">
            <input
              type="checkbox"
              checked={failRender}
              onChange={e => setFailRender(e.target.checked)}
              disabled={busy}
              className="mt-0.5"
            />
            Make the render step fail once, to see a retry
          </label>

          <button
            type="button"
            onClick={generate}
            disabled={busy}
            className="mt-4 w-full rounded-lg bg-gray-900 px-3 py-2 text-sm text-white transition-colors hover:bg-gray-700 disabled:opacity-40 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-gray-300"
          >
            {live.running ? 'Writing the script…' : versions.length > 0 ? 'Generate again' : 'Generate'}
          </button>
          {live.quota && (
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
              {live.quota.remaining} of {live.quota.limit} live runs left today
            </p>
          )}
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200">
              Show the prompt
            </summary>
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-gray-50 p-3 font-mono text-xs leading-relaxed text-gray-700 dark:bg-gray-800 dark:text-gray-300">
              {studioPrompt(length, tone)}
            </pre>
          </details>
        </div>

        <div className="min-w-0 px-5 py-4">
          {/* The pipeline */}
          <h3 className="text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">Pipeline</h3>
          {script && !script.live && (
            <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
              {live.error ?? 'No model was called for this one.'} Showing a hand-written storyboard instead.
            </p>
          )}
          <div className="mt-3">
            <PipelineStages
              stages={stages}
              done={stagesDone}
              working={live.running || (running && !awaitingOk)}
              failedAt={run?.status === 'failed' ? stepIndex : undefined}
              progress={live.running ? 'writing…' : run ? `${run.progress}%` : undefined}
              label="Video pipeline"
            />
          </div>

          {run?.status === 'failed' && (
            <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2.5 text-sm text-orange-800 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-200">
              <span className="mr-auto">
                {RUN_STEP_LABEL[run.step]} stopped. The script, narration and captions are kept, so a retry starts here.
              </span>
              <button
                type="button"
                onClick={() => setRun(retryRun(run))}
                className="inline-flex items-center gap-1 rounded-md bg-orange-700 px-2.5 py-1 text-white dark:bg-orange-500 dark:text-gray-950"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Retry from {RUN_STEP_LABEL[run.step]}
              </button>
            </div>
          )}

          {!board && !run && (
            <p className="mt-6 text-sm text-gray-500 dark:text-gray-400">
              Nothing generated yet. Write a brief and press Generate to send it through these five stages.
            </p>
          )}

          {board && scene && (
            <>
              {/* Player */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">
                  Storyboard · up to {board.length}s · {board.tone}
                </h3>
                <div className="flex gap-1" role="group" aria-label="Version">
                  {versions.map((v, i) => (
                    <button
                      key={v.version}
                      type="button"
                      onClick={() => {
                        setVersionIndex(i);
                        setTime(0);
                        setPlaying(false);
                      }}
                      aria-pressed={i === versionIndex}
                      className={`rounded-md border px-2 py-0.5 text-xs ${
                        i === versionIndex
                          ? 'border-gray-900 bg-gray-900 text-white dark:border-gray-100 dark:bg-gray-100 dark:text-gray-900'
                          : 'border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300'
                      }`}
                    >
                      v{v.version}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-2 max-w-2xl overflow-hidden rounded-xl border border-gray-200 dark:border-gray-700">
                <div className="relative aspect-video bg-gray-50 dark:bg-gray-800/60">
                  <SceneCard scene={scene} />
                  <Tag className="absolute left-3 top-3">
                    {SCENE_KIND_LABEL[scene.kind]}
                    {scene.take > 1 && ` · take ${scene.take}`}
                  </Tag>
                </div>
                <p className="min-h-[3.5rem] border-t border-gray-200 px-4 py-2.5 text-sm leading-relaxed text-gray-700 dark:border-gray-700 dark:text-gray-200">
                  <span className="sr-only">Caption: </span>
                  {caption?.text ?? scene.vo}
                </p>
                <div className="flex items-center gap-3 border-t border-gray-200 px-3 py-2 dark:border-gray-700">
                  <button
                    type="button"
                    onClick={() => {
                      if (time >= duration) setTime(0);
                      setPlaying(p => !p);
                    }}
                    aria-label={playing ? 'Pause' : 'Play'}
                    className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900"
                  >
                    {playing ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={duration}
                    step={0.1}
                    value={time}
                    onChange={e => setTime(Number(e.target.value))}
                    aria-label="Position in the video"
                    className="min-w-0 flex-1 accent-gray-900 dark:accent-gray-100"
                  />
                  <span className="shrink-0 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                    {formatTimestamp(time)} / {formatTimestamp(duration)}
                  </span>
                </div>
              </div>

              <ol className="mt-3 flex flex-wrap gap-1.5">
                {board.scenes.map((s, i) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => setTime(offsets[i])}
                      aria-current={s.id === scene.id ? 'true' : undefined}
                      className={`rounded-md border px-2 py-1 text-left text-xs ${
                        s.id === scene.id
                          ? 'border-gray-900 text-gray-900 dark:border-gray-100 dark:text-gray-100'
                          : 'border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400'
                      }`}
                    >
                      <span className="tabular-nums">{formatTimestamp(offsets[i])}</span> {SCENE_KIND_LABEL[s.kind]}
                      <span className="text-gray-400"> · {sceneSeconds(s)}s</span>
                      {board.changed.includes(s.id) && (
                        <Tag tone="good" className="ml-1.5">Re-voiced</Tag>
                      )}
                    </button>
                  </li>
                ))}
              </ol>

              {board.version > 1 && (
                <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                  v{board.version} re-voiced {board.changed.length} of {board.scenes.length} scenes. The rest were reused.
                </p>
              )}

              {/* Notes */}
              <div className="mt-5 border-t border-gray-200 pt-4 dark:border-gray-700">
                <h3 className="text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">Notes</h3>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    value={noteText}
                    onChange={e => setNoteText(e.target.value.slice(0, MAX_NOTE))}
                    onKeyDown={e => e.key === 'Enter' && addNote()}
                    placeholder="What should change?"
                    aria-label="Note"
                    className={`min-w-0 flex-1 basis-56 ${field}`}
                  />
                  <label className="flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300">
                    <input type="checkbox" checked={pin} onChange={e => setPin(e.target.checked)} />
                    At {formatTimestamp(time)}
                  </label>
                  <button
                    type="button"
                    onClick={addNote}
                    disabled={!noteText.trim()}
                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-700 disabled:opacity-40 dark:border-gray-700 dark:text-gray-200"
                  >
                    Add note
                  </button>
                </div>

                {notes.length > 0 && (
                  <ul className="mt-3 space-y-1.5">
                    {notes.map(n => (
                      <li key={n.id}>
                        <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-200">
                          <input
                            type="checkbox"
                            checked={n.checked}
                            onChange={e =>
                              setNotes(all => all.map(x => (x.id === n.id ? { ...x, checked: e.target.checked } : x)))
                            }
                            className="mt-0.5"
                          />
                          <span>
                            <Tag className="mr-1.5 tabular-nums">
                              {n.at === null ? 'Whole video' : formatTimestamp(n.at)}
                            </Tag>
                            {n.text}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}

                <button
                  type="button"
                  onClick={revise}
                  disabled={ticked === 0 || busy}
                  className="mt-3 rounded-lg bg-gray-900 px-3 py-1.5 text-sm text-white disabled:opacity-40 dark:bg-gray-100 dark:text-gray-900"
                >
                  Make a revised version{ticked > 0 ? ` (${ticked} note${ticked === 1 ? '' : 's'})` : ''}
                </button>
                <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                  A note at a timestamp re-voices one scene. A note on the whole video re-voices all of them.
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
