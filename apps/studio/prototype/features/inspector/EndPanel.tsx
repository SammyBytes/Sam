// The end: what the flow hands over.

import { Chips } from "./shared";
import { useStep } from "./shared";

export function EndPanel(props: { id: string }) {
  const { step, data, set } = useStep(() => props.id);
  return (
    <>
      <section>
        <h3>Qué entrega el flujo</h3>
        <Chips data={data()} pick={(ref) => set({ result: ref })} chosen={step().result} />
      </section>
    </>
  );
}
