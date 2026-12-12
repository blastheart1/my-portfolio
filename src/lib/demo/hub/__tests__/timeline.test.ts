import { describe, it, expect } from 'vitest';

import {
  PHASES,
  PRESETS,
  MAX_DELAY,
  addWorkingDays,
  clampDelay,
  dayLabel,
  isWorkingDay,
  planSchedule,
  workingDaysBetween,
  type Scenario,
} from '../timeline';

const onTrack: Scenario = { openGates: [], delays: {}, today: 8 };
const byId = (scenario: Scenario) =>
  Object.fromEntries(planSchedule(scenario).phases.map(p => [p.id, p]));

describe('working calendar', () => {
  it('treats Monday to Friday as working days', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(isWorkingDay)).toEqual([
      true, true, true, true, true, false, false, true,
    ]);
  });

  it('skips the weekend when adding working days', () => {
    expect(addWorkingDays(4, 1)).toBe(7); // Friday + 1 = Monday
    expect(addWorkingDays(3, 2)).toBe(7); // Thursday + 2 = Monday
    expect(addWorkingDays(0, 0)).toBe(0);
  });

  it('counts working days between two days', () => {
    expect(workingDaysBetween(4, 7)).toBe(1);
    expect(workingDaysBetween(0, 0)).toBe(0);
  });

  it('labels day 0 as a Monday', () => {
    expect(dayLabel(0)).toBe('Mon 1 Mar');
    expect(dayLabel(5)).toBe('Sat 6 Mar');
  });
});

describe('the happy path', () => {
  it('runs phases back to back in catalog order, never on a weekend', () => {
    const { phases } = planSchedule(onTrack);

    expect(phases.map(p => p.id)).toEqual(PHASES.map(p => p.id));
    phases.forEach((p, i) => {
      expect(isWorkingDay(p.start)).toBe(true);
      expect(isWorkingDay(p.end)).toBe(true);
      if (i > 0) expect(p.start).toBe(addWorkingDays(phases[i - 1].end, 1));
    });
  });

  it('gives each phase its catalog length in working days', () => {
    for (const p of planSchedule(onTrack).phases) {
      expect(workingDaysBetween(p.start, p.end) + 1).toBe(p.days);
    }
  });

  it('derives done, active and scheduled from today', () => {
    const p = byId(onTrack);
    expect(p.excavation.status).toBe('done');
    expect(p.rebar.status).toBe('active');
    expect(p.plumbing.status).toBe('scheduled');
  });

  it('has no slip and names the active phase as the current step', () => {
    const plan = planSchedule(onTrack);
    expect(plan.slipWorkingDays).toBe(0);
    expect(plan.finish).toBe(plan.baselineFinish);
    expect(plan.currentStep?.id).toBe('rebar');
  });
});

describe('a slip cascades', () => {
  it('moves the delayed phase and every later one by the same working days', () => {
    const base = byId(onTrack);
    const late = byId({ ...onTrack, delays: { rebar: 2 } });

    expect(late.excavation.start).toBe(base.excavation.start);
    for (const phase of PHASES.slice(1)) {
      expect(workingDaysBetween(base[phase.id].start, late[phase.id].start)).toBe(2);
    }
  });

  it('reports the slip against the baseline', () => {
    expect(planSchedule({ ...onTrack, delays: { rebar: 2, plaster: 1 } }).slipWorkingDays).toBe(3);
  });

  it('clamps a delay to a whole number between 0 and the cap', () => {
    expect(clampDelay(-3)).toBe(0);
    expect(clampDelay(99)).toBe(MAX_DELAY);
    expect(clampDelay(1.9)).toBe(1);
    expect(clampDelay(Number.NaN)).toBe(0);
  });
});

describe('gates', () => {
  it('an open permit blocks excavation and everything after it', () => {
    const plan = planSchedule({ openGates: ['permit'], delays: {}, today: -1 });

    expect(plan.phases.every(p => p.status === 'blocked')).toBe(true);
    expect(plan.phases[0].blockedBy?.id).toBe('permit');
    expect(plan.finish).toBeNull();
    expect(plan.slipWorkingDays).toBeNull();
  });

  it('a failed inspection keeps finished work done and holds the rest', () => {
    const p = byId({ openGates: ['inspection-shell'], delays: {}, today: 14 });

    expect(p.excavation.status).toBe('done');
    expect(p.rebar.status).toBe('done');
    expect(p.plumbing.status).toBe('done');
    expect(p['inspection-shell'].status).toBe('failed');
    expect(p.shotcrete.status).toBe('blocked');
    expect(p.startup.status).toBe('blocked');
    expect(p.shotcrete.blockedBy?.id).toBe('inspection-shell');
  });

  it('never counts work after a failed inspection as done, however late it is', () => {
    const p = byId({ openGates: ['inspection-shell'], delays: {}, today: 40 });
    expect(p['inspection-shell'].status).toBe('failed');
    expect(p.shotcrete.status).toBe('blocked');
  });

  it('does not block work that already happened', () => {
    // Permit reopened on paper after the dig is finished: the dig stays done.
    const p = byId({ openGates: ['permit'], delays: {}, today: 8 });
    expect(p.excavation.status).toBe('done');
    expect(p.rebar.status).toBe('active');
  });

  it('with no open gate nothing is blocked', () => {
    expect(planSchedule(onTrack).phases.some(p => p.blockedBy)).toBe(false);
  });
});

describe('presets', () => {
  it('each produces a plan and the first is the clean run', () => {
    expect(PRESETS[0].scenario.openGates).toEqual([]);
    for (const preset of PRESETS) {
      expect(planSchedule(preset.scenario).phases).toHaveLength(PHASES.length);
    }
  });
});
