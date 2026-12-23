// The end: what the flow hands over.

import { Chips } from "./shared";
import { useStep } from "./shared";
import { tr } from "../../i18n";

export function EndPanel(props: { id: string }) {
  const { step, data, set } = useStep(() => props.id);
  return (
    <>
      <section>
        <h3>{tr("end-what")}</h3>
        <Chips data={data()} pick={(ref) => set({ result: ref })} chosen={step().result} />
      </section>
    </>
  );
}
