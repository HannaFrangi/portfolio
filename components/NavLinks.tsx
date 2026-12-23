"use client";

import { useEffect, useState } from "react";

export type NavLink = readonly [label: string, href: string];

/** Sections that belong to another section's link: the Works rail is still "Work". */
const PARENT: Record<string, string> = { works: "#work" };

/**
 * The link whose section is crossing the reading line, 40% down the screen. Nothing is current
 * over the hero or the sections no link points to.
 */
export function useCurrentSection(links: readonly NavLink[]) {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    const hrefs = new Set(links.map(([, href]) => href));
    const crossing = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const href = PARENT[e.target.id] ?? `#${e.target.id}`;
          // Work spans two sections, so remember them apart until one is picked.
          if (e.isIntersecting) crossing.add(`${e.target.id}|${href}`);
          else crossing.delete(`${e.target.id}|${href}`);
        }
        setCurrent([...crossing].at(-1)?.split("|")[1] ?? null);
      },
      { rootMargin: "-40% 0px -59% 0px" },
    );
    document.querySelectorAll("main > section[id]").forEach((el) => {
      if (hrefs.has(PARENT[el.id] ?? `#${el.id}`)) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [links]);
  return current;
}

export default function NavLinks({ links }: { links: readonly NavLink[] }) {
  const current = useCurrentSection(links);
  return (
    <ul className="hidden items-center gap-7 text-sm text-ink-soft md:flex">
      {links.map(([label, href]) => (
        <li key={href}>
          <a href={href} aria-current={href === current ? "location" : undefined} className="nav-link">
            {label}
          </a>
        </li>
      ))}
    </ul>
  );
}
