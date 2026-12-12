/**
 * The displacement map for the cursor: a pull towards the centre.
 *
 * Same encoding as the navbar's glass map (red and green are x and y offsets
 * into the scene behind, 128 is "no offset"), but a different shape. The
 * navbar bends light at its rim and leaves the middle alone. This one does
 * the opposite: nothing at the rim, so the lens has no visible edge, and more
 * and more towards the middle, so the page looks drawn into the dot.
 *
 * Each pixel samples the scene from further out along its own radius, which
 * is what squeezes the content inwards. A small sideways component turns the
 * pull into a slight spiral.
 */
export function suctionOffset(x: number, y: number): { dx: number; dy: number } {
  const r = Math.hypot(x, y);
  if (r >= 1 || r === 0) return { dx: 0, dy: 0 };
  // Zero at the rim with zero slope, so there is no seam; strongest close in.
  const pull = (1 - r) * (1 - r) * (0.35 + 0.65 * (1 - r));
  const ux = x / r, uy = y / r;
  const swirl = 0.38 * pull;
  return { dx: ux * pull - uy * swirl, dy: uy * pull + ux * swirl };
}

/** Renders the map as a PNG data URL. Returns undefined where canvas is unavailable. */
export function createSuctionMap(size: number): string | undefined {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const img = ctx.createImageData(size, size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const { dx, dy } = suctionOffset(((i + .5) / size) * 2 - 1, ((j + .5) / size) * 2 - 1);
      const s = (j * size + i) * 4;
      img.data[s] = Math.round(128 + 127 * dx);
      img.data[s + 1] = Math.round(128 + 127 * dy);
      img.data[s + 2] = 128;
      img.data[s + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}
