import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { libraryOf } from "../../domain/library";
import type { Plan } from "../../domain/plan";
import { countAgentUses } from "../../domain/plan";
import type { FlowSession } from "../../state/flow";
import { Badge, Button, Panel, Segmented } from "../../ui";
import "./library.css";

type Part = "providers" | "agents" | "schemas";
const PARTS: { id: Part; label: string }[] = [{ id: "providers", label: "Providers" }, { id: "agents", label: "Agents" }, { id: "schemas", label: "Answer shapes" }];

/** Everything the open flow uses, listed: who answers and how, what keys it needs, and what shape the answers take. */
export function LibraryPanel(props: { session: FlowSession; onShow: (agent: string) => boolean; onClose: () => void }) {
  const [part, setPart] = createSignal<Part>("providers");
  const [gone, setGone] = createSignal<string | null>(null);
  createEffect(() => props.session.result()?.path, () => void props.session.editing.ensureAst());
  const library = createMemo(() => {
    const ast = props.session.editing.ast();
    return ast ? libraryOf(ast as never) : null;
  });
  const plan = (): Plan | null => {
    const outcome = props.session.result()?.outcome;
    return outcome?.ok ? outcome.plan : null;
  };
  const missing = (name: string) => props.session.unset().includes(name);

  return (
    <aside class="library" aria-label="What this flow uses">
      <Panel title="What this flow uses" actions={<Button size="sm" variant="ghost" icon="x" label="Close" onClick={props.onClose} />}>
        <Show when={props.session.result()} fallback={<p class="library__empty">Open a flow to see what it uses.</p>}>
          <Segmented label="What to list" options={PARTS} value={part()} onChange={setPart} />
          <Show when={library()} fallback={<p class="library__empty">Reading the flow…</p>}>
            {(lib) => (
              <>
                <Show when={part() === "providers"}>
                  <Show when={lib().providers.length} fallback={<p class="library__empty">This flow does not use an online provider. Its agents run on this computer.</p>}>
                    <ul class="library__list">
                      <For each={lib().providers}>
                        {(provider) => (
                          <li class="library__item">
                            <div class="library__name">{provider.name}</div>
                            <p class="library__note">Used by {provider.agents.join(", ") || "no agent"}</p>
                            <div class="library__vars">
                              <For each={provider.vars}>{(name) => <Badge status={missing(name) ? "warn" : "ok"}>{name}{missing(name) ? " is not set" : ""}</Badge>}</For>
                            </div>
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
                </Show>
                <Show when={part() === "agents"}>
                  <Show when={gone()}><p class="library__empty" role="status">{gone()} is no longer in this flow.</p></Show>
                  <ul class="library__list">
                    <For each={lib().agents}>
                      {(agent) => (
                        <li class="library__item">
                          <div class="library__row">
                            <span class="library__name">{agent.name}</span>
                            <Button size="sm" variant="ghost" onClick={() => setGone(props.onShow(agent.name) ? null : agent.name)}>Show</Button>
                          </div>
                          <p class="library__note">{agent.runs === "provider" ? `Online through ${agent.via}` : `On this computer with ${agent.via || "a runner"}`}{agent.model ? ` · ${agent.model}` : ""}</p>
                          <Show when={plan() && countAgentUses(plan()!, agent.name) > 1}><p class="library__note">Used by {countAgentUses(plan()!, agent.name)} cards</p></Show>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
                <Show when={part() === "schemas"}>
                  <Show when={lib().schemas.length} fallback={<p class="library__empty">No answer shapes: the agents answer in free text.</p>}>
                    <ul class="library__list">
                      <For each={lib().schemas}>
                        {(schema) => (
                          <li class="library__item">
                            <div class="library__name">{schema.name}</div>
                            <p class="library__note">{schema.fields.map((f) => `${f.name} (${f.type})`).join(", ")}</p>
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
                </Show>
              </>
            )}
          </Show>
        </Show>
      </Panel>
    </aside>
  );
}
