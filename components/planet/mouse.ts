/** On a computer the mouse is the camera: the browser hides the pointer and passes on its movement until Esc. */

const COOLDOWN = 1300; // browsers refuse to take the mouse again for about a second after Esc
let freed = -COOLDOWN;

export const canHold = () => window.matchMedia("(hover: hover) and (pointer: fine)").matches && "requestPointerLock" in document.documentElement;
export const held = () => document.pointerLockElement !== null;
/** Esc also reaches the page in some browsers. It was meant for the mouse, not for leaving the room. */
export const justFreed = (pressed: number) => pressed - freed < 300;

/** Takes the mouse. False if the browser won't give it. */
export async function hold(el: HTMLElement) {
  const wait = freed + COOLDOWN - performance.now();
  if (wait > 0) await new Promise((done) => setTimeout(done, wait));
  try {
    await el.requestPointerLock();
    return true;
  } catch {
    return false;
  }
}

export function onHold(f: () => void) {
  const change = () => {
    if (!held()) freed = performance.now();
    f();
  };
  document.addEventListener("pointerlockchange", change);
  return () => document.removeEventListener("pointerlockchange", change);
}
