// "For each": which list is walked.

import { For } from "solid-js";
import { pretty } from "../../core/data";
import { useStep } from "./shared";
import { tr } from "../../i18n";

export function EachPanel(props: { id: string }) {
  const { step, data, set } = useStep(() => props.id);
  return (
    <>
      <section class="say">
        <p class="say__line">
          Con cada una de
          <span class="choose" role="radiogroup" aria-label={tr("which-list")}>
            <For each={data().filter((d) => d.type === "array")}>{(d) => <button type="button" role="radio" aria-checked={step().list === d.ref ? "true" : "false"} onClick={() => set({ list: d.ref })}>{pretty(d.ref)}</button>}</For>
          </span>
        </p>
        <p class="help">{data().some((d) => d.type === "array") ? tr("each-note") : tr("each-none")}</p>
        <p class="say__line">
          {tr("at-once")}
          <span class="choose" role="radiogroup" aria-label={tr("at-once")}>
            <For each={[1, 3, 5]}>{(n) => <button type="button" role="radio" aria-checked={(step().parallel ?? 1) === n ? "true" : "false"} onClick={() => set({ parallel: n })}>{n}</button>}</For>
          </span>
        </p>
      </section>
    </>
  );
}
