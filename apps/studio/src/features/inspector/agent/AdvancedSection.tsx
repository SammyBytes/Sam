// Settings few people need.

import { createSignal, Show } from "solid-js";
import { useStep } from "../shared";
import { tr } from "../../../i18n";

export function AdvancedSection(props: { id: string }) {
  const { step, set } = useStep(() => props.id);
  const [more, setMore] = createSignal(false);
  return (
      <Show when={step().provider === "claude"}>
        <section class="more">
          <button type="button" class="fold" aria-expanded={more() ? "true" : "false"} onClick={() => setMore(!more())}>
            <span>{tr("advanced")}</span>
          </button>
          <Show when={more()}>
            <label>{tr("budget-label")}<input type="number" min="0.05" step="0.05" value={step().budget} onInput={(e) => set({ budget: Number(e.currentTarget.value) || 0.05 }, "budget")} /></label>
            <label class="more__check"><input type="checkbox" checked={!!step().web} onChange={(e) => set({ web: e.currentTarget.checked })} />{tr("web-label")}</label>
            <p class="help">{tr("web-note")}</p>
          </Show>
        </section>
      </Show>
  );
}
