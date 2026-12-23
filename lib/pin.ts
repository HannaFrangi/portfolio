/**
 * When Featured and Selected works pin and play out as you scroll. Anything narrower (tablets)
 * or shorter (a small laptop window, heavy zoom) gets the same sections stacked, because their
 * cards wouldn't fit one screen. So does reduced motion. The CSS side is the `pin:` variant in globals.css: change both.
 */
const PIN_QUERY = "(min-width: 1024px) and (min-height: 600px) and (prefers-reduced-motion: no-preference)";

let query: MediaQueryList | undefined;

/** Cheap enough to call every frame: the media query is created once. */
export function pinsActive() {
  if (typeof window === "undefined") return false;
  query ??= window.matchMedia(PIN_QUERY);
  return query.matches;
}
