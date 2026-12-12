import { NextRequest, NextResponse } from 'next/server';

import { releaseDemoQuota, withDemoQuota } from '@/lib/demo-visitor';
import { isDemoVisible } from '@/lib/content-queries';
import { INPUT_SCHEMAS, runLiveTask, storedFor } from '@/lib/demo/hub/live';
import { LIVE_TASKS, isLiveTask, quotaId, type LiveTask } from '@/lib/demo/hub/live-samples';

/**
 * The live run behind each Hub case study: one sample in, one checked reading
 * out. These spend money with no login in front of them, so each task carries
 * the same four-bucket quota as Relay, counted separately per demo.
 */
export const runtime = 'nodejs';
export const maxDuration = 60;

/** Stashed by the precheck so the body is read and validated exactly once. */
const parsedInput = new WeakMap<NextRequest, unknown>();

const handlerFor = (task: LiveTask) =>
  withDemoQuota(
    quotaId(task),
    async (request, visitor) => {
      const result = await runLiveTask(task, parsedInput.get(request));
      // No model ran, so no run is charged: the allowance is for live output.
      if (result.source === 'stored') await releaseDemoQuota(quotaId(task), visitor).catch(() => {});
      return NextResponse.json(result);
    },
    // Everything that can refuse a request without a model runs here, before a
    // run is spent: a hidden demo, a body that is not JSON, input out of shape.
    async request => {
      if (!(await isDemoVisible(`demo_${task}`))) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
      }
      let raw: unknown;
      try {
        raw = await request.json();
      } catch {
        return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
      }
      const parsed = INPUT_SCHEMAS[task].safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json({ error: 'That input is too short, too long or the wrong shape.' }, { status: 400 });
      }
      parsedInput.set(request, parsed.data);
      return null;
    }
  );

const HANDLERS = Object.fromEntries(LIVE_TASKS.map(t => [t, handlerFor(t)])) as Record<
  LiveTask,
  (request: NextRequest) => Promise<NextResponse>
>;

export async function POST(request: NextRequest, context: { params: Promise<{ task: string }> }) {
  const { task } = await context.params;
  if (!isLiveTask(task)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const response = await HANDLERS[task](request);
  if (response.status !== 429) return response;

  // Out of live runs is not a reason to show a dead demo. A sample has a
  // stored reading, so the flow still plays, labelled as stored, and the
  // refusal's own wording says why. Text the visitor wrote has none, so the
  // refusal stands.
  const input = parsedInput.get(request);
  const stored = input === undefined ? null : storedFor(task, input);
  if (!stored) return response;
  const refusal = (await response.json().catch(() => ({}))) as { error?: string; remaining?: number };
  const fallback = NextResponse.json({ ...stored, notice: refusal.error ?? 'The live limit has been reached.' });
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') fallback.headers.append(key, value);
  });
  if (typeof refusal.remaining === 'number') fallback.headers.set('X-Demo-Remaining', String(refusal.remaining));
  return fallback;
}
