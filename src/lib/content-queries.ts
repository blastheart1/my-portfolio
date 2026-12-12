import { getSql } from './neon';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface SectionRow {
  id: string;
  label: string;
  visible: boolean;
  sort_order: number;
}

export interface ContentRow {
  field_key: string;
  field_value: string | null;
}

export interface ExperienceEntry {
  id: string;
  track: string;
  role: string;
  company: string;
  description: string | null;
  start_date: string;
  end_date: string | null;
  sort_order: number;
  visible: boolean;
  detail_body: string | null;
}

export interface ServiceTier {
  id: string;
  name: string;
  tagline: string | null;
  outcome: string | null;
  price_php: number | null;
  price_usd: number | null;
  features: string[];
  is_popular: boolean;
  sort_order: number;
  visible: boolean;
}

export interface MediaAsset {
  id: string;
  label: string;
  url: string;
  blob_pathname: string | null;
  mime_type: string | null;
  size_bytes: number | null;
}

type Row = Record<string, unknown>;

// ─── Section Visibility ───────────────────────────────────────────────────────

/**
 * Sections that gate a demo calling a paid provider, rather than editorial
 * copy. These resolve fail-closed; see isDemoVisible.
 */
export const DEMO_SECTION_IDS = [
  'demo_relay',
  'demo_resume_ai',
  'automation_lab',
  'demo_timeline',
  'demo_billing',
  'demo_studio',
  'demo_telegram',
] as const;

export type DemoSectionId = (typeof DEMO_SECTION_IDS)[number];

export async function getSectionVisibility(): Promise<Record<string, boolean>> {
  try {
    const sql = getSql();
    const rows = (await sql`SELECT id, visible FROM sections ORDER BY sort_order`) as Row[];
    return Object.fromEntries(rows.map((r) => [r.id as string, r.visible as boolean]));
  } catch {
    // Editorial sections stay visible: a database hiccup must not blank the
    // site's actual content, and page.tsx reads this as `!== false`.
    //
    // The demo ids are listed explicitly as false rather than left out. Absence
    // would also read as hidden through `!== false`, but only by accident, and
    // the next person to add a demo would have no signal that omission was
    // load-bearing.
    return {
      hero: true, about: true, experience: true, skills: true,
      projects: true, services: true, blog: true, contact: true,
      ...Object.fromEntries(DEMO_SECTION_IDS.map((id) => [id, false])),
    };
  }
}

/**
 * Whether a demo section may be served.
 *
 * Deliberately the inverse of the `visibility[id] !== false` rule the home page
 * uses. An unknown or unreadable editorial section should still render; an
 * unknown or unreadable *demo* must not, because these routes spend money and
 * their quota counters live in the same database that just failed to answer.
 *
 * Absent row, unknown id, or a thrown query all mean hidden.
 */
export async function isDemoVisible(id: string): Promise<boolean> {
  if (!(DEMO_SECTION_IDS as readonly string[]).includes(id)) return false;

  try {
    const sql = getSql();
    const rows = (await sql`SELECT visible FROM sections WHERE id = ${id}`) as Row[];
    return rows[0]?.visible === true;
  } catch {
    return false;
  }
}

// ─── Section Content ──────────────────────────────────────────────────────────

export async function getSectionContent(
  sectionId: string
): Promise<Record<string, string>> {
  try {
    const sql = getSql();
    const rows = (await sql`
      SELECT field_key, field_value
      FROM section_content
      WHERE section_id = ${sectionId}
    `) as Row[];
    return Object.fromEntries(
      rows.map((r) => [r.field_key as string, (r.field_value as string | null) ?? ''])
    );
  } catch {
    return {};
  }
}

// ─── Experience ───────────────────────────────────────────────────────────────

export async function getExperienceEntries(): Promise<ExperienceEntry[]> {
  try {
    const sql = getSql();
    return (await sql`
      SELECT * FROM experience_entries
      WHERE visible = true
      ORDER BY start_date DESC, sort_order ASC
    `) as unknown as ExperienceEntry[];
  } catch {
    return [];
  }
}

// ─── Services ────────────────────────────────────────────────────────────────

export async function getServiceTiers(): Promise<ServiceTier[]> {
  try {
    const sql = getSql();
    return (await sql`
      SELECT * FROM service_tiers
      WHERE visible = true
      ORDER BY sort_order ASC
    `) as unknown as ServiceTier[];
  } catch {
    return [];
  }
}

// ─── Media ───────────────────────────────────────────────────────────────────

export async function getMediaAsset(label: string): Promise<MediaAsset | null> {
  try {
    const sql = getSql();
    const rows = (await sql`
      SELECT * FROM media_assets WHERE label = ${label} LIMIT 1
    `) as unknown as MediaAsset[];
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

export async function getAllMediaAssets(): Promise<MediaAsset[]> {
  try {
    const sql = getSql();
    return (await sql`SELECT * FROM media_assets ORDER BY created_at DESC`) as unknown as MediaAsset[];
  } catch {
    return [];
  }
}

// ─── Site Settings ───────────────────────────────────────────────────────────

// ─── Section Headings (all sections, single query) ───────────────────────────

export interface SectionHeadings {
  heading: string;
  subheading: string;
}

export async function getAllSectionHeadings(): Promise<Record<string, SectionHeadings>> {
  try {
    const sql = getSql();
    const rows = (await sql`
      SELECT section_id, field_key, field_value
      FROM section_content
      WHERE field_key IN ('heading', 'subheading')
    `) as Row[];

    const result: Record<string, SectionHeadings> = {};
    for (const row of rows) {
      const sid = row.section_id as string;
      const key = row.field_key as string;
      const val = (row.field_value as string | null) ?? '';
      if (!result[sid]) result[sid] = { heading: '', subheading: '' };
      if (key === 'heading') result[sid].heading = val;
      if (key === 'subheading') result[sid].subheading = val;
    }
    return result;
  } catch {
    return {};
  }
}

export async function getSplashVersion(): Promise<number> {
  try {
    const sql = getSql();
    type Row = { field_value: string | null };
    const rows = (await sql`
      SELECT field_value FROM section_content
      WHERE section_id = 'settings' AND field_key = 'splash_version'
      LIMIT 1
    `) as unknown as Row[];
    if (!rows.length) return 1;
    return parseInt(rows[0].field_value ?? '1', 10) || 1;
  } catch {
    return 1;
  }
}

// ─── Projects ────────────────────────────────────────────────────────────────

export interface ProjectRow {
  id: string;
  title: string;
  description: string | null;
  tech: string[];
  link: string | null;
  image_url: string | null;
  sort_order: number;
  visible: boolean;
}

export async function getProjects(): Promise<ProjectRow[]> {
  try {
    const sql = getSql();
    return (await sql`
      SELECT * FROM projects
      WHERE visible = true
      ORDER BY sort_order ASC
    `) as unknown as ProjectRow[];
  } catch {
    return [];
  }
}

export async function getAllProjects(): Promise<ProjectRow[]> {
  const sql = getSql();
  return (await sql`SELECT * FROM projects ORDER BY sort_order ASC`) as unknown as ProjectRow[];
}

export async function getSplashEnabled(): Promise<boolean> {
  try {
    const sql = getSql();
    type Row = { field_value: string | null };
    const rows = (await sql`
      SELECT field_value FROM section_content
      WHERE section_id = 'settings' AND field_key = 'splash_enabled'
      LIMIT 1
    `) as unknown as Row[];
    if (!rows.length) return true; // default on if no setting exists
    return rows[0].field_value !== 'false';
  } catch {
    return true; // default on if DB unavailable
  }
}

// ─── Admin helpers ─────────────────────────────────────────────────────────

export async function getAllSections(): Promise<SectionRow[]> {
  const sql = getSql();
  return (await sql`SELECT * FROM sections ORDER BY sort_order`) as unknown as SectionRow[];
}

export async function getAllExperienceEntries(): Promise<ExperienceEntry[]> {
  const sql = getSql();
  return (await sql`
    SELECT * FROM experience_entries ORDER BY start_date DESC, sort_order ASC
  `) as unknown as ExperienceEntry[];
}

export async function getAllServiceTiers(): Promise<ServiceTier[]> {
  const sql = getSql();
  return (await sql`SELECT * FROM service_tiers ORDER BY sort_order ASC`) as unknown as ServiceTier[];
}
