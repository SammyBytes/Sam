// Who does the step: the provider, each by its logo and name, and below the models it has.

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
        <h3>{tr("who-title")}</h3>
        <div class="who__move" inert={Boolean(props.can)}><Destinations named on={step().provider} onPick={(to) => { if (to !== step().provider) requestMove([props.id], to); }} /></div>
        <h3>{tr("model")}</h3>
        <div inert={Boolean(props.can && !props.can.has("model"))}><Models provider={step().provider} model={step().model} onPick={(model) => set({ model })} /></div>
      </section>
  );
}
