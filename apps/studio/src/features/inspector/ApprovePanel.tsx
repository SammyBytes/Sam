// Asking first: the question, and the data the person sees before answering.

import { Chips, useStep } from "./shared";
import { tr } from "../../i18n";
import { MOST_MINUTES, waitMinutes } from "../../state/approval";

export function ApprovePanel(props: { id: string }) {
  const { step, data, set } = useStep(() => props.id);
  return (
    <>
      <section>
        <h3>{tr("approve-question")}</h3>
        <textarea rows={2} value={step().prompt} placeholder={tr("approve-question-eg")} onInput={(e) => set({ prompt: e.currentTarget.value }, "prompt")} />
        <p class="help">{tr("approve-note")}</p>
      </section>
      <section>
        <h3>{tr("approve-shows")}</h3>
        <Chips data={data()} pick={(ref) => set({ result: ref })} chosen={step().result} />
      </section>
      <section>
        <h3>{tr("approve-wait")}</h3>
        <input type="number" min="1" max={MOST_MINUTES} value={waitMinutes(step().wait)} onChange={(e) => set({ wait: waitMinutes(Number(e.currentTarget.value)) }, "wait")} />
        <p class="help">{tr("approve-wait-note")}</p>
      </section>
    </>
  );
}
