// Two-channel inverse sampling map: red moves the source X and green the Y.
// The centre is a swirl; the outer edge is exactly neutral, not a visible lens.
export function createCloudGravityMap(): string | undefined {
  const size = 160;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const field = ctx.createImageData(size, size);
  const smooth = (x: number, a: number, b: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const channel = (delta: number) => Math.round(128 + 255 * Math.max(-.5, Math.min(.498, delta)));

  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + .5) / size * 2 - 1;
      const y = (j + .5) / size * 2 - 1;
      const r = Math.hypot(x, y);
      const pull = (1 - smooth(r, .54, .99)) * smooth(r, .05, .23);
      const angle = 1.48 * pull;
      const cs = Math.cos(angle), sn = Math.sin(angle);
      // Read a point from farther out to pull its colour toward the centre.
      const radial = 1 + .38 * pull;
      const at = (j * size + i) * 4;
      field.data[at] = channel(((cs * x - sn * y) * radial - x) * .74);
      field.data[at + 1] = channel(((sn * x + cs * y) * radial - y) * .74);
      field.data[at + 2] = 128;
      field.data[at + 3] = 255;
    }
  }
  ctx.putImageData(field, 0, 0);
  return canvas.toDataURL("image/png");
}
