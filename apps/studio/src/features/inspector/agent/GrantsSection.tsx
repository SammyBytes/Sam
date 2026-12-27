// What an agent may do, one switch each with what it means.

import { Show } from "solid-js";
import { grantsOf, mayRunCommands } from "../../../core/grants";
import { providerOf } from "../../../core/providers";
import { flow } from "../../../state/store";
import { useStep } from "../shared";
import { tr } from "../../../i18n";

export function Permission(props: { title: string; text: string; on: boolean; disabled?: boolean; onChange?: (on: boolean) => void }) {
  return (
    <label class="permit" data-on={props.on ? "" : undefined} data-disabled={props.disabled ? "" : undefined}>
      <span><b>{props.title}</b><small>{props.text}</small></span>
      <input type="checkbox" role="switch" aria-label={props.title} checked={props.on} disabled={props.disabled} onChange={(e) => props.onChange?.(e.currentTarget.checked)} />
    </label>
  );
}

export function GrantsSection(props: { id: string }) {
  const { step, set } = useStep(() => props.id);
  const provider = () => providerOf(step().provider);
  const granted = () => grantsOf(flow(), step());
  const whyNoCommands = () => (provider().canWrite ? tr("grant-commands-needs-writes") : tr("grant-commands-never"));
  return (
    <Show when={provider().local} fallback={<p class="help">{tr("grant-online-note")}</p>}>
      <Show when={flow().edition} fallback={<p class="help">{tr("grant-old-flow-note")}</p>}>
        <Permission title={tr("grant-run-commands")} text={mayRunCommands(step()) ? tr("grant-commands-note") : whyNoCommands()} on={granted().commands} disabled={!mayRunCommands(step())} onChange={(commands) => set({ commands })} />
        <Permission title={tr("grant-use-web")} text={tr("grant-web-note")} on={granted().web} onChange={(web) => set({ web })} />
      </Show>
    </Show>
  );
}
