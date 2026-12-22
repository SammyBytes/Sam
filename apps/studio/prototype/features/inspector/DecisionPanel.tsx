// A decision: which answer of an earlier step sends the flow down "yes".

import { For, Show } from "solid-js";
import { pretty, says } from "../../core/data";
import { next } from "../../core/graph";
import type { DataType } from "../../core/schema";
import type { Condition } from "../../core/types";
import { flow, now } from "../../state/store";
import { useStep } from "./shared";

const opsFor = (type: DataType | undefined): [Condition["op"], string][] =>
  type === "boolean" ? [["true", "es sí"], ["false", "es no"]]
  : type === "number" ? [["==", "es"], ["!=", "no es"], [">", "mayor que"], ["<", "menor que"]]
  : [["==", "es"], ["!=", "no es"]];

export function DecisionPanel(props: { id: string }) {
  const { step, data, set } = useStep(() => props.id);
  /** A yes/no is one choice ("Revisor aprueba"); anything else is compared with a value. */
  const choices = () =>
    data().flatMap((d) => (d.type === "boolean" ? [{ value: `${d.ref}|true`, label: says(d.ref) }, { value: `${d.ref}|false`, label: says(d.ref, false) }] : [{ value: `${d.ref}|==`, label: `${pretty(d.ref)}…` }]));
  const chosen = () => { const c = step().cond; return `${c.ref}|${c.op === "true" || c.op === "false" ? c.op : "=="}`; };
  const options = () => data().find((d) => d.ref === step().cond.ref)?.options ?? [];
  const nameAfter = (out: string) => { const to = next(flow(), props.id, out); return to ? flow().steps[to]!.name : "termina aquí"; };
  const cond = (part: Partial<Condition>) => set({ cond: { ...now().steps[props.id]!.cond, ...part } }, "cond");

  return (
    <>
      <section>
        <h3>Sigue por «sí» cuando</h3>
        <Show when={data().length > 0} fallback={<p class="empty">Conecta esta decisión después de otro paso para mirar lo que responde.</p>}>
          <div class="sentence">
            <div class="choose" role="radiogroup" aria-label="Cuándo sigue por sí">
              <For each={choices()}>{(c) => <button type="button" role="radio" aria-checked={c.value === chosen() ? "true" : "false"} onClick={() => { const [ref = "", op = "=="] = c.value.split("|"); cond({ ref, op: op as Condition["op"], value: data().find((d) => d.ref === ref)?.options[0] ?? "" }); }}>{c.label}</button>}</For>
            </div>
            <Show when={step().cond.ref && !["true", "false"].includes(step().cond.op)}>
              <div class="choose" role="radiogroup" aria-label="Comparación">
                <For each={opsFor(data().find((d) => d.ref === step().cond.ref)?.type)}>{(o) => <button type="button" role="radio" aria-checked={step().cond.op === o[0] ? "true" : "false"} onClick={() => cond({ op: o[0] })}>{o[1]}</button>}</For>
              </div>
              <Show when={options().length > 0} fallback={<input aria-label="Valor" placeholder="escribe el valor" value={step().cond.value} onInput={(e) => cond({ value: e.currentTarget.value })} />}>
                <div class="choose" role="radiogroup" aria-label="Valor">
                  <For each={options()}>{(o) => <button type="button" role="radio" aria-checked={step().cond.value === o ? "true" : "false"} onClick={() => cond({ value: o })}>{o}</button>}</For>
                </div>
              </Show>
            </Show>
          </div>
          <Show when={step().cond.ref && ["true", "false"].includes(step().cond.op)}>
            <ul class="example">
              <li><b>{says(step().cond.ref, step().cond.op === "true")}</b><span>→ {nameAfter("yes")}</span></li>
              <li><b>{says(step().cond.ref, step().cond.op !== "true")}</b><span>→ {nameAfter("no")}</span></li>
            </ul>
          </Show>
        </Show>
      </section>
    </>
  );
}
