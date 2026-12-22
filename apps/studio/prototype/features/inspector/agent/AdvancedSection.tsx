// Settings few people need.

import { createSignal, Show } from "solid-js";
import { useStep } from "../shared";

export function AdvancedSection(props: { id: string }) {
  const { step, set } = useStep(() => props.id);
  const [more, setMore] = createSignal(false);
  return (
      <Show when={step().provider === "claude"}>
        <section class="more">
          <button type="button" class="fold" aria-expanded={more() ? "true" : "false"} onClick={() => setMore(!more())}>
            <span>Ajustes avanzados</span>
          </button>
          <Show when={more()}>
            <label>Gasto máximo cada vez (USD)<input type="number" min="0.05" step="0.05" value={step().budget} onInput={(e) => set({ budget: Number(e.currentTarget.value) || 0.05 }, "budget")} /></label>
          </Show>
        </section>
      </Show>
  );
}
