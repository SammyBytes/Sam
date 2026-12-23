// An example of what the step would answer, row for row with the fields.

import { For, Show } from "solid-js";
import { preview } from "../../../core/samples";
import { run } from "../../../state/rehearsal";
import { flow } from "../../../state/store";
import { tr } from "../../../i18n";

export function PreviewSection(props: { id: string }) {
  const rows = () => preview(flow(), props.id, run().input);
  return (
      <Show when={rows().length > 0}>
        <section class="preview">
          <h3>{tr("preview-answer")}</h3>
          <div class="mirror">
            <For each={rows()}>
              {(r) => (
                <p style={{ "--depth": String(r.depth) }}>
                  <b>{r.label}</b>
                  <Show when={r.options} fallback={<span title={r.value}>{r.value}</span>}>{(o) => <span class="mirror__tags"><For each={o()}>{(x) => <i data-on={x === r.value ? "" : undefined}>{x}</i>}</For></span>}</Show>
                </p>
              )}
            </For>
          </div>
        </section>
      </Show>
  );
}
