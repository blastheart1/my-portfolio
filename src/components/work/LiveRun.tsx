'use client';

import * as React from 'react';
import { Check, Loader2 } from 'lucide-react';

import { quotaId, type LiveTask } from '@/lib/demo/hub/live-samples';
import type { LiveSource } from '@/lib/demo/hub/live';
import Tag from './Tag';

/**
 * The live run shared by the four Hub demos: what goes in, the prompt it goes
 * with, a button that spends one run, and where the answer came from.
 *
 * One component so the four cannot drift: the quota line, the refusal copy and
 * the "stored example" label mean the same thing on every page.
 */

interface Quota {
  limit: number;
  remaining: number;
}

export interface LiveState<T> {
  run: (body: unknown) => Promise<T | null>;
  running: boolean;
  error: string | null;
  quota: Quota | null;
  source: LiveSource | null;
  model: string | null;
  /** Why a stored reading is shown, when the server said. */
  notice: string | null;
  /** Counts finished runs, so the flow can replay for each new answer. */
  runs: number;
}

export function useLiveRun<T extends { source: LiveSource; model: string | null }>(task: LiveTask): LiveState<T> {
  const [running, setRunning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [quota, setQuota] = React.useState<Quota | null>(null);
  const [meta, setMeta] = React.useState<{ source: LiveSource; model: string | null; notice?: string } | null>(null);
  const [runs, setRuns] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    fetch(`/api/demo/quota?demo=${quotaId(task)}`)
      .then(r => r.json())
      .then((q: Quota) => { if (!cancelled) setQuota({ limit: q.limit, remaining: q.remaining }); })
      .catch(() => { /* The indicator is optional; the server enforces the limit. */ });
    return () => { cancelled = true; };
  }, [task]);

  const run = React.useCallback(async (body: unknown): Promise<T | null> => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch(`/api/demo/hub/${task}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      const left = res.headers.get('X-Demo-Remaining');
      if (left !== null) setQuota(q => ({ limit: q?.limit ?? Number(left), remaining: Number(left) }));
      if (!res.ok || !data) {
        if (res.status === 429 && typeof data?.remaining === 'number') {
          setQuota(q => (q ? { ...q, remaining: data.remaining } : q));
        }
        setError(data?.error ?? 'The run could not complete. Try again in a moment.');
        return null;
      }
      setMeta({ source: data.source, model: data.model, notice: data.notice });
      setRuns(n => n + 1);
      return data as T;
    } catch {
      setError('The run could not complete. Check your connection and try again.');
      return null;
    } finally {
      setRunning(false);
    }
  }, [task]);

  return { run, running, error, quota, source: meta?.source ?? null, model: meta?.model ?? null, notice: meta?.notice ?? null, runs };
}

/** One stage of the flow a run goes through. */
export interface FlowStep {
  label: string;
  /** What this stage does, shown before a run. */
  hint: string;
  /** What this stage actually produced, shown once there is an answer. */
  detail?: React.ReactNode;
}

const STEP_MS = 450;

/**
 * The flow, drawn as the run moves through it.
 *
 * Before a run it reads as an explanation of what will happen. During one the
 * model stage spins. After one each stage fills in with what it produced, one
 * at a time, so the order reads as an order. The details are in the page from
 * the moment the answer arrives; only the emphasis is animated.
 */
function Flow({ steps, running, runs }: { steps: FlowStep[]; running: boolean; runs: number }) {
  const done = runs > 0 && !running;
  const [reached, setReached] = React.useState(steps.length);

  React.useEffect(() => {
    if (runs === 0) return;
    setReached(2);
  }, [runs]);

  React.useEffect(() => {
    if (!done || reached >= steps.length) return;
    const timer = setTimeout(() => setReached(n => n + 1), STEP_MS);
    return () => clearTimeout(timer);
  }, [done, reached, steps.length]);

  return (
    <ol className="mt-4 grid gap-3 md:grid-cols-4" aria-label="What happens when you run it">
      {steps.map((step, i) => {
        const state = running
          ? i === 0 ? 'done' : i === 1 ? 'active' : 'waiting'
          : done
            ? i < reached ? 'done' : i === reached ? 'active' : 'waiting'
            : 'idle';
        const filled = done && step.detail !== undefined;
        return (
          <li
            key={step.label}
            className={`rounded-lg border p-3 transition-colors ${
              state === 'active'
                ? 'border-gray-900 dark:border-gray-100'
                : 'border-gray-200 dark:border-gray-700'
            } ${state === 'waiting' ? 'opacity-50' : ''}`}
          >
            <p className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-gray-100">
              <span
                aria-hidden="true"
                className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] tabular-nums ${
                  state === 'done'
                    ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900'
                    : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'
                }`}
              >
                {state === 'done' ? <Check className="size-3" /> : state === 'active' ? <Loader2 className="size-3 animate-spin" /> : i + 1}
              </span>
              {step.label}
            </p>
            <div className="mt-1.5 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
              {filled ? step.detail : <span className="text-gray-500 dark:text-gray-400">{step.hint}</span>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export interface LivePanelProps {
  /** What this run does, in a few words. */
  title: string;
  /** The exact system prompt the server sends. */
  prompt: string;
  state: LiveState<{ source: LiveSource; model: string | null }>;
  /** The sample input controls. */
  children: React.ReactNode;
  actionLabel: string;
  runningLabel: string;
  onRun: () => void;
  disabled?: boolean;
  /** The four stages: sent, read by the model, checked, decided by rules. */
  steps: FlowStep[];
  /** Anything extra worth showing under the flow, once there is an answer. */
  output?: React.ReactNode;
}

export function LivePanel({ title, prompt, state, children, actionLabel, runningLabel, onRun, disabled, steps, output }: LivePanelProps) {
  const { running, error, quota, source, model, notice, runs } = state;
  return (
    <section className="border-b border-gray-200 px-5 py-4 dark:border-gray-700">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">{title}</h3>
        {source === 'live' && <Tag tone="live">Live · {model}</Tag>}
        {source === 'stored' && <Tag>Stored example</Tag>}
      </div>

      <div className="mt-3">{children}</div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200">
          Show the prompt
        </summary>
        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-gray-50 p-3 font-mono text-xs leading-relaxed text-gray-700 dark:bg-gray-800 dark:text-gray-300">
          {prompt}
        </pre>
      </details>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onRun}
          disabled={running || disabled}
          className="inline-flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-gray-700 disabled:opacity-50 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-gray-200"
        >
          {running && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {running ? runningLabel : actionLabel}
        </button>
        {quota && (
          <span className="text-xs text-gray-500 dark:text-gray-400">
            {quota.remaining} of {quota.limit} live runs left today
          </span>
        )}
      </div>

      {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      {source === 'stored' && !error && !running && (
        <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
          {notice ?? 'No model was called for this one.'} Step 2 shows the stored reading for this sample, and it did not use one of your runs.
        </p>
      )}
      <div aria-live="polite">
        <Flow steps={steps} running={running} runs={runs} />
        {output && !running && <div className="mt-3">{output}</div>}
      </div>
    </section>
  );
}
