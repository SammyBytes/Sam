import { Show } from "solid-js";
import type { Wrapper } from "../../domain/rewrite/wrap";
import { Button } from "../../ui";

const CHOICES: { id: Wrapper; label: string; note: string }[] = [
  { id: "for", label: "For each item", note: "Repeat these steps for every item" },
  { id: "loop", label: "Repeat until it works", note: "Up to a few rounds" },
  { id: "branch", label: "Only if…", note: "Run these only when something is true" },
];

/**
 * What can be done with the picked cards: put them inside a for-each, a loop or a decision (that draws the border
 * around them). Shown at the pointer after a right click, otherwise at the bottom of the canvas.
 */
export function WrapMenu(props: { count: number; at: { x: number; y: number } | null; problem: string | null; onWrap: (wrapper: Wrapper) => void; onClear: () => void }) {
  return (
    <div class="wrap" data-at={props.at ? "pointer" : "bottom"} style={props.at ? { left: `${props.at.x}px`, top: `${props.at.y}px` } : undefined} role="menu" aria-label="Wrap the picked steps">
      <p class="wrap__title">{props.count === 1 ? "1 step picked" : `${props.count} steps picked`}: put {props.count === 1 ? "it" : "them"} inside</p>
      <div class="wrap__choices">
        {CHOICES.map((choice) => (
          <button type="button" role="menuitem" class="wrap__choice" onClick={() => props.onWrap(choice.id)}>
            <span class="wrap__label">{choice.label}</span>
            <span class="wrap__note">{choice.note}</span>
          </button>
        ))}
      </div>
      <Show when={props.problem}><p class="wrap__problem" role="alert">{props.problem}</p></Show>
      <p class="wrap__hint">Shift-click cards to pick more, next to each other.</p>
      <Button size="sm" variant="ghost" onClick={props.onClear}>Clear</Button>
    </div>
  );
}
