"use client";

import { useEffect, useRef, useState } from "react";
import { Arrow } from "./icons";
import { useCurrentSection } from "./NavLinks";

/** Phones only: the section links and GitHub, behind one thumb-sized button. */
export default function MobileMenu({ links, github }: { links: readonly (readonly [string, string])[]; github: string }) {
  const [open, setOpen] = useState(false);
  const current = useCurrentSection(links);
  const panel = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    // Escape closes and hands focus back to the button, so keyboard users aren't dropped on <body>.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    const onClick = (e: MouseEvent) => {
      if (!panel.current?.parentElement?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("click", onClick);
    };
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((o) => !o)}
        className="pill pill-soft !size-11 !justify-center !p-0"
      >
        <svg viewBox="0 0 20 20" className="size-5" aria-hidden>
          {open ? (
            <path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          ) : (
            <path d="M3.5 6.5h13M3.5 13.5h13" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          )}
        </svg>
      </button>
      <div
        ref={panel}
        id="mobile-menu"
        hidden={!open}
        className="absolute inset-x-0 top-[calc(100%+0.5rem)] rounded-[28px] border border-hairline bg-surface p-2 shadow-[0_24px_48px_-24px_rgb(89_95_62/0.5)]"
      >
        <ul>
          {links.map(([label, href]) => (
            <li key={href}>
              <a
                href={href}
                aria-current={href === current ? "location" : undefined}
                onClick={() => setOpen(false)}
                className="block rounded-2xl px-4 py-3.5 text-lg font-medium hover:bg-sand/30 aria-[current]:bg-sand/25"
              >
                {label}
              </a>
            </li>
          ))}
          <li>
            <a href={github} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-2xl px-4 py-3.5 text-lg font-medium text-olive hover:bg-sand/30">
              GitHub <Arrow />
            </a>
          </li>
        </ul>
      </div>
    </div>
  );
}
