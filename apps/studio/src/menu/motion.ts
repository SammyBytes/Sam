// Changes of screen that move instead of jumping, where the webview can (View Transitions).
import { flush } from "solid-js";

let inside = false;

/** Runs a change and animates from the screen before it to the one after. All of its writes must happen in `change`. */
export function smooth(change: () => void): void {
  if (inside || !document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
  const move = document.startViewTransition(() => {
    inside = true;
    try { change(); flush(); } finally { inside = false; }
  });
  // a newer change cuts the animation short: the webview rejects these, and nothing is wrong
  move.ready.catch(() => {});
  move.finished.catch(() => {});
}

/** A name of its own lets a row slide to its new place when the list changes. */
export const transitionName = (id: string): string => `row-${id.replace(/[^A-Za-z0-9-]/g, "_")}`;
