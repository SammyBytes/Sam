// Asking first: the question, and the data the person sees before answering.

import { QuestionSection } from "./fields";
import { Chips, useStep, type Can } from "./shared";
import { Show } from "solid-js";
import { tr } from "../../i18n";
import { MOST_MINUTES, waitMinutes } from "../../state/approval";

export function ApprovePanel(props: { id: string; can?: Can }) {
  const { step, data, set } = useStep(() => props.id);
  return (
    <>
      <QuestionSection locked={Boolean(props.can && !props.can.has("question"))} value={step().prompt} onInput={(prompt) => set({ prompt }, "prompt")} />
      {/* a .sb file says neither: showing them would put words in its mouth */}
      <Show when={!props.can}>
        <section>
          <h3>{tr("approve-shows")}</h3>
          <Chips data={data()} pick={(ref) => set({ result: ref })} chosen={step().result} />
        </section>
        <section>
          <h3>{tr("approve-wait")}</h3>
          <input type="number" min="1" max={MOST_MINUTES} value={waitMinutes(step().wait)} onChange={(e) => set({ wait: waitMinutes(Number(e.currentTarget.value)) }, "wait")} />
          <p class="help">{tr("approve-wait-note")}</p>
        </section>
      </Show>
    </>
  );
}
