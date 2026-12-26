import { For, Show, createMemo } from "solid-js";
import { insertOn } from "../../actions/navigate";
import { curve, entry, exit, feeding } from "./shared";
import { silent } from "../../core/silent";
import { run } from "../../state/rehearsal";
import { flow, selected } from "../../state/store";
import { wire } from "../../state/ui";
import { tr } from "../../i18n";

export function Wires() {
  // the line into a loop's inside is not drawn: being inside the box already says it
  const keys = createMemo(() => flow().links.filter((l) => l.out !== "body").map((l) => `${l.from}:${l.out}:${l.to}`));
  return (
    <svg class="wires">
      <For each={keys()}>
        {(key) => {
          const [from, out, to] = key.split(":") as [string, string, string];
          const ends = () => { const a = exit(from, out), b = entry(to); return { x1: a.x, y1: a.y, x2: b.x, y2: b.y }; };
          const d = () => { const e = ends(); return curve(e.x1, e.y1, e.x2, e.y2); };
          const mid = () => { const e = ends(); return { x: (e.x1 + e.x2) / 2, y: (e.y1 + e.y2) / 2 }; };
          const quiet = () => silent(flow(), from, to);
          return (
            <g class="wire" data-silent={quiet() ? "" : undefined} data-skipped={run().done && !run().wires.includes(`${from}:${out}`) ? "" : undefined} data-live={run().live === `${from}:${out}` ? "" : undefined} data-past={run().wires.includes(`${from}:${out}`) ? "" : undefined} data-feeds={feeding().has(from) && (selected() === to || feeding().has(to)) ? "" : undefined}>
              <path class="wire__hit" d={d()}><title>{quiet() ? tr("silent-line") : ""}</title></path>
              <path class="wire__line" d={d()} />
              <path class="wire__flow" d={d()} pathLength="100" />
              <foreignObject x={mid().x - 14} y={mid().y - 14} width="28" height="28" class="wire__tools">
                <button type="button" class="wire__add" aria-label={tr("add-here")} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => insertOn(from, out, to, { x: e.clientX, y: e.clientY })}>+</button>
              </foreignObject>
            </g>
          );
        }}
      </For>
      <Show when={wire()}>
        {(w) => <path class="wire__draft" d={(() => { const a = exit(w().from.id, w().from.out); return curve(a.x, a.y, w().x, w().y); })()} />}
      </Show>
    </svg>
  );
}
