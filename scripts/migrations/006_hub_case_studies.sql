-- 006_hub_case_studies.sql
--
-- Section rows for the four Hub case studies at /work:
--   /work/timeline   Construction Timeline
--   /work/billing    Progress Billing
--   /work/studio     Video Studio
--   /work/telegram   Telegram Pipeline
--
-- EXPAND ONLY. Four INSERTs into `sections`, nothing else.
--
-- Seeded HIDDEN. isDemoVisible() fails closed, so until a row exists and is
-- switched on in /edit/sections the route 404s, the card is absent from /work
-- and the home page, and the URL is left out of the sitemap. Applying this
-- migration therefore publishes nothing by itself.
--
-- DO UPDATE touches only `label`: re-running must never un-hide or re-hide a
-- section that was switched in the admin.
--
-- Rollback (only while all four are still hidden and unused):
--   DELETE FROM sections
--   WHERE id IN ('demo_timeline','demo_billing','demo_studio','demo_telegram');

INSERT INTO sections (id, label, visible, sort_order) VALUES
  ('demo_timeline', 'Construction Timeline demo', false, 12),
  ('demo_billing',  'Progress Billing demo',      false, 13),
  ('demo_studio',   'Video Studio demo',          false, 14),
  ('demo_telegram', 'Telegram Pipeline demo',     false, 15)
ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label;
