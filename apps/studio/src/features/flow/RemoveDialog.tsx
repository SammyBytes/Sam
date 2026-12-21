import { onCleanup, Show } from "solid-js";
import { Button } from "../../ui";
import type { Asking } from "./removing";

/** The question before removing several steps, or one that has something to lose. Escape keeps them. */
export function RemoveDialog(props: { asking: Asking; onConfirm: () => void; onCancel: () => void }) {
  const one = () => props.asking.steps === 1;
  // Focus goes to the question and back to where it was when the question closes.
  const before = document.activeElement as HTMLElement | null;
  // After the dialog is gone: focusing while it is being taken down writes state from inside that (an error).
  onCleanup(() => queueMicrotask(() => before?.focus?.()));
  return (
    <div class="flow-ask" ref={(el) => queueMicrotask(() => el.querySelector("button")?.focus())} role="alertdialog" aria-labelledby="flow-ask-text" onKeyDown={(e) => { if (e.key === "Escape") props.onCancel(); }}>
      <p class="flow-ask__text" id="flow-ask-text">
        Remove {props.asking.steps} {one() ? "step" : "steps"}?
        <Show when={props.asking.inside > 0}> What is inside goes too.</Show>
        <Show when={props.asking.used > 0}> Other steps use results from what you are removing.</Show>
        <Show when={props.asking.returnsNow.length > 0}> The flow will give back the result of {props.asking.returnsNow.join(", ")} instead.</Show>
        <Show when={props.asking.returnsDropped > 0}> The flow will no longer give back {one() ? "its result" : "their results"}.</Show>
        {one() ? " Undo brings it back." : " Undo brings them back."}
      </p>
      <Button size="sm" variant="primary" onClick={props.onConfirm}>Remove</Button>
      <Button size="sm" variant="ghost" onClick={props.onCancel}>Cancel</Button>
    </div>
  );
}
