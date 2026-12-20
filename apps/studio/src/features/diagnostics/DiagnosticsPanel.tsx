import { For } from "solid-js";
import type { Diagnostic, Severity } from "../../domain/diagnostics";
import { Badge, Button, Panel, type Status } from "../../ui";
import "./diagnostics.css";

const STATUS: Record<Severity, Status> = { error: "error", warning: "warn", info: "idle", hint: "idle" };

/** Everything `sam check` found, worst first. */
export function DiagnosticsPanel(props: { items: Diagnostic[]; onClose: () => void }) {
  return (
    <div class="diagnostics">
      <Panel title="Problems" actions={<Button size="sm" variant="ghost" icon="x" label="Close problems" onClick={props.onClose} />}>
        <ul class="diagnostics__list">
          <For each={props.items} keyed={false}>
            {(item) => (
              <li class="diagnostics__item">
                <Badge status={STATUS[item().severity]}>{item().severity}</Badge>
                <span class="diagnostics__message">{item().message}</span>
                <code class="diagnostics__where">{item().line}:{item().column}</code>
              </li>
            )}
          </For>
        </ul>
      </Panel>
    </div>
  );
}
