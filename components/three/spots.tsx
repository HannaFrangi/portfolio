"use client";

import { lazy, Suspense, useSyncExternalStore, type ComponentProps, type ComponentType } from "react";
import { useSkin } from "@/lib/theme";

/**
 * The 3D spots for whichever look is on. three.js and the scenes are never part of the page's
 * own script, so the text, links and menu work before any 3D code has arrived. The classic
 * scenes start loading straight away; each secret look's are a separate chunk that only loads
 * once someone enters the Konami code (EasterEggs preloads the next one before switching, so
 * the swap doesn't flash).
 */
const loadClassic = () => import("./scenes");
export const loadY2k = () => import("./y2k/scenes");
export const loadWasteland = () => import("./wasteland/scenes");

if (typeof window !== "undefined") void loadClassic().catch(() => {});

/** False on the server and for the first client render, then true. */
const never = () => () => {};
const useHydrated = () => useSyncExternalStore(never, () => true, () => false);

type Scenes = Awaited<ReturnType<typeof loadY2k>> & Awaited<ReturnType<typeof loadWasteland>>;
type Classic = Awaited<ReturnType<typeof loadClassic>>;
type Name = "HeroSpot" | "FeaturedSpot" | "DeviceSpot" | "BuilderSpot" | "ClosingSpot";

function skinned<P extends { className: string }>(name: Name) {
  const pick = (m: Partial<Scenes>) => ({ default: m[name] as unknown as ComponentType<P> });
  const Classic = lazy(() => loadClassic().then((m) => ({ default: m[name] as unknown as ComponentType<P> })));
  const Y2k = lazy(() => loadY2k().then(pick));
  const Wasteland = lazy(() => loadWasteland().then(pick));
  function Spot(props: P) {
    const skin = useSkin();
    const hydrated = useHydrated();
    // While the chunk arrives, keep the box so the layout doesn't jump.
    const box = <div className={props.className} aria-hidden />;
    if (!hydrated) return box;
    const Skinned = skin === "classic" ? Classic : skin === "y2k" ? Y2k : Wasteland;
    return (
      <Suspense fallback={box}>
        <Skinned {...props} />
      </Suspense>
    );
  }
  Spot.displayName = name;
  return Spot;
}

export const HeroSpot = skinned<ComponentProps<Classic["HeroSpot"]>>("HeroSpot");
export const FeaturedSpot = skinned<ComponentProps<Classic["FeaturedSpot"]>>("FeaturedSpot");
export const DeviceSpot = skinned<ComponentProps<Classic["DeviceSpot"]>>("DeviceSpot");
export const BuilderSpot = skinned<ComponentProps<Classic["BuilderSpot"]>>("BuilderSpot");
export const ClosingSpot = skinned<ComponentProps<Classic["ClosingSpot"]>>("ClosingSpot");

const ClassicStep = lazy(() => loadClassic().then((m) => ({ default: m.StepSpot })));
/** Only the classic look has miniatures over the process steps; the others keep their icons. */
export function StepSpot(props: ComponentProps<Classic["StepSpot"]>) {
  const skin = useSkin();
  if (!useHydrated() || skin !== "classic") return null;
  return (
    <Suspense fallback={null}>
      <ClassicStep {...props} />
    </Suspense>
  );
}
export type { BuilderCommand } from "./scenes";
