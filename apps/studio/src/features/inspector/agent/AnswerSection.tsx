// What the step answers, as fields.

import { For, Show } from "solid-js";
import { RECIPES } from "../../../core/recipes";
import { anyPrivate } from "../../../core/schema";
import { setTab } from "../../../state/tabs";
import { FieldGuide } from "./FieldGuide";
import { change, now } from "../../../state/store";
import { Shape } from "../../schema/Shape";
import { ShapeCode } from "../../schema/ShapeCode";
import { useStep, type Can } from "../shared";
import { tr } from "../../../i18n";

export function AnswerSection(props: { id: string; can?: Can }) {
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
      <section class="answers-to" inert={Boolean(props.can)}>
        <h3>{tr("answers-what")}</h3>
        {/* where the answer comes from: the task of this very card */}
        <Show when={step().prompt.trim()} fallback={<button type="button" class="origin" data-empty="" onClick={() => setTab("task")}>{tr("origin-empty")}</button>}>
          <button type="button" class="origin" onClick={() => setTab("task")}>
            <span>{tr("origin", { name: step().name })}</span>
            <q>{step().prompt.replace(/\{([^{}]+)\.([^{}]+)\}/g, "[$2]")}</q>
          </button>
        </Show>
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
        <Show when={step().fields.length > 0}>
          <p class="help">{tr("private-why")}</p>
        </Show>
        <Show when={anyPrivate(step().fields)}>
          <p class="help">{tr("private-limits")}</p>
        </Show>
        <Shape fields={step().fields} onChange={(fields) => set({ fields }, "fields")} onRenames={renamed} under={(field) => <FieldGuide step={props.id} field={field} />} />
        <ShapeCode name={step().name} fields={step().fields} />
      </section>
  );
}
