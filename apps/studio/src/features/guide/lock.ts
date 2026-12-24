// While a lesson is on, only what it asks for answers: anything else is stopped before the editor hears it.
import { type Beat } from "./lessons";

/** Where a press is welcome in each lesson. A lesson that is not listed leaves everything on. */
const OPEN: Partial<Record<Beat, string>> = {
  add: ".palette, .catch",
  join: '.out[data-from="start"]',
  job: ".card[data-agent], .does, .bench__close",
  data: ".card[data-agent], .does, .bench__close",
  rehearse: ".top__run",
  real: ".scrim, .bench--run",
};
/** The tutorial's own things, always. */
const OWN = ".coach, .coach-spot, .toast";

export function allows(at: Beat, type: string, target: Element): boolean {
  const open = OPEN[at];
  if (open === undefined || target.closest(OWN)) return true;
  // the other kinds of step are for later
  if (at === "add" && target.closest(".palette .steps, .palette .role")) return false;
  // the empty board can be moved around; a double click there only adds when the lesson is about adding
  const board = target.matches(".canvas, .world, .wires");
  if (type === "contextmenu") return false;
  if (type === "dblclick") return at === "add" ? board || !!target.closest(open) : !!target.closest(".does");
  if (board) return type !== "keydown" || at === "add";
  return !!target.closest(open);
}

/** Listens before anyone else does. Returns how to stop. */
export function lock(at: () => Beat | null, refused: () => void): () => void {
  const hear = (e: Event) => {
    const beat = at();
    if (!beat || !(e.target instanceof Element)) return;
    // moving the focus and leaving a field stay possible from anywhere
    if (e instanceof KeyboardEvent && (e.key === "Tab" || e.key === "Shift")) return;
    if (allows(beat, e.type, e.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type === "pointerdown" || e.type === "keydown" || e.type === "contextmenu") refused();
  };
  const types = ["pointerdown", "click", "dblclick", "contextmenu", "keydown"];
  for (const t of types) window.addEventListener(t, hear, true);
  return () => { for (const t of types) window.removeEventListener(t, hear, true); };
}
