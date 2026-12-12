/**
 * Progress Billing demo: the arithmetic and the rules, with no UI.
 *
 * A vendor is paid for the share of a line they have completed. Progress is
 * recorded as a percentage, sits as "entered" until Accounting approves it,
 * and only approved progress is billable. Percentages never go backwards.
 * Vendors, lines and amounts here are invented.
 *
 * Money is integer cents throughout. Floats are never summed.
 */

export interface BillingLine {
  id: string;
  item: string;
  phase: string;
  vendor: string;
  /** The agreed vendor cost for this line, in cents. */
  payableCents: number;
  /** Last approved progress. The floor: nothing may be recorded below it. */
  approvedPct: number;
  /** Approved progress before the most recent approval. */
  previousApprovedPct: number;
  /** Recorded but not yet approved. At most one per line. */
  enteredPct: number | null;
}

export interface BillingState {
  lines: BillingLine[];
  /** Index into DEMO_DATES of the date with unapproved entries, if any. */
  openDate: number | null;
  /** Index into DEMO_DATES of the last approval. */
  lastApprovedDate: number;
}

export const DEMO_DATES = ['5 Mar', '12 Mar', '19 Mar', '26 Mar'] as const;

export const INITIAL_STATE: BillingState = {
  openDate: null,
  lastApprovedDate: 0,
  lines: [
    { id: 'excavation', item: 'Excavation and haul-off', phase: 'Excavation', vendor: 'Sample Excavation Co.', payableCents: 1_240_000, approvedPct: 100, previousApprovedPct: 100, enteredPct: null },
    { id: 'rebar', item: 'Steel, supply and tie', phase: 'Rebar', vendor: 'Sample Steel Co.', payableCents: 986_500, approvedPct: 60, previousApprovedPct: 0, enteredPct: null },
    { id: 'plumbing', item: 'Shell plumbing rough-in', phase: 'Shell plumbing', vendor: 'Sample Plumbing Co.', payableCents: 733_333, approvedPct: 25, previousApprovedPct: 0, enteredPct: null },
    { id: 'shotcrete', item: 'Shotcrete shell', phase: 'Shotcrete', vendor: 'Sample Shotcrete Co.', payableCents: 1_815_000, approvedPct: 0, previousApprovedPct: 0, enteredPct: null },
    { id: 'deck', item: 'Deck form and pour', phase: 'Deck', vendor: 'Sample Concrete Co.', payableCents: 1_420_075, approvedPct: 0, previousApprovedPct: 0, enteredPct: null },
  ],
};

/** `percent` of `cents`, rounded half away from zero, sign kept. */
export function shareOf(cents: number, percent: number): number {
  const sign = cents * percent < 0 ? -1 : 1;
  return sign * Math.round(Math.abs((cents * percent) / 100));
}

const clampPct = (pct: number) => Math.min(100, Math.max(0, pct));

/** What a line has earned at a given percentage. Never more than the line. */
export function earned(payableCents: number, pct: number): number {
  return Math.min(payableCents, shareOf(payableCents, clampPct(pct)));
}

/** Includes progress that is recorded but not yet approved. */
export function completedToDate(line: BillingLine): number {
  return earned(line.payableCents, line.enteredPct ?? line.approvedPct);
}

/** Approved progress only. This is what the vendor can invoice. */
export function billedToDate(line: BillingLine): number {
  return earned(line.payableCents, line.approvedPct);
}

/** What the most recent approval added. */
export function thisPeriod(line: BillingLine): number {
  return billedToDate(line) - earned(line.payableCents, line.previousApprovedPct);
}

export function totals(lines: BillingLine[]) {
  return lines.reduce(
    (sum, line) => ({
      payable: sum.payable + line.payableCents,
      completed: sum.completed + completedToDate(line),
      billed: sum.billed + billedToDate(line),
      period: sum.period + thisPeriod(line),
    }),
    { payable: 0, completed: 0, billed: 0, period: 0 }
  );
}

export type PctError = 'range' | 'decimals' | 'below-approved' | 'not-a-number';

export const PCT_ERROR_TEXT: Record<PctError, string> = {
  range: 'Progress must be between 0 and 100%.',
  decimals: 'Use at most two decimal places.',
  'below-approved': 'Progress cannot go below what is already approved. Accounting can correct an approved figure.',
  'not-a-number': 'Enter a percentage.',
};

/** Validates one typed percentage against its line. */
export function validatePct(raw: string, line: BillingLine): { ok: true; pct: number } | { ok: false; error: PctError } {
  const text = raw.trim();
  if (!/^\d+(\.\d*)?$/.test(text)) return { ok: false, error: 'not-a-number' };
  if (/\.\d{3,}$/.test(text)) return { ok: false, error: 'decimals' };
  const pct = Number(text);
  if (pct < 0 || pct > 100) return { ok: false, error: 'range' };
  if (pct < line.approvedPct) return { ok: false, error: 'below-approved' };
  return { ok: true, pct };
}

/** What the drafts would add to "completed to date", before saving. */
export function previewAdded(state: BillingState, drafts: Record<string, number>): { rows: number; cents: number } {
  let rows = 0;
  let cents = 0;
  for (const line of state.lines) {
    const typed = drafts[line.id];
    const saved = line.enteredPct ?? line.approvedPct;
    if (typed === undefined || typed === saved) continue;
    rows++;
    cents += earned(line.payableCents, typed) - earned(line.payableCents, saved);
  }
  return { rows, cents };
}

export type RecordError = 'open-date' | 'before-approval' | 'nothing-changed' | 'invalid';

export type RecordResult =
  | { ok: true; state: BillingState }
  | { ok: false; error: RecordError; message: string };

/**
 * Saves drafts as entered progress for one date.
 *
 * All or nothing: one bad row saves no rows, so a half-recorded date can
 * never exist.
 */
export function recordProgress(state: BillingState, drafts: Record<string, number>, asOf: number): RecordResult {
  if (state.openDate !== null && state.openDate !== asOf) {
    return {
      ok: false,
      error: 'open-date',
      message: `Progress dated ${DEMO_DATES[state.openDate]} is waiting for approval. Change it on that date or approve it first. Nothing was saved.`,
    };
  }
  if (asOf < state.lastApprovedDate) {
    return {
      ok: false,
      error: 'before-approval',
      message: `Progress is already approved through ${DEMO_DATES[state.lastApprovedDate]}. Pick that date or a later one.`,
    };
  }

  let changed = 0;
  const lines: BillingLine[] = [];
  for (const line of state.lines) {
    const typed = drafts[line.id];
    if (typed === undefined) {
      lines.push(line);
      continue;
    }
    const check = validatePct(String(typed), line);
    if (!check.ok) {
      return { ok: false, error: 'invalid', message: `${line.item}: ${PCT_ERROR_TEXT[check.error]}` };
    }
    const saved = line.enteredPct ?? line.approvedPct;
    if (check.pct === saved) {
      lines.push(line);
      continue;
    }
    changed++;
    // Recording back down to the approved figure withdraws the entry.
    lines.push({ ...line, enteredPct: check.pct === line.approvedPct ? null : check.pct });
  }

  if (changed === 0) {
    return { ok: false, error: 'nothing-changed', message: 'No percentages changed, so there was nothing to save.' };
  }

  const stillOpen = lines.some(l => l.enteredPct !== null);
  return { ok: true, state: { ...state, lines, openDate: stillOpen ? asOf : null } };
}

/** Approves every entered figure. A new billing period starts for all lines. */
export function approveProgress(state: BillingState): BillingState {
  if (state.openDate === null) return state;
  return {
    openDate: null,
    lastApprovedDate: state.openDate,
    lines: state.lines.map(line => ({
      ...line,
      previousApprovedPct: line.approvedPct,
      approvedPct: line.enteredPct ?? line.approvedPct,
      enteredPct: null,
    })),
  };
}

export function formatMoney(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}$${dollars}.${String(abs % 100).padStart(2, '0')}`;
}

export function formatPct(pct: number): string {
  return `${Number(pct.toFixed(2))}%`;
}
