// Who does the step: the model, and moving it to another provider.

import { providerOf } from "../../../core/providers";
import { Destinations } from "../../providers/Destinations";
import { Models } from "../../providers/Models";
import { requestMove } from "../../providers/move";
import { useStep } from "../shared";

export function WhoSection(props: { id: string }) {
  const { step, set } = useStep(() => props.id);
  const provider = () => providerOf(step().provider);
  return (
      <section class="who" style={{ "--mark": provider().color }}>
        <Models provider={step().provider} model={step().model} onPick={(model) => set({ model })} />
        <div class="who__move"><span>Pasar a</span><Destinations not={step().provider} onPick={(to) => requestMove([props.id], to)} /></div>
      </section>
  );
}
