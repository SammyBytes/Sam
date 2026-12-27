import { givingBack } from "../../ui/layers";
import { ModelName } from "../providers/Models";
import { For, Show, createMemo } from "solid-js";
import { cardStart } from "../../actions/pointer";
import { H, W, isLoop } from "../../core/geometry";
import { grantsOf } from "../../core/grants";
import { bodyOf } from "../../core/graph";
import { KIND } from "../../core/presets";
import { providerOf } from "../../core/providers";
import { memoryOf } from "../../core/rules";
import { sharing } from "../../core/sb";
import { useCut } from "./cut";
import { Outputs, Tools } from "./Outputs";
import { Words, answered, missing, skipped, summary } from "./shared";
import { place } from "../../state/motion";
import { run } from "../../state/rehearsal";
import { advices, flow, hint, selected, setSelected } from "../../state/store";
import { wire } from "../../state/ui";
import { Icon } from "../../ui/Icon";
import { Mark } from "../../ui/Mark";
import { tr } from "../../i18n";

export function Card(props: { id: string }) {
  const step = createMemo(() => flow().steps[props.id]!);
  const pills = () => (step().kind === "check" ? [{ name: "ok" }] : step().fields);
  const together = createMemo(() => { const members = sharing(flow()); return members.length > 1 && members.some((s) => s.id === props.id); });
  const todo = () => (!run().on ? missing().get(props.id) : undefined);
  const cut = useCut(props.id, todo);
  const doubt = () =>(!run().on && !todo() ? advices().find((a) => a.id === props.id) : undefined);
  /** How many answer names fit on the card. */
  const shown = () => (cut.marker() ? 1 : memoryOf(flow(), props.id) === "reads" ? 0 : (pills()[0]?.name.length ?? 0) + (pills()[1]?.name.length ?? 0) > 15 ? 1 : 2);
  /** With answers and other marks on one row, words give way to signs so none is cut. */
  const full = () => pills().length > 0 && (Boolean(cut.marker()) || Boolean(step().writes) && Boolean(granted() || pills().length > 1));
  const granted = () => {
    const { commands, web } = grantsOf(flow(), step());
    if (commands && web) return tr("grant-both-mark");
    return commands ? tr("grant-commands-mark") : web ? tr("grant-web-mark") : "";
  };
  return (
    <Show when={flow().steps[props.id]}>
      <div
        class="card"
        data-card={props.id}
        data-kind={step().kind}
        data-agent={step().kind === "agent" ? "" : undefined}
        data-in-loop={Object.values(flow().steps).some((s) => isLoop(s.kind) && bodyOf(flow(), s.id).includes(props.id)) ? "" : undefined}
        data-first={Object.values(flow().steps).some((s) => isLoop(s.kind) && bodyOf(flow(), s.id)[0] === props.id) ? "" : undefined}
        data-selected={selected() === props.id ? "" : undefined}
        data-hinted={hint() === props.id ? "" : undefined}
        data-target={wire()?.over === props.id ? "" : undefined}
        data-state={answered(props.id)?.state}
        data-skipped={skipped(props.id) ? "" : undefined}
        style={{ transform: `translate(${place(props.id).x}px, ${place(props.id).y}px)`, width: `${W}px`, height: `${H}px`, "--mark": step().kind === "agent" ? providerOf(step().provider).color : undefined }}
        onPointerDown={(e) => cardStart(e, props.id)}
        tabindex="0"
        role="button"
        aria-label={`${KIND[step().kind].label}: ${step().name}`}
        onFocus={() => { if (!givingBack()) setSelected(props.id); }}
      >
        <div class="card__in">
          <header class="card__head">
            <Show when={step().kind === "agent"} fallback={<span class="card__icon"><Icon d={step().icon || KIND[step().kind].icon} /></span>}><Mark id={step().provider} /></Show>
            <span class="card__names"><span class="card__name">{step().name}</span><Show when={step().kind === "agent"}><span class="card__who">{step().name.includes(providerOf(step().provider).title) ? "" : `${providerOf(step().provider).title} · `}<Show when={providerOf(step().provider).models.find((m) => m.id === step().model)} fallback={step().model}>{(model) => <ModelName model={model()} />}</Show></span></Show></span>
            <Show when={together()}><span class="card__shared" title={tr("shared-copy-title")}>⎇</span></Show>
          </header>
          <p ref={cut.ref} class="card__summary" data-missing={todo() ? "" : undefined}><Show when={todo()} fallback={<Words text={summary(props.id)} />}>⚠ {todo()}</Show></p>
          <div class="card__pills">
            <Show when={cut.marker()}>{(marker) => <span class="pill pill--cut" title={marker().title}>{marker().mark}</span>}</Show>
            <Show when={doubt()}><span class="badge badge--advice" title={doubt()!.text}>{tr("advice-mark")}</span></Show>
            <Show when={granted()}><span class="pill pill--writes">{granted()}</span></Show>
            <Show when={answered(props.id)} fallback={<><Show when={pills().length > 0 && !full()}><span class="answers">{step().kind === "start" ? tr("brings") : tr("answers")}</span></Show><For each={pills().slice(0, shown())}>{(f) => <span class="pill">{f.name}</span>}</For><Show when={pills().length > shown()}><span class="pill">+{pills().length - shown()}</span></Show><Show when={memoryOf(flow(), props.id) === "reads"}><span class="pill pill--memory">{tr("reads-notes")}</span></Show><Show when={step().writes}><span class="pill pill--writes" title={tr("may-change", { what: step().writes! })}>{full() ? "✎" : tr("changes-files-mark")}</span></Show></>}>
              <span class="badge" data-good={answered(props.id)!.good ? "" : undefined}>{answered(props.id)!.badge}</span>
            </Show>
          </div>
        </div>
        <Show when={step().kind !== "start"}><span class="port port--in" /></Show>
        <Outputs id={props.id} />
        <Show when={step().kind !== "start"}><Tools id={props.id} copy /></Show>
      </div>
    </Show>
  );
}
