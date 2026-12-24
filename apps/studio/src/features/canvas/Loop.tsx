import { givingBack } from "../../ui/layers";
import { Show, createMemo } from "solid-js";
import { addAfter } from "../../actions/navigate";
import { cardStart } from "../../actions/pointer";
import { H, W } from "../../core/geometry";
import { bodyOf } from "../../core/graph";
import { KIND } from "../../core/presets";
import { memoryOf } from "../../core/rules";
import { Outputs, Tools } from "./Outputs";
import { answered, boxOf, missing, rule, skipped } from "./shared";
import { place } from "../../state/motion";
import { run } from "../../state/rehearsal";
import { flow, hint, now, selected, setSelected } from "../../state/store";
import { wire } from "../../state/ui";
import { Icon } from "../../ui/Icon";
import { tr } from "../../i18n";

export function Loop(props: { id: string }) {
  const step = createMemo(() => flow().steps[props.id]!);
  const box = () => boxOf(props.id);
  const empty = () => bodyOf(flow(), props.id).length === 0;
  const todo = () => (!run().on && !empty() ? missing().get(props.id) : undefined);
  const depth = () => bodyOf(flow(), props.id).length;
  return (
    <Show when={flow().steps[props.id]}>
      <div
        class="loop"
        data-card={props.id}
        data-kind={step().kind}
        data-selected={selected() === props.id ? "" : undefined}
        data-hinted={hint() === props.id ? "" : undefined}
        data-target={wire()?.over === props.id ? "" : undefined}
        data-state={answered(props.id)?.state}
        data-skipped={skipped(props.id) ? "" : undefined}
        style={{ transform: `translate(${box().x}px, ${box().y}px)`, width: `${box().w}px`, height: `${box().h}px`, "z-index": `${-depth()}` }}
        onPointerDown={(e) => cardStart(e, props.id)}
        tabindex="0"
        role="button"
        aria-label={`${KIND[step().kind].label}: ${step().name}`}
        onFocus={() => { if (!givingBack()) setSelected(props.id); }}
      >
        <header class="loop__head">
          <span class="card__icon"><Icon d={KIND[step().kind].icon} /></span>
          <b>{step().name}</b>
          <span class="loop__break" />
          <span class="loop__rule" data-missing={todo() ? "" : undefined}>{todo() ? `⚠ ${todo()}` : answered(props.id)?.note ? tr(step().kind === "repeat" ? "loop-at-round" : "loop-at-item", { n: answered(props.id)!.note! }) : rule(props.id)}</span>
        </header>
        <Show when={!empty()}>
          <svg class="loop__back" width={box().w} height="24">
            <path d={`M ${box().w - 70} 0 C ${box().w - 70} 14, ${box().w - 82} 14, ${box().w - 96} 14 L 52 14 C 40 14, 36 10, 36 2`} />
            <path d="M 31 7 L 36 0 L 41 7" />
          </svg>
          <span class="loop__again">{step().kind === "each" ? tr("loop-next", { item: step().item }) : bodyOf(flow(), step().id).some((id) => memoryOf(flow(), id) === "reads") ? tr("loop-back-notes") : tr("loop-back")}</span>
        </Show>
        <Show when={empty()}>
          <button type="button" class="loop__slot" style={{ width: `${W}px`, height: `${H}px`, left: `${place(props.id).x - box().x}px`, top: `${place(props.id).y - box().y}px` }} onPointerDown={(e) => e.stopPropagation()} onClick={() => addAfter(now().steps[props.id]!.id, "body")}>{tr("loop-add")}</button>
        </Show>
        <span class="port port--in port--box" style={{ top: `${place(props.id).y + H / 2 - box().y - 5}px` }} />
        <Outputs id={props.id} />
        <Tools id={props.id} />
      </div>
    </Show>
  );
}
