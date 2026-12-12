/**
 * The live-run route. What matters is the order: a request that is going to
 * be refused (unknown task, hidden demo, bad body) must be refused before a
 * run is counted or a provider is called.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const isDemoVisible = vi.fn();
const runLiveTask = vi.fn();
vi.mock('@/lib/content-queries', () => ({ isDemoVisible: (...a: unknown[]) => isDemoVisible(...a) }));
vi.mock('@/lib/demo/hub/live', async orig => ({
  ...(await orig<typeof import('@/lib/demo/hub/live')>()),
  runLiveTask: (...a: unknown[]) => runLiveTask(...a),
}));

import { POST } from '../route';
import { __resetQuotaStore, DEMO_LIMITS } from '@/lib/demo-quota';
import { SAMPLE_UPDATES } from '@/lib/demo/hub/live-samples';

const call = (task: string, body: unknown, ip = '203.0.113.7') =>
  POST(
    new NextRequest(`http://localhost/api/demo/hub/${task}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ task }) }
  );

const GOOD = { update: 'Rebar is two days late' };

beforeEach(() => {
  __resetQuotaStore();
  isDemoVisible.mockReset().mockResolvedValue(true);
  runLiveTask.mockReset().mockResolvedValue({ source: 'live', model: 'm', change: { event: 'none', why: '' } });
});

describe('POST /api/demo/hub/[task]', () => {
  it('runs a valid request and reports what is left', async () => {
    const res = await call('timeline', GOOD);
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Demo-Remaining')).toBe(String(DEMO_LIMITS.perDay - 1));
    expect(runLiveTask).toHaveBeenCalledWith('timeline', GOOD);
    expect(isDemoVisible).toHaveBeenCalledWith('demo_timeline');
  });

  it('404s an unknown task without touching anything', async () => {
    expect((await call('payroll', GOOD)).status).toBe(404);
    expect(isDemoVisible).not.toHaveBeenCalled();
    expect(runLiveTask).not.toHaveBeenCalled();
  });

  it('a hidden demo, bad JSON and bad input are refused before a run is spent', async () => {
    isDemoVisible.mockResolvedValueOnce(false);
    expect((await call('timeline', GOOD)).status).toBe(404);
    expect((await call('timeline', '{not json')).status).toBe(400);
    expect((await call('timeline', { update: 'x' })).status).toBe(400);
    expect(runLiveTask).not.toHaveBeenCalled();

    // None of those cost anything: the next valid one is still the first run.
    const res = await call('timeline', GOOD);
    expect(res.headers.get('X-Demo-Remaining')).toBe(String(DEMO_LIMITS.perDay - 1));
  });

  it('inside the cooldown, text the visitor wrote is refused with 429', async () => {
    await call('timeline', GOOD);
    const res = await call('timeline', GOOD);
    expect(res.status).toBe(429);
    expect(runLiveTask).toHaveBeenCalledTimes(1);
  });

  it('inside the cooldown, a sample still plays from its stored reading and calls no model', async () => {
    const sample = { update: SAMPLE_UPDATES[0] };
    await call('timeline', sample);
    const res = await call('timeline', sample);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ source: 'stored', model: null, notice: expect.any(String), change: { event: 'delay', phaseId: 'rebar' } });
    expect(runLiveTask).toHaveBeenCalledTimes(1);
  });

  it('each demo has its own allowance', async () => {
    await call('timeline', GOOD);
    const res = await call('billing', { report: 'Rebar is about 80 percent tied.' });
    expect(res.status).toBe(200);
  });

  it('a provider failure answers 502 and does not count the attempt', async () => {
    runLiveTask.mockRejectedValueOnce(new Error('OpenAI responded 500'));
    const res = await call('timeline', GOOD);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: expect.stringMatching(/not counted/) });
  });
});
