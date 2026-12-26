// What a local agent may do besides reading and changing files.

import { Show } from "solid-js";
import { grantsOf, mayRunCommands } from "../../../core/grants";
import { providerOf } from "../../../core/providers";
import { flow } from "../../../state/store";
import { useStep } from "../shared";
import { tr } from "../../../i18n";

export function GrantsSection(props: { id: string }) {
  const { step, set } = useStep(() => props.id);
  const provider = () => providerOf(step().provider);
  const granted = () => grantsOf(flow(), step());
  const whyNoCommands = () => (provider().canWrite ? tr("grant-commands-needs-writes") : tr("grant-commands-never"));
  return (
    <Show when={provider().local} fallback={<p class="help">{tr("grant-online-note")}</p>}>
      <Show when={flow().edition} fallback={<p class="help">{tr("grant-old-flow-note")}</p>}>
        <div class="may">
          <label>
            <input type="checkbox" role="switch" checked={granted().commands} disabled={!mayRunCommands(step())} onChange={(e) => set({ commands: e.currentTarget.checked })} />
            {" "}{tr("grant-run-commands")}
          </label>
          <p>{mayRunCommands(step()) ? tr("grant-commands-note") : whyNoCommands()}</p>
          <label>
            <input type="checkbox" role="switch" checked={granted().web} onChange={(e) => set({ web: e.currentTarget.checked })} />
            {" "}{tr("grant-use-web")}
          </label>
        </div>
      </Show>
    </Show>
  );
}
