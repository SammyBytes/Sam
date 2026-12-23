// "Repeat": when to stop, how many times at most and what the next turn remembers.

import { createMemo, For, Show } from "solid-js";
import { answersOf, says } from "../../core/data";
import { bodyOf } from "../../core/graph";
import type { Condition } from "../../core/types";
import { flow, now } from "../../state/store";
import { useStep } from "./shared";
import { tr } from "../../i18n";

export function RepeatPanel(props: { id: string }) {
  const { step, set } = useStep(() => props.id);
  const stoppers = createMemo(() => bodyOf(flow(), props.id).flatMap((id) => answersOf(flow().steps[id]!)));
  const cond = (part: Partial<Condition>) => set({ cond: { ...now().steps[props.id]!.cond, ...part } }, "cond");
  return (
    <>
      <section class="say">
        <p class="say__line">
          {tr("repeat-until")}
          <Show when={stoppers().length > 0} fallback={<em>{tr("repeat-needs-judge")}</em>}>
            <span class="choose" role="radiogroup" aria-label={tr("repeat-when")}>
              <For each={stoppers()}>{(a) => <button type="button" role="radio" aria-checked={step().cond.ref === a.ref ? "true" : "false"} onClick={() => cond({ ref: a.ref, op: "true" })}>{says(a.ref)}</button>}</For>
            </span>
            ,
          </Show>
          {tr("at-most")}
          <span class="stepper">
            <button type="button" aria-label={tr("less")} onClick={() => set({ rounds: Math.max(1, now().steps[props.id]!.rounds - 1) })}>−</button>
            <b>{step().rounds}</b>
            <button type="button" aria-label={tr("more")} onClick={() => set({ rounds: Math.min(20, now().steps[props.id]!.rounds + 1) })}>+</button>
          </span>
          {tr("times")}
        </p>
        <label class="switch">
          <input type="checkbox" checked={step().memory} onChange={(e) => set({ memory: e.currentTarget.checked })} />
          <span>{tr("repeat-remembers")}</span>
        </label>
        <p class="help">{tr("repeat-note")}</p>
      </section>
    </>
  );
}
