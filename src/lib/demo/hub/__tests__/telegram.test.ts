import { describe, it, expect } from 'vitest';

import { EMPTY_MEMORY, INBOX, PROJECTS, fileVideo, runBatch, type InboundVideo } from '../telegram';

const base: InboundVideo = {
  id: 'x', updateId: 1, sender: 's', chat: 'Field crew', caption: '', captionProjects: [],
  descriptionSignals: [], sizeMb: 5, clip: 'c', stage: 'rebar', summary: '',
};
const decide = (over: Partial<InboundVideo>) => fileVideo({ ...base, ...over }, EMPTY_MEMORY).decision;
const stepIds = (over: Partial<InboundVideo>) => decide(over).trace.map(s => s.id);

describe('happy path', () => {
  it('files a video from a dedicated project chat without reading weaker evidence', () => {
    const d = decide({ chatProject: 'alder', aliasProject: 'cedar' });

    expect(d.outcome).toEqual({ kind: 'filed', projectId: 'alder', via: 'project chat' });
    expect(d.trace.at(-1)?.id).toBe('chat');
    expect(stepIds({ chatProject: 'alder' })).not.toContain('alias');
  });

  it('files on a caption that names exactly one project', () => {
    expect(decide({ caption: 'Birch residence', captionProjects: ['birch'] }).outcome).toEqual({
      kind: 'filed', projectId: 'birch', via: 'caption',
    });
  });

  it('files on a saved alias when chat and caption say nothing', () => {
    expect(decide({ caption: 'the corner lot', aliasProject: 'cedar' }).outcome).toEqual({
      kind: 'filed', projectId: 'cedar', via: 'saved alias',
    });
  });
});

describe('the ladder is tried strongest first', () => {
  it('runs each rung only when the one above found nothing', () => {
    expect(stepIds({})).toEqual(['received', 'size', 'analysis', 'duplicate', 'chat', 'caption', 'alias', 'description', 'tray']);
    expect(stepIds({ captionProjects: ['birch'] })).toEqual(['received', 'size', 'analysis', 'duplicate', 'chat', 'caption']);
  });

  it('a caption beats an alias', () => {
    const d = decide({ captionProjects: ['birch'], aliasProject: 'cedar' });
    expect(d.outcome).toMatchObject({ kind: 'filed', projectId: 'birch' });
  });
});

describe('ambiguity goes to a person, never to a guess', () => {
  it('a caption naming two projects is final, even with an alias available', () => {
    const d = decide({ captionProjects: ['alder', 'birch'], aliasProject: 'cedar' });
    expect(d.outcome).toEqual({ kind: 'tray', reason: 'ambiguous', candidates: ['alder', 'birch'] });
  });

  it('a project chat contradicted by its caption is not filed', () => {
    const d = decide({ chatProject: 'alder', captionProjects: ['birch'] });
    expect(d.outcome).toEqual({ kind: 'tray', reason: 'ambiguous', candidates: ['alder', 'birch'] });
  });

  it('a caption repeating the same project twice is one project, not two', () => {
    expect(decide({ captionProjects: ['birch', 'birch'] }).outcome).toMatchObject({ kind: 'filed', projectId: 'birch' });
  });

  it('two agreeing description hints only suggest', () => {
    const d = decide({ descriptionSignals: ['cedar', 'cedar'] });
    expect(d.outcome).toEqual({ kind: 'tray', reason: 'suggestion', suggestion: 'cedar', candidates: ['cedar'] });
  });

  it('one description hint is not acted on', () => {
    expect(decide({ descriptionSignals: ['cedar'] }).outcome).toEqual({ kind: 'tray', reason: 'one-signal', candidates: ['cedar'] });
  });

  it('disagreeing description hints are ambiguous', () => {
    expect(decide({ descriptionSignals: ['cedar', 'alder'] }).outcome).toMatchObject({ kind: 'tray', reason: 'ambiguous' });
  });

  it('no evidence at all waits in the tray', () => {
    expect(decide({}).outcome).toEqual({ kind: 'tray', reason: 'no-evidence', candidates: [] });
  });

  it('description hints never file, whatever their number', () => {
    const d = decide({ descriptionSignals: ['cedar', 'cedar', 'cedar', 'cedar'] });
    expect(d.outcome.kind).toBe('tray');
  });
});

describe('idempotency', () => {
  it('skips a redelivered update', () => {
    const first = fileVideo({ ...base, chatProject: 'alder' }, EMPTY_MEMORY);
    const again = fileVideo({ ...base, chatProject: 'alder' }, first.memory);

    expect(again.decision.outcome).toEqual({ kind: 'redelivery' });
    expect(again.memory).toBe(first.memory);
  });

  it('links a re-posted clip to the original, not filing it twice', () => {
    const first = fileVideo({ ...base, id: 'a', updateId: 1, captionProjects: ['birch'] }, EMPTY_MEMORY);
    const repost = fileVideo({ ...base, id: 'b', updateId: 2, chatProject: 'alder' }, first.memory);

    expect(repost.decision.outcome).toEqual({ kind: 'duplicate', ofVideoId: 'a' });
  });

  it('does not mutate the memory it was given', () => {
    fileVideo(base, EMPTY_MEMORY);
    expect(EMPTY_MEMORY).toEqual({ seenUpdateIds: [], storedClips: {} });
  });
});

describe('large files', () => {
  it('take a different lane but the same filing rules', () => {
    const d = decide({ sizeMb: 48, captionProjects: ['birch'] });
    expect(d.trace.find(s => s.id === 'size')?.detail).toContain('separate worker');
    expect(d.outcome).toMatchObject({ kind: 'filed', projectId: 'birch' });
  });
});

describe('the sample inbox', () => {
  const results = runBatch([...INBOX]);

  it('covers every outcome a visitor should see', () => {
    expect(results.v1.outcome).toMatchObject({ kind: 'filed', projectId: 'alder' });
    expect(results.v2.outcome).toMatchObject({ kind: 'filed', projectId: 'birch' });
    expect(results.v3.outcome).toMatchObject({ kind: 'tray', reason: 'ambiguous' });
    expect(results.v4.outcome).toMatchObject({ kind: 'filed', projectId: 'cedar' });
    expect(results.v5.outcome).toMatchObject({ kind: 'tray', reason: 'suggestion', suggestion: 'cedar' });
    expect(results.v6.outcome).toEqual({ kind: 'duplicate', ofVideoId: 'v2' });
    expect(results.v7.outcome).toMatchObject({ kind: 'tray', reason: 'no-evidence' });
  });

  it('only references projects that exist', () => {
    const ids = new Set(PROJECTS.map(p => p.id));
    for (const v of INBOX) {
      for (const id of [...v.captionProjects, ...v.descriptionSignals, v.chatProject, v.aliasProject]) {
        if (id) expect(ids.has(id)).toBe(true);
      }
    }
  });
});
