import { describe, it, expect } from 'vitest';

import {
  IDEAS,
  LENGTHS,
  NEW_RUN,
  RUN_STEPS,
  advanceRun,
  buildCues,
  cueAt,
  formatCueTime,
  narrationReport,
  splitSentences,
  countWords,
  failRun,
  formatTimestamp,
  parseTimestamp,
  retryRun,
  reviseStoryboard,
  sceneAt,
  sceneCount,
  sceneOffsets,
  stepState,
  totalSeconds,
  wordBudget,
  writeStoryboard,
  type Run,
} from '../studio';

describe('budgets', () => {
  it('allows about 2.1 words per second', () => {
    expect(wordBudget(30)).toBe(63);
    expect(wordBudget(45)).toBe(95);
    expect(wordBudget(60)).toBe(126);
  });

  it('plans about one scene per nine seconds, clamped to 3..12', () => {
    expect(sceneCount(30)).toBe(3);
    expect(sceneCount(45)).toBe(5);
    expect(sceneCount(60)).toBe(7);
    expect(sceneCount(5)).toBe(3);
    expect(sceneCount(600)).toBe(12);
  });
});

describe('writing a storyboard', () => {
  it('opens with a title card, closes with an end card, and has the planned scene count', () => {
    for (const idea of IDEAS) {
      for (const length of LENGTHS) {
        const board = writeStoryboard(idea.id, length, 'Training');
        expect(board.scenes).toHaveLength(sceneCount(length));
        expect(board.scenes[0].kind).toBe('title');
        expect(board.scenes.at(-1)?.kind).toBe('end-card');
        expect(board.version).toBe(1);
        expect(board.changed).toEqual([]);
      }
    }
  });

  it('keeps every sample inside its word budget and near its length', () => {
    for (const idea of IDEAS) {
      for (const length of LENGTHS) {
        const board = writeStoryboard(idea.id, length, 'Calm');
        const words = board.scenes.reduce((n, s) => n + countWords(s.vo), 0);
        expect(words).toBeLessThanOrEqual(wordBudget(length));
        expect(totalSeconds(board)).toBeLessThanOrEqual(length);
      }
    }
  });

  it('gives scenes unique ids and increasing offsets', () => {
    const board = writeStoryboard(IDEAS[0].id, 60, 'Training');
    expect(new Set(board.scenes.map(s => s.id)).size).toBe(board.scenes.length);
    const offsets = sceneOffsets(board);
    expect(offsets[0]).toBe(0);
    for (let i = 1; i < offsets.length; i++) expect(offsets[i]).toBeGreaterThan(offsets[i - 1]);
  });

  it('falls back to the first idea for an unknown id', () => {
    expect(writeStoryboard('nope', 30, 'Calm').ideaId).toBe(IDEAS[0].id);
  });
});

describe('timestamps', () => {
  it('parses m:ss and rejects everything else', () => {
    expect(parseTimestamp('0:12')).toBe(12);
    expect(parseTimestamp('1:05')).toBe(65);
    expect(parseTimestamp('12')).toBeNull();
    expect(parseTimestamp('0:75')).toBeNull();
    expect(parseTimestamp('abc')).toBeNull();
    expect(parseTimestamp('')).toBeNull();
  });

  it('formats seconds back to m:ss', () => {
    expect(formatTimestamp(65)).toBe('1:05');
    expect(formatTimestamp(0)).toBe('0:00');
    expect(formatTimestamp(-4)).toBe('0:00');
  });

  it('finds the scene on screen at a second, clamping past the end', () => {
    const board = writeStoryboard(IDEAS[0].id, 45, 'Training');
    const offsets = sceneOffsets(board);
    expect(sceneAt(board, 0).id).toBe(board.scenes[0].id);
    expect(sceneAt(board, offsets[2]).id).toBe(board.scenes[2].id);
    expect(sceneAt(board, 9999).id).toBe(board.scenes.at(-1)?.id);
  });
});

describe('revising', () => {
  const board = writeStoryboard(IDEAS[0].id, 45, 'Training');
  const offsets = sceneOffsets(board);

  it('a timestamped note re-voices only the scene it points at', () => {
    const next = reviseStoryboard(board, [{ id: 'n1', text: 'slower here', at: offsets[1] + 1 }]);

    expect(next.version).toBe(2);
    expect(next.changed).toEqual([board.scenes[1].id]);
    expect(next.scenes[1].take).toBe(2);
    expect(next.scenes.filter(s => s.take === 1)).toHaveLength(board.scenes.length - 1);
  });

  it('two notes on the same scene re-voice it once', () => {
    const next = reviseStoryboard(board, [
      { id: 'a', text: 'x', at: offsets[1] },
      { id: 'b', text: 'y', at: offsets[1] + 1 },
    ]);
    expect(next.changed).toHaveLength(1);
    expect(next.scenes[1].take).toBe(2);
  });

  it('a note with no timestamp re-voices everything', () => {
    const next = reviseStoryboard(board, [{ id: 'n', text: 'warmer tone', at: null }]);
    expect(next.changed).toEqual(board.scenes.map(s => s.id));
  });

  it('no notes, or only blank ones, changes nothing', () => {
    expect(reviseStoryboard(board, [])).toBe(board);
    expect(reviseStoryboard(board, [{ id: 'n', text: '   ', at: 3 }])).toBe(board);
  });

  it('does not mutate the previous version', () => {
    const before = JSON.stringify(board);
    reviseStoryboard(board, [{ id: 'n', text: 'x', at: null }]);
    expect(JSON.stringify(board)).toBe(before);
  });
});

describe('the run', () => {
  const runToEnd = (run: Run) => {
    let r = run;
    const visited: string[] = [];
    for (let i = 0; i < 100 && r.status !== 'succeeded'; i++) {
      if (!visited.includes(r.step)) visited.push(r.step);
      r = advanceRun(r);
    }
    return { run: r, visited };
  };

  it('walks script, storyboard, narration, captions, render in order and succeeds', () => {
    const { run, visited } = runToEnd(NEW_RUN);
    expect(visited).toEqual([...RUN_STEPS]);
    expect(run.status).toBe('succeeded');
    expect(run.step).toBe('render');
  });

  it('starts queued, then runs', () => {
    expect(advanceRun(NEW_RUN)).toMatchObject({ status: 'running', step: 'script', progress: 0 });
  });

  it('a failed run stays put until retried, then resumes the same step', () => {
    const failed = failRun({ step: 'render', status: 'running', progress: 50, attempt: 1 });
    expect(advanceRun(failed)).toBe(failed);

    const retried = retryRun(failed);
    expect(retried).toEqual({ step: 'render', status: 'running', progress: 0, attempt: 2 });
    expect(runToEnd(retried).run.status).toBe('succeeded');
  });

  it('ignores a retry or a failure that does not apply', () => {
    expect(retryRun(NEW_RUN)).toBe(NEW_RUN);
    expect(failRun(NEW_RUN)).toBe(NEW_RUN);
    const done = runToEnd(NEW_RUN).run;
    expect(advanceRun(done)).toBe(done);
  });

  it('reports each step as done, current, failed or waiting', () => {
    const run: Run = { step: 'voice', status: 'running', progress: 10, attempt: 1 };
    expect(RUN_STEPS.map(s => stepState(run, s))).toEqual(['done', 'done', 'current', 'waiting', 'waiting']);
    expect(stepState(failRun(run), 'voice')).toBe('failed');
    expect(RUN_STEPS.map(s => stepState(runToEnd(NEW_RUN).run, s))).toEqual(['done', 'done', 'done', 'done', 'done']);
  });
});

describe('narration and captions', () => {
  const board = writeStoryboard(IDEAS[0].id, 45, 'Training');

  it('reports one clip per scene, and exactly one made twice in a first version', () => {
    const report = narrationReport(board);
    expect(report.map(c => c.sceneId)).toEqual(board.scenes.map(s => s.id));
    expect(report.filter(c => c.takes === 2)).toHaveLength(1);
    expect(report.every(c => !c.reused)).toBe(true);
    expect(narrationReport(board)).toEqual(report);
  });

  it('a revision voices only the changed scenes and reuses the rest', () => {
    const revised = reviseStoryboard(board, [{ id: 'n', text: 'slower', at: 0 }]);
    const report = narrationReport(revised);
    expect(report.filter(c => !c.reused).map(c => c.sceneId)).toEqual(revised.changed);
    expect(report.every(c => c.takes === 1)).toBe(true);
  });

  it('splits narration into sentences and keeps the punctuation', () => {
    expect(splitSentences('Open the job. Check the date! Done?')).toEqual(['Open the job.', 'Check the date!', 'Done?']);
    expect(splitSentences('no full stop')).toEqual(['no full stop']);
    expect(splitSentences('')).toEqual([]);
  });

  it('cues cover the video in order with no gaps, and carry every sentence', () => {
    const cues = buildCues(board);
    expect(cues[0].start).toBe(0);
    for (let i = 1; i < cues.length; i++) expect(cues[i].start).toBeGreaterThanOrEqual(cues[i - 1].start);
    expect(cues[cues.length - 1].end).toBeCloseTo(totalSeconds(board), 0);
    expect(cues.map(c => c.text).join(' ')).toBe(board.scenes.flatMap(s => splitSentences(s.vo)).join(' '));
  });

  it('writes times the way a caption file does', () => {
    expect(formatCueTime(0)).toBe('00:00.0');
    expect(formatCueTime(12.4)).toBe('00:12.4');
    expect(formatCueTime(75.96)).toBe('01:16.0');
  });

  it('finds the cue being spoken, and holds the last one at the very end', () => {
    const cues = buildCues(board);
    expect(cueAt(cues, cues[1].start)).toBe(cues[1]);
    expect(cueAt(cues, 9999)).toBe(cues[cues.length - 1]);
    expect(cueAt([], 1)).toBeNull();
  });
});
