// Which side of its step an arrow leaves from, and which side of the next one it reaches.
import { For } from "solid-js";
import { SIDES, type Side } from "../../core/sbview/route";
import { t } from "../i18n";

const POINT: Record<Side, string> = { left: "M15 5l-7 7 7 7", top: "M5 15l7-7 7 7", right: "M9 5l7 7-7 7", bottom: "M5 9l7 7 7-7" };

export function Sides(props: { from: string; to: string; sides: [Side, Side] | undefined; down: boolean; turn: (sides: [Side, Side] | null) => void }) {
  // what an arrow uses on its own: along the way the flow reads
  const now = (): [Side, Side] => props.sides ?? (props.down ? ["bottom", "top"] : ["right", "left"]);
  const row = (at: 0 | 1) => (
    <div class="sb-sides__row">
      <span>{t(at ? "sb-arrives" : "sb-leaves", { step: at ? props.to : props.from })}</span>
      <div class="sb-seg" role="group" aria-label={t(at ? "sb-arrives" : "sb-leaves", { step: at ? props.to : props.from })}>
        <For each={[...SIDES]}>{(side) => (
          <button type="button" title={t(`sb-side-${side}`)} aria-label={t(`sb-side-${side}`)} aria-pressed={props.sides && now()[at] === side ? "true" : "false"}
            onClick={() => props.turn(at ? [now()[0], side] : [side, now()[1]])}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={POINT[side]} /></svg>
          </button>
        )}</For>
      </div>
    </div>
  );
  return (
    <div class="sb-sides">
      {row(0)}
      {row(1)}
      <button type="button" class="sb-quiet" disabled={!props.sides} onClick={() => props.turn(null)}>{t("sb-automatic")}</button>
    </div>
  );
}
