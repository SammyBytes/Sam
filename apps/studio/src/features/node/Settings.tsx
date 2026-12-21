import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { modelSuggestions } from "../../domain/models";
import { countAgentUses } from "../../domain/plan";
import { addProperty, findBlock, removeProperty, setProperty } from "../../domain/rewrite/properties";
import { AGENT_SETTINGS, agentKind, GROUPS, type Group, newValue, settingsOf, valueFor } from "../../domain/rewrite/settings";
import type { FlowSession } from "../../state/flow";
import { Field, Segmented } from "../../ui";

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
      <Segmented label="Kind of setting" options={GROUPS} value={group()} onChange={setGroup} />
      <Show when={editing().problem()}><p class="node-panel__error" role="alert">{editing().problem()}</p></Show>
      <Show when={block()} fallback={<p class="node-panel__muted">Reading the flow…</p>}>
        <Show when={group() === "model"}>
          <div class="node-panel__how">
            <span class="node-panel__how-title">{kind() === "provider" ? "Runs online" : "Runs on this computer"}</span>
            <span class="node-panel__muted">{kind() === "provider" ? <>through the provider <code>{provider()}</code></> : kind() === "mock" ? "with the test runner: it answers without calling any model" : <>with the <code>{kind()}</code> runner, which starts a program here</>}</span>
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
