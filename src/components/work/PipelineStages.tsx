'use client';

import * as React from 'react';
import { AlertTriangle, Check, Loader2 } from 'lucide-react';

/**
 * A pipeline drawn as numbered stages that fill in as the work moves through
 * them. Shared by the demos that walk one input through several systems.
 *
 * `done` is how many stages have finished. The next one is shown as working
 * while `working` is true, and everything after it waits. Before any run the
 * stages read as an explanation: each shows its hint.
 */
export interface Stage {
  id: string;
  title: string;
  /** What this stage does, in a sentence. Always shown. */
  hint: string;
  /** What it actually produced. Shown once the stage has finished. */
  result?: React.ReactNode;
}

export interface PipelineStagesProps {
  stages: Stage[];
  done: number;
  working: boolean;
  label: string;
  /** Index of a stage that stopped with an error, if one did. */
  failedAt?: number;
  /** How far the working stage has got, in words ("40%"). */
  progress?: string;
}

export default function PipelineStages({ stages, done, working, label, failedAt, progress }: PipelineStagesProps) {
  return (
    <ol aria-label={label} aria-live="polite">
      {stages.map((stage, i) => {
        const state = i === failedAt ? 'failed' : i < done ? 'done' : i === done && working ? 'working' : 'waiting';
        const last = i === stages.length - 1;
        return (
          <li key={stage.id} data-state={state} className="relative flex gap-3 pb-5 last:pb-0">
            {!last && (
              <span
                aria-hidden="true"
                className={`absolute left-[11px] top-6 h-[calc(100%-1.25rem)] w-px ${i < done ? 'bg-gray-900 dark:bg-gray-100' : 'bg-gray-200 dark:bg-gray-700'}`}
              />
            )}
            <span
              aria-hidden="true"
              className={`relative z-[1] mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] tabular-nums ${
                state === 'done'
                  ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900'
                  : state === 'failed'
                    ? 'bg-orange-600 text-white'
                  : state === 'working'
                    ? 'border border-gray-900 bg-white text-gray-900 dark:border-gray-100 dark:bg-gray-900 dark:text-gray-100'
                    : 'border border-gray-200 bg-white text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400'
              }`}
            >
              {state === 'done' ? <Check className="size-3.5" /> : state === 'working' ? <Loader2 className="size-3.5 animate-spin" /> : state === 'failed' ? <AlertTriangle className="size-3.5" /> : i + 1}
            </span>
            <div className={`min-w-0 flex-1 ${state === 'waiting' && done > 0 ? 'opacity-60' : ''}`}>
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                {stage.title}
                {state === 'working' && <span className="ml-2 font-normal text-gray-500 dark:text-gray-400">{progress ?? 'working…'}</span>}
                {state === 'failed' && <span className="ml-2 font-normal text-orange-700 dark:text-orange-300">stopped</span>}
              </p>
              <p className="mt-0.5 text-sm leading-relaxed text-gray-500 dark:text-gray-400">{stage.hint}</p>
              {state === 'done' && stage.result && (
                <div className="mt-2 rounded-lg border border-gray-200 px-3 py-2 text-sm leading-relaxed text-gray-700 dark:border-gray-700 dark:text-gray-200">
                  {stage.result}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
