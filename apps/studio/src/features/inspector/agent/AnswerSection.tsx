// What the step answers, as fields.

import { mapResults } from "../../../core/results";
import { change, now } from "../../../state/store";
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
    change((f) => ({ ...f, steps: Object.fromEntries(Object.entries(f.steps).map(([key, s]) => [key, { ...s, prompt: text(s.prompt), list: ref(s.list), result: mapResults(s.result, ref), cond: { ...s.cond, ref: ref(s.cond.ref) } }])) }), `${props.id}-fields`);
  };
  return (
      <section class="answers-to">
        <h3>{tr("answers-what")}</h3>
        <Shape fields={step().fields} onChange={(fields) => set({ fields }, "fields")} onRenames={renamed} onFocus={props.onFocus} />
        <ShapeCode name={step().name} fields={step().fields} />
      </section>
  );
}
