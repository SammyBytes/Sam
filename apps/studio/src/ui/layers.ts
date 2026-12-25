// What is open over what, in one place: Escape and a press outside close the one on top, and only that one.

import { onCleanup } from "solid-js";

export interface LayerProps {
  close: () => void;
  /** A dialog: while it is open the keys of what is behind are off. */
  modal?: boolean;
  /** A menu or list that floats: pressing anywhere else, or leaving the window, closes it. Gives its element. */
  inside?: () => Element | null | undefined;
}

/** In the order they were opened: the last one is on top. */
const stack: LayerProps[] = [];

/** Closes the one on top. False when nothing was open. */
export function closeTop(): boolean {
  const top = stack.at(-1);
  top?.close();
  return !!top;
}

export const modalOpen = (): boolean => stack.some((l) => l.modal);

/** Adds one to the top. Returns how to take it off. */
export function push(layer: LayerProps): () => void {
  stack.push(layer);
  return () => {
    const at = stack.indexOf(layer);
    if (at >= 0) stack.splice(at, 1);
  };
}

/** Closes the floating ones that `target` is not part of. */
export function pressedOutside(target: Node | null): void {
  for (const layer of [...stack].reverse()) {
    const element = layer.inside?.();
    if (element && !(target && element.contains(target))) layer.close();
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (e) => pressedOutside(e.target as Node), true);
  // a press in the other frame never arrives here, but it takes the focus away
  window.addEventListener("blur", () => pressedOutside(null));
}

let restoring = false;
/** True while the focus is only being put back: that is not the person picking something. */
export const givingBack = (): boolean => restoring;

/** Written inside whatever opens: it is on the stack for as long as it is on the page. */
export function Layer(props: LayerProps) {
  // where the person was, to take them back when it closes and the focus was left nowhere
  const back = typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null);
  const off = push({
    close: () => props.close(),
    modal: props.modal,
    inside: props.inside,
  });
  onCleanup(() => {
    off();
    if (back) setTimeout(() => {
      if (!back.isConnected || document.activeElement !== document.body) return;
      restoring = true;
      back.focus();
      restoring = false;
    }, 0);
  });
  return null;
}
