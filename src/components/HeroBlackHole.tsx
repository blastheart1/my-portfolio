"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { mountHeroBlackHole } from "@/lib/hero-black-hole.mjs";
import styles from "./HeroOptics.module.css";

export type BlackHoleHandle = { setPhase: (phase: number) => void; setExposed: (exposed: boolean) => void };

export default function HeroBlackHole({ ref }: { ref?: Ref<BlackHoleHandle> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const art = useRef<ReturnType<typeof mountHeroBlackHole> | null>(null);
  const phase = useRef(0);
  const exposed = useRef(true);

  useImperativeHandle(ref, () => ({
    setPhase(next) {
      phase.current = next;
      art.current?.setPhase(next);
    },
    setExposed(next) {
      exposed.current = next;
      art.current?.setExposed(next);
    },
  }), []);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const desktop = window.matchMedia("(min-width: 64rem)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const motionChanged = () => art.current?.setMotion(!reduced.matches);
    const place = () => {
      if (desktop.matches && !art.current) {
        art.current = mountHeroBlackHole(element);
        art.current.setExposed(exposed.current);
        art.current.setPhase(phase.current);
        motionChanged();
      } else if (!desktop.matches) {
        art.current?.dispose();
        art.current = null;
      }
    };
    place();
    desktop.addEventListener("change", place);
    reduced.addEventListener("change", motionChanged);
    return () => {
      desktop.removeEventListener("change", place);
      reduced.removeEventListener("change", motionChanged);
      art.current?.dispose();
      art.current = null;
    };
  }, []);

  return (
    <figure className={styles.hole} data-black-hole-placement="hero" aria-hidden="true">
      <canvas ref={canvas} className={styles.canvas} />
    </figure>
  );
}
