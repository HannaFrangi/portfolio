import type { Viewport } from "next";
import PlanetWalk from "@/components/planet/PlanetWalk";
import { education, experience, featured, person, toolkit, works } from "@/lib/content";
import { jsonLd } from "@/lib/json-ld";

export const viewport: Viewport = { themeColor: "#0a0d14" };

/**
 * The portfolio as a planet you walk around on, with every project a building you walk into. The
 * regular page lives at /site; this one carries the same facts as text, for screen readers, search
 * engines and browsers without JavaScript.
 */
export default function Home() {
  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <PlanetWalk />
      <section className="sr-only" aria-label="The same portfolio, as text">
        <p>
          {person.name}, {person.role} in {person.location}.
        </p>
        <h2>Projects</h2>
        <ul>
          {[featured, ...works].map((p) => (
            <li key={p.id}>
              <h3>{p.name}</h3>
              <p>
                {p.kind}. {p.summary} {p.points.join(" ")} {p.role}. Made with {p.stack.join(", ")}.
              </p>
            </li>
          ))}
        </ul>
        <h2>Experience and studies</h2>
        <ul>
          {experience.map((e) => (
            <li key={e.role}>
              {e.role}, {e.place}, {e.period}
            </li>
          ))}
          {education.map((e) => (
            <li key={e.title}>
              {e.title}, {e.place}, {e.period}
            </li>
          ))}
        </ul>
        <h2>Toolkit</h2>
        <p>{toolkit.flatMap((t) => t.items).join(", ")}</p>
      </section>
      <noscript>
        <p style={{ position: "fixed", zIndex: 20, left: 24, bottom: 24, color: "#f5f2ea" }}>
          The planet needs JavaScript. <a href="/site" style={{ textDecoration: "underline" }}>The regular site</a> doesn&apos;t.
        </p>
      </noscript>
    </main>
  );
}
