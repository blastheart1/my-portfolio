'use client';

import * as React from 'react';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';

import {
  DEMO_DATES,
  INITIAL_STATE,
  PCT_ERROR_TEXT,
  approveProgress,
  billedToDate,
  completedToDate,
  formatMoney,
  formatPct,
  previewAdded,
  recordProgress,
  thisPeriod,
  totals,
  validatePct,
  type BillingLine,
  type BillingState,
} from '@/lib/demo/hub/billing';
import { BILLING_PROMPT, LIMITS, SAMPLE_REPORTS } from '@/lib/demo/hub/live-samples';
import type { BillingLive, BillingReading } from '@/lib/demo/hub/live';
import DemoIntro, { type DemoIntroProps } from './DemoIntro';
import { LivePanel, useLiveRun } from './LiveRun';
import Tag from './Tag';

/**
 * Progress Billing demo.
 *
 * A vendor table where progress is recorded per line, held as "entered" until
 * someone approves it, and only then becomes billable. The two money columns
 * moving at different moments is the whole idea, so they sit side by side.
 */

export const BILLING_INTRO: DemoIntroProps = {
  disclaimers: [
    'This is a portfolio demonstration of a vendor billing tool built for a construction business.',
    'Vendors, line items and amounts are invented. No client or vendor data is shown or loaded.',
    'Reading a note sends the text you typed to OpenAI. Runs are limited per visitor and per day. Nothing is saved or billed.',
    'The model only reads percentages out of the note. Floors, rounding and approval are fixed rules in your browser.',
  ],
  steps: [
    'Send a progress note and let it fill the table.',
    'Check the draft, then save. See what moved and what did not.',
    'Approve it to make it billable.',
  ],
};

type Notice = { tone: 'ok' | 'error'; text: string } | null;

export default function BillingDemo() {
  const [state, setState] = React.useState<BillingState>(INITIAL_STATE);
  const [recording, setRecording] = React.useState(false);
  const [typed, setTyped] = React.useState<Record<string, string>>({});
  const [asOf, setAsOf] = React.useState(1);
  const [notice, setNotice] = React.useState<Notice>(null);

  const checks = React.useMemo(() => {
    const out: Record<string, ReturnType<typeof validatePct>> = {};
    for (const line of state.lines) {
      const raw = typed[line.id];
      if (raw !== undefined && raw !== '') out[line.id] = validatePct(raw, line);
    }
    return out;
  }, [typed, state.lines]);

  const drafts = React.useMemo(() => {
    const out: Record<string, number> = {};
    for (const [id, check] of Object.entries(checks)) if (check.ok) out[id] = check.pct;
    return out;
  }, [checks]);

  const hasError = Object.values(checks).some(c => !c.ok);
  const preview = previewAdded(state, drafts);
  const sum = totals(state.lines);

  function start() {
    setRecording(true);
    setTyped({});
    setNotice(null);
    // A date with unapproved entries is the only one that may be recorded on.
    setAsOf(state.openDate ?? Math.max(asOf, state.lastApprovedDate));
  }

  // The live run: a progress note in plain words becomes draft percentages.
  // It only fills the inputs. Saving and approving stay with the visitor.
  const live = useLiveRun<BillingLive>('billing');
  const [report, setReport] = React.useState(SAMPLE_REPORTS[0]);
  const [readings, setReadings] = React.useState<BillingReading[] | null>(null);
  const [sentWords, setSentWords] = React.useState(0);
  const phaseOf = (lineId: string) => state.lines.find(l => l.id === lineId)?.phase ?? lineId;
  const refused = Object.values(checks).filter(c => !c.ok).length;

  async function readNote() {
    const result = await live.run({ report: report.trim() });
    if (!result) return;
    setReadings(result.lines);
    setSentWords(report.trim().split(/\s+/).length);
    setRecording(true);
    setNotice(null);
    setAsOf(state.openDate ?? Math.max(asOf, state.lastApprovedDate));
    setTyped(Object.fromEntries(result.lines.map(r => [r.lineId, String(r.pct)])));
  }

  function cancel() {
    setRecording(false);
    setTyped({});
  }

  function step(line: BillingLine, by: number) {
    const current = drafts[line.id] ?? line.enteredPct ?? line.approvedPct;
    const next = Math.min(100, Math.max(line.approvedPct, Math.round((current + by) * 100) / 100));
    setTyped(t => ({ ...t, [line.id]: String(next) }));
  }

  function onType(line: BillingLine, raw: string) {
    // Refuse the keystroke outright, as the real input does.
    if (raw !== '' && !/^\d{0,3}(\.\d{0,2})?$/.test(raw)) return;
    setTyped(t => ({ ...t, [line.id]: raw }));
  }

  function onBlur(line: BillingLine) {
    const check = checks[line.id];
    // Below the floor snaps up to it; the floor is not negotiable here.
    if (check && !check.ok && check.error === 'below-approved') {
      setTyped(t => ({ ...t, [line.id]: String(line.approvedPct) }));
    }
  }

  function save() {
    const result = recordProgress(state, drafts, asOf);
    if (!result.ok) {
      setNotice({ tone: 'error', text: result.message });
      return;
    }
    setState(result.state);
    setRecording(false);
    setTyped({});
    setNotice({
      tone: 'ok',
      text: `Saved as entered, dated ${DEMO_DATES[asOf]}. Completed to date moved. Vendor billed to date did not, because nothing is approved yet.`,
    });
  }

  function approve() {
    const date = state.openDate;
    if (date === null) return;
    const next = approveProgress(state);
    setState(next);
    setNotice({
      tone: 'ok',
      text: `Approved through ${DEMO_DATES[date]}. ${formatMoney(totals(next.lines).period)} became billable this period, and those percentages are now the floor.`,
    });
  }

  function reset() {
    setState(INITIAL_STATE);
    setRecording(false);
    setTyped({});
    setAsOf(1);
    setNotice(null);
  }

  const th = 'px-3 py-2 text-left text-xs font-normal text-gray-400 dark:text-gray-500';
  const td = 'px-3 py-3 align-top text-sm';
  const num = `${td} text-right tabular-nums whitespace-nowrap`;

  return (
    <div>
      <DemoIntro {...BILLING_INTRO} />

      <LivePanel
        title="Try it · a progress note in plain words"
        prompt={BILLING_PROMPT}
        state={live}
        actionLabel="Read it into the table"
        runningLabel="Reading…"
        onRun={readNote}
        disabled={report.trim().length < 10}
        steps={[
          {
            label: 'You send',
            hint: 'A progress note, the way a project manager would write it after a site walk.',
            detail: readings && <>{sentWords} words of plain text.</>,
          },
          {
            label: 'Model reads',
            hint: 'A model pulls out a percentage for each contract line the note gives a figure for.',
            detail: readings && <>{readings.length === 0 ? 'No figures found.' : `${readings.length} figure${readings.length === 1 ? '' : 's'} found.`}</>,
          },
          {
            label: 'Answer is checked',
            hint: 'Unknown lines, figures outside 0 to 100 and duplicates are dropped before the table sees them.',
            detail: readings && (
              <>{readings.length === 0 ? 'Nothing to pass on.' : readings.map(r => `${phaseOf(r.lineId)} ${formatPct(r.pct)}`).join(', ')}</>
            ),
          },
          {
            label: 'Table rules',
            hint: 'The table applies the approved floor and waits for you. Nothing is saved or billed by the model.',
            detail: readings && (
              <span className="font-medium text-gray-900 dark:text-gray-100">
                {recording
                  ? `${Object.keys(drafts).length} drafted${refused > 0 ? `, ${refused} refused: under the approved floor` : ''}. Not saved yet.`
                  : 'Draft closed.'}
              </span>
            ),
          },
        ]}
        output={
          readings && readings.length > 0 && (
            <div className="text-sm">
              <ul className="space-y-1">
                {readings.map(r => (
                  <li key={r.lineId} className="flex flex-wrap items-center gap-2 text-gray-600 dark:text-gray-300">
                    <Tag>{phaseOf(r.lineId)} · {formatPct(r.pct)}</Tag>
                    {r.quote && <span>from “{r.quote}”</span>}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-gray-500 dark:text-gray-400">
                The figures are in the table below as a draft. Check them, then press Save.
              </p>
            </div>
          )
        }
      >
        <label className="block text-sm text-gray-600 dark:text-gray-300">
          Progress note
          <textarea
            value={report}
            maxLength={LIMITS.report}
            rows={3}
            onChange={e => setReport(e.target.value)}
            className="mt-1 w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
          />
        </label>
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Sample notes">
          {SAMPLE_REPORTS.map((sample, i) => (
            <button
              key={sample}
              type="button"
              onClick={() => setReport(sample)}
              aria-pressed={sample === report}
              className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                sample === report
                  ? 'border-gray-900 text-gray-900 dark:border-gray-100 dark:text-gray-100'
                  : 'border-gray-200 text-gray-600 hover:border-gray-400 dark:border-gray-700 dark:text-gray-300'
              }`}
            >
              {i === 0 ? 'Sample: a normal week' : 'Sample: tries to go backwards'}
            </button>
          ))}
        </div>
      </LivePanel>

      <div className="flex flex-wrap items-center gap-3 border-b border-gray-200 px-5 py-3 dark:border-gray-700">
        <p className="mr-auto text-sm font-medium text-gray-900 dark:text-gray-100">
          Sample pool build · vendor lines
          <Tag className="ml-2">Demo data</Tag>
        </p>

        {recording && (
          <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
            Progress as of
            <select
              value={asOf}
              onChange={e => setAsOf(Number(e.target.value))}
              className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
            >
              {DEMO_DATES.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
          </label>
        )}

        {!recording && state.openDate !== null && (
          <button
            type="button"
            onClick={approve}
            className="rounded-lg bg-gray-900 px-3 py-1.5 text-sm text-white transition-colors hover:bg-gray-700 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-gray-300"
          >
            Approve progress through {DEMO_DATES[state.openDate]}
          </button>
        )}

        <button
          type="button"
          onClick={recording ? cancel : start}
          className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-700 transition-colors hover:border-gray-400 dark:border-gray-700 dark:text-gray-200 dark:hover:border-gray-500"
        >
          {recording ? 'Cancel' : 'Record progress'}
        </button>

        <button
          type="button"
          onClick={reset}
          aria-label="Reset the demo"
          className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          Reset
        </button>
      </div>

      <div role="status" aria-live="polite">
        {notice && (
          <p
            className={`border-b px-5 py-3 text-sm leading-relaxed ${
              notice.tone === 'error'
                ? 'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-200'
                : 'border-gray-200 bg-gray-50 text-gray-700 dark:border-gray-700 dark:bg-gray-800/50 dark:text-gray-200'
            }`}
          >
            {notice.text}
          </p>
        )}
      </div>

      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Vendor lines, scrolls horizontally on small screens">
        <table className="w-full min-w-[46rem] border-collapse">
          <thead>
            <tr className="border-b border-gray-200 dark:border-gray-700">
              <th scope="col" className={`${th} pl-5`}>Line</th>
              <th scope="col" className={th}>Vendor</th>
              <th scope="col" className={`${th} text-right`}>Agreed cost</th>
              <th scope="col" className={`${th} text-right`}>% Progress</th>
              <th scope="col" className={`${th} text-right`}>Completed to date</th>
              <th scope="col" className={`${th} text-right`}>Vendor billed to date</th>
              <th scope="col" className={`${th} pr-5 text-right`}>This period</th>
            </tr>
          </thead>
          <tbody>
            {state.lines.map(line => {
              const check = checks[line.id];
              const shown = line.enteredPct ?? line.approvedPct;
              const atFloor = (drafts[line.id] ?? shown) <= line.approvedPct;
              const errorId = `${line.id}-error`;
              return (
                <tr key={line.id} className="border-b border-gray-100 dark:border-gray-800">
                  <th scope="row" className={`${td} pl-5 text-left font-normal`}>
                    <span className="block font-medium text-gray-900 dark:text-gray-100">{line.item}</span>
                    <span className="text-xs text-gray-400 dark:text-gray-500">{line.phase}</span>
                  </th>
                  <td className={`${td} text-gray-600 dark:text-gray-300`}>{line.vendor}</td>
                  <td className={`${num} text-gray-600 dark:text-gray-300`}>{formatMoney(line.payableCents)}</td>
                  <td className={num}>
                    {recording ? (
                      <span className="inline-flex flex-col items-end">
                        <span className="inline-flex items-center gap-1">
                          <input
                            inputMode="decimal"
                            value={typed[line.id] ?? ''}
                            placeholder={String(shown)}
                            onChange={e => onType(line, e.target.value)}
                            onBlur={() => onBlur(line)}
                            aria-label={`Percent complete for ${line.item}`}
                            aria-invalid={check && !check.ok ? true : undefined}
                            aria-describedby={check && !check.ok ? errorId : undefined}
                            className="w-16 rounded-md border border-gray-200 bg-white px-2 py-1 text-right text-sm tabular-nums text-gray-900 placeholder:text-gray-400 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                          />
                          <span className="text-gray-400">%</span>
                          <span className="flex flex-col">
                            <button
                              type="button"
                              onClick={() => step(line, 1)}
                              disabled={(drafts[line.id] ?? shown) >= 100}
                              aria-label={`Raise ${line.item} by 1%`}
                              className="flex h-4 w-6 items-center justify-center text-gray-500 disabled:opacity-30 dark:text-gray-400"
                            >
                              <ChevronUp className="size-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => step(line, -1)}
                              disabled={atFloor}
                              aria-label={`Lower ${line.item} by 1%`}
                              className="flex h-4 w-6 items-center justify-center text-gray-500 disabled:opacity-30 dark:text-gray-400"
                            >
                              <ChevronDown className="size-3.5" aria-hidden="true" />
                            </button>
                          </span>
                        </span>
                        <span className="mt-1 text-[11px] text-gray-400 dark:text-gray-500">
                          Approved floor {formatPct(line.approvedPct)}
                        </span>
                        {check && !check.ok && (
                          <span id={errorId} className="mt-1 max-w-[14rem] whitespace-normal text-right text-[11px] text-orange-700 dark:text-orange-300">
                            {PCT_ERROR_TEXT[check.error]}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-gray-900 dark:text-gray-100">
                        {line.enteredPct !== null && (
                          <Tag tone="attention">Awaiting approval</Tag>
                        )}
                        {formatPct(shown)}
                      </span>
                    )}
                  </td>
                  <td className={`${num} text-gray-900 dark:text-gray-100`}>{formatMoney(completedToDate(line))}</td>
                  <td className={`${num} text-gray-900 dark:text-gray-100`}>{formatMoney(billedToDate(line))}</td>
                  <td className={`${num} pr-5 text-gray-600 dark:text-gray-300`}>{formatMoney(thisPeriod(line))}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="text-gray-900 dark:text-gray-100">
              <th scope="row" colSpan={2} className={`${td} pl-5 text-left font-medium`}>Total</th>
              <td className={`${num} font-medium`}>{formatMoney(sum.payable)}</td>
              <td className={num} />
              <td className={`${num} font-medium`}>{formatMoney(sum.completed)}</td>
              <td className={`${num} font-medium`}>{formatMoney(sum.billed)}</td>
              <td className={`${num} pr-5 font-medium`}>{formatMoney(sum.period)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {recording && (
        <div className="flex flex-wrap items-center gap-3 border-t border-gray-200 bg-gray-50 px-5 py-3 dark:border-gray-700 dark:bg-gray-800/50">
          <p className="mr-auto text-sm tabular-nums text-gray-700 dark:text-gray-200">
            {preview.rows} row{preview.rows === 1 ? '' : 's'} · {formatMoney(preview.cents)} added to completed to date
          </p>
          <button
            type="button"
            onClick={save}
            disabled={hasError || preview.rows === 0}
            className="rounded-lg bg-emerald-700 px-4 py-1.5 text-sm text-white transition-colors hover:bg-emerald-800 disabled:opacity-40"
          >
            Save
          </button>
        </div>
      )}

      <div className="grid gap-4 border-t border-gray-200 px-5 py-4 text-sm leading-relaxed text-gray-600 sm:grid-cols-3 dark:border-gray-700 dark:text-gray-300">
        <p>
          <span className="block font-medium text-gray-900 dark:text-gray-100">Entered is not billable</span>
          A saved percentage moves completed to date straight away. Billed to date waits for approval.
        </p>
        <p>
          <span className="block font-medium text-gray-900 dark:text-gray-100">Never backwards</span>
          Approved progress is a floor. The down arrow stops there, and a lower number is refused.
        </p>
        <p>
          <span className="block font-medium text-gray-900 dark:text-gray-100">One open date</span>
          While one date is unapproved, recording on another is refused, so a week is never half recorded.
        </p>
      </div>
    </div>
  );
}
