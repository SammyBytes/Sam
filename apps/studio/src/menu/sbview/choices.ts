// What a person chose about a drawing: names for its groups, which are folded, the sides of some arrows and where
// some steps were taken. Kept on this computer, by file; the `.sb` is never written.
import { createSignal } from "solid-js";
import { type Cards, type Way } from "../../core/sbview/layout";
import { type Offsets } from "../../core/sbview/move";
import { type Side } from "../../core/sbview/route";

export type Choices = {
  titles: Record<string, string>;
  sides: Record<string, [Side, Side]>;
  folded: string[];
  /** Apart for each way of drawing: a card and a square do not fit the same places, nor down and right. */
  moved: Partial<Record<`${Cards}-${Way}`, Offsets>>;
};

const slot = (file: string) => `sam-studio-drawing:${file}`;
const none = (): Choices => ({ titles: {}, sides: {}, folded: [], moved: {} });

function read(file: string): Choices {
  try {
    return { ...none(), ...(JSON.parse(localStorage.getItem(slot(file)) ?? "null") as Choices | null) };
  } catch {
    return none();
  }
}

const CARDS = "sam-studio-drawing-cards";

const WAY = "sam-studio-drawing-way";

/** Which way the flow reads: the same for every file. */
export function wayChoice() {
  const [way, set] = createSignal<Way>(localStorage.getItem(WAY) === "right" ? "right" : "down");
  return {
    way,
    turnTo: (next: Way) => {
      localStorage.setItem(WAY, next);
      set(next);
    },
  };
}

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
  /** The places before each move, for as long as the file is open. */
  const before: Choices["moved"][] = [];
  const [undoable, setUndoable] = createSignal(0);
  const keep = (next: Choices) => {
    now = next;
    localStorage.setItem(slot(file), JSON.stringify(next));
    set(next);
  };
  const move = (moved: Choices["moved"]) => {
    before.push(now.moved);
    setUndoable(before.length);
    keep({ ...now, moved });
  };
  const without = <T,>(all: Record<string, T>, name: string) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== name));
  return {
    choices,
    undoable,
    /** An empty name goes back to Studio's words. */
    name: (frame: string, title: string) => keep({ ...now, titles: title.trim() ? { ...now.titles, [frame]: title.trim() } : without(now.titles, frame) }),
    turn: (wire: string, sides: [Side, Side] | null) => keep({ ...now, sides: sides ? { ...now.sides, [wire]: sides } : without(now.sides, wire) }),
    fold: (group: string) => keep({ ...now, folded: now.folded.includes(group) ? now.folded.filter((g) => g !== group) : [...now.folded, group] }),
    /** Takes a step this far from where it is now. */
    take: (cards: `${Cards}-${Way}`, step: string, [dx, dy]: [number, number]) => {
      const [x, y] = now.moved[cards]?.[step] ?? [0, 0];
      move({ ...now.moved, [cards]: { ...now.moved[cards], [step]: [x + dx, y + dy] } });
    },
    /** Everything back where the drawing puts it. */
    tidy: (cards: `${Cards}-${Way}`) => move({ ...now.moved, [cards]: {} }),
    undo: () => {
      const last = before.pop();
      if (!last) return;
      setUndoable(before.length);
      keep({ ...now, moved: last });
    },
  };
}
