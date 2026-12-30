// What a person chose about a drawing: names for its frames, and the sides of some arrows. Kept on this computer,
// by file; the `.sb` is never written.
import { createSignal } from "solid-js";
import { type Cards } from "../../core/sbview/layout";
import { type Side } from "../../core/sbview/route";

export type Choices = { titles: Record<string, string>; sides: Record<string, [Side, Side]> };

const slot = (file: string) => `sam-studio-drawing:${file}`;
const none = (): Choices => ({ titles: {}, sides: {} });

function read(file: string): Choices {
  try {
    return { ...none(), ...(JSON.parse(localStorage.getItem(slot(file)) ?? "null") as Choices | null) };
  } catch {
    return none();
  }
}

const CARDS = "sam-studio-drawing-cards";

/** How steps are drawn: the same for every file. */
export function cardsChoice() {
  const [cards, set] = createSignal<Cards>(localStorage.getItem(CARDS) === "detailed" ? "detailed" : "compact");
  return {
    cards,
    draw: (next: Cards) => {
      localStorage.setItem(CARDS, next);
      set(next);
    },
  };
}

export function choicesFor(file: string) {
  const [choices, set] = createSignal(read(file));
  let now = read(file);
  const keep = (next: Choices) => {
    now = next;
    localStorage.setItem(slot(file), JSON.stringify(next));
    set(next);
  };
  const without = <T,>(all: Record<string, T>, name: string) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== name));
  return {
    choices,
    /** An empty name goes back to Studio's words. */
    name: (frame: string, title: string) => keep({ ...now, titles: title.trim() ? { ...now.titles, [frame]: title.trim() } : without(now.titles, frame) }),
    turn: (wire: string, sides: [Side, Side] | null) => keep({ ...now, sides: sides ? { ...now.sides, [wire]: sides } : without(now.sides, wire) }),
  };
}
