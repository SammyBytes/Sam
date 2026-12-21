import { flush } from "solid-js";

/**
 * Runs a change of what is on screen as a short cross-fade where the platform can (View Transitions),
 * and as a plain change where it cannot or where the person asked for less motion.
 * The change must be on screen when `update` returns: the browser takes its "after" picture then.
 */
export function withTransition(update: () => void): void {
  if (typeof document === "undefined") return update();
  const start = (document as Document & { startViewTransition?: (callback: () => void) => unknown }).startViewTransition;
  if (!start || matchMedia("(prefers-reduced-motion: reduce)").matches) return update();
  const transition = start.call(document, () => {
    update();
    flush();
  }) as { ready?: Promise<unknown>; finished?: Promise<unknown>; updateCallbackDone?: Promise<unknown> } | undefined;
  // A new transition aborts the one still running, and the aborted one rejects: that is not an error, it is fast typing.
  for (const promise of [transition?.ready, transition?.finished, transition?.updateCallbackDone]) promise?.catch(() => {});
}
