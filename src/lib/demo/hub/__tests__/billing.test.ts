import { describe, it, expect } from 'vitest';

import {
  DEMO_DATES,
  INITIAL_STATE,
  approveProgress,
  billedToDate,
  completedToDate,
  earned,
  formatMoney,
  formatPct,
  previewAdded,
  recordProgress,
  shareOf,
  thisPeriod,
  totals,
  validatePct,
  type BillingState,
} from '../billing';

const line = (id: string, state: BillingState = INITIAL_STATE) => state.lines.find(l => l.id === id)!;

function mustRecord(state: BillingState, drafts: Record<string, number>, asOf: number): BillingState {
  const result = recordProgress(state, drafts, asOf);
  if (!result.ok) throw new Error(result.message);
  return result.state;
}

describe('happy path: record, then approve', () => {
  it('recording moves completed-to-date but not billed-to-date', () => {
    const state = mustRecord(INITIAL_STATE, { rebar: 80 }, 1);
    const rebar = line('rebar', state);

    expect(rebar.enteredPct).toBe(80);
    expect(completedToDate(rebar)).toBe(789_200);
    expect(billedToDate(rebar)).toBe(591_900);
    expect(state.openDate).toBe(1);
  });

  it('approving makes it billable and reports only the new amount as this period', () => {
    const state = approveProgress(mustRecord(INITIAL_STATE, { rebar: 80 }, 1));
    const rebar = line('rebar', state);

    expect(rebar.approvedPct).toBe(80);
    expect(rebar.enteredPct).toBeNull();
    expect(billedToDate(rebar)).toBe(789_200);
    expect(thisPeriod(rebar)).toBe(789_200 - 591_900);
    expect(state.openDate).toBeNull();
    expect(state.lastApprovedDate).toBe(1);
  });

  it('a line untouched by an approval bills nothing in that period', () => {
    const state = approveProgress(mustRecord(INITIAL_STATE, { rebar: 80 }, 1));
    expect(thisPeriod(line('plumbing', state))).toBe(0);
    expect(totals(state.lines).period).toBe(197_300);
  });

  it('does not mutate the state it was given', () => {
    const before = JSON.stringify(INITIAL_STATE);
    approveProgress(mustRecord(INITIAL_STATE, { rebar: 80, deck: 10 }, 1));
    expect(JSON.stringify(INITIAL_STATE)).toBe(before);
  });
});

describe('arithmetic', () => {
  it('rounds half away from zero, in cents', () => {
    expect(shareOf(733_333, 25)).toBe(183_333); // 183333.25
    expect(shareOf(150, 1)).toBe(2); // 1.5 rounds up
    expect(shareOf(-150, 1)).toBe(-2);
    expect(shareOf(986_500, 33.33)).toBe(328_800); // 328800.45
  });

  it('never earns more than the line, and clamps the percentage', () => {
    expect(earned(1000, 100)).toBe(1000);
    expect(earned(1000, 250)).toBe(1000);
    expect(earned(1000, -5)).toBe(0);
  });

  it('billed never exceeds completed, which never exceeds payable', () => {
    const state = mustRecord(INITIAL_STATE, { rebar: 99.99, shotcrete: 100, deck: 0.01 }, 1);
    for (const l of state.lines) {
      expect(billedToDate(l)).toBeLessThanOrEqual(completedToDate(l));
      expect(completedToDate(l)).toBeLessThanOrEqual(l.payableCents);
    }
  });

  it('the preview equals what saving actually adds', () => {
    const drafts = { rebar: 72.5, plumbing: 40, deck: 15 };
    const preview = previewAdded(INITIAL_STATE, drafts);
    const saved = mustRecord(INITIAL_STATE, drafts, 1);

    expect(preview.rows).toBe(3);
    expect(preview.cents).toBe(totals(saved.lines).completed - totals(INITIAL_STATE.lines).completed);
  });

  it('formats money and percentages', () => {
    expect(formatMoney(1_240_000)).toBe('$12,400.00');
    expect(formatMoney(5)).toBe('$0.05');
    expect(formatMoney(-197_300)).toBe('-$1,973.00');
    expect(formatPct(72.5)).toBe('72.5%');
    expect(formatPct(80)).toBe('80%');
  });
});

describe('never backwards', () => {
  it('refuses a percentage below the approved one', () => {
    expect(validatePct('59.99', line('rebar'))).toEqual({ ok: false, error: 'below-approved' });
    expect(validatePct('60', line('rebar'))).toEqual({ ok: true, pct: 60 });
  });

  it('refuses out of range, too many decimals and non-numbers', () => {
    expect(validatePct('101', line('deck'))).toEqual({ ok: false, error: 'range' });
    expect(validatePct('10.123', line('deck'))).toEqual({ ok: false, error: 'decimals' });
    expect(validatePct('ten', line('deck'))).toEqual({ ok: false, error: 'not-a-number' });
    expect(validatePct('-1', line('deck'))).toEqual({ ok: false, error: 'not-a-number' });
    expect(validatePct('', line('deck'))).toEqual({ ok: false, error: 'not-a-number' });
  });

  it('one bad row saves no rows', () => {
    const result = recordProgress(INITIAL_STATE, { deck: 20, rebar: 10 }, 1);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('invalid');
  });

  it('an entered figure may still be lowered, down to the approved floor', () => {
    const entered = mustRecord(INITIAL_STATE, { rebar: 90 }, 1);
    const lowered = mustRecord(entered, { rebar: 70 }, 1);
    expect(line('rebar', lowered).enteredPct).toBe(70);

    const withdrawn = mustRecord(lowered, { rebar: 60 }, 1);
    expect(line('rebar', withdrawn).enteredPct).toBeNull();
    expect(withdrawn.openDate).toBeNull();
  });
});

describe('one open date per project', () => {
  it('refuses to record on a second date while another is unapproved', () => {
    const open = mustRecord(INITIAL_STATE, { rebar: 80 }, 1);
    const result = recordProgress(open, { deck: 10 }, 2);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('open-date');
      expect(result.message).toContain(DEMO_DATES[1]);
    }
  });

  it('allows more entries on the same open date', () => {
    const open = mustRecord(INITIAL_STATE, { rebar: 80 }, 1);
    expect(recordProgress(open, { deck: 10 }, 1).ok).toBe(true);
  });

  it('allows a later date once the open one is approved, and the same date again', () => {
    const approved = approveProgress(mustRecord(INITIAL_STATE, { rebar: 80 }, 1));
    expect(recordProgress(approved, { deck: 10 }, 2).ok).toBe(true);
    expect(recordProgress(approved, { deck: 10 }, 1).ok).toBe(true);
  });

  it('refuses a date before the last approval', () => {
    const approved = approveProgress(mustRecord(INITIAL_STATE, { rebar: 80 }, 2));
    const result = recordProgress(approved, { deck: 10 }, 1);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('before-approval');
  });

  it('refuses a save that changes nothing', () => {
    const result = recordProgress(INITIAL_STATE, { rebar: 60 }, 1);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('nothing-changed');
  });

  it('approving with nothing open is a no-op', () => {
    expect(approveProgress(INITIAL_STATE)).toBe(INITIAL_STATE);
  });
});
