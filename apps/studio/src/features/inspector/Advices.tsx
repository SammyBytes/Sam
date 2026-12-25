// What looks wrong in the flow, each with its way out. Undo brings it back.

import { For } from "solid-js";
import type { Advice } from "../../core/advice";
import { change } from "../../state/store";

export function Advices(props: { list: Advice[]; onFixed?: () => void }) {
  return (
    <For each={props.list}>
      {(a) => (
        <div class="advice" role="note">
          <p>{a.text}</p>
          <For each={a.fixes}>{(fix) => <button type="button" onClick={() => { change(fix.apply); props.onFixed?.(); }}>{fix.label}</button>}</For>
        </div>
      )}
    </For>
  );
}
