import { For, Show } from "solid-js";
import type { Diagnostic, Severity } from "../../domain/diagnostics";
import { Badge, Button, Panel, type Status } from "../../ui";
import "./diagnostics.css";

const STATUS: Record<Severity, Status> = { error: "error", warning: "warn", info: "idle", hint: "idle" };

/** Everything `sam check` found, worst first. */
/** A problem with a card to show opens that card. */
export function DiagnosticsPanel(props: { items: Diagnostic[]; cardFor: (item: Diagnostic) => string | null; onGo: (id: string) => void; onClose: () => void }) {
  return (
    <div class="diagnostics">
      <Panel title="Problems" actions={<Button size="sm" variant="ghost" icon="x" label="Close problems" onClick={props.onClose} />}>
        <ul class="diagnostics__list">
          <For each={props.items} keyed={false}>
            {(item) => (
              <li class="diagnostics__row">
                {(() => {
                  const card = () => props.cardFor(item());
                  const content = (
                    <>
                      <Badge status={STATUS[item().severity]}>{item().severity}</Badge>
                      <span class="diagnostics__message">{item().message}</span>
                      <code class="diagnostics__where">{item().line}:{item().column}</code>
                    </>
                  );
                  return (
                    <Show when={card()} fallback={<div class="diagnostics__item">{content}</div>} keyed>
                      {(id) => <button type="button" class="diagnostics__item diagnostics__item--link" title="Show this card" onClick={() => props.onGo(id)}>{content}</button>}
                    </Show>
                  );
                })()}
              </li>
            )}
          </For>
        </ul>
      </Panel>
    </div>
  );
}
