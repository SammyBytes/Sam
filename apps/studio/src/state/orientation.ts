import { createSignal } from "solid-js";
import type { Direction } from "../domain/direction";

const KEY = "sam-studio-direction";

const stored = (): Direction => (localStorage.getItem(KEY) === "right" ? "right" : "down");
const [direction, setDirection] = createSignal<Direction>(stored());

export { direction };

/** Switches between reading a flow top to bottom (the default) and left to right, and remembers it. */
export function toggleDirection(): void {
  const next: Direction = direction() === "down" ? "right" : "down";
  localStorage.setItem(KEY, next);
  setDirection(next);
}
