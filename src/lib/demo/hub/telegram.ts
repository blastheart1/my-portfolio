/**
 * Telegram Pipeline demo: how a job-site video gets filed, with no UI.
 *
 * Crews post videos to group chats. Each one has to land on the right
 * project's timeline, or wait for a person. The rule that matters: evidence is
 * tried strongest first, a weaker rung runs only when the one above found
 * nothing, and anything ambiguous goes to a review tray instead of being
 * guessed. Projects, people and messages here are invented.
 */

export interface DemoProject {
  id: string;
  name: string;
}

export const PROJECTS: readonly DemoProject[] = [
  { id: 'alder', name: 'Alder residence' },
  { id: 'birch', name: 'Birch residence' },
  { id: 'cedar', name: 'Cedar residence' },
];

export type BuildStage = 'excavation' | 'rebar' | 'shell' | 'decking' | 'plaster' | 'indeterminate';

export interface InboundVideo {
  id: string;
  /** Telegram's own update id. A repeat is a redelivery, not a new video. */
  updateId: number;
  sender: string;
  chat: string;
  /** Set when the chat is dedicated to one project. */
  chatProject?: string;
  caption: string;
  /** Projects the caption names outright. */
  captionProjects: string[];
  /** A saved, human-made nickname that resolves to exactly one project. */
  aliasProject?: string;
  /** Weaker hints from the spoken description: an address, a landmark. */
  descriptionSignals: string[];
  sizeMb: number;
  /** Fingerprint: equal fingerprints are the same clip posted twice. */
  clip: string;
  /** What the vision model reported. */
  stage: BuildStage;
  summary: string;
}

export const LARGE_FILE_MB = 20;

export type StepResult = 'pass' | 'match' | 'none' | 'stop';

export interface TraceStep {
  id: 'received' | 'size' | 'analysis' | 'duplicate' | 'chat' | 'caption' | 'alias' | 'description' | 'tray';
  label: string;
  result: StepResult;
  detail: string;
}

export type TrayReason = 'ambiguous' | 'no-evidence' | 'one-signal' | 'suggestion';

export const TRAY_REASON_LABEL: Record<TrayReason, string> = {
  ambiguous: 'Ambiguous',
  'no-evidence': 'No caption',
  'one-signal': 'One signal',
  suggestion: 'Suggested',
};

export type Outcome =
  | { kind: 'filed'; projectId: string; via: string }
  | { kind: 'duplicate'; ofVideoId: string }
  | { kind: 'redelivery' }
  | { kind: 'tray'; reason: TrayReason; suggestion?: string; candidates: string[] };

export interface Decision {
  outcome: Outcome;
  trace: TraceStep[];
}

export interface PipelineMemory {
  seenUpdateIds: number[];
  /** clip fingerprint -> id of the video that already holds it */
  storedClips: Record<string, string>;
}

export const EMPTY_MEMORY: PipelineMemory = { seenUpdateIds: [], storedClips: {} };

const projectName = (id: string) => PROJECTS.find(p => p.id === id)?.name ?? id;
const unique = (ids: string[]) => [...new Set(ids)];

/**
 * Decides where one video goes.
 *
 * Pure: the same video and memory always give the same decision. Memory is
 * returned rather than mutated, so a retry cannot double-count.
 */
export function fileVideo(video: InboundVideo, memory: PipelineMemory): { decision: Decision; memory: PipelineMemory } {
  const trace: TraceStep[] = [];
  const done = (outcome: Outcome, next: PipelineMemory = memory) => ({ decision: { outcome, trace }, memory: next });

  if (memory.seenUpdateIds.includes(video.updateId)) {
    trace.push({ id: 'received', label: 'Webhook', result: 'stop', detail: 'This update id was already processed. Telegram redelivered it, so it is skipped.' });
    return done({ kind: 'redelivery' });
  }
  const seen: PipelineMemory = { ...memory, seenUpdateIds: [...memory.seenUpdateIds, video.updateId] };
  trace.push({ id: 'received', label: 'Webhook', result: 'pass', detail: 'New update. Message saved, video queued for analysis.' });

  trace.push(
    video.sizeMb > LARGE_FILE_MB
      ? { id: 'size', label: 'Size lane', result: 'pass', detail: `${video.sizeMb} MB is over the ${LARGE_FILE_MB} MB bot limit. A separate worker fetches it and hands it back to the same filing rules.` }
      : { id: 'size', label: 'Size lane', result: 'pass', detail: `${video.sizeMb} MB. Small enough for the bot to fetch directly.` }
  );

  trace.push({ id: 'analysis', label: 'Video analysis', result: 'pass', detail: `Model reports stage "${video.stage}". ${video.summary} Caption and chat text reach the model fenced as untrusted input.` });

  const original = seen.storedClips[video.clip];
  if (original && original !== video.id) {
    trace.push({ id: 'duplicate', label: 'Duplicate check', result: 'stop', detail: 'Same clip as one already stored. It is linked to the original, not filed twice.' });
    return done({ kind: 'duplicate', ofVideoId: original }, seen);
  }
  const stored: PipelineMemory = { ...seen, storedClips: { ...seen.storedClips, [video.clip]: video.id } };
  trace.push({ id: 'duplicate', label: 'Duplicate check', result: 'pass', detail: 'No stored clip matches this one.' });

  const captionProjects = unique(video.captionProjects);
  const file = (projectId: string, via: string) => done({ kind: 'filed', projectId, via }, stored);

  // A caption naming two projects is a refusal, and it is final: no weaker
  // rung is allowed to overrule a human who wrote two names.
  if (captionProjects.length > 1) {
    trace.push({ id: 'caption', label: 'Caption', result: 'stop', detail: `Names ${captionProjects.map(projectName).join(' and ')}. Two projects is a refusal, and no weaker evidence may break the tie.` });
    trace.push({ id: 'tray', label: 'Review tray', result: 'stop', detail: 'Waits for a person, with both names shown.' });
    return done({ kind: 'tray', reason: 'ambiguous', candidates: captionProjects }, stored);
  }

  if (video.chatProject) {
    if (captionProjects.length === 1 && captionProjects[0] !== video.chatProject) {
      trace.push({ id: 'chat', label: 'Project chat', result: 'stop', detail: `Posted in the ${projectName(video.chatProject)} chat, but the caption names ${projectName(captionProjects[0])}. The two disagree.` });
      trace.push({ id: 'tray', label: 'Review tray', result: 'stop', detail: 'Waits for a person, with both names shown.' });
      return done({ kind: 'tray', reason: 'ambiguous', candidates: [video.chatProject, captionProjects[0]] }, stored);
    }
    trace.push({ id: 'chat', label: 'Project chat', result: 'match', detail: `Posted in the dedicated ${projectName(video.chatProject)} chat. Strongest evidence there is.` });
    return file(video.chatProject, 'project chat');
  }
  trace.push({ id: 'chat', label: 'Project chat', result: 'none', detail: 'A shared crew chat, so the chat itself says nothing about the project.' });

  if (captionProjects.length === 1) {
    trace.push({ id: 'caption', label: 'Caption', result: 'match', detail: `Names ${projectName(captionProjects[0])} and nothing else.` });
    return file(captionProjects[0], 'caption');
  }
  trace.push({ id: 'caption', label: 'Caption', result: 'none', detail: video.caption ? 'Names no project.' : 'No caption.' });

  if (video.aliasProject) {
    trace.push({ id: 'alias', label: 'Saved alias', result: 'match', detail: `A nickname a person saved earlier resolves to ${projectName(video.aliasProject)} only.` });
    return file(video.aliasProject, 'saved alias');
  }
  trace.push({ id: 'alias', label: 'Saved alias', result: 'none', detail: 'No saved nickname matches.' });

  const signals = unique(video.descriptionSignals);
  const agreeing = video.descriptionSignals.length >= 2 && signals.length === 1;
  if (agreeing) {
    trace.push({ id: 'description', label: 'Description signals', result: 'match', detail: `Two separate hints in the video point at ${projectName(signals[0])}. Enough to suggest, never enough to file.` });
    trace.push({ id: 'tray', label: 'Review tray', result: 'stop', detail: 'Shown with the suggestion and its evidence. One click confirms it.' });
    return done({ kind: 'tray', reason: 'suggestion', suggestion: signals[0], candidates: signals }, stored);
  }
  if (signals.length > 1) {
    trace.push({ id: 'description', label: 'Description signals', result: 'stop', detail: 'The hints point at different projects.' });
    trace.push({ id: 'tray', label: 'Review tray', result: 'stop', detail: 'Waits for a person, with both names shown.' });
    return done({ kind: 'tray', reason: 'ambiguous', candidates: signals }, stored);
  }
  if (signals.length === 1) {
    trace.push({ id: 'description', label: 'Description signals', result: 'none', detail: 'Only one hint. A single weak signal is not acted on.' });
    trace.push({ id: 'tray', label: 'Review tray', result: 'stop', detail: 'Waits for a person. The near-miss is listed.' });
    return done({ kind: 'tray', reason: 'one-signal', candidates: signals }, stored);
  }

  trace.push({ id: 'description', label: 'Description signals', result: 'none', detail: 'Nothing in the video identifies a project.' });
  trace.push({ id: 'tray', label: 'Review tray', result: 'stop', detail: 'Waits for a person.' });
  return done({ kind: 'tray', reason: 'no-evidence', candidates: [] }, stored);
}

/** Runs a batch oldest first, carrying memory between videos. */
export function runBatch(videos: InboundVideo[]): Record<string, Decision> {
  let memory = EMPTY_MEMORY;
  const out: Record<string, Decision> = {};
  for (const video of videos) {
    const result = fileVideo(video, memory);
    memory = result.memory;
    out[video.id] = result.decision;
  }
  return out;
}

export const INBOX: readonly InboundVideo[] = [
  {
    id: 'v1', updateId: 5001, sender: 'Crew lead', chat: 'Alder residence · build', chatProject: 'alder',
    caption: 'Dig finished, ready for steel', captionProjects: [], descriptionSignals: [],
    sizeMb: 14, clip: 'clip-a', stage: 'excavation', summary: 'Excavation looks complete; no steel on site yet.',
  },
  {
    id: 'v2', updateId: 5002, sender: 'Site supervisor', chat: 'Field crew', 
    caption: 'Birch residence shell after shotcrete', captionProjects: ['birch'], descriptionSignals: [],
    sizeMb: 48, clip: 'clip-b', stage: 'shell', summary: 'Shell is shot; forms still in place.',
  },
  {
    id: 'v3', updateId: 5003, sender: 'Plumber', chat: 'Field crew',
    caption: 'Alder or Birch? Pressure test passed at one of them', captionProjects: ['alder', 'birch'], descriptionSignals: [],
    sizeMb: 9, clip: 'clip-c', stage: 'rebar', summary: 'Gauge holding pressure; plumbing runs visible.',
  },
  {
    id: 'v4', updateId: 5004, sender: 'Crew lead', chat: 'Field crew',
    caption: 'the corner lot', captionProjects: [], aliasProject: 'cedar', descriptionSignals: [],
    sizeMb: 11, clip: 'clip-d', stage: 'decking', summary: 'Deck forms set along two sides.',
  },
  {
    id: 'v5', updateId: 5005, sender: 'Finisher', chat: 'Field crew',
    caption: '', captionProjects: [], descriptionSignals: ['cedar', 'cedar'],
    sizeMb: 17, clip: 'clip-e', stage: 'plaster', summary: 'Narration mentions the street and the neighbour’s fence.',
  },
  {
    id: 'v6', updateId: 5006, sender: 'Site supervisor', chat: 'Admin chat',
    caption: 'fwd', captionProjects: [], descriptionSignals: [],
    sizeMb: 48, clip: 'clip-b', stage: 'shell', summary: 'Shell is shot; forms still in place.',
  },
  {
    id: 'v7', updateId: 5007, sender: 'Helper', chat: 'Field crew',
    caption: '', captionProjects: [], descriptionSignals: [],
    sizeMb: 6, clip: 'clip-g', stage: 'indeterminate', summary: 'Truck bed and tools. No site features visible.',
  },
];
