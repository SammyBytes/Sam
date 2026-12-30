// A hand-written `.sb`, drawn to be read: it is followed as it changes on disk and never written.
// What a person changes here (frame names, arrow sides) is about the drawing and stays on this computer.
import { For, Show, createEffect, createMemo, createSignal } from "solid-js";
import { SHAPES, layout, type Cards, type Frame, type Point, type Wire } from "../../core/sbview/layout";
import { route } from "../../core/sbview/route";
import { toView, type SbView as View, type Step } from "../../core/sbview/translate";
import { backend } from "../backend";
import { t } from "../i18n";
import { openSb } from "../state";
import { cardsChoice, choicesFor } from "./choices";
import { named } from "./marks";
import { Sides } from "./Sides";
import { StepNode } from "./StepNode";
import { StepPanel } from "./StepPanel";
import "./sbview.css";

/** How often the file is looked at again. */
const EVERY = 1500;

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

export function SbView(props: { file: string }) {
  const [view, setView] = createSignal<View | null>(null);
  const [problem, setProblem] = createSignal("");
  const [name, setName] = createSignal("");
  const [picked, setPicked] = createSignal<string | null>(null);
  /** The arrow being turned, as `from>to`. */
  const [arrow, setArrow] = createSignal<string | null>(null);
  const [renaming, setRenaming] = createSignal<string | null>(null);
  const kept = choicesFor(props.file);
  const { cards, draw } = cardsChoice();
  const [camera, setCamera] = createSignal({ x: 24, y: 24, z: 1 });
  let board: HTMLDivElement | undefined;
  let seen: string | null = null;

  const flow = createMemo(() => view()?.flows.find((f) => f.name === name()) ?? view()?.flows.find((f) => f.name === "main") ?? view()?.flows[0]);
  // rows as wide as the window can show at a readable size
  const drawing = createMemo(() => (flow() ? layout(flow()!.items, Math.max(900, (board?.clientWidth ?? 1400) - 160), SHAPES[cards()]) : null));

  const steps = createMemo(() => new Map((drawing()?.nodes ?? []).map((n) => [n.step.key, n])));
  const wireKey = (w: Wire) => (w.from && w.to ? `${w.from}>${w.to}` : "");
  /** The arrows, with the ones the person turned taken round by their sides. */
  const wires = createMemo(() => (drawing()?.wires ?? []).map((w) => {
    const sides = kept.choices().sides[wireKey(w)];
    const points = sides && route(drawing()!.shape, drawing()!.nodes, steps().get(w.from!)!, sides[0], steps().get(w.to!)!, sides[1]);
    return { key: wireKey(w), from: w.from, to: w.to, points: points || w.points };
  }));
  const step = (key: string | undefined) => (key ? steps().get(key)?.step : undefined);
  const chosen = createMemo(() => step(picked() ?? undefined));
  const near = (side: "from" | "to", other: "from" | "to") => wires().filter((w) => w[side] === picked()).flatMap((w) => step(w[other]) ?? []);
  /** How much of the board the step's panel covers. */
  const PANEL = 370;
  const pick = (s: Step | null) => {
    setPicked(s?.key ?? null);
    setArrow(null);
    // a step the panel would cover is brought out from under it
    const n = s && steps().get(s.key);
    if (!n || !board) return;
    const c = camera();
    const over = (n.x + drawing()!.shape.w) * c.z + c.x - (board.clientWidth - PANEL);
    if (over > 0) setCamera({ ...c, x: c.x - over });
  };
  const turning = () => wires().find((w) => w.key && w.key === arrow());

  const fit = () => {
    const d = drawing();
    if (!d || !board) return;
    const z = Math.max(0.2, Math.min(1, (board.clientWidth - 48) / d.width, (board.clientHeight - 48) / d.height));
    setCamera({ z, x: (board.clientWidth - d.width * z) / 2, y: Math.max(24, (board.clientHeight - d.height * z) / 2) });
  };

  const show = (next: Cards) => {
    if (next === cards()) return;
    draw(next);
    requestAnimationFrame(fit);
  };
  // `C` changes the cards, from anywhere that is not somewhere to type
  createEffect(() => null, () => {
    const press = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "c" || e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest?.("input, textarea, select, [contenteditable]")) return;
      show(cards() === "compact" ? "detailed" : "compact");
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  });

  async function look(path: string): Promise<void> {
    try {
      const text = await backend.readSb(path);
      if (text === seen) return;
      seen = text;
      const first = !view();
      setView(toView(JSON.parse(await backend.parseSb(path))));
      setProblem("");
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
    if (e.button !== 0 || (e.target as Element).closest("button, input, .sb__hit, .sb-panel, .sb-turn")) return;
    pick(null);
    const from = { x: e.clientX, y: e.clientY }, c = camera();
    const move = (m: PointerEvent) => setCamera({ ...c, x: c.x + m.clientX - from.x, y: c.y + m.clientY - from.y });
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <section class="sb" aria-label={t("sb-drawing")} onKeyDown={(e) => { if (e.key === "Escape" && (picked() || arrow())) { e.preventDefault(); e.stopPropagation(); pick(null); } }}>
      <header class="sb__head">
        <b title={props.file}>{props.file.split(/[\\/]/).pop()}</b>
        <span>{t("sb-read-only")}</span>
        <Show when={(view()?.flows.length ?? 0) > 1}>
          <label>{t("sb-flow")} <select onChange={(e) => { setName(e.currentTarget.value); pick(null); requestAnimationFrame(fit); }}><For each={view()!.flows}>{(f) => <option value={f.name} selected={f.name === flow()?.name}>{f.name}</option>}</For></select></label>
        </Show>
        <span class="sb__space" />
        <div class="sb-toggle" role="group" aria-label={t("sb-cards")}>
          <For each={["compact", "detailed"] as Cards[]}>{(c) => <button type="button" aria-pressed={cards() === c ? "true" : "false"} title={`${t(`sb-cards-${c}`)} (C)`} onClick={() => show(c)}>{t(`sb-cards-${c}`)}</button>}</For>
        </div>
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
              <For each={drawing()!.frames}>{(f) => {
                const shown = () => kept.choices().titles[f.id] ?? title(f);
                const save = (input: HTMLInputElement) => { if (renaming() !== f.id) return; setRenaming(null); kept.name(f.id, input.value === title(f) ? "" : input.value); };
                return (
                  <div class="sb__frame" data-kind={f.kind} data-optional={f.when ? "" : undefined} style={{ left: `${f.x}px`, top: `${f.y}px`, width: `${f.w}px`, height: `${f.h}px` }}>
                    <Show when={renaming() === f.id} fallback={<button type="button" class="sb__title" title={`${title(f)} — ${t("sb-rename")}`} onClick={() => setRenaming(f.id)}><span>{shown()}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-1L19 8l-3-3L5 16z" /></svg></button>}>
                      <input class="sb__rename" aria-label={t("sb-rename")} value={shown()} ref={(el) => setTimeout(() => { el.focus(); el.select(); })}
                        onKeyDown={(e) => { if (e.key === "Enter") save(e.currentTarget); else if (e.key === "Escape") { e.stopPropagation(); setRenaming(null); } }} onBlur={(e) => save(e.currentTarget)} />
                    </Show>
                  </div>
                );
              }}</For>
              <svg class="sb__wires" width={drawing()!.width} height={drawing()!.height} aria-hidden="true">
                <defs>
                  <marker id="sb-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z" /></marker>
                  <marker id="sb-arrow-on" class="on" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z" /></marker>
                </defs>
                <For each={wires()}>{(w) => {
                  const on = () => (picked() !== null && (w.from === picked() || w.to === picked())) || (w.key !== "" && w.key === arrow());
                  return (
                    <>
                      <path class="sb__wire" data-on={on() ? "" : undefined} d={rounded(w.points)} marker-end={on() ? "url(#sb-arrow-on)" : "url(#sb-arrow)"} />
                      {/* wide and unseen, so a thin line can be pressed; the panel offers the same from the keyboard */}
                      <Show when={w.key}><path class="sb__hit" d={rounded(w.points)} onClick={() => { setPicked(null); setArrow(w.key); }}><title>{t("sb-turn")}</title></path></Show>
                    </>
                  );
                }}</For>
              </svg>
              <For each={drawing()!.labels}>{(l) => <span class="sb__label" style={{ left: `${l.x}px`, top: `${l.y}px` }}>{t(l.yes ? "sb-yes" : "sb-no")}</span>}</For>
              <For each={drawing()!.nodes}>{(n) => <StepNode node={n} cards={cards()} shape={drawing()!.shape} picked={picked() === n.step.key} pick={pick} />}</For>
            </div>
          </Show>
          <Show when={flow()}>
            <div class="sb__legend">
              <span><i class="sb__dot sb__dot--key" />{t("sb-optional")}</span>
              <span>{t("sb-hint")}</span>
              <Show when={flow()!.other.length}><details><summary>{t("sb-other")} ({flow()!.other.length})</summary><pre>{flow()!.other.join("\n")}</pre></details></Show>
            </div>
          </Show>
        </div>
        <Show when={turning()} keyed>{(w) => (
          <div class="sb-turn" role="dialog" aria-label={t("sb-turn")}>
            <header><b>{t("sb-turn")}</b><button type="button" class="sb-icon" aria-label={t("sb-close")} onClick={() => setArrow(null)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button></header>
            <Sides from={named(step(w.from)!)} to={named(step(w.to)!)} sides={kept.choices().sides[w.key]} turn={(sides) => kept.turn(w.key, sides)} />
          </div>
        )}</Show>
        <Show when={chosen()} keyed>{(s) => <StepPanel step={s} before={near("to", "from")} after={near("from", "to")} pick={pick} close={() => pick(null)} />}</Show>
      </div>
    </section>
  );
}
