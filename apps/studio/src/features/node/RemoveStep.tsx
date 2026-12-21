import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import { describeRemoval, removeStep } from "../../domain/rewrite/remove";
import type { FlowSession } from "../../state/flow";
import { Button } from "../../ui";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Removes the step shown in the panel. A step with nothing in it and nothing using its result goes at once (undo is
 * one click away); otherwise the person is told what would be lost and chooses. Delete does the same from the keyboard.
 */
export function RemoveStep(props: { session: FlowSession; id: string; onRemoved: () => void }) {
  const editing = () => props.session.editing;
  const [asking, setAsking] = createSignal(false);
  const [problem, setProblem] = createSignal<string | null>(null);
  createEffect(() => props.id, () => { setAsking(false); setProblem(null); void editing().ensureAst(); });
  const flow = () => {
    const outcome = props.session.result()?.outcome;
    return outcome?.ok ? outcome.plan.flow : null;
  };
  const loss = createMemo(() => {
    const ast = editing().ast();
    const name = flow();
    if (!ast || !name) return null;
    try {
      return describeRemoval(props.session.source(), ast as never, name, props.id);
    } catch {
      return null;
    }
  });

  async function remove(mode: "all" | "keep"): Promise<void> {
    const name = flow();
    if (!name) return;
    const failed = await editing().edit((text, ast) => removeStep(text, ast as never, name, props.id, mode));
    if (failed) setProblem(failed);
    else props.onRemoved();
  }
  /** What the person asked for: nothing to lose removes at once, else the question appears. */
  function ask(): void {
    const l = loss();
    if (!l) return void setProblem("Reading the flow… try again in a moment.");
    if (l.inside === 0 && l.uses === 0) void remove("all");
    else setAsking(true);
  }

  const key = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    if (event.key !== "Delete" || event.defaultPrevented || target?.closest("input, textarea, select, [contenteditable]")) return;
    event.preventDefault();
    ask();
  };
  window.addEventListener("keydown", key);
  onCleanup(() => window.removeEventListener("keydown", key));

  return (
    <section class="node-panel__danger" aria-label="Remove this step">
      <Show when={!asking()} fallback={
        <div class="node-panel__confirm node-panel__enter" role="alertdialog" aria-label="Remove this step?">
          <p class="node-panel__confirm-text">
            <Show when={loss()!.inside > 0}>It has {plural(loss()!.inside, "step", "steps")} inside. </Show>
            <Show when={loss()!.uses > 0}>Later lines use its result ({loss()!.name}, {plural(loss()!.uses, "time", "times")}) and will stop working. </Show>
            Undo brings it back.
          </p>
          <div class="node-panel__confirm-actions">
            <Button size="sm" variant="primary" onClick={() => void remove("all")}>{loss()!.inside > 0 ? "Remove it and what is inside" : "Remove it"}</Button>
            <Show when={loss()!.canKeep && loss()!.inside > 0}><Button size="sm" variant="secondary" onClick={() => void remove("keep")}>Remove only it, keep the steps</Button></Show>
            <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>Cancel</Button>
          </div>
        </div>
      }>
        <Button size="sm" variant="ghost" icon="trash" disabled={!loss()} onClick={ask}>Remove this step</Button>
      </Show>
      <Show when={problem()}><p class="node-panel__error" role="alert">{problem()}</p></Show>
    </section>
  );
}
