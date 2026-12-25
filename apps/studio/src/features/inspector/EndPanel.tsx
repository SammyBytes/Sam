// The end: what the flow hands over, one piece of data or several.
import { Show } from "solid-js";
import { resultsOf, toggleResult } from "../../core/results";
import { Chips, useStep } from "./shared";
import { tr } from "../../i18n";

export function EndPanel(props: { id: string }) {
  const { step, data, set } = useStep(() => props.id);
  const all = () => data().map((d) => d.ref);
  const every = () => all().length > 0 && all().every((r) => resultsOf(step().result).includes(r));
  return (
    <>
      <section>
        <h3>{tr("end-what")}</h3>
        <p class="help">{tr("end-several")}</p>
        <Chips data={data()} pick={(ref) => set({ result: toggleResult(step().result, ref) })} chosen={resultsOf(step().result)} />
        <Show when={all().length > 1}><button type="button" class="link" onClick={() => set({ result: every() ? "" : all().join("|") })}>{tr(every() ? "end-none" : "end-all")}</button></Show>
      </section>
    </>
  );
}
