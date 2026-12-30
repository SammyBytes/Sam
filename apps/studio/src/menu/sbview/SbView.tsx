// A hand-written `.sb`, drawn to be read: it is followed as it changes on disk and never written.
import { For, Show, createEffect, createMemo, createSignal } from "solid-js";
import { LOGOS } from "../../core/logos";
import { KIND } from "../../core/presets";
import { type ProviderId } from "../../core/providers";
import { CELL, layout, type Frame, type Point } from "../../core/sbview/layout";
import { toView, type SbView as View, type Step, type StepKind } from "../../core/sbview/translate";
import { backend } from "../backend";
import { t } from "../i18n";
import { openSb } from "../state";
import "./sbview.css";

/** How often the file is looked at again. */
const EVERY = 1500;

const SHAPES: Record<Exclude<StepKind, "agent">, string> = {
  start: KIND.start.icon, check: KIND.check.icon, api: KIND.api.icon, approve: KIND.approve.icon, end: KIND.end.icon, mcp: KIND.api.icon,
  publish: "M12 19V5M6 11l6-6 6 6", store: "M4 6c0-4 16-4 16 0s-16 4-16 0v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0", flow: KIND.each.icon, code: "M9 7l-5 5 5 5M15 7l5 5-5 5",
};

/** A wire with round corners. */
function rounded(points: Point[], radius = 12): string {
  const toward = ([x, y]: Point, [tx, ty]: Point): Point => {
    const long = Math.hypot(tx - x, ty - y) || 1;
    const k = Math.min(radius, long / 2) / long;
    return [x + (tx - x) * k, y + (ty - y) * k];
  };
  let d = `M${points[0]![0]} ${points[0]![1]}`;
  for (let i = 1; i < points.length - 1; i++) d += ` L${toward(points[i]!, points[i - 1]!).join(" ")} Q${points[i]!.join(" ")} ${toward(points[i]!, points[i + 1]!).join(" ")}`;
  return `${d} L${points.at(-1)!.join(" ")}`;
}

const title = (f: Frame): string => {
  const words = t(`sb-${f.kind}`, { over: f.over ?? "", at: f.at ?? "", count: f.count ?? 0 });
  return f.when ? `${words} · ${t("sb-only-if", { when: f.when })}` : words;
};

/** The labels that are Studio's words; any other is a property as the file writes it. */
const OURS = new Set(["input", "answers", "on error", "arguments", "value", "parameters"]);
const label = (name: string) => (OURS.has(name) ? t(`sb-d-${name.replace(" ", "-")}`) : name);
const named = (step: Step) => (step.kind === "start" || step.kind === "end" ? t(`sb-${step.kind}`) : step.name);

function Mark(props: { step: Step }) {
  const logo = () => (props.step.kind === "agent" ? LOGOS[(props.step.by ?? "").toLowerCase() as ProviderId] : undefined);
  return (
    <Show when={logo()} fallback={<svg class="sb__shape" viewBox="0 0 24 24" aria-hidden="true"><path d={props.step.kind === "agent" ? KIND.agent.icon : SHAPES[props.step.kind]} /></svg>}>
      <svg class="sb__logo" viewBox="0 0 24 24" aria-hidden="true"><path d={logo()} /></svg>
    </Show>
  );
}

export function SbView(props: { file: string }) {
  const [view, setView] = createSignal<View | null>(null);
  const [problem, setProblem] = createSignal("");
  const [name, setName] = createSignal("");
  const [picked, setPicked] = createSignal<Step | null>(null);
  const [camera, setCamera] = createSignal({ x: 24, y: 24, z: 1 });
  let board: HTMLDivElement | undefined;
  let seen: string | null = null;

  const flow = createMemo(() => view()?.flows.find((f) => f.name === name()) ?? view()?.flows.find((f) => f.name === "main") ?? view()?.flows[0]);
  // rows as wide as the window can show at a readable size
  const drawing = createMemo(() => (flow() ? layout(flow()!.items, Math.max(900, (board?.clientWidth ?? 1400) - 160)) : null));

  const fit = () => {
    const d = drawing();
    if (!d || !board) return;
    const z = Math.max(0.2, Math.min(1, (board.clientWidth - 48) / d.width, (board.clientHeight - 48) / d.height));
    setCamera({ z, x: (board.clientWidth - d.width * z) / 2, y: Math.max(24, (board.clientHeight - d.height * z) / 2) });
  };

  async function look(path: string): Promise<void> {
    try {
      const text = await backend.readSb(path);
      if (text === seen) return;
      seen = text;
      const first = !view();
      setView(toView(JSON.parse(await backend.parseSb(path))));
      setProblem("");
      setPicked(null);
      if (first) requestAnimationFrame(fit);
    } catch (error) {
      setProblem(String(error instanceof Error ? error.message : error));
    }
  }

  createEffect(() => props.file, (path) => {
    void look(path);
    const again = setInterval(() => void look(path), EVERY);
    return () => clearInterval(again);
  });

  const zoom = (factor: number, at?: { x: number; y: number }) => {
    const c = camera();
    const z = Math.min(1.6, Math.max(0.2, c.z * factor));
    const x = at?.x ?? (board?.clientWidth ?? 0) / 2, y = at?.y ?? (board?.clientHeight ?? 0) / 2;
    setCamera({ z, x: x - ((x - c.x) / c.z) * z, y: y - ((y - c.y) / c.z) * z });
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const box = board!.getBoundingClientRect();
    const c = camera();
    if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY * 0.0022), { x: e.clientX - box.left, y: e.clientY - box.top });
    else setCamera({ ...c, x: c.x - e.deltaX - (e.shiftKey ? e.deltaY : 0), y: c.y - (e.shiftKey ? 0 : e.deltaY) });
  };
  const drag = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    const from = { x: e.clientX, y: e.clientY }, c = camera();
    const move = (m: PointerEvent) => setCamera({ ...c, x: c.x + m.clientX - from.x, y: c.y + m.clientY - from.y });
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <section class="sb" aria-label={t("sb-drawing")}>
      <header class="sb__head">
        <b title={props.file}>{props.file.split(/[\\/]/).pop()}</b>
        <span>{t("sb-read-only")}</span>
        <Show when={(view()?.flows.length ?? 0) > 1}>
          <label>{t("sb-flow")} <select onChange={(e) => { setName(e.currentTarget.value); setPicked(null); requestAnimationFrame(fit); }}><For each={view()!.flows}>{(f) => <option value={f.name} selected={f.name === flow()?.name}>{f.name}</option>}</For></select></label>
        </Show>
        <span class="sb__space" />
        <button type="button" class="button" onClick={() => zoom(0.8)} aria-label={t("sb-further")}>−</button>
        <button type="button" class="button" onClick={() => zoom(1.25)} aria-label={t("sb-closer")}>+</button>
        <button type="button" class="button" onClick={fit}>{t("sb-fit")}</button>
        <button type="button" class="button" onClick={openSb}>{t("sb-open-other")}</button>
      </header>
      <Show when={problem()}><p class="sb__problem" role="alert"><b>{t(view() ? "sb-broken" : "sb-broken-first")}</b><span>{problem()}</span></p></Show>
      <div class="sb__body">
        <div class="sb__board" ref={(el) => { board = el; el.addEventListener("wheel", wheel, { passive: false }); }} onPointerDown={drag}>
          <Show when={drawing()} fallback={<Show when={!problem()}><p class="sb__wait">{t("sb-loading")}</p></Show>}>
            <div class="sb__world" style={{ width: `${drawing()!.width}px`, height: `${drawing()!.height}px`, transform: `translate(${camera().x}px, ${camera().y}px) scale(${camera().z})` }}>
              <For each={drawing()!.frames}>{(f) => <div class="sb__frame" data-kind={f.kind} data-optional={f.when ? "" : undefined} style={{ left: `${f.x}px`, top: `${f.y}px`, width: `${f.w}px`, height: `${f.h}px` }}><span title={title(f)}>{title(f)}</span></div>}</For>
              <svg class="sb__wires" width={drawing()!.width} height={drawing()!.height} aria-hidden="true">
                <defs><marker id="sb-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z" /></marker></defs>
                <For each={drawing()!.wires}>{(w) => <path class="sb__wire" d={rounded(w)} marker-end="url(#sb-arrow)" />}</For>
              </svg>
              <For each={drawing()!.labels}>{(l) => <span class="sb__label" style={{ left: `${l.x}px`, top: `${l.y}px` }}>{t(l.yes ? "sb-yes" : "sb-no")}</span>}</For>
              <For each={drawing()!.nodes}>{(n) => (
                <button type="button" class="sb__node" data-kind={n.step.kind} data-optional={n.step.when ? "" : undefined} aria-pressed={picked()?.id === n.step.id ? "true" : "false"}
                  title={n.step.when ? `${named(n.step)} · ${t("sb-only-if", { when: n.step.when })}` : named(n.step)} style={{ left: `${n.x}px`, top: `${n.y}px`, width: `${CELL.w}px`, height: `${CELL.h}px` }} onClick={() => setPicked(n.step)}>
                  <span class="sb__square"><Mark step={n.step} /><Show when={n.order}><i class="sb__order">{n.order}</i></Show><Show when={n.step.when}><i class="sb__dot" /></Show></span>
                  <span class="sb__name">{named(n.step)}</span>
                </button>
              )}</For>
            </div>
          </Show>
        </div>
        <Show when={flow()}>
          <aside class="sb__side">
            <Show when={picked()} keyed fallback={<>
              <p>{t("sb-hint")}</p>
              <p><i class="sb__dot sb__dot--key" /> {t("sb-optional")}</p>
              <Show when={flow()!.other.length}><details><summary>{t("sb-other")} ({flow()!.other.length})</summary><pre>{flow()!.other.join("\n")}</pre></details></Show>
            </>}>
              {(step) => <>
                <header><h2>{named(step)}</h2><button type="button" class="button" onClick={() => setPicked(null)}>{t("sb-close")}</button></header>
                <Show when={step.when}><p class="sb__when">{t("sb-only-if", { when: step.when! })}</p></Show>
                <dl><For each={step.details}>{(d) => <><dt>{label(d.label)}</dt><dd>{d.label === "on error" ? t("sb-stops") : d.value}</dd></>}</For></dl>
              </>}
            </Show>
          </aside>
        </Show>
      </div>
    </section>
  );
}
