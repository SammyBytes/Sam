// "For each": which list is walked.

import { For } from "solid-js";
import { pretty } from "../../core/data";
import { useStep } from "./shared";

export function EachPanel(props: { id: string }) {
  const { step, data, set } = useStep(() => props.id);
  return (
    <>
      <section class="say">
        <p class="say__line">
          Con cada una de
          <span class="choose" role="radiogroup" aria-label="De qué lista">
            <For each={data().filter((d) => d.type === "array")}>{(d) => <button type="button" role="radio" aria-checked={step().list === d.ref ? "true" : "false"} onClick={() => set({ list: d.ref })}>{pretty(d.ref)}</button>}</For>
          </span>
        </p>
        <p class="help">{data().some((d) => d.type === "array") ? "Lo que hay dentro de la caja se hace una vez por cada una." : "Todavía no hay ninguna lista. Pon antes un paso que responda una, por ejemplo un Planificador."}</p>
      </section>
    </>
  );
}
