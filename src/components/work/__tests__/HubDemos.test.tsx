/**
 * HubDemos.test.tsx
 *
 * The four Hub case-study demos. The rules themselves are covered in
 * src/lib/demo/hub/__tests__; these pin that each screen actually drives those
 * rules, so a visitor's click does what the copy beside it claims.
 */

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';

import TimelineDemo from '../TimelineDemo';
import BillingDemo from '../BillingDemo';
import TelegramDemo from '../TelegramDemo';
import StudioDemo from '../StudioDemo';
import { PHASES } from '@/lib/demo/hub/timeline';
import { INBOX } from '@/lib/demo/hub/telegram';

/**
 * The live runs go through fetch. Each test says what the run endpoint
 * answers; the quota read always answers a full allowance.
 */
type Reply = { status?: number; body: unknown; remaining?: number };
let liveReply: Reply = { status: 502, body: { error: 'The run could not complete.' } };
const posted: { url: string; body: unknown }[] = [];

beforeEach(() => {
  liveReply = { status: 502, body: { error: 'The run could not complete.' } };
  posted.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (!init?.method) return new Response(JSON.stringify({ limit: 3, remaining: 3 }));
    posted.push({ url, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(liveReply.body), {
      status: liveReply.status ?? 200,
      headers: liveReply.remaining === undefined ? {} : { 'X-Demo-Remaining': String(liveReply.remaining) },
    });
  }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Lets a resolved fetch and the state updates after it land. */
const flush = async () => {
  for (let i = 0; i < 12; i++) await act(async () => { await Promise.resolve(); });
};
const pressAndWait = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await flush();
};

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('TimelineDemo', () => {
  it('shows every phase and starts on baseline', () => {
    render(<TimelineDemo />);

    for (const phase of PHASES) {
      expect(screen.getByRole('button', { name: new RegExp(`^${phase.label}:`) })).toBeInTheDocument();
    }
    expect(screen.getByText('On baseline')).toBeInTheDocument();
  });

  it('an open permit leaves the job with no finish date', () => {
    render(<TimelineDemo />);
    press('Permit still open');

    expect(screen.getByText('No date')).toBeInTheDocument();
    expect(screen.getByText('Held by a gate')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Excavation: Blocked/ })).toBeInTheDocument();
  });

  it('adding a day of delay reports the slip, and reset clears it', () => {
    render(<TimelineDemo />);
    press(/Add a day of delay to Rebar/);

    expect(screen.getByText('1 working day late')).toBeInTheDocument();

    press('Reset');
    expect(screen.getByText('On baseline')).toBeInTheDocument();
  });

  it('explains a downstream phase blocked by a failed inspection', () => {
    render(<TimelineDemo />);
    press('Inspection failed');
    press(/^Plaster: Blocked/);

    expect(screen.getByText(/it follows work that is, so it waits too/)).toBeInTheDocument();
  });

  it('cannot remove delay that is not there', () => {
    render(<TimelineDemo />);
    expect(screen.getByRole('button', { name: /Remove a day of delay from Rebar/ })).toBeDisabled();
  });
});

describe('BillingDemo', () => {
  const totalRow = () => screen.getByRole('row', { name: /^Total/ });

  it('recording moves completed but not billed, and approving moves billed', () => {
    render(<BillingDemo />);
    expect(within(totalRow()).getAllByText('$20,152.33')).toHaveLength(2);

    press('Record progress');
    press('Raise Steel, supply and tie by 1%');
    expect(screen.getByText(/1 row · \$98\.65 added/)).toBeInTheDocument();

    press('Save');
    expect(screen.getByText('Awaiting approval')).toBeInTheDocument();
    expect(within(totalRow()).getByText('$20,250.98')).toBeInTheDocument();
    expect(within(totalRow()).getByText('$20,152.33')).toBeInTheDocument();

    press(/^Approve progress through/);
    expect(within(totalRow()).getAllByText('$20,250.98')).toHaveLength(2);
    expect(screen.queryByText('Awaiting approval')).toBeNull();
  });

  it('will not step below the approved floor', () => {
    render(<BillingDemo />);
    press('Record progress');

    expect(screen.getByRole('button', { name: 'Lower Steel, supply and tie by 1%' })).toBeDisabled();
  });

  it('flags a typed percentage below the floor and blocks saving', () => {
    render(<BillingDemo />);
    press('Record progress');
    fireEvent.change(screen.getByLabelText('Percent complete for Steel, supply and tie'), { target: { value: '10' } });

    expect(screen.getByText(/cannot go below what is already approved/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('refuses characters that are not a percentage', () => {
    render(<BillingDemo />);
    press('Record progress');
    const input = screen.getByLabelText('Percent complete for Deck form and pour') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'abc' } });

    expect(input.value).toBe('');
  });

  it('refuses a second date while one is unapproved', () => {
    render(<BillingDemo />);
    press('Record progress');
    press('Raise Deck form and pour by 1%');
    press('Save');

    press('Record progress');
    fireEvent.change(screen.getByLabelText('Progress as of'), { target: { value: '2' } });
    press('Raise Shotcrete shell by 1%');
    press('Save');

    expect(screen.getByText(/waiting for approval.*Nothing was saved/)).toBeInTheDocument();
  });
});

describe('TelegramDemo', () => {
  it('lists every sample video with its outcome', () => {
    render(<TelegramDemo />);

    const inbox = screen.getByRole('heading', { name: 'Seven stored videos' }).parentElement as HTMLElement;
    expect(inbox.querySelectorAll('button[aria-pressed]')).toHaveLength(INBOX.length);
    expect(screen.getAllByText(/Filed on Alder residence via project chat/).length).toBeGreaterThan(0);
  });

  it('files a suggestion only when a person confirms it', () => {
    render(<TelegramDemo />);
    const cedar = screen.getByRole('region', { name: 'Cedar residence timeline' });
    expect(within(cedar).queryByText('Finisher')).toBeNull();

    press(/Confirm Cedar residence/);

    expect(within(cedar).getByText('Finisher')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Review tray' })).queryByText('Finisher')).toBeNull();
  });

  it('lets a person assign an ambiguous video, and reset puts it back', () => {
    render(<TelegramDemo />);
    fireEvent.change(screen.getByLabelText(/Assign the video from Plumber/), { target: { value: 'birch' } });

    const birch = screen.getByRole('region', { name: 'Birch residence timeline' });
    expect(within(birch).getByText('Plumber')).toBeInTheDocument();

    press('Reset the tray');
    expect(within(birch).queryByText('Plumber')).toBeNull();
  });
});

describe('StudioDemo', () => {
  const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  const settle = () => {
    for (let i = 0; i < 10; i++) tick(300);
    // The run stops after the script until a person approves it.
    const approve = screen.queryByRole('button', { name: 'Approve the script' });
    if (approve) fireEvent.click(approve);
    for (let i = 0; i < 50; i++) tick(300);
  };

  it('shows nothing until a run finishes, then the storyboard', async () => {
    vi.useFakeTimers();
    render(<StudioDemo />);
    expect(screen.getByText(/Nothing generated yet/)).toBeInTheDocument();

    await pressAndWait('Generate');
    tick(600);
    expect(screen.queryByRole('group', { name: 'Version' })).toBeNull();

    settle();
    expect(screen.getByRole('button', { name: 'v1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('a forced render failure stops the run and retry resumes from render', async () => {
    vi.useFakeTimers();
    render(<StudioDemo />);
    fireEvent.click(screen.getByLabelText(/Make the render step fail once/));
    await pressAndWait('Generate');
    settle();

    expect(screen.queryByRole('button', { name: 'v1' })).toBeNull();
    press('Retry from Render');
    settle();

    expect(screen.getByRole('button', { name: 'v1' })).toBeInTheDocument();
  });

  it('a timestamped note produces v2 with one scene re-voiced', async () => {
    vi.useFakeTimers();
    render(<StudioDemo />);
    await pressAndWait('Generate');
    settle();

    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'slower here' } });
    press('Add note');
    press(/Make a revised version/);
    settle();

    expect(screen.getByRole('button', { name: 'v2' })).toBeInTheDocument();
    expect(screen.getByText(/v2 re-voiced 1 of 5 scenes/)).toBeInTheDocument();
  });

  it('cannot revise with no notes', async () => {
    vi.useFakeTimers();
    render(<StudioDemo />);
    await pressAndWait('Generate');
    settle();

    expect(screen.getByRole('button', { name: /Make a revised version/ })).toBeDisabled();
  });

  it('plays the storyboard the model wrote and says it was live', async () => {
    vi.useFakeTimers();
    const scenes = ['open', 'b1', 'end'].map((id, i) => ({
      id, kind: i === 0 ? 'title' : i === 2 ? 'end-card' : 'steps', headline: `Model scene ${i + 1}`, vo: 'Four words of narration.', lines: ['One'], take: 1,
    }));
    liveReply = { body: { source: 'live', model: 'gpt-4o-mini', words: 12, budget: 94, board: { version: 1, ideaId: 'live', tone: 'Training', length: 45, scenes, changed: [] } }, remaining: 2 };
    render(<StudioDemo />);
    await pressAndWait('Generate');
    settle();

    expect(posted[0].url).toBe('/api/demo/hub/studio');
    expect(screen.getByText(/Script written live/)).toBeInTheDocument();
    expect(screen.getByText('12 of 94 words')).toBeInTheDocument();
    expect(screen.getAllByText('Model scene 1').length).toBeGreaterThan(0);
    expect(screen.getByRole('list', { name: 'Video pipeline' }).querySelectorAll('[data-state="done"]')).toHaveLength(5);
    expect(screen.getByText('2 of 3 live runs left today')).toBeInTheDocument();
  });

  it('falls back to a hand-written storyboard, labelled, when the run is refused', async () => {
    vi.useFakeTimers();
    liveReply = { status: 429, body: { error: 'You have used today\u2019s runs.', remaining: 0 } };
    render(<StudioDemo />);
    await pressAndWait('Generate');
    settle();

    expect(screen.getByText('Stored storyboard')).toBeInTheDocument();
    expect(screen.getByText(/You have used today/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'v1' })).toBeInTheDocument();
  });
});

describe('live runs on the other three demos', () => {
  /** Sends the clip and lets the upload, the reply and every stage land. */
  const sendClip = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Send video' }));
    for (let i = 0; i < 8; i++) {
      await act(async () => { await vi.advanceTimersByTimeAsync(800); });
    }
  };
  const STEEL = {
    source: 'live', model: 'gpt-4o-mini', visibleText: ['CEDAR RES.', 'CEDAR CREW'],
    video: { id: 'live-rebar', updateId: 9001, sender: 'Site supervisor', chat: 'Field crew', caption: '', captionProjects: [], descriptionSignals: ['cedar', 'cedar'], sizeMb: 31, clip: 'live-rebar', stage: 'rebar', summary: 'Steel is tied.' },
  };

  it('Telegram: a sent clip shows in the chat, is read by the model and goes through every stage', async () => {
    vi.useFakeTimers();
    liveReply = { body: STEEL };
    render(<TelegramDemo />);
    await sendClip();

    expect(posted[0]).toEqual({ url: '/api/demo/hub/telegram', body: { sampleId: 'rebar', caption: '' } });
    expect(screen.getByLabelText('Delivered')).toBeInTheDocument();
    const stages = within(screen.getByRole('list', { name: 'What happens to the video' })).getAllByRole('listitem').filter(li => li.dataset.state);
    expect(stages.map(li => li.dataset.state)).toEqual(['done', 'done', 'done', 'done']);
    expect(screen.getByText('Steel is tied.')).toBeInTheDocument();
    expect(screen.getByText(/over the 20 MB bot limit/)).toBeInTheDocument();
  });

  it('Telegram: weak evidence goes to the review tray, and the bot says so in the chat', async () => {
    vi.useFakeTimers();
    liveReply = { body: STEEL };
    render(<TelegramDemo />);
    await sendClip();

    expect(screen.getByText(/I could not tell which job this is/)).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Review tray' })).getByText('· your clip')).toBeInTheDocument();
  });

  it('Telegram: a caption naming one project files the clip on that timeline', async () => {
    vi.useFakeTimers();
    liveReply = { body: { ...STEEL, video: { ...STEEL.video, caption: 'Birch residence steel', captionProjects: ['birch'] } } };
    render(<TelegramDemo />);
    fireEvent.change(screen.getByLabelText('Caption'), { target: { value: 'Birch residence steel' } });
    await sendClip();

    expect(posted[0].body).toEqual({ sampleId: 'rebar', caption: 'Birch residence steel' });
    expect(within(screen.getByRole('region', { name: 'Birch residence timeline' })).getByText('· your clip')).toBeInTheDocument();
    expect(screen.getByText(/Filed on Birch residence · Rebar/)).toBeInTheDocument();
  });

  it('Telegram: a refused run shows the reason, stops after delivery and files nothing', async () => {
    vi.useFakeTimers();
    liveReply = { status: 429, body: { error: 'Wait a few minutes between runs.' } };
    render(<TelegramDemo />);
    await sendClip();

    expect(screen.getByRole('alert')).toHaveTextContent('Wait a few minutes between runs.');
    expect(screen.queryByText('· your clip')).toBeNull();
    expect(screen.queryByText(/Hub bot/)).toBeNull();
  });

  it('Timeline: a delay read from an update moves the finish', async () => {
    liveReply = { body: { source: 'live', model: 'gpt-4o-mini', change: { event: 'delay', phaseId: 'rebar', days: 2, why: 'Steel is short.' } } };
    render(<TimelineDemo />);
    expect(screen.getByText('On baseline')).toBeInTheDocument();
    await pressAndWait('Read it and replan');

    expect(screen.getByText('Delay · Rebar · 2 working days')).toBeInTheDocument();
    expect(screen.getByText('2 working days late')).toBeInTheDocument();
  });

  it('Timeline: an update that changes nothing leaves the plan alone', async () => {
    liveReply = { body: { source: 'live', model: 'gpt-4o-mini', change: { event: 'none', why: 'No dates mentioned.' } } };
    render(<TimelineDemo />);
    await pressAndWait('Read it and replan');

    expect(screen.getByText('No schedule change')).toBeInTheDocument();
    expect(screen.getByText('On baseline')).toBeInTheDocument();
  });

  it('Billing: figures read from a note fill the table as a draft, unsaved', async () => {
    liveReply = { body: { source: 'live', model: 'gpt-4o-mini', lines: [{ lineId: 'rebar', pct: 80, quote: 'about 80 percent tied' }] } };
    render(<BillingDemo />);
    await pressAndWait('Read it into the table');

    expect(screen.getByText(/from “about 80 percent tied”/)).toBeInTheDocument();
    expect(screen.getByDisplayValue('80')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Save/ })).toBeEnabled();
  });

  it('Billing: a figure under the approved floor is refused by the table', async () => {
    liveReply = { body: { source: 'stored', model: null, lines: [{ lineId: 'excavation', pct: 90, quote: 'back to 90' }] } };
    render(<BillingDemo />);
    await pressAndWait('Read it into the table');

    expect(screen.getByText('Stored example')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Save/ })).toBeDisabled();
  });
});
