import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Arrow } from "@/components/icons";
import { person } from "@/lib/content";
import heroPlate from "./media/hero-plate.jpg";

export const metadata: Metadata = {
  title: `Page not found | ${person.name}`,
};

/** A wrong turn, in the same landscape. No WebGL here: one drawn planet, one lost moon. */
export default function NotFound() {
  return (
    <main className="relative isolate flex min-h-svh flex-col items-center justify-center overflow-hidden px-4 py-16 text-center">
      <div aria-hidden className="plate-drift absolute inset-[-6%] -z-10">
        <Image src={heroPlate} alt="" fill preload placeholder="blur" sizes="100vw" className="object-cover object-[50%_62%]" />
      </div>
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-1/2 bg-gradient-to-b from-transparent to-mist" />

      <svg viewBox="0 0 320 200" className="w-[min(20rem,72vw)]" aria-hidden>
        <defs>
          <linearGradient id="lost-planet" x1="0.2" y1="0" x2="0.75" y2="1">
            <stop offset="0" stopColor="#a9bd7d" />
            <stop offset="1" stopColor="#5d7343" />
          </linearGradient>
        </defs>
        <g transform="rotate(-9 160 100)" fill="none" strokeWidth="2.5" strokeLinecap="round">
          <path d="M20 100a140 34 0 0 1 280 0" stroke="#c2b396" />
          <circle cx="160" cy="100" r="62" fill="url(#lost-planet)" />
          {/* the ring comes back round in front, and stops short: the moon has wandered off it */}
          <path d="M20 100a140 34 0 0 0 214 28.9" stroke="#c2b396" />
        </g>
        <circle cx="284" cy="150" r="11" className="lost-moon fill-accent" />
      </svg>

      <h1 className="mt-6 font-display text-[clamp(2.6rem,8vw,6rem)] font-extrabold leading-[0.95] tracking-[-0.035em] text-moss">
        Lost in orbit
      </h1>
      <p className="mt-3 max-w-md text-balance font-serif text-[clamp(1.4rem,3vw,2rem)] italic leading-tight">
        There&apos;s no page at this address.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
        <Link href="/" className="pill pill-solid">
          Go to the homepage
        </Link>
        <Link href="/site#work" className="link text-sm">
          See my work <Arrow />
        </Link>
      </div>
    </main>
  );
}
