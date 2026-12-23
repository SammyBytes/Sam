// The frame around the steps that work on the same files: one copy of the project for the whole run.
import { Show, createMemo } from "solid-js";
import { rect } from "../../core/geometry";
import { sharing } from "../../core/sb";
import { branches } from "../../state/branches";
import { place } from "../../state/motion";
import { run } from "../../state/rehearsal";
import { runner } from "../../state/runner";
import { flow, project } from "../../state/store";
import { tr } from "../../i18n";

const PAD = 26;
const HEAD = 46;
/** Room under a card that changes files for its git node: empty, and with files on it. */
const HANGING = { empty: 100, full: 200 };

/** The names as a sentence: «A, B y C». */
const listed = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : tr("and-list", { first: names.slice(0, -1).join(", "), last: names.at(-1)! }));

export function SharedFrame() {
  const members = createMemo(() => sharing(flow()));
  const box = () => {
    const rects = members().map((s) => {
      const r = rect(flow(), s.id, place);
      return s.kind === "agent" && s.writes ? { ...r, h: r.h + (branches().length ? HANGING.full : HANGING.empty) } : r;
    });
    const others = Object.values(flow().steps).filter((s) => !members().some((m) => m.id === s.id)).map((s) => rect(flow(), s.id, place));
    // a step the border would cut through goes in whole
    for (;;) {
      const left = Math.min(...rects.map((r) => r.x)) - PAD;
      const top = Math.min(...rects.map((r) => r.y)) - HEAD;
      const right = Math.max(...rects.map((r) => r.x + r.w)) + PAD;
      const bottom = Math.max(...rects.map((r) => r.y + r.h)) + PAD;
      const cut = others.findIndex((r) => r.x < right && r.x + r.w > left && r.y < bottom && r.y + r.h > top);
      if (cut < 0) return { left, top, width: right - left, height: bottom - top };
      rects.push(...others.splice(cut, 1));
    }
  };
  const agents = () => members().filter((s) => s.kind === "agent").map((s) => s.name);
  return (
    <Show when={runner() && project && members().length > 1}>
      <div class="shared" data-state={run().on && !run().done ? "working" : undefined} style={{ transform: `translate(${box().left}px, ${box().top}px)`, width: `${box().width}px`, height: `${box().height}px` }}>
        <p class="shared__head"><b>{tr("together")}</b><span>{tr("same-files", { names: listed(agents()) })}</span></p>
      </div>
    </Show>
  );
}
