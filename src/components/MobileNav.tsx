"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Menu, X } from "lucide-react";
import { useScrollY } from "@/contexts/ScrollContext";
import { getActiveNavSection, useVisibleNavItems } from "@/hooks/useVisibleNavItems";
import NavGlass from "./NavGlass";
import glass from "./NavGlass.module.css";


export default function MobileNav() {
  const [isOpen, setIsOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("home");
  const { subscribe } = useScrollY();
  // Only the sections actually rendered — see useVisibleNavItems.
  const navItems = useVisibleNavItems();

  useEffect(() => {
    const select = () => {
      const section = getActiveNavSection(navItems);
      if (section) setActiveSection(section);
    };
    select();
    return subscribe(select);
  }, [subscribe, navItems]);

  const scrollToSection = (sectionId: string) => {
    const element = document.getElementById(sectionId);
    if (element) {
      element.scrollIntoView({ behavior: "smooth" });
      setIsOpen(false);
    }
  };

  return (
    <>
      {/* Bottom bar — mobile only */}
      <nav aria-label="Quick navigation" className={`fixed inset-x-2 z-50 rounded-[1.4rem] md:hidden ${glass.shell} ${glass.dock}`}>
        <NavGlass radius={22.4} frostOnly />
        <div className={`flex h-[3.45rem] items-center justify-around px-2 ${glass.foreground}`}>
          {/* Show first 4 nav items as quick icons */}
          {navItems.slice(0, 4).map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                onClick={() => scrollToSection(item.id)}
                aria-current={isActive ? "location" : undefined}
                className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 transition-colors ${glass.row}`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium">{item.label}</span>
              </button>
            );
          })}

          {/* Menu button */}
          <button
            onClick={() => setIsOpen(true)}
            className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 ${glass.row}`}
            aria-expanded={isOpen}
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
            <span className="text-[10px] font-medium">More</span>
          </button>
        </div>
      </nav>

      {/* Bottom sheet overlay */}
      <AnimatePresence>
        {isOpen && (
          <>
            <motion.div
              className="fixed inset-0 bg-black/40 z-50 md:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsOpen(false)}
            />

            <motion.div
              className={`fixed inset-x-0 bottom-0 z-50 overflow-hidden rounded-t-[1.65rem] md:hidden ${glass.shell}`}
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
            >
              <NavGlass radius={26.4} frostOnly />
              <div className={glass.foreground}>
                {/* Handle */}
                <div className="flex justify-center pt-3 pb-1">
                  <div className="w-10 h-1 rounded-full bg-gray-300 dark:bg-gray-600" />
                </div>

                {/* Header */}
                <div className="flex items-center justify-between px-6 py-3 border-b border-gray-100 dark:border-gray-800">
                  <span className="font-semibold text-gray-900 dark:text-gray-100">Navigate</span>
                  <button
                    onClick={() => setIsOpen(false)}
                    className="p-1 rounded-full text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
                    aria-label="Close navigation"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Nav items grid */}
                <div className="grid grid-cols-3 gap-2 p-4 pb-8">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => scrollToSection(item.id)}
                        aria-current={isActive ? "location" : undefined}
                        className={`flex flex-col items-center gap-2 p-4 rounded-xl transition-colors ${glass.row}`}
                      >
                        <Icon className="w-5 h-5" />
                        <span className="text-xs font-medium">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
