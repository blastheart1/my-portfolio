'use client';

import * as React from 'react';
import { Check, Lock, Minus, Plus, RotateCcw, XCircle } from 'lucide-react';

import {
  GATES,
  MAX_DELAY,
  PHASES,
  PRESETS,
  clampDelay,
  dayLabel,
  isWorkingDay,
  planSchedule,
  shortDate,
  type GateId,
  type PhaseId,
  type PhaseStatus,
  type PlannedPhase,
  type Scenario,
} from '@/lib/demo/hub/timeline';
import { useIsNarrow } from '@/hooks/useIsNarrow';
import { LIMITS, SAMPLE_UPDATES, TIMELINE_PROMPT } from '@/lib/demo/hub/live-samples';
import type { TimelineEvent, TimelineLive } from '@/lib/demo/hub/live';
import DemoIntro, { type DemoIntroProps } from './DemoIntro';
import { LivePanel, useLiveRun } from './LiveRun';
import Tag, { type TagTone } from './Tag';

const STATUS_TONE: Record<PhaseStatus, TagTone> = {
  done: 'good',
  active: 'live',
  scheduled: 'neutral',
  blocked: 'attention',
  failed: 'stop',
};

const phaseLabel = (id: PhaseId) => PHASES.find(p => p.id === id)?.label ?? id;
const gateLabel = (id: GateId) => GATES.find(g => g.id === id)?.label ?? id;

/** One line saying what the model's reading was turned into. */
function describeChange(change: TimelineEvent): string {
  if (change.event === 'delay') {
    return `Delay · ${phaseLabel(change.phaseId)} · ${change.days} working day${change.days === 1 ? '' : 's'}`;
  }
  if (change.event === 'gate-open') return `Gate opened · ${gateLabel(change.gateId)}`;
  if (change.event === 'gate-cleared') return `Gate cleared · ${gateLabel(change.gateId)}`;
  return 'No schedule change';
}

/**
 * Construction Timeline demo.
 *
 * One invented pool build on a Gantt chart. The point is a single decision a
 * scheduler makes many times a week: when something slips or a gate is open,
 * what actually moves, and what cannot have a date at all.
 *
 * Status is never colour alone. Every bar carries an icon or a word, and the
 * selected phase is described in text beside the chart.
 */

export const TIMELINE_INTRO: DemoIntroProps = {
  disclaimers: [
    'This is a portfolio demonstration of a scheduling tool built for a construction business.',
    'The project, phase lengths and dates are invented. No client data is shown or loaded.',
    'Reading an update sends the text you typed to OpenAI. Runs are limited per visitor and per day. Nothing is saved.',
    'The model only reads the update. Every date on the chart is computed by fixed rules in your browser.',
  ],
  steps: [
    'Send a site update and watch the chart replan.',
    'Select a phase to see why it sits where it does.',
    'Or pick a situation and add delay by hand.',
  ],
};

const DAY_PX = 26;
/** Width of the sticky phase-name column. Narrower on a phone, where it would otherwise take half the screen. */
const LABEL_WIDE = 168;
const LABEL_NARROW = 116;

const STATUS_WORD: Record<PhaseStatus, string> = {
  done: 'Done',
  active: 'In progress',
  scheduled: 'Scheduled',
  blocked: 'Blocked',
  failed: 'Failed',
};

const BAR_CLASS: Record<PhaseStatus, string> = {
  done: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400',
  active: 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900',
  scheduled: 'border border-gray-300 bg-white text-gray-700 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200',
  blocked:
    'border border-dashed border-orange-400 bg-orange-50 text-orange-700 dark:border-orange-500/70 dark:bg-orange-950/40 dark:text-orange-300',
  failed: 'bg-orange-600 text-white dark:bg-orange-500 dark:text-gray-950',
};

function StatusIcon({ status }: { status: PhaseStatus }) {
  const cls = 'size-3 shrink-0';
  if (status === 'done') return <Check className={cls} aria-hidden="true" />;
  if (status === 'blocked') return <Lock className={cls} aria-hidden="true" />;
  if (status === 'failed') return <XCircle className={cls} aria-hidden="true" />;
  return null;
}

function explain(phase: PlannedPhase, previous: PlannedPhase | undefined, delay: number): string {
  if (phase.status === 'failed') {
    return 'This inspection did not pass. It has to be re-inspected before the work it covers can go ahead.';
  }
  if (phase.status === 'blocked' && phase.blockedBy) {
    const direct = phase.blockedBy.covers.includes(phase.id);
    return direct
      ? `${phase.blockedBy.reason} The dates shown are where it would go, not a commitment.`
      : `${phase.blockedBy.reason} This phase is not covered directly, but it follows work that is, so it waits too.`;
  }
  const lead = previous
    ? `Starts the working day after ${previous.label} ends`
    : 'First phase, so it starts on day one';
  return delay > 0
    ? `${lead}, plus ${delay} working day${delay === 1 ? '' : 's'} of delay.`
    : `${lead}.`;
}

export default function TimelineDemo() {
  const [presetId, setPresetId] = React.useState(PRESETS[0].id);
  const preset = PRESETS.find(p => p.id === presetId) ?? PRESETS[0];
  const [delays, setDelays] = React.useState<Scenario['delays']>(preset.scenario.delays);
  const [gates, setGates] = React.useState<GateId[]>(preset.scenario.openGates);
  const [selectedId, setSelectedId] = React.useState<PhaseId>('rebar');

  // The live run: a site update in plain words becomes one schedule change.
  const live = useLiveRun<TimelineLive>('timeline');
  const [update, setUpdate] = React.useState(SAMPLE_UPDATES[0]);
  const [change, setChange] = React.useState<TimelineEvent | null>(null);
  /** The text and the finish date as they were when the run was sent. */
  const [sent, setSent] = React.useState('');
  const [before, setBefore] = React.useState('');
  const LABEL_PX = useIsNarrow() ? LABEL_NARROW : LABEL_WIDE;

  const scenario: Scenario = React.useMemo(
    () => ({ ...preset.scenario, delays, openGates: gates }),
    [preset, delays, gates]
  );
  const plan = React.useMemo(() => planSchedule(scenario), [scenario]);

  const selectedIndex = plan.phases.findIndex(p => p.id === selectedId);
  const selected = plan.phases[selectedIndex];
  const selectedDelay = delays[selectedId] ?? 0;
  const edited =
    JSON.stringify(delays) !== JSON.stringify(preset.scenario.delays) ||
    JSON.stringify(gates) !== JSON.stringify(preset.scenario.openGates);

  const lastDay = plan.phases[plan.phases.length - 1].end;
  const weeks = Math.max(5, Math.ceil((lastDay + 2) / 7));
  const days = weeks * 7;

  function choosePreset(id: string) {
    const next = PRESETS.find(p => p.id === id) ?? PRESETS[0];
    setPresetId(next.id);
    setDelays(next.scenario.delays);
    setGates(next.scenario.openGates);
    setChange(null);
  }

  function reset() {
    setDelays(preset.scenario.delays);
    setGates(preset.scenario.openGates);
    setChange(null);
  }

  async function readUpdate() {
    const result = await live.run({ update: update.trim() });
    if (!result) return;
    const next = result.change;
    setSent(update.trim());
    setBefore(finishText);
    setChange(next);
    if (next.event === 'delay') {
      setDelays(current => ({ ...current, [next.phaseId]: clampDelay((current[next.phaseId] ?? 0) + next.days) }));
      setSelectedId(next.phaseId);
    } else if (next.event === 'gate-open') {
      setGates(current => (current.includes(next.gateId) ? current : [...current, next.gateId]));
    } else if (next.event === 'gate-cleared') {
      setGates(current => current.filter(g => g !== next.gateId));
    }
  }

  function nudge(by: number) {
    setDelays(current => {
      const value = Math.min(MAX_DELAY, Math.max(0, (current[selectedId] ?? 0) + by));
      const next = { ...current, [selectedId]: value };
      if (value === 0) delete next[selectedId];
      return next;
    });
  }

  const finishText =
    plan.finish === null ? 'No date' : dayLabel(plan.finish);
  const slipText =
    plan.slipWorkingDays === null
      ? 'Held by a gate'
      : plan.slipWorkingDays === 0
        ? 'On baseline'
        : `${plan.slipWorkingDays} working day${plan.slipWorkingDays === 1 ? '' : 's'} late`;

  return (
    <div>
      <DemoIntro {...TIMELINE_INTRO} />

      <LivePanel
        title="Try it · a site update in plain words"
        prompt={TIMELINE_PROMPT}
        state={live}
        actionLabel="Read it and replan"
        runningLabel="Reading…"
        onRun={readUpdate}
        disabled={update.trim().length < 5}
        steps={[
          {
            label: 'You send',
            hint: 'The update, exactly as someone on site would type it.',
            detail: change && <>“{sent}”</>,
          },
          {
            label: 'Model reads',
            hint: 'A model works out whether the update changes the schedule, and how.',
            detail: change && <>{change.why}</>,
          },
          {
            label: 'Answer is checked',
            hint: 'Only a known phase, a known gate and 1 to 5 working days get through. Anything else becomes “no change”.',
            detail: change && <span className="font-medium text-gray-900 dark:text-gray-100">{describeChange(change)}</span>,
          },
          {
            label: 'Scheduler replans',
            hint: 'Fixed rules recompute every date. The model never sets one.',
            detail: change && (
              <>
                {change.event === 'none'
                  ? 'Nothing applied. The plan is unchanged.'
                  : `Finish: ${before} → ${finishText}.`}
              </>
            ),
          },
        ]}
        output={
          change && change.event !== 'none' && (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              The chart below now shows the new plan. Press Reset beside the delay control to undo it.
            </p>
          )
        }
      >
        <label className="block text-sm text-gray-600 dark:text-gray-300">
          Update from site
          <textarea
            value={update}
            maxLength={LIMITS.update}
            rows={2}
            onChange={e => setUpdate(e.target.value)}
            className="mt-1 w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
          />
        </label>
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Sample updates">
          {SAMPLE_UPDATES.map((sample, i) => (
            <button
              key={sample}
              type="button"
              onClick={() => setUpdate(sample)}
              aria-pressed={sample === update}
              className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                sample === update
                  ? 'border-gray-900 text-gray-900 dark:border-gray-100 dark:text-gray-100'
                  : 'border-gray-200 text-gray-600 hover:border-gray-400 dark:border-gray-700 dark:text-gray-300'
              }`}
            >
              Sample {i + 1}
            </button>
          ))}
        </div>
      </LivePanel>

      <div className="border-b border-gray-200 px-5 py-4 dark:border-gray-700">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Situation">
          {PRESETS.map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => choosePreset(p.id)}
              aria-pressed={p.id === presetId}
              className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${
                p.id === presetId
                  ? 'border-gray-900 bg-gray-900 text-white dark:border-gray-100 dark:bg-gray-100 dark:text-gray-900'
                  : 'border-gray-200 text-gray-600 hover:border-gray-400 dark:border-gray-700 dark:text-gray-300 dark:hover:border-gray-500'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-gray-600 dark:text-gray-300">
          {preset.takeaway}
        </p>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_20rem]">
        {/* Chart */}
        <div className="min-w-0 border-b border-gray-200 lg:border-b-0 lg:border-r dark:border-gray-700">
          <div className="flex items-center justify-between gap-3 px-5 pt-4">
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
              Sample pool build
              <Tag className="ml-2">Demo data</Tag>
            </p>
            <p className="text-xs text-gray-400 dark:text-gray-500 lg:hidden">Scroll sideways →</p>
          </div>

          <div
            className="mt-3 overflow-x-auto pb-4"
            tabIndex={0}
            role="region"
            aria-label="Schedule chart, scrolls horizontally"
          >
            <div style={{ width: LABEL_PX + days * DAY_PX }} className="relative">
              {/* Week header */}
              <div className="flex text-[11px] text-gray-400 dark:text-gray-500" aria-hidden="true">
                <div style={{ width: LABEL_PX }} className="sticky left-0 z-20 shrink-0 bg-white dark:bg-gray-900" />
                {Array.from({ length: weeks }, (_, w) => (
                  <div
                    key={w}
                    style={{ width: 7 * DAY_PX }}
                    className="shrink-0 border-l border-gray-200 px-1.5 pb-1 dark:border-gray-700"
                  >
                    Week of {shortDate(w * 7)}
                  </div>
                ))}
              </div>

              <ul>
                {plan.phases.map(phase => {
                  const isSelected = phase.id === selectedId;
                  const span = phase.end - phase.start + 1;
                  return (
                    <li key={phase.id} className="flex h-10 items-center">
                      <div
                        style={{ width: LABEL_PX }}
                        className={`sticky left-0 z-20 flex h-full shrink-0 items-center truncate bg-white pl-5 pr-2 text-xs sm:text-sm dark:bg-gray-900 ${
                          isSelected
                            ? 'font-medium text-gray-900 dark:text-gray-100'
                            : 'text-gray-600 dark:text-gray-300'
                        }`}
                      >
                        <span className="truncate">{phase.label}</span>
                      </div>

                      <div className="relative h-full" style={{ width: days * DAY_PX }}>
                        {/* Day cells: weekends shaded, as on the real chart */}
                        <div className="absolute inset-0 flex" aria-hidden="true">
                          {Array.from({ length: days }, (_, d) => (
                            <div
                              key={d}
                              style={{ width: DAY_PX }}
                              className={`h-full shrink-0 border-t border-gray-100 dark:border-gray-800 ${
                                d % 7 === 0 ? 'border-l border-l-gray-200 dark:border-l-gray-700' : ''
                              } ${isWorkingDay(d) ? '' : 'bg-gray-50 dark:bg-gray-800/50'}`}
                            />
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedId(phase.id)}
                          aria-pressed={isSelected}
                          aria-label={`${phase.label}: ${STATUS_WORD[phase.status]}, ${dayLabel(phase.start)} to ${dayLabel(phase.end)}`}
                          style={{
                            left: phase.start * DAY_PX + 2,
                            width: Math.max(span * DAY_PX - 4, DAY_PX - 4),
                          }}
                          className={`absolute top-1.5 z-10 flex h-7 items-center gap-1 overflow-hidden rounded-lg px-1.5 text-[11px]
                                      transition-[left,width] duration-300 motion-reduce:transition-none
                                      ${BAR_CLASS[phase.status]}
                                      ${isSelected ? 'ring-2 ring-[var(--color-brand)] ring-offset-1 dark:ring-offset-gray-900' : ''}`}
                        >
                          <StatusIcon status={phase.status} />
                          {span >= 3 && <span className="truncate">{STATUS_WORD[phase.status]}</span>}
                        </button>
                        {span < 3 && (
                          <span
                            aria-hidden="true"
                            style={{ left: (phase.end + 1) * DAY_PX + 4 }}
                            className="absolute top-1.5 z-10 flex h-7 items-center whitespace-nowrap text-[11px] text-gray-400
                                       transition-[left] duration-300 motion-reduce:transition-none dark:text-gray-500"
                          >
                            {STATUS_WORD[phase.status]}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Today */}
              {scenario.today >= 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 top-5 z-10 w-0.5 bg-[var(--color-brand)]"
                  style={{ left: LABEL_PX + scenario.today * DAY_PX + DAY_PX / 2 }}
                >
                  <span className="absolute -top-0.5 left-1.5 whitespace-nowrap rounded bg-[var(--color-brand)] px-1 text-[10px] leading-4 text-white dark:text-gray-950">
                    Today
                  </span>
                </div>
              )}
            </div>
          </div>

          <ul className="flex flex-wrap gap-x-4 gap-y-2 border-t border-gray-200 px-5 py-3 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
            {(Object.keys(STATUS_WORD) as PhaseStatus[]).map(status => (
              <li key={status} className="flex items-center gap-1.5">
                <span className={`flex h-4 w-6 items-center justify-center rounded ${BAR_CLASS[status]}`}>
                  <StatusIcon status={status} />
                </span>
                {STATUS_WORD[status]}
              </li>
            ))}
            <li className="flex items-center gap-1.5">
              <span className="h-4 w-6 rounded bg-gray-50 ring-1 ring-inset ring-gray-200 dark:bg-gray-800/50 dark:ring-gray-700" />
              Weekend
            </li>
          </ul>
        </div>

        {/* Detail */}
        <aside className="px-5 py-4" aria-live="polite">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <div>
              <dt className="text-xs text-gray-400 dark:text-gray-500">Projected finish</dt>
              <dd className="mt-0.5 font-medium text-gray-900 dark:text-gray-100">{finishText}</dd>
            </div>
            <div>
              <dt className="text-xs text-gray-400 dark:text-gray-500">Against baseline</dt>
              <dd
                className={`mt-0.5 font-medium ${
                  plan.slipWorkingDays === 0
                    ? 'text-gray-900 dark:text-gray-100'
                    : 'text-orange-700 dark:text-orange-300'
                }`}
              >
                {slipText}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-gray-400 dark:text-gray-500">Current step</dt>
              <dd className="mt-0.5 font-medium text-gray-900 dark:text-gray-100">
                {plan.currentStep ? plan.currentStep.label : 'All phases done'}
              </dd>
            </div>
          </dl>

          {selected && (
            <div className="mt-5 border-t border-gray-200 pt-4 dark:border-gray-700">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-medium text-gray-900 dark:text-gray-100">{selected.label}</h3>
                <Tag tone={STATUS_TONE[selected.status]} among={Object.values(STATUS_WORD)}>{STATUS_WORD[selected.status]}</Tag>
              </div>
              <p className="mt-1 text-sm tabular-nums text-gray-500 dark:text-gray-400">
                {dayLabel(selected.start)}
                {selected.end !== selected.start && ` to ${dayLabel(selected.end)}`} ·{' '}
                {selected.days} working day{selected.days === 1 ? '' : 's'}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
                {explain(selected, plan.phases[selectedIndex - 1], selectedDelay)}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-gray-500 dark:text-gray-400">{selected.note}</p>

              <div className="mt-4 flex items-center gap-2">
                <span className="text-sm text-gray-600 dark:text-gray-300" id="delay-label">
                  Delay
                </span>
                <div className="flex items-center rounded-lg border border-gray-200 dark:border-gray-700" role="group" aria-labelledby="delay-label">
                  <button
                    type="button"
                    onClick={() => nudge(-1)}
                    disabled={selectedDelay === 0}
                    aria-label={`Remove a day of delay from ${selected.label}`}
                    className="flex size-9 items-center justify-center text-gray-600 disabled:opacity-30 dark:text-gray-300"
                  >
                    <Minus className="size-4" aria-hidden="true" />
                  </button>
                  <span className="w-16 text-center text-sm tabular-nums text-gray-900 dark:text-gray-100">
                    {selectedDelay} day{selectedDelay === 1 ? '' : 's'}
                  </span>
                  <button
                    type="button"
                    onClick={() => nudge(1)}
                    disabled={selectedDelay >= MAX_DELAY}
                    aria-label={`Add a day of delay to ${selected.label}`}
                    className="flex size-9 items-center justify-center text-gray-600 disabled:opacity-30 dark:text-gray-300"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                  </button>
                </div>
                {edited && (
                  <button
                    type="button"
                    onClick={reset}
                    className="ml-auto inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100"
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Reset
                  </button>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
