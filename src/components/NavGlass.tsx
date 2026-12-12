"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { createNavGlassMap } from "@/lib/nav-glass-map";
import styles from "./NavGlass.module.css";

type GlassMap = { url: string; width: number; height: number };

/** Only the decoration filters the backdrop; its sibling controls stay sharp. */
export default function NavGlass({ radius, bevel = 17, amount = 62, frostOnly = false, orb = false, density }: {
  radius: number;
  bevel?: number;
  amount?: number;
  frostOnly?: boolean;
  orb?: boolean;
  /** Displacement-map pixels per CSS pixel. Leave unset for the navbar's default. */
  density?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const id = `nav-glass-${useId().replace(/[^a-z0-9_-]/gi, "")}`;
  const [map, setMap] = useState<GlassMap>();

  useEffect(() => {
    const el = ref.current;
    // SVG backdrop displacement is enhanced in Blink. Other engines keep
    // the CSS blur and tint; they don't receive a URL filter that may be ignored.
    if (frostOnly || !el || !/(Chrome|Chromium|Edg)\//.test(navigator.userAgent) ||
      !CSS.supports("backdrop-filter", 'url("#test-lens")')) return;
    const update = () => {
      const width = el.clientWidth, height = el.clientHeight;
      if (width < 12 || height < 12) return;
      const url = createNavGlassMap(width, height, radius, bevel, density);
      if (url) setMap({ url, width, height });
    };
    update();
    const resize = new ResizeObserver(update);
    resize.observe(el);
    return () => resize.disconnect();
  }, [radius, bevel, frostOnly, density]);

  return (
    <>
      {map && (
        <svg width="0" height="0" className={styles.defs} aria-hidden="true" focusable="false">
          <defs>
            <filter id={id} x={orb ? "-68%" : "-22%"} y={orb ? "-68%" : "-18%"} width={orb ? "236%" : "144%"} height={orb ? "236%" : "136%"} colorInterpolationFilters="sRGB">
              <feImage href={map.url} x="0" y="0" width={map.width} height={map.height} preserveAspectRatio="none" result="bevel" />
              {bevel >= 15 ? (
                <>
                  <feDisplacementMap in="SourceGraphic" in2="bevel" scale={amount + 5} xChannelSelector="R" yChannelSelector="G" result="redSample" />
                  <feDisplacementMap in="SourceGraphic" in2="bevel" scale={amount} xChannelSelector="R" yChannelSelector="G" result="greenSample" />
                  <feDisplacementMap in="SourceGraphic" in2="bevel" scale={amount - 5} xChannelSelector="R" yChannelSelector="G" result="blueSample" />
                  <feColorMatrix in="redSample" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="red" />
                  <feColorMatrix in="greenSample" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="green" />
                  <feColorMatrix in="blueSample" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="blue" />
                  <feBlend in="red" in2="green" mode="screen" result="rg" />
                  <feBlend in="rg" in2="blue" mode="screen" />
                </>
              ) : (
                <feDisplacementMap in="SourceGraphic" in2="bevel" scale={amount} xChannelSelector="R" yChannelSelector="G" />
              )}
            </filter>
          </defs>
        </svg>
      )}
      <span
        ref={ref}
        aria-hidden="true"
        data-nav-glass={map ? "refractive" : "frosted"}
        data-glass-shape={orb ? "orb" : undefined}
        className={styles.surface}
        style={map ? { "--nav-optics": `url("#${id}")` } as CSSProperties : undefined}
      />
    </>
  );
}
