// Who does the step: the model, and moving it to another provider.

import { providerOf } from "../../../core/providers";
import { Destinations } from "../../providers/Destinations";
import { Models } from "../../providers/Models";
import { requestMove } from "../../providers/move";
import { useStep, type Can } from "../shared";
import { tr } from "../../../i18n";

export function WhoSection(props: { id: string; can?: Can }) {
  const { step, set } = useStep(() => props.id);
  const provider = () => providerOf(step().provider);
  return (
      <section class="who" style={{ "--mark": provider().color }}>
        <div inert={Boolean(props.can && !props.can.has("model"))}><Models provider={step().provider} model={step().model} onPick={(model) => set({ model })} /></div>
        <div class="who__move" inert={Boolean(props.can)}><span>{tr("move-to")}</span><Destinations not={step().provider} onPick={(to) => requestMove([props.id], to)} /></div>
      </section>
  );
}
