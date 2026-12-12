"use client";

import { useEffect, useId, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Menu, X } from "lucide-react";
import { useScrollY } from "@/contexts/ScrollContext";
import { getActiveNavSection, useVisibleNavItems } from "@/hooks/useVisibleNavItems";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import NavGlass from "./NavGlass";
import glass from "./NavGlass.module.css";

export default function FloatingNav() {
  const [isOpen, setIsOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("home");
  const { subscribe } = useScrollY();
  const navItems = useVisibleNavItems();
  const reducedMotion = usePrefersReducedMotion();
  const trigger = useRef<HTMLButtonElement>(null);
  const navId = useId();

  useEffect(() => {
    const select = () => {
      const section = getActiveNavSection(navItems);
      if (section) setActiveSection(section);
    };
    select();
    return subscribe(select);
  }, [subscribe, navItems]);

  useEffect(() => {
    if (!isOpen) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setIsOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [isOpen]);

  const scrollToSection = (sectionId: string) => {
    const element = document.getElementById(sectionId);
    if (element) {
      element.scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth" });
      setIsOpen(false);
    }
  };

  return (
    <>
      <motion.button
        ref={trigger}
        className={`fixed top-6 left-6 z-50 hidden h-11 w-11 place-items-center rounded-full md:grid focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[var(--color-brand)] ${glass.shell}`}
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? navId : undefined}
        aria-label={isOpen ? "Close navigation" : "Open navigation"}
        onClick={() => setIsOpen(!isOpen)}
        whileHover={reducedMotion ? undefined : { scale: 1.05 }}
        whileTap={reducedMotion ? undefined : { scale: 0.96 }}
      >
        <NavGlass radius={22} bevel={11} amount={47} orb />
        {isOpen
          ? <X aria-hidden="true" className={`h-5 w-5 ${glass.foreground}`} />
          : <Menu aria-hidden="true" className={`h-5 w-5 ${glass.foreground}`} />}
      </motion.button>

      <AnimatePresence>
        {isOpen && (
          <motion.nav
            id={navId}
            aria-label="Section navigation"
            className={`fixed left-6 top-[4.75rem] z-40 hidden w-[14.25rem] max-h-[calc(100dvh_-_5.75rem)] overflow-y-auto rounded-[1.4rem] p-2.5 md:block ${glass.shell}`}
            initial={reducedMotion ? false : { opacity: 0, scale: 0.97, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.18 }}
          >
            <NavGlass radius={22.4} bevel={18} />
            <div className={`flex flex-col gap-0.5 ${glass.foreground}`}>
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? "location" : undefined}
                    onClick={() => scrollToSection(item.id)}
                    className={`flex min-h-11 w-full items-center gap-3 rounded-[.78rem] px-3.5 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[var(--color-brand)] ${glass.row}`}
                  >
                    <Icon aria-hidden="true" className="h-[1.05rem] w-[1.05rem] shrink-0" />
                    <span>{item.label}</span>
                    {isActive && <span aria-hidden="true" className="ml-auto h-[.35rem] w-[.35rem] shrink-0 rounded-full bg-current" />}
                  </button>
                );
              })}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            aria-hidden="true"
            className="fixed inset-0 z-30 hidden bg-black/10 dark:bg-black/20 md:block"
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.16 }}
            onClick={() => setIsOpen(false)}
          />
        )}
      </AnimatePresence>
    </>
  );
}
