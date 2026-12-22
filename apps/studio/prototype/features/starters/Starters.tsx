import { For } from "solid-js";
import { addAfter } from "../../actions/navigate";
import { begin } from "../../actions/steps";
import { STARTERS } from "../../core/compose";

/** Each starting flow drawn small, with the colour of each kind of step: [x, y, width, height, kind]. */
const SHAPES: Record<string, { boxes: [number, number, number, number, string][]; wires: string }> = {
  fix: { boxes: [[2, 16, 16, 12, "start"], [30, 16, 16, 12, "agent"], [58, 16, 16, 12, "if"], [88, 2, 18, 12, "end"], [88, 30, 18, 12, "agent"]], wires: "M18 22h12M46 22h12M74 22c8 0 6-14 14-14M74 22c8 0 6 14 14 14" },
  plan: { boxes: [[2, 16, 14, 12, "start"], [24, 16, 14, 12, "agent"], [46, 6, 34, 32, "each"], [55, 16, 16, 12, "agent"], [90, 16, 16, 12, "agent"]], wires: "M16 22h8M38 22h8M80 22h10" },
  loop: { boxes: [[2, 16, 14, 12, "start"], [28, 6, 56, 32, "repeat"], [34, 14, 18, 12, "agent"], [60, 14, 18, 12, "agent"], [92, 16, 14, 12, "end"]], wires: "M16 22h12M52 20h8M84 22h8M69 26c0 10-26 10-26 0" },
};

/** The first screen: three flows that already work, or a blank one. */
export function Starters() {
  return (
    <div class="starters">
      <h1>¿Qué quieres que hagan tus agentes?</h1>
      <p>Empieza con uno que ya funciona y cámbialo</p>
      <div>
        <For each={STARTERS}>
          {(s) => (
            <button type="button" class="starter" onClick={() => begin(s.key)}>
              <svg class="starter__shape" viewBox="0 0 108 44" aria-hidden="true">
                <path d={SHAPES[s.key]!.wires} />
                <For each={SHAPES[s.key]!.boxes}>{(b) => <rect data-kind={b[4]} x={b[0]} y={b[1]} width={b[2]} height={b[3]} rx="3" />}</For>
              </svg>
              <b>{s.title}</b>
              <small>{s.hint}</small>
            </button>
          )}
        </For>
      </div>
      <button type="button" class="starters__blank" onClick={() => addAfter("start")}>o empieza desde cero</button>
    </div>
  );
}
