/** Original ASCII illustration: an approximate lens for art, not a physics model. */
export function mountHeroBlackHole(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { setPhase() {}, setMotion() {}, setExposed() {}, dispose() {} };
  const glyphs = " .,:;-+*ox%#@";
  const night = ["#403449","#60475b","#8f5a6e","#ba695e","#d48057","#f49752","#ffaf61","#ffd18a","#ffe4b4","#fff0d8"];
  const exp2 = (x) => Math.exp(-x * x);
  const hash = (i) => {
    const val = Math.sin(i * 12.9898 + 8.123) * 43758.5453;
    return val - Math.floor(val);
  };
  let width = 0, height = 0, pixels = 1, cw = 5.2, ch = 7.4;
  let centerX = 0, centerY = 0, scale = 0;
  const wrap = Math.PI * 40;
  let cells = [], phase = 0, scrollPhase = 0, idlePhase = 0, boost = 0;
  let raf = 0, last = 0, motion = false, inView = false, exposed = true;
  const signal = (w, h) => {
    width = w; height = h; pixels = Math.min(window.devicePixelRatio || 1, 2);
    if (w < 1 || h < 1) { cells = []; return; }
    canvas.width = Math.round(w * pixels); canvas.height = Math.round(h * pixels);
    cw = w < 500 ? 4.4 : 5.6; ch = cw * 1.36;
    centerX = w * .63; centerY = h * .51;
    scale = Math.min(w * .58, h * .71);
    const angle = -.21, c = Math.cos(angle), s = Math.sin(angle);
    cells = [];
    let i = 0;
    for (let py = ch; py < h - 2; py += ch) {
      for (let px = cw / 2; px < w - 2; px += cw) {
        const u = (px - centerX) / scale, v = (py - centerY) / scale;
        const x = c * u + s * v, y = -s * u + c * v;
        const r = Math.hypot(x, y * 1.10), a = Math.atan2(y, x);
        const near = .19 * exp2(x / .40) + .015 * x;
        const core = r < .235;
        const ring = core ? 0 : exp2((r - .273) / .047) * (.75 - .32 * Math.sin(a));
        const hair = core ? 0 : exp2((r - .244) / .013) * (y < .11 ? .9 : .36);
        const under = (core ? 0 : 1) * Math.max(0, 1.02 - Math.abs(x) * .76)
          * exp2((y + .035 + .14 * exp2(x / .38)) / .103) * .48;
        const veil = (.46 + .54 * exp2(x / .58)) * exp2((y - near) / (.105 + .023 * Math.abs(x)))
          * exp2(x / .94) * (core && y < near - .005 ? 0 : 1)
          * (1 - .25 * exp2(x / .31) * exp2((y - near) / .046));
        const ribbon = exp2((y - near - .085) / .048) * exp2(x / .65) * .36;
        const shell = (core ? 0 : .18) * exp2((r - .37) / .14) * exp2(x / .66);
        const brightness = 1.00 * veil + 1.18 * ring + hair + under + ribbon + shell;
        cells.push({ px, py, x, y, r, a, ring, brightness, seed: hash(i++) });
      }
    }
    phase = idlePhase + scrollPhase;
    draw();
    wake();
  };
  function draw() {
    if (!width || !height) return;
    ctx.setTransform(pixels, 0, 0, pixels, 0, 0);
    ctx.clearRect(0, 0, width, height);
    // Local shadow and light only: the rest of the canvas is transparent.
    const haze = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, scale * .62);
    haze.addColorStop(.28, "rgba(145,68,53,.17)");
    haze.addColorStop(1, "rgba(145,68,53,0)");
    ctx.fillStyle = haze;
    ctx.fillRect(centerX - scale, centerY - scale, scale * 2, scale * 2);
    const shadow = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, scale * .245);
    shadow.addColorStop(0, "rgba(6,4,12,.94)");
    shadow.addColorStop(.73, "rgba(6,4,12,.88)");
    shadow.addColorStop(1, "rgba(32,18,30,0)");
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.scale(1, .92);
    ctx.translate(-centerX, -centerY);
    ctx.fillStyle = shadow;
    ctx.fillRect(centerX - scale, centerY - scale, scale * 2, scale * 2);
    ctx.restore();
    ctx.font = "600 " + (ch * .86) + "px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const p of cells) {
      if (p.brightness < .026) {
        if (p.seed > .993 && p.r > .38) {
          ctx.fillStyle = p.seed > .999 ? "#9e8394" : "#4b425c";
          ctx.fillText(p.seed > .999 ? "+" : ".", p.px, p.py);
        }
        continue;
      }
      const swirl = .80 + .16 * Math.sin(p.r * 29 - p.a * 4 + phase * 2.1)
        + .11 * Math.sin(p.x * 33 + p.y * 19 + phase * 1.25)
        + .12 * Math.sin(p.a * 11 + p.r * 47 - phase * 1.6);
      const beam = p.x < 0 ? 1.16 : .98;
      const lit = Math.min(1.23, p.brightness * swirl * beam * (.71 + .55 * p.seed));
      if (lit < .055) continue;
      const warmth = Math.min(9, Math.floor(lit * 8 + (p.ring > .21 ? 1 : 0)));
      const index = Math.min(glyphs.length - 1, Math.max(1, Math.floor(lit * 9 + p.seed * 2.6)));
      ctx.fillStyle = night[warmth];
      ctx.fillText(glyphs[index], p.px, p.py);
    }
  }
  function wake() {
    if (motion && exposed && inView && !document.hidden && !raf && cells.length) raf = requestAnimationFrame(tick);
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  }

  function tick(now) {
    raf = 0;
    if (!motion || !exposed || !inView || document.hidden) return;
    if (!last) last = now;
    const elapsed = now - last;
    if (elapsed >= 44) {
      const dt = Math.min(elapsed, 84) / 1000;
      idlePhase = (idlePhase + dt * (.55 + .96 * boost)) % wrap;
      boost = Math.max(0, boost - dt * 1.55);
      phase = idlePhase + scrollPhase;
      last = now;
      draw();
    }
    wake();
  }

  const size = new ResizeObserver(([area]) => signal(area.contentRect.width, area.contentRect.height));
  const view = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    if (inView) wake(); else stop();
  });
  const visibilityChanged = () => document.hidden ? stop() : wake();

  size.observe(canvas);
  view.observe(canvas);
  document.addEventListener("visibilitychange", visibilityChanged);
  return {
    setPhase(next) {
      const target = Math.round(next * 22) / 22;
      boost = Math.min(1, boost + Math.abs(target - scrollPhase) * .76);
      scrollPhase = target;
      // If hidden, preserve the destination phase for the next visible frame.
      wake();
    },
    setMotion(next) {
      motion = next;
      if (motion) wake(); else stop();
    },
    setExposed(next) {
      if (exposed === next) return;
      exposed = next;
      if (exposed) wake(); else stop();
    },
    dispose() {
      stop();
      size.disconnect();
      view.disconnect();
      document.removeEventListener("visibilitychange", visibilityChanged);
    },
  };
}
