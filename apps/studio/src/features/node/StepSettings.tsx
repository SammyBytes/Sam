import { createEffect, createMemo, Show } from "solid-js";
import { findStatement, optionValue, positionOf, setCondition, setLoopRounds, setOptions } from "../../domain/rewrite/statements";
import type { BranchStep, ForStep, LoopStep } from "../../domain/plan";
import type { FlowSession } from "../../state/flow";
import { Field } from "../../ui";

/** The settings of a decision, a loop or a for-each card: what makes it go one way, how many times, how many at once. */
export function StepSettings(props: { session: FlowSession; step: BranchStep | LoopStep | ForStep }) {
  const editing = () => props.session.editing;
  // The file's structure is read once editing starts; opening a flow with editing already on needs it too.
  createEffect(() => props.step.id, () => void editing().ensureAst());
  const statement = createMemo(() => {
    const ast = editing().ast();
    const at = positionOf(props.step.id);
    if (!ast || !at) return null;
    try {
      return findStatement(ast, at.line, at.column);
    } catch {
      return null;
    }
  });
  const change = (make: (text: string, node: NonNullable<ReturnType<typeof statement>>) => ReturnType<typeof setCondition>) =>
    void editing().edit((text, ast) => {
      const at = positionOf(props.step.id)!;
      return make(text, findStatement(ast, at.line, at.column));
    });
  const step = () => props.step;

  return (
    <section class="node-panel__settings node-panel__enter" aria-label="Settings of this step">
      <Show when={editing().problem()}><p class="node-panel__error" role="alert">{editing().problem()}</p></Show>
      <Show when={statement()} fallback={<p class="node-panel__muted">Reading the flow…</p>}>
        <Show when={step().kind === "branch"}>
          <Field id="step-condition" label="Condition" hint="True or false, built from an earlier answer, like triage.ok" value={(step() as BranchStep).condition} onChange={(typed) => change((text, node) => setCondition(text, node, typed))} />
        </Show>
        <Show when={step().kind === "loop"}>
          <Field id="step-rounds" label="Most rounds" hint="It stops after this many, even if it is not done" value={optionValue(props.session.source(), statement()!, "max_rounds") ?? (step() as LoopStep).maxRounds} onChange={(typed) => change((text, node) => setLoopRounds(text, node, Number(typed)))} />
        </Show>
        <Show when={step().kind === "for"}>
          <Field id="step-parallel" label="At the same time" placeholder="One at a time" hint="How many items are handled together. Empty means one at a time." value={optionValue(props.session.source(), statement()!, "parallel") ?? ""} onChange={(typed) => change((text, node) => setOptions(text, node, { parallel: typed.trim() === "" ? null : typed.trim() }))} />
        </Show>
      </Show>
    </section>
  );
}
