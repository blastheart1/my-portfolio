/**
 * A neutral face with a curved optical bevel at the edges. Red and green
 * encode offsets in the scene behind the glass; there is no effect on labels.
 */
/**
 * `density` is map pixels per CSS pixel. The default suits the navbar; a
 * surface with a wide, strongly curved rim needs more or the bend shows steps.
 */
export function createNavGlassMap(width: number, height: number, radius: number, bevel: number, density = .6): string | undefined {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(24, Math.min(density > .6 ? 512 : 128, Math.round(width * density)));
  canvas.height = Math.max(24, Math.min(density > .6 ? 512 : 256, Math.round(height * density)));
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { width: w, height: h } = canvas;
  const img = ctx.createImageData(w, h);
  const halfW = width / 2, halfH = height / 2;
  const edgeRadius = Math.min(radius, halfW, halfH);
  for (let j = 0; j < h; j++) {
    const y = (j + .5) * height / h - halfH;
    for (let i = 0; i < w; i++) {
      const x = (i + .5) * width / w - halfW;
      const qx = Math.abs(x) - halfW + edgeRadius;
      const qy = Math.abs(y) - halfH + edgeRadius;
      let nx = Math.max(qx, 0), ny = Math.max(qy, 0);
      const len = Math.hypot(nx, ny);
      const distance = edgeRadius - len - Math.min(Math.max(qx, qy), 0);
      if (len > 0) { nx /= len; ny /= len; }
      else if (qx > qy) nx = 1;
      else ny = 1;
      const falloff = Math.min(1, Math.max(0, 1 - distance / bevel));
      const bend = 110 * falloff * falloff * (3 - 2 * falloff);
      const s = (j * w + i) * 4;
      img.data[s] = Math.round(128 + Math.sign(x) * nx * bend);
      img.data[s + 1] = Math.round(128 + Math.sign(y) * ny * bend);
      img.data[s + 2] = 128;
      img.data[s + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}
