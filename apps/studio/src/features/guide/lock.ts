// While a lesson is on, only what its step asks for answers: anything else is stopped before the editor hears it.

export type Rule = { open: string; board?: boolean; never?: (target: Element) => boolean };

/** The tutorial's own things, always. */
const OWN = ".coach, .coach-spot, .toast";

export function allows(rule: Rule, type: string, target: Element): boolean {
  if (target.closest(OWN)) return true;
  if (rule.never?.(target) || type === "contextmenu") return false;
  // the empty board can be moved around; a double click there only adds when the step is about adding
  const board = target.matches(".canvas, .world, .wires");
  if (type === "dblclick") return (!!rule.board && board) || !!target.closest(".does");
  if (board) return type !== "keydown" || !!rule.board;
  return !!target.closest(rule.open);
}

/** Listens before anyone else does. Returns how to stop. */
export function lock(rule: () => Rule | null, refused: () => void): () => void {
  const hear = (e: Event) => {
    const now = rule();
    if (!now || !(e.target instanceof Element)) return;
    // moving the focus stays possible from anywhere
    if (e instanceof KeyboardEvent && (e.key === "Tab" || e.key === "Shift")) return;
    if (allows(now, e.type, e.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type === "pointerdown" || e.type === "keydown" || e.type === "contextmenu") refused();
  };
  const types = ["pointerdown", "click", "dblclick", "contextmenu", "keydown"];
  for (const t of types) window.addEventListener(t, hear, true);
  return () => { for (const t of types) window.removeEventListener(t, hear, true); };
}
