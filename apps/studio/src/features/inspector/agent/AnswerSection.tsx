// What the step answers, as fields.

import { For, Show } from "solid-js";
import { RECIPES } from "../../../core/recipes";
import { uses } from "../../../core/uses";
import { change, flow, now } from "../../../state/store";
import { Shape } from "../../schema/Shape";
import { ShapeCode } from "../../schema/ShapeCode";
import { useStep } from "../shared";
import { tr } from "../../../i18n";

export function AnswerSection(props: { id: string; onFocus: () => void }) {
  const { step, set } = useStep(() => props.id);
  /** Answers renamed in the text keep everything that reads them pointing at them. */
  const renamed = (pairs: [string, string][]) => {
    const who = now().steps[props.id]!.name;
    const moves = new Map(pairs.map(([a, b]) => [`${who}.${a}`, `${who}.${b}`]));
    const ref = (r: string) => moves.get(r) ?? r;
    const text = (t: string) => t.replace(/\{([^{}]+\.[^{}]+)\}/g, (_, r: string) => `{${ref(r)}}`);
    change((f) => ({ ...f, steps: Object.fromEntries(Object.entries(f.steps).map(([key, s]) => [key, { ...s, prompt: text(s.prompt), list: ref(s.list), result: ref(s.result), cond: { ...s.cond, ref: ref(s.cond.ref) } }])) }), `${props.id}-fields`);
  };
  return (
      <section class="answers-to">
        <h3>{tr("answers-what")}</h3>
        <p class="help">{tr("answer-explain")}</p>
        <Show when={step().fields.length === 0}>
          <div class="recipes" role="group" aria-label={tr("recipes")}>
            <For each={RECIPES}>{(r) => (
              <button type="button" onClick={() => set({ fields: r.fields() })}>
                <b>{tr(`recipe-${r.id}`)}</b>
                <span>{r.fields().map((f) => f.name).join(" · ")}</span>
                <small>{tr(`recipe-${r.id}-for`)}</small>
              </button>
            )}</For>
          </div>
          <p class="help">{tr("answer-free")}</p>
        </Show>
        <Shape fields={step().fields} onChange={(fields) => set({ fields }, "fields")} onRenames={renamed} onFocus={props.onFocus} />
        <Show when={step().fields.length > 0}>
          <h4>{tr("answer-used")}</h4>
          <ul class="uses">
            <For each={uses(flow(), props.id)}>{(u) => <li data-unused={u.by.length ? undefined : ""}><b>{u.field}</b><span>{u.by.length ? u.by.join(", ") : tr("answer-unused")}</span></li>}</For>
          </ul>
        </Show>
        <ShapeCode name={step().name} fields={step().fields} />
      </section>
  );
}
