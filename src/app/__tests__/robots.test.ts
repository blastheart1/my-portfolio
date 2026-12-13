import { describe, it, expect } from 'vitest';

import robots from '../robots';

/**
 * Link previews on Facebook, X, LinkedIn and chat apps are built by crawlers
 * that obey robots.txt. The preview image for every page except the homepage
 * is drawn by /api/og, so that one path has to stay open while the rest of
 * /api stays closed.
 */
describe('robots', () => {
  const rules = [robots().rules].flat();

  it('lets every crawler fetch the link-preview image', () => {
    for (const rule of rules) expect([rule.allow].flat()).toContain('/api/og');
  });

  it('still keeps the rest of /api and the admin out of every index', () => {
    for (const rule of rules) {
      expect([rule.disallow].flat()).toEqual(expect.arrayContaining(['/api/', '/edit/']));
    }
  });

  it('has a rule for everyone, not only the named crawlers', () => {
    expect(rules.some(rule => rule.userAgent === '*')).toBe(true);
  });
});
