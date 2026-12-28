/** Small drawn icons for the planet's buttons, all on a 24 grid with the same line. */
const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const Icon = ({ children, className = "size-5" }: { children: React.ReactNode; className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden className={`shrink-0 ${className}`}>
    {children}
  </svg>
);
type P = { className?: string };

export const SoundIcon = ({ on, ...p }: P & { on: boolean }) => (
  <Icon {...p}>
    <path d={`M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z${on ? "M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" : "M16 9.5l5 5M21 9.5l-5 5"}`} {...line} />
  </Icon>
);
export const CloseIcon = (p: P) => (
  <Icon {...p}>
    <path d="M6 6l12 12M18 6L6 18" {...line} />
  </Icon>
);
export const CheckIcon = (p: P) => (
  <Icon {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" {...line} strokeWidth={2.2} />
  </Icon>
);
export const PlacesIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 20V10l5-4 5 4v10M4 20h16M14 20v-7h6v7M8 20v-4h2.5v4" {...line} />
  </Icon>
);
export const ArrowIcon = ({ back, ...p }: P & { back?: boolean }) => (
  <Icon {...p}>
    <path d={back ? "M20 12H4.5M11 5l-7 7 7 7" : "M4 12h15.5M13 5l7 7-7 7"} {...line} />
  </Icon>
);
