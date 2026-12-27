// What an agent may do, one switch each with what it means.

import { For, Show } from "solid-js";
import { grantsOf, mayRunCommands } from "../../../core/grants";
import { providerOf } from "../../../core/providers";
import { flow } from "../../../state/store";
import { useStep } from "../shared";
import { tr } from "../../../i18n";
import { showTools } from "../../tools/state";

/** Which of the connected tools this agent may use on its own. Only those that read. */
function AgentTools(props: { id: string }) {
  const { step, set } = useStep(() => props.id);
  const offered = () => (flow().servers ?? []).flatMap((s) => s.tools.filter((t) => !s.mut?.includes(t)).map((t) => ({ grant: `${s.name}.${t}`, server: s.name, tool: t })));
  const has = (grant: string) => Boolean(step().mcp?.includes(grant));
  const toggle = (grant: string, on: boolean) => set({ mcp: on ? [...(step().mcp ?? []), grant] : (step().mcp ?? []).filter((g) => g !== grant) });
  return (
    <Show when={step().provider === "claude"} fallback={<p class="help">{tr("mcp-only-claude")}</p>}>
      <h3>{tr("tools")}</h3>
      <Show when={offered().length} fallback={<p class="help">{tr("tools-none")}</p>}>
        <p class="help">{tr("tools-agent-help")}</p>
        <For each={offered()}>{(o) => <Permission title={o.tool} text={tr("tools-from", { server: o.server })} on={has(o.grant)} onChange={(on) => toggle(o.grant, on)} />}</For>
      </Show>
      <button type="button" class="top__button" onClick={showTools}>{tr("tools-open")}</button>
    </Show>
  );
}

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
    <>
    <Show when={provider().local} fallback={<p class="help">{tr("grant-online-note")}</p>}>
      <Show when={flow().edition} fallback={<p class="help">{tr("grant-old-flow-note")}</p>}>
        <Permission title={tr("grant-run-commands")} text={mayRunCommands(step()) ? tr("grant-commands-note") : whyNoCommands()} on={granted().commands} disabled={!mayRunCommands(step())} onChange={(commands) => set({ commands })} />
        <Permission title={tr("grant-use-web")} text={tr("grant-web-note")} on={granted().web} onChange={(web) => set({ web })} />
      </Show>
    </Show>
    <AgentTools id={props.id} />
    </>
  );
}
