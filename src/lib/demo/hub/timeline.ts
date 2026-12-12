/**
 * Construction Timeline demo: the scheduling rules, with no UI.
 *
 * A generalised version of how a build schedule is replanned: phases run in a
 * fixed order on working days, a slip in one moves everything after it, and a
 * gate (a permit, an inspection) blocks the phases it covers plus whatever
 * depends on them. Every project, phase length and date here is invented.
 *
 * Days are integers counted from a fixed Monday rather than real dates, so the
 * plan is identical on the server, in the browser and in tests, whatever the
 * clock or timezone says.
 */

export type PhaseId =
  | 'excavation'
  | 'rebar'
  | 'plumbing'
  | 'inspection-shell'
  | 'shotcrete'
  | 'deck-form'
  | 'inspection-deck'
  | 'deck-pour'
  | 'plaster'
  | 'startup';

export interface Phase {
  id: PhaseId;
  label: string;
  /** Length in working days. */
  days: number;
  kind: 'work' | 'inspection';
  /** Shown when the phase is selected. */
  note: string;
}

/** In build order. Each phase depends on the one before it. */
export const PHASES: readonly Phase[] = [
  { id: 'excavation', label: 'Excavation', days: 3, kind: 'work', note: 'First field phase. Cannot start until the building permit is approved.' },
  { id: 'rebar', label: 'Rebar', days: 4, kind: 'work', note: 'Steel is tied once the dig is finished.' },
  { id: 'plumbing', label: 'Shell plumbing', days: 2, kind: 'work', note: 'Runs go in before the shell is shot.' },
  { id: 'inspection-shell', label: 'Pre-shotcrete inspection', days: 1, kind: 'inspection', note: 'The city signs off steel and plumbing. A failed visit holds the pour.' },
  { id: 'shotcrete', label: 'Shotcrete', days: 1, kind: 'work', note: 'The shell. Weather-sensitive, and only after the inspection passes.' },
  { id: 'deck-form', label: 'Deck form', days: 3, kind: 'work', note: 'Forms and drains for the deck.' },
  { id: 'inspection-deck', label: 'Pre-deck inspection', days: 1, kind: 'inspection', note: 'Second city visit, before concrete covers the work.' },
  { id: 'deck-pour', label: 'Deck pour', days: 2, kind: 'work', note: 'Weather-sensitive.' },
  { id: 'plaster', label: 'Plaster', days: 2, kind: 'work', note: 'Interior finish.' },
  { id: 'startup', label: 'Start-up', days: 1, kind: 'work', note: 'Fill, balance, hand over.' },
];

export type GateId = 'permit' | 'inspection-shell';

export interface Gate {
  id: GateId;
  label: string;
  /** The phases this gate directly holds. Everything after them waits too. */
  covers: PhaseId[];
  reason: string;
}

export const GATES: readonly Gate[] = [
  {
    id: 'permit',
    label: 'Building permit',
    covers: ['excavation'],
    reason: 'The building permit is still open, and it covers excavation.',
  },
  {
    id: 'inspection-shell',
    label: 'Pre-shotcrete inspection',
    covers: ['shotcrete'],
    reason: 'The pre-shotcrete inspection failed, and it covers the shotcrete pour.',
  },
];

export type PhaseStatus = 'done' | 'active' | 'scheduled' | 'blocked' | 'failed';

export interface Scenario {
  /** Gates that are currently open (not cleared). */
  openGates: GateId[];
  /** Extra working days added before a phase starts. */
  delays: Partial<Record<PhaseId, number>>;
  /** Calendar day index of "today". Negative means the job has not started. */
  today: number;
}

export interface PlannedPhase extends Phase {
  /** Calendar day indexes, inclusive. Day 0 is a Monday. */
  start: number;
  end: number;
  status: PhaseStatus;
  /** Set when status is blocked or failed. */
  blockedBy?: Gate;
}

export interface Plan {
  phases: PlannedPhase[];
  /** Null while a gate is open: a blocked job has no honest finish date. */
  finish: number | null;
  /** Finish with no delays and no open gates. */
  baselineFinish: number;
  /** Working days between baseline and finish. Null when finish is. */
  slipWorkingDays: number | null;
  /** The earliest phase that is not done. */
  currentStep: PlannedPhase | null;
}

export const MAX_DELAY = 5;

export function isWorkingDay(day: number): boolean {
  const weekday = ((day % 7) + 7) % 7; // 0 = Monday
  return weekday < 5;
}

export function nextWorkingDay(day: number): number {
  let d = day;
  while (!isWorkingDay(d)) d++;
  return d;
}

/** Moves forward `count` working days from a working day. */
export function addWorkingDays(day: number, count: number): number {
  let d = nextWorkingDay(day);
  for (let moved = 0; moved < count; ) {
    d++;
    if (isWorkingDay(d)) moved++;
  }
  return d;
}

export function workingDaysBetween(from: number, to: number): number {
  let n = 0;
  for (let d = from + 1; d <= to; d++) if (isWorkingDay(d)) n++;
  return n;
}

function layout(delays: Scenario['delays']): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let cursor = 0;
  for (const phase of PHASES) {
    const delay = clampDelay(delays[phase.id] ?? 0);
    const start = addWorkingDays(nextWorkingDay(cursor), delay);
    const end = addWorkingDays(start, phase.days - 1);
    out.push({ start, end });
    cursor = end + 1;
  }
  return out;
}

export function clampDelay(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(MAX_DELAY, Math.max(0, Math.trunc(n)));
}

export function planSchedule(scenario: Scenario): Plan {
  const slots = layout(scenario.delays);
  const baseline = layout({});
  const baselineFinish = baseline[baseline.length - 1].end;

  let blocker: Gate | undefined;
  // Set once a failed inspection is passed in the order. Nothing after it can
  // count as finished, whatever the calendar says: the work was never cleared.
  let failed = false;
  const phases: PlannedPhase[] = PHASES.map((phase, i) => {
    const { start, end } = slots[i];
    const finished = !failed && end < scenario.today;

    const failedHere =
      !blocker &&
      phase.kind === 'inspection' &&
      scenario.openGates.includes(phase.id as GateId) &&
      start <= scenario.today;
    if (failedHere) {
      failed = true;
      return { ...phase, start, end, status: 'failed', blockedBy: GATES.find(g => g.id === phase.id) };
    }

    // A gate only holds work that has not happened yet.
    if (!blocker && !finished) {
      blocker = GATES.find(g => scenario.openGates.includes(g.id) && g.covers.includes(phase.id));
    }

    if (blocker) return { ...phase, start, end, status: 'blocked', blockedBy: blocker };
    if (finished) return { ...phase, start, end, status: 'done' };
    if (start <= scenario.today) return { ...phase, start, end, status: 'active' };
    return { ...phase, start, end, status: 'scheduled' };
  });

  const held = phases.some(p => p.status === 'blocked' || p.status === 'failed');
  const finish = held ? null : phases[phases.length - 1].end;

  return {
    phases,
    finish,
    baselineFinish,
    slipWorkingDays: finish === null ? null : workingDaysBetween(baselineFinish, finish),
    currentStep: phases.find(p => p.status !== 'done') ?? null,
  };
}

/** Day 0 of the demo calendar: a Monday. Invented, like everything else. */
const EPOCH_UTC = Date.UTC(2027, 2, 1);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function dayLabel(day: number): string {
  const date = new Date(EPOCH_UTC + day * 86_400_000);
  const weekday = WEEKDAYS[((day % 7) + 7) % 7];
  return `${weekday} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

export function shortDate(day: number): string {
  const date = new Date(EPOCH_UTC + day * 86_400_000);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

export interface Preset {
  id: string;
  label: string;
  /** What the visitor should notice. */
  takeaway: string;
  scenario: Scenario;
}

export const PRESETS: readonly Preset[] = [
  {
    id: 'on-track',
    label: 'On track',
    takeaway: 'Every phase starts the working day after the one before it ends. Weekends are skipped.',
    scenario: { openGates: [], delays: {}, today: 8 },
  },
  {
    id: 'permit-open',
    label: 'Permit still open',
    takeaway: 'The permit covers excavation only, but nothing after excavation can start either, so the whole job waits and has no finish date.',
    scenario: { openGates: ['permit'], delays: {}, today: -1 },
  },
  {
    id: 'rebar-late',
    label: 'Rebar runs late',
    takeaway: 'Two working days lost on rebar push every later phase by two working days. The finish moves with them.',
    scenario: { openGates: [], delays: { rebar: 2 }, today: 8 },
  },
  {
    id: 'inspection-failed',
    label: 'Inspection failed',
    takeaway: 'Finished work stays finished. The failed inspection holds shotcrete and everything downstream until it is re-inspected.',
    scenario: { openGates: ['inspection-shell'], delays: {}, today: 14 },
  },
];
