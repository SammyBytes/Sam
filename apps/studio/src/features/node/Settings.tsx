import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { modelSuggestions } from "../../domain/models";
import { countAgentUses } from "../../domain/plan";
import { changeHowItRuns, type Target } from "../../domain/rewrite/agent";
import { PROVIDER_PRESETS, providerNames, renameAgent } from "../../domain/rewrite/declarations";
import { addProperty, findBlock, removeProperty, setProperty } from "../../domain/rewrite/properties";
import { AGENT_SETTINGS, agentKind, GROUPS, type Group, newValue, settingsOf, valueFor } from "../../domain/rewrite/settings";
import type { FlowSession } from "../../state/flow";
import { Field, Segmented } from "../../ui";

const WHERE = [{ id: "local" as const, label: "On this computer" }, { id: "online" as const, label: "Online" }];
const RUNNERS = [{ id: "claude" as const, label: "Claude Code" }, { id: "opencode" as const, label: "OpenCode" }, { id: "mock" as const, label: "Practice (no AI)" }];

/**
 * An agent's settings, in groups (Model, Instructions, Limits). Every setting the agent can have is a field:
 * empty means "not set, use the default", so there is nothing to add or remove, only to fill or clear.
 * A change is made in the file when the person leaves the field, and only if sam accepts it.
 */
export function Settings(props: { session: FlowSession; agent: string }) {
  const editing = () => props.session.editing;
  const [group, setGroup] = createSignal<Group>("model");
  // The file's structure is read once editing starts; opening a flow with editing already on needs it too.
  createEffect(() => props.agent, () => void editing().ensureAst());

  const block = createMemo(() => {
    const ast = editing().ast();
    if (!ast) return null;
    try {
      return findBlock(ast, "agent", props.agent);
    } catch {
      return null;
    }
  });
  const all = createMemo(() => {
    const b = block();
    return b ? settingsOf(props.session.source(), b) : [];
  });
  const kind = () => (block() ? agentKind(props.session.source(), block()!) : "mock");
  const shown = () => AGENT_SETTINGS.filter((s) => s.group === group() && s.for.includes(kind()));
  const providers = () => {
    const declared = editing().ast() ? providerNames(editing().ast()!) : [];
    return [...declared, ...PROVIDER_PRESETS.filter((p) => !declared.includes(p))];
  };
  const firstModel = (name: string) => modelSuggestions("provider", name)[0] ?? "";
  const runTo = (to: Target) => void editing().edit((text, ast) => changeHowItRuns(text, ast, props.agent, to));
  const uses = () => {
    const outcome = props.session.result()?.outcome;
    return outcome?.ok ? countAgentUses(outcome.plan, props.agent) : 0;
  };
  const provider = () => all().find((s) => s.name === "provider")?.text ?? "";
  const required = (name: string) => name === "model" && kind() === "provider";

  /** Filling a field sets or adds the setting; clearing it removes it (so the default applies). */
  function commit(name: string, kindOfValue: { kind: "text" | "number" | "long" }, typed: string): void {
    const current = all().find((s) => s.name === name);
    const empty = typed.trim() === "";
    if (current && empty) {
      if (required(name)) return void editing().edit(() => { throw new Error("A model is needed: this agent runs through a provider."); });
      void editing().edit((text, ast) => removeProperty(text, findBlock(ast, "agent", props.agent), name));
    } else if (current) {
      if (typed !== current.text) void editing().edit((text, ast) => setProperty(text, findBlock(ast, "agent", props.agent), name, valueFor({ kind: kindOfValue.kind, literal: current.literal }, typed)));
    } else if (!empty) {
      void editing().edit((text, ast) => addProperty(text, findBlock(ast, "agent", props.agent), name, newValue(name, typed)));
    }
  }

  return (
    <section class="node-panel__settings node-panel__enter" aria-label={`Settings of ${props.agent}`}>
      <Show when={uses() > 1}><p class="node-panel__muted node-panel__shared node-panel__enter" role="note">This agent is used by {uses()} cards. Changing it here changes all of them.</p></Show>
      <Field id={`agent-name-${props.agent}`} label="Name" value={props.agent} hint="Shown on every card that uses this agent; they all get the new name." onChange={(typed) => { const to = typed.trim(); if (to && to !== props.agent) void editing().edit((text, ast) => renameAgent(text, ast, props.agent, to)); }} />
      <Segmented label="Kind of setting" options={GROUPS} value={group()} onChange={setGroup} />
      <Show when={editing().problem()}><p class="node-panel__error" role="alert">{editing().problem()}</p></Show>
      <Show when={block()} fallback={<p class="node-panel__muted">Reading the flow…</p>}>
        <Show when={group() === "model"}>
          <div class="node-panel__how node-panel__enter">
            <Segmented label="Where it runs" options={WHERE} value={kind() === "provider" ? "online" : "local"} onChange={(where) => runTo(where === "online" ? { kind: "provider", provider: providers()[0] ?? PROVIDER_PRESETS[0], model: firstModel(providers()[0] ?? PROVIDER_PRESETS[0]) } : { kind: "runner", runner: "claude" })} />
            <Show when={kind() !== "provider"}>
              <Segmented label="Runner" options={RUNNERS} value={kind() as "claude" | "opencode" | "mock"} onChange={(runner) => runTo({ kind: "runner", runner })} />
              <span class="node-panel__muted">{kind() === "mock" ? "Answers without calling any AI: good for trying a flow." : "Starts a program on this computer that does the work."}</span>
            </Show>
            <Show when={kind() === "provider"}>
              <Segmented label="Provider" options={providers().map((name) => ({ id: name, label: name }))} value={provider()} onChange={(name) => runTo({ kind: "provider", provider: name, model: firstModel(name) })} />
              <span class="node-panel__muted">It reads its key from <code>{provider().toUpperCase()}_API_KEY</code> on this computer; the key is never written in the file.</span>
            </Show>
          </div>
        </Show>
        <For each={shown()}>
          {(setting) => {
            const current = () => all().find((s) => s.name === setting.name);
            return (
              <div class="node-panel__setting">
                <Field
                  id={`setting-${props.agent}-${setting.name}`}
                  label={setting.label}
                  hint={setting.name === "model" && modelSuggestions(kind(), provider()).length ? `${setting.hint} · Ctrl Space for suggestions` : setting.hint}
                  placeholder={required(setting.name) ? "Required" : "Default"}
                  multiline={setting.kind === "long"}
                  suggestions={setting.name === "model" ? modelSuggestions(kind(), provider()) : undefined}
                  value={current()?.text ?? ""}
                  onChange={(typed) => commit(setting.name, setting, typed)}
                />
              </div>
            );
          }}
        </For>
        <Show when={shown().length === 0}><p class="node-panel__muted">Nothing to set here for this agent.</p></Show>
        <p class="node-panel__muted node-panel__tip">Leave a field empty to use the default.</p>
      </Show>
    </section>
  );
}
