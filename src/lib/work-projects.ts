import type { DemoSectionId } from '@/lib/content-queries';

/**
 * The case studies at /work.
 *
 * Each entry pairs a public slug with the section id that gates it, so the
 * admin toggle and the route agree by construction rather than by a lookup
 * table someone has to remember to update.
 *
 * Content lives here rather than in the database: unlike projects or services,
 * these are written prose tied to a specific hand-built page, not rows anyone
 * would edit from /edit. The section toggle is the part that needs to be
 * dynamic, and it is.
 */

export interface WorkProject {
  slug: string;
  sectionId: DemoSectionId;
  title: string;
  /** One line for the index card. */
  tagline: string;
  /** Longer framing for the case-study header and page metadata. */
  summary: string;
  tech: string[];
  /** The live application, where one exists separately from the demo. */
  liveUrl?: string;
  repoUrl?: string;
}

export const WORK_PROJECTS: WorkProject[] = [
  {
    slug: 'timeline',
    sectionId: 'demo_timeline',
    title: 'Construction Timeline',
    tagline: 'A build schedule that replans itself: slip one phase, or leave a permit open, and see what moves.',
    summary:
      'Built for a pool construction business that runs dozens of jobs at once. Phases run in a fixed order on working days, a delay cascades to everything after it, and a gate such as a permit or a failed inspection blocks the phases it covers plus whatever depends on them. A blocked job shows no finish date, because any date would be a guess. In the demo you type a site update in plain words, a model reads it, and the same rules replan one invented project.',
    tech: ['Next.js', 'TypeScript', 'Postgres', 'Scheduling rules', 'Working-day calendar'],
  },
  {
    slug: 'billing',
    sectionId: 'demo_billing',
    title: 'Progress Billing',
    tagline: 'Vendors are paid for what is finished. Record a percentage, approve it, and watch which number moves when.',
    summary:
      'Vendor payments on a construction job follow progress, not invoices. A project manager records how far each line has got, the figure is held as entered until Accounting approves it, and only approved progress is billable. Percentages never go backwards, money is integer cents with one rounding rule, and a week can never be half recorded. In the demo a model reads percentages out of a progress note and the rules decide what is allowed, on invented vendors and amounts.',
    tech: ['Next.js', 'TypeScript', 'Postgres', 'Integer-cent arithmetic', 'Approval workflow'],
  },
  {
    slug: 'studio',
    sectionId: 'demo_studio',
    title: 'Video Studio',
    tagline: 'An idea becomes a narrated explainer video, and feedback re-voices only the scene it points at.',
    summary:
      'An internal tool that turns a short brief into a training video: a model writes a storyboard inside a word budget, each scene is voiced, frames are rendered, and the result is reviewed with timestamped notes. A run is stored as plain data and advanced one step at a time, so it survives a closed tab and retries from the step that failed. In the demo a model writes the storyboard from your brief; the voice and render steps are simulated.',
    tech: ['Next.js', 'TypeScript', 'Anthropic Claude', 'Text to speech', 'Resumable job runs'],
  },
  {
    slug: 'telegram',
    sectionId: 'demo_telegram',
    title: 'Telegram Pipeline',
    tagline: 'Job-site videos posted to group chats, filed on the right project, or handed to a person with the reason.',
    summary:
      'Crews post videos to Telegram all day, and each one belongs on a specific project. The pipeline tries evidence strongest first: the chat it was posted in, the caption, a saved alias, then hints in the narration. A weaker rung runs only when the one above found nothing, weak evidence can suggest but never file, and anything ambiguous waits in a review tray. Redelivered updates and re-posted clips are recognised and skipped. In the demo a model looks at a sample frame, and those rules file it alongside seven invented messages.',
    tech: ['Next.js', 'TypeScript', 'Telegram Bot API', 'Video understanding model', 'Postgres queue'],
  },
  {
    slug: 'relay',
    sectionId: 'demo_relay',
    title: 'Relay',
    tagline: 'Turns a spoken voice note into a ready-to-send email, with an auditor checking it.',
    summary:
      'A voice note goes in, a drafted email comes out in the sender’s own voice. One model writes the draft and a second, from a different vendor, audits it for claims the transcript does not support. If the audit fails, the draft is regenerated once. Anything inferred is flagged in the interface, and nothing sends without a person approving it.',
    tech: ['Next.js', 'TypeScript', 'Whisper', 'OpenAI', 'Anthropic Claude', 'Neon Postgres'],
  },
  {
    slug: 'automation',
    sectionId: 'automation_lab',
    title: 'Automation Lab',
    tagline: 'Three real workflows, showing which steps are rules and which need a model.',
    summary:
      'Sanitized versions of automations built for live businesses. Each flow is broken into its steps, with deterministic rules and model-backed decisions marked differently, because choosing correctly between the two is most of the work and the part that decides whether an automation survives contact with production.',
    tech: ['Workflow design', 'API integration', 'Decision automation'],
  },
];

export function findWorkProject(slug: string): WorkProject | undefined {
  return WORK_PROJECTS.find(p => p.slug === slug);
}
