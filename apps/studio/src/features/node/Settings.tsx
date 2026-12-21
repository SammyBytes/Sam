import { createMemo, For, Show } from "solid-js";
import { findBlock } from "../../domain/rewrite/properties";
import { addProperty, removeProperty, setProperty } from "../../domain/rewrite/properties";
import { modelSuggestions } from "../../domain/models";
import { addable, agentKind, newValue, settingsOf, valueFor } from "../../domain/rewrite/settings";
import type { FlowSession } from "../../state/flow";
import { Button, Field } from "../../ui";

const HIDDEN = new Set(["runner", "provider", "workspace"]);
const STARTING: Record<string, string> = { model: "", system_prompt: "", timeout: "60", max_turns: "4", max_budget_usd: "0.25", temperature: "0.2", max_tokens: "1024", retries: "2" };
const providerOf = (all: { name: string; text: string }[]): string => all.find((s) => s.name === "provider")?.text ?? "";

/** An agent's settings as fields. A change is made in the file as soon as the person leaves the field, and only if sam accepts it. */
export function Settings(props: { session: FlowSession; agent: string }) {
  const editing = () => props.session.editing;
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
  const settings = () => all().filter((s) => !HIDDEN.has(s.name));
  const kind = () => (block() ? agentKind(props.session.source(), block()!) : "mock");
  const missing = () => addable(kind(), (name) => all().some((s) => s.name === name));
  const change = (name: string, value: string) => void editing().edit((text, ast) => setProperty(text, findBlock(ast, "agent", props.agent), name, value));

  return (
    <section class="node-panel__settings node-panel__enter" aria-label={`Settings of ${props.agent}`}>
      <h3 class="node-panel__heading">Settings</h3>
      <Show when={editing().problem()}><p class="node-panel__error" role="alert">{editing().problem()}</p></Show>
      <For each={settings()} keyed={false}>
        {(setting) => (
          <div class="node-panel__setting">
            <Field
              id={`setting-${props.agent}-${setting().name}`}
              label={setting().label}
              hint={setting().hint}
              multiline={setting().kind === "long"}
              value={setting().text}
              onChange={(typed) => { if (typed !== setting().text) void editing().edit((text, ast) => setProperty(text, findBlock(ast, "agent", props.agent), setting().name, valueFor(setting(), typed))); }}
            />
            <Show when={!(setting().name === "model" && kind() === "provider")}>
              <span class="node-panel__remove"><Button size="sm" variant="ghost" icon="x" label={`Remove ${setting().label}`} onClick={() => void editing().edit((text, ast) => removeProperty(text, findBlock(ast, "agent", props.agent), setting().name))} /></span>
            </Show>
            <Show when={setting().name === "model" && modelSuggestions(kind(), providerOf(all())).length > 0}>
              <div class="node-panel__suggest" role="group" aria-label="Suggested models">
                <For each={modelSuggestions(kind(), providerOf(all()))}>
                  {(name) => <Button size="sm" variant={setting().text === name ? "primary" : "ghost"} pressed={setting().text === name} onClick={() => change("model", valueFor(setting(), name))}>{name}</Button>}
                </For>
              </div>
            </Show>
          </div>
        )}
      </For>
      <Show when={missing().length > 0}>
        <div class="node-panel__add" role="group" aria-label="Add a setting">
          <For each={missing()}>
            {(option) => (
              <Button size="sm" variant="secondary" icon="plus" onClick={() => void editing().edit((text, ast) => addProperty(text, findBlock(ast, "agent", props.agent), option.name, newValue(option.name, STARTING[option.name] ?? "")))}>{option.label}</Button>
            )}
          </For>
        </div>
      </Show>
    </section>
  );
}
