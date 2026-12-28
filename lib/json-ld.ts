import { certificates, featured, person, steam, works } from "@/lib/content";
import { siteUrl } from "@/lib/site";

/** One sentence the whole page should leave behind. */
export const pitch = "I build web and mobile apps, and the admin dashboards behind them. I also teach kids to build robots.";

const personId = `${siteUrl}/#person`;

/** Who Hanna is and what they made, for search engines. The same on the planet and the regular page. */
export const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Person",
      "@id": personId,
      name: person.name,
      alternateName: person.altName,
      url: siteUrl,
      // The public path, not the imported asset: its hashed URL changes every build.
      image: `${siteUrl}/textures/portrait.png`,
      jobTitle: person.role,
      description: pitch,
      email: `mailto:${person.email}`,
      address: { "@type": "PostalAddress", addressCountry: "LB" },
      worksFor: { "@type": "Organization", name: "TheBooker", url: "https://thebooker.online" },
      alumniOf: { "@type": "CollegeOrUniversity", name: "Lebanese International University" },
      knowsAbout: ["React", "Next.js", "React Native", "JavaScript", "Admin dashboards", "SEO"],
      hasCredential: [
        { "@type": "EducationalOccupationalCredential", name: steam, credentialCategory: "certification" },
        ...certificates.map((name) => ({
          "@type": "EducationalOccupationalCredential",
          name,
          credentialCategory: "certification",
          recognizedBy: { "@type": "Organization", name: "Cisco Networking Academy" },
        })),
      ],
      sameAs: [person.github, person.linkedin],
    },
    {
      "@type": "ProfilePage",
      "@id": `${siteUrl}/#page`,
      url: siteUrl,
      name: `${person.name} | ${person.role}`,
      mainEntity: { "@id": personId },
    },
    ...[featured, ...works].map((p) => ({
      "@type": "CreativeWork",
      name: p.name,
      description: `${p.kind}. ${p.summary}`,
      ...(p.href && { url: p.href }),
      keywords: p.stack.join(", "),
      // Team projects credit Hanna as a contributor, solo ones as the creator.
      [p.role.startsWith("Team") ? "contributor" : "creator"]: { "@id": personId },
    })),
  ],
};
