// @vitest-environment node
import { describe, it, expect } from 'vitest';
import sharp from 'sharp';

import Image, { MAX_BYTES, contentType, size } from '../opengraph-image';

/**
 * The homepage card is what a pasted link looks like. Previews built on a
 * phone drop an image that is too heavy, so its weight is a requirement, not
 * a nicety.
 */
describe('homepage preview image', () => {
  it('is a JPEG at the standard card size, light enough for phone-side previews', async () => {
    const res = await Image();
    const bytes = Buffer.from(await res.arrayBuffer());
    const meta = await sharp(bytes).metadata();

    expect(res.headers.get('content-type')).toBe(contentType);
    expect(meta.format).toBe('jpeg');
    expect({ width: meta.width, height: meta.height }).toEqual(size);
    expect(bytes.length).toBeLessThan(MAX_BYTES);
    // Heavier than the plain fallback card could ever be: the artwork is in it.
    expect(bytes.length).toBeGreaterThan(40_000);
  }, 30_000);
});
