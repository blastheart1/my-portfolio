"use client";

import { useEffect, useRef, useState } from "react";
import { createSuctionMap } from "@/lib/cursor-suction-map";

// Lerp helper
function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

// Selectors that should trigger the "hover" cursor state
const INTERACTIVE = "a, button, [role='button'], input, textarea, select, label[for]";

const LENS = 96;
const HOLE = 10;
/** How far, in pixels, the strongest part of the lens reaches for what it shows. */
const PULL = 46;
const FILTER_ID = "cursor-suction";

/**
 * A small black hole that pulls the page towards it.
 *
 * Around the dot sits an invisible lens: no rim, no tint, no highlight. All it
 * does is displace the page behind it towards the centre, harder the closer
 * in, so text and edges near the pointer look drawn into the hole. It uses
 * the same technique as the navbar glass (an SVG displacement map applied as
 * a backdrop filter) with a map shaped for suction rather than a bevel.
 *
 * Only Blink applies an SVG filter to a backdrop. Elsewhere, and with reduced
 * motion or reduced transparency, the lens is simply absent and the dot is
 * the whole cursor.
 */
export default function CustomCursor() {
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const [lens, setLens] = useState<string>();

  useEffect(() => {
    // Same gate as the navbar glass: only Blink filters a backdrop through SVG.
    if (!window.matchMedia("(pointer: fine)").matches) return;
    if (!/(Chrome|Chromium|Edg)\//.test(navigator.userAgent) || !CSS.supports("backdrop-filter", 'url("#test-lens")')) return;
    setLens(createSuctionMap(LENS));
  }, []);

  useEffect(() => {
    // Only mount on fine-pointer (mouse/trackpad) devices
    if (!window.matchMedia("(pointer: fine)").matches) return;

    const prefersReduced =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      window.matchMedia("(prefers-reduced-transparency: reduce)").matches;

    // Add class to hide native cursor
    document.documentElement.classList.add("custom-cursor");

    const mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const ring = { x: mouse.x, y: mouse.y };
    let hovered = false;
    let clicking = false;
    let rafId: number;

    const dot = dotRef.current!;
    const ringEl = ringRef.current!;

    // Show elements now that we know we're on a pointer device
    dot.style.opacity = "1";
    ringEl.style.opacity = "1";

    function onMouseMove(e: MouseEvent) {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    }

    function onMouseDown() {
      clicking = true;
    }

    function onMouseUp() {
      clicking = false;
    }

    function onMouseEnter(e: MouseEvent) {
      if ((e.target as Element).closest(INTERACTIVE)) {
        hovered = true;
      }
    }

    function onMouseLeave(e: MouseEvent) {
      if ((e.target as Element).closest(INTERACTIVE)) {
        hovered = false;
      }
    }

    function tick() {
      if (prefersReduced) {
        // No lerp — just snap dot and skip ring
        dot.style.transform = `translate3d(${mouse.x - HOLE / 2}px, ${mouse.y - HOLE / 2}px, 0)`;
        ringEl.style.opacity = "0";
      } else {
        // Inner dot snaps exactly
        dot.style.transform = `translate3d(${mouse.x - HOLE / 2}px, ${mouse.y - HOLE / 2}px, 0)`;
        // Outer ring lerps behind
        ring.x = lerp(ring.x, mouse.x, 0.14);
        ring.y = lerp(ring.y, mouse.y, 0.14);

        const scale = clicking ? 0.8 : hovered ? 1.25 : 1;
        const ringSize = LENS;
        ringEl.style.transform = `translate3d(${ring.x - ringSize / 2}px, ${ring.y - ringSize / 2}px, 0) scale(${scale})`;
        // Dot shrinks slightly on hover
        const dotScale = hovered ? 0.6 : 1;
        dot.style.transform = `translate3d(${mouse.x - HOLE / 2}px, ${mouse.y - HOLE / 2}px, 0) scale(${dotScale})`;
      }

      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("mousedown", onMouseDown, { passive: true });
    window.addEventListener("mouseup", onMouseUp, { passive: true });
    document.addEventListener("mouseover", onMouseEnter, { passive: true });
    document.addEventListener("mouseout", onMouseLeave, { passive: true });

    // Disable on first touch (hybrid device touched)
    function onTouchStart() {
      document.documentElement.classList.remove("custom-cursor");
      dot.style.opacity = "0";
      ringEl.style.opacity = "0";
    }
    window.addEventListener("touchstart", onTouchStart, { once: true, passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      document.documentElement.classList.remove("custom-cursor");
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("mouseover", onMouseEnter);
      document.removeEventListener("mouseout", onMouseLeave);
    };
  }, []);

  return (
    <>
      {lens && (
        <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: "absolute", pointerEvents: "none" }}>
          <defs>
            <filter id={FILTER_ID} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
              <feImage href={lens} x="0" y="0" width={LENS} height={LENS} preserveAspectRatio="none" result="pull" />
              <feDisplacementMap in="SourceGraphic" in2="pull" scale={PULL} xChannelSelector="R" yChannelSelector="G" />
            </filter>
          </defs>
        </svg>
      )}
      {/* The hole: black, with a faint rim so it is still findable on black. */}
      <div
        ref={dotRef}
        aria-hidden="true"
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: HOLE,
          height: HOLE,
          borderRadius: "50%",
          backgroundColor: "#000",
          boxShadow: "0 0 0 1px rgb(255 255 255 / .55), 0 0 10px 3px rgb(0 0 0 / .28)",
          pointerEvents: "none",
          zIndex: 99999,
          willChange: "transform",
          opacity: 0, // shown via JS only on pointer:fine
          transition: "transform 0.08s ease",
        }}
      />
      {/* The pull: an edgeless lens that draws the page in towards the hole. */}
      <div
        ref={ringRef}
        aria-hidden="true"
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: LENS,
          height: LENS,
          borderRadius: "50%",
          opacity: 0, // shown via JS only on pointer:fine
          pointerEvents: "none",
          zIndex: 99998,
          willChange: "transform",
          transition: "transform 0.12s ease",
          backdropFilter: lens ? `url("#${FILTER_ID}")` : undefined,
        }}
      />
    </>
  );
}
