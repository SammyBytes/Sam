import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "../src/tokens/tokens.css";
import "./style.css";
import { render } from "@solidjs/web";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { add, after, bodyOf, freeName, canConnect, connect, emptyFlow, field, H, KIND, makeStep, next, outputs, outY, patch, conditionText, pretty, placeAfter, prefill, presets, problems, remove, tidy, uid, W, type Flow, type Preset } from "./model";
import { animate, cameraNow, change, drag, fit, flow, list, focusOn, frameSteps, look, now, open, place, hint, redo, reveal, selected, setOpen, setSelected, undo, view } from "./state";
import { askRun, run, stopRun } from "./run";
import { AskRun, RunPanel } from "./run-panel";
import { Inspector } from "./inspector";
import { toSb } from "./sb";

type From = { id: string; out: string };
/** The palette open at a point: what a new card would hang from, and where it would sit. */
type Palette = { from?: From; at: { x: number; y: number }; screen: { x: number; y: number } };
type Wire = { from: From; x: number; y: number; over: string | null };

const [palette, setPalette] = createSignal<Palette | null>(null);
const [wire, setWire] = createSignal<Wire | null>(null);
const [toast, setToast] = createSignal<{ text: string; undo: boolean; key: number } | null>(null);
const [sheet, setSheet] = createSignal<"help" | "code" | null>(null);
const [menu, setMenu] = createSignal(false);
const [panning, setPanning] = createSignal(false);
let toasts = 0;
function say(text: string, withUndo = false): void {
  const key = ++toasts;
  setToast({ text, undo: withUndo, key });
  setTimeout(() => { if (toasts === key) setToast(null); }, 3600);
}

const world = (x: number, y: number) => { const c = cameraNow(); return { x: (x - c.x) / c.z, y: (y - c.y) / c.z }; };
const snap = (v: number) => Math.round(v / 8) * 8;

function select(id: string | null, edit = false): void {
  if (run().on) return void setSelected(id);
  setSelected(id);
  setOpen(id !== null && (edit || open()));
  if (id && edit) focusOn(id, true);
  else if (id) reveal(id);
}

/** Opens the palette to add after a card's output (by default the first free or main one). */
function addAfter(id: string, out?: string, screen?: { x: number; y: number }): void {
  const step = now().steps[id];
  if (!step) return;
  const all = outputs(step.kind);
  if (!all.length) return say("El resultado es el final del flujo.");
  const chosen = out ?? (all.find((o) => !next(now(), id, o.id)) ?? all.at(-1))!.id;
  const at = placeAfter(now(), id, chosen);
  const c = cameraNow();
  setPalette({ from: { id, out: chosen }, at, screen: screen ?? { x: at.x * c.z + c.x, y: at.y * c.z + c.y } });
}

function choose(preset: Preset, spot: Palette): void {
  const step = makeStep(now(), preset, snap(spot.at.x), snap(spot.at.y));
  change((f) => prefill(add(f, step, spot.from), step.id));
  setPalette(null);
  setSelected(step.id);
  setOpen(true);
  focusOn(step.id, true);
}

function duplicate(id: string): void {
  const s = now().steps[id];
  if (!s || s.kind === "start") return;
  const name = freeName(now(), `${s.name} copia`);
  const copy = { ...s, id: uid(), name, x: s.x + 32, y: s.y + H + 32, fields: s.fields.map((f) => field(f.name, f.type)) };
  change((f) => add(f, copy));
  setSelected(copy.id);
  say("Duplicado. Arrastra desde un punto para conectarlo.", true);
}

function drop(id: string): void {
  if (id === "start") return say("La entrada no se puede quitar.");
  const name = now().steps[id]!.name;
  change((f) => remove(f, id));
  setSelected(null);
  setOpen(false);
  say(`Quitado: ${name}`, true);
}

function example(): void {
  let f: Flow = emptyFlow();
  const P = presets();
  const put = (key: string, from: From, extra: object = {}) => {
    const at = placeAfter(f, from.id, from.out);
    const step = { ...makeStep(f, P.find((p) => p.key === key)!, snap(at.x), snap(at.y)), ...extra };
    f = add(f, step, from);
    return step.id;
  };
  const review = put("review", { id: "start", out: "next" });
  const decide = put("if", { id: review, out: "next" }, { cond: { ref: "Revisor.aprobado", op: "true", value: "" } });
  const done = put("end", { id: decide, out: "yes" }, { result: "Revisor.aprobado" });
  const fix = put("agent", { id: decide, out: "no" }, { name: "Corrector", prompt: "Corrige estos problemas:\n\n{Revisor.problemas}" });
  put("check", { id: fix, out: "next" }, { name: "Pruebas" });
  void done;
  change(() => f);
  setTimeout(fit, 30);
}

// ---- pointer: pan, move cards, pull wires --------------------------------------------------------------------------
function track(event: PointerEvent, move: (e: PointerEvent, dx: number, dy: number) => void, end: (e: PointerEvent, moved: boolean) => void): void {
  const { clientX: x, clientY: y } = event;
  let moved = false;
  const onMove = (e: PointerEvent) => {
    if (!moved && Math.hypot(e.clientX - x, e.clientY - y) < 4) return;
    moved = true;
    move(e, e.clientX - x, e.clientY - y);
  };
  const onUp = (e: PointerEvent) => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    end(e, moved);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
}

function panStart(event: PointerEvent): void {
  if (event.button !== 0 && event.button !== 1) return;
  const from = cameraNow();
  track(event, (_, dx, dy) => { setPanning(true); look({ ...from, x: from.x + dx, y: from.y + dy }); }, (_, moved) => {
    setPanning(false);
    if (!moved) { setSelected(null); setOpen(false); setPalette(null); }
  });
}

function cardStart(event: PointerEvent, id: string): void {
  if (event.button !== 0) return;
  event.stopPropagation();
  const s = now().steps[id]!;
  const tag = `move-${uid()}`;
  track(event, (_, dx, dy) => {
    drag.id = id;
    const z = cameraNow().z;
    change((f) => patch(f, id, { x: snap(s.x + dx / z), y: snap(s.y + dy / z) }), tag);
  }, (_, moved) => { drag.id = ""; animate(); if (!moved) select(id, true); else setSelected(id); });
}

function wireStart(event: PointerEvent, from: From): void {
  event.stopPropagation();
  event.preventDefault();
  track(event, (e) => {
    const at = world(e.clientX, e.clientY);
    const over = (document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-card]") as HTMLElement | null)?.dataset.card ?? null;
    setWire({ from, ...at, over: over && canConnect(now(), from.id, over) ? over : null });
  }, (e, moved) => {
    setWire(null);
    if (!moved) return addAfter(from.id, from.out);
    const over = (document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-card]") as HTMLElement | null)?.dataset.card;
    if (over) {
      if (canConnect(now(), from.id, over)) change((f) => prefill(connect(f, from.id, from.out, over), over));
      else say("Eso haría un círculo. Para repetir usa «Repetir», que siempre tiene un máximo.");
    } else {
      const at = world(e.clientX, e.clientY);
      setPalette({ from, at: { x: at.x, y: at.y - H / 2 }, screen: { x: e.clientX, y: e.clientY } });
    }
  });
}

// ---- drawing -------------------------------------------------------------------------------------------------------
const curve = (x1: number, y1: number, x2: number, y2: number) => {
  const bend = Math.max(48, Math.abs(x2 - x1) / 2);
  return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
};

/** Everything on the way to the selected card: what it can read, and how it gets there. */
const feeding = createMemo(() => {
  const id = selected();
  return new Set(id && flow().steps[id] ? Object.keys(flow().steps).filter((other) => other !== id && after(flow(), other).has(id)) : []);
});

function Wires() {
  const keys = createMemo(() => flow().links.map((l) => `${l.from}:${l.out}:${l.to}`));
  return (
    <svg class="wires">
      <For each={keys()}>
        {(key) => {
          const [from, out, to] = key.split(":") as [string, string, string];
          const ends = () => {
            const a = exit(from, out), b = place(to);
            return { x1: a.x, y1: a.y, x2: b.x, y2: b.y + H / 2 };
          };
          const d = () => { const e = ends(); return curve(e.x1, e.y1, e.x2, e.y2); };
          const mid = () => { const e = ends(); return { x: (e.x1 + e.x2) / 2, y: (e.y1 + e.y2) / 2 }; };
          const feeds = () => feeding().has(from) && (selected() === to || feeding().has(to));
          return (
            <g class="wire" data-skipped={run().done && !run().wires.includes(`${from}:${out}`) ? "" : undefined} data-live={run().live === `${from}:${out}` ? "" : undefined} data-past={run().wires.includes(`${from}:${out}`) ? "" : undefined} data-feeds={feeds() ? "" : undefined}>
              <path class="wire__hit" d={d()} />
              <path class="wire__line" d={d()} />
              <path class="wire__flow" d={d()} pathLength="100" />
              <foreignObject x={mid().x - 14} y={mid().y - 14} width="28" height="28" class="wire__tools">
                <button type="button" class="wire__add" aria-label="Añadir un paso aquí" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { const a = now().steps[from]!, b = now().steps[to]!; setPalette({ from: { id: from, out }, at: { x: Math.max(a.x + W + 96, b.x), y: b.y }, screen: { x: e.clientX, y: e.clientY } }); }}>+</button>
              </foreignObject>
            </g>
          );
        }}
      </For>
      <Show when={wire()}>
        {(w) => {
          const d = () => { const a = exit(w().from.id, w().from.out); return curve(a.x, a.y, w().x, w().y); };
          return <path class="wire__draft" d={d()} />;
        }}
      </Show>
    </svg>
  );
}

function Icon(props: { d: string }) {
  return <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={props.d} /></svg>;
}

function summary(id: string): string {
  const s = flow().steps[id]!;
  if (s.kind === "agent") return s.prompt.replace(/\{([^{}]+\.[^{}]+)\}/g, (_, r: string) => pretty(r)).replace(/\s+/g, " ").trim() || "¿Qué tiene que hacer?";
  if (s.kind === "check") return s.command || "¿Qué comando?";
  if (s.kind === "if") return conditionText(s);
  if (s.kind === "each") return s.list ? `Cada ${s.item} de ${pretty(s.list)}` : "¿De qué lista?";
  if (s.kind === "repeat") return s.cond.ref ? `Hasta que ${pretty(s.cond.ref)} sea sí · máx. ${s.rounds}` : `Máximo ${s.rounds} vueltas`;
  if (s.kind === "end") return s.result ? pretty(s.result) : "Lo último que se respondió";
  return "Lo que recibe el flujo";
}
const missing = createMemo(() => new Map(problems(flow()).map((p) => [p.id, p.short])));

/** The box around a loop and what it repeats, as drawn this frame. */
function loopBox(id: string): { x: number; y: number; w: number; h: number } | null {
  if (!flow().steps[id]) return null;
  const inside = bodyOf(flow(), id);
  if (!inside.length) return null;
  const all = [id, ...inside].map(place);
  const x = Math.min(...all.map((p) => p.x)) - 20, y = Math.min(...all.map((p) => p.y)) - 62;
  return { x, y, w: Math.max(...all.map((p) => p.x)) + W + 76 - x, h: Math.max(...all.map((p) => p.y)) + H + 20 - y };
}
/** Where a wire leaves a card. A filled loop is left by the edge of its box. */
function exit(id: string, out: string): { x: number; y: number } {
  const a = place(id);
  const kind = flow().steps[id]?.kind ?? "agent";
  if (kind !== "each" && kind !== "repeat") return { x: a.x + W, y: a.y + outY(kind, out) };
  const box = loopBox(id);
  if (!box) return { x: a.x + W, y: a.y + outY(kind, out) };
  return { x: out === "next" ? box.x + box.w : a.x + W, y: a.y + H / 2 };
}

function Loops() {
  const loops = createMemo(() => Object.values(flow().steps).filter((s) => (s.kind === "each" || s.kind === "repeat") && bodyOf(flow(), s.id).length > 0).map((s) => s.id));
  return (
    <For each={loops()}>
      {(id) => {
        const box = () => loopBox(id) ?? { x: 0, y: 0, w: 0, h: 0 };
        const title = () => {
          const s = flow().steps[id];
          if (!s) return "";
          return s.kind === "repeat" ? `Se repite hasta ${s.rounds} veces` : s.list ? `Por cada ${s.item} de ${pretty(s.list)}` : "Por cada elemento";
        };
        return <div class="loop" data-kind={flow().steps[id]?.kind} style={{ transform: `translate(${box().x}px, ${box().y}px)`, width: `${box().w}px`, height: `${box().h}px` }}><span>↻ {title()}</span></div>;
      }}
    </For>
  );
}

function Card(props: { id: string }) {
  const step = createMemo(() => flow().steps[props.id]!);
  const at = () => place(props.id);
  const state = () => {
    const mine = run().entries.filter((e) => e.id === props.id).at(-1);
    return mine ? { state: mine.state, note: mine.note?.startsWith("porque") ? undefined : mine.note, answer: mine.answer.map((a) => `${a.label}: ${a.value.replace(/\n?• /g, " · ").replace(/^ · /, "")}`).join("  ") || undefined } : undefined;
  };
  const pills = () => (step().kind === "check" ? [{ name: "ok", type: "boolean" }] : step().kind === "each" ? [{ name: step().item, type: "string" }] : step().fields);
  return (
    <Show when={flow().steps[props.id]}>
      <div
        class="card"
        data-card={props.id}
        data-kind={step().kind}
        data-selected={selected() === props.id ? "" : undefined}
        data-feeds={feeding().has(props.id) ? "" : undefined}
        data-hinted={hint() === props.id ? "" : undefined}
        data-target={wire()?.over === props.id ? "" : undefined}
        data-state={state()?.state}
        data-skipped={run().done && props.id !== "start" && !run().entries.some((e) => e.id === props.id) ? "" : undefined}
        style={{ transform: `translate(${at().x}px, ${at().y}px)`, width: `${W}px`, height: `${H}px` }}
        onPointerDown={(e) => cardStart(e, props.id)}
        tabindex="0"
        role="button"
        aria-label={`${KIND[step().kind].label}: ${step().name}`}
        onFocus={() => setSelected(props.id)}
      >
        <div class="card__in">
          <header class="card__head">
            <span class="card__icon"><Icon d={KIND[step().kind].icon} /></span>
            <span class="card__name">{step().name}</span>
            <Show when={state()?.note}><span class="card__note">{state()!.note}</span></Show>
                      </header>
          <p class="card__summary" data-missing={!run().on && missing().has(props.id) ? "" : undefined} data-answer={state()?.answer ? "" : undefined}>{state()?.answer ?? (!run().on && missing().get(props.id) ? `⚠ ${missing().get(props.id)}` : summary(props.id))}</p>
          <div class="card__pills">
            <For each={pills().slice(0, 3)}>{(f) => <span class="pill" data-type={f.type}>{f.name}</span>}</For>
            <Show when={pills().length > 3}><span class="pill">+{pills().length - 3}</span></Show>
          </div>
        </div>
        <Show when={step().kind !== "start"}><span class="port port--in" /></Show>
        <For each={outputs(step().kind)}>
          {(o) => (
            <div class="out" style={{ top: `${exit(props.id, o.id).y - at().y}px`, right: `${W - (exit(props.id, o.id).x - at().x)}px` }} data-inside={o.id === "body" && loopBox(props.id) ? "" : undefined} data-free={flow().links.some((l) => l.from === props.id && l.out === o.id) || (props.id === "start" && list().length < 2) ? undefined : ""}>
              <button type="button" class="port port--out" aria-label={`Añadir o conectar desde ${step().name} ${o.label}`} onPointerDown={(e) => wireStart(e, { id: props.id, out: o.id })} onClick={(e) => e.stopPropagation()} />
              <Show when={o.label}><span class="out__label">{o.label}</span></Show>
              <span class="out__stub"><button type="button" tabindex="-1" class="out__add" data-named={o.label ? "" : undefined} aria-label={`Añadir después de ${step().name} ${o.label}`} onPointerDown={(e) => wireStart(e, { id: props.id, out: o.id })}>{o.label ? o.id === "yes" ? "+ Si es sí" : o.id === "no" ? "+ Si es no" : o.id === "body" ? "+ Qué se repite" : "+ Después" : "+"}</button></span>
            </div>
          )}
        </For>
        <Show when={step().kind !== "start"}>
          <div class="card__tools" onPointerDown={(e) => e.stopPropagation()}>
            <button type="button" title="Duplicar (Ctrl D)" aria-label="Duplicar" onClick={() => duplicate(props.id)}><Icon d="M9 9h10v11H9zM15 9V4H5v11h4" /></button>
            <button type="button" title="Quitar (Supr)" aria-label="Quitar" onClick={() => drop(props.id)}><Icon d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" /></button>
          </div>
        </Show>
      </div>
    </Show>
  );
}

function PaletteBox(props: { spot: Palette }) {
  const [query, setQuery] = createSignal("");
  const [active, setActive] = createSignal(0);
  const all = presets();
  const found = createMemo(() => { const q = query().trim().toLowerCase(); return all.filter((p) => (q ? `${p.title} ${p.hint}`.toLowerCase().includes(q) : p.kind !== "check")); });
  const key = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") setPalette(null);
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const n = found().length || 1; setActive((active() + (e.key === "ArrowDown" ? 1 : n - 1)) % n); }
    else if (e.key === "Enter") { e.preventDefault(); const p = found()[active()]; if (p) choose(p, props.spot); }
  };
  const left = Math.max(12, Math.min(props.spot.screen.x, window.innerWidth - 332));
  const top = Math.max(64, Math.min(props.spot.screen.y - 40, window.innerHeight - 590));
  return (
    <div class="palette" role="dialog" aria-label="Añadir un paso" style={{ left: `${left}px`, top: `${top}px` }} onPointerDown={(e) => e.stopPropagation()}>
      <input class="palette__search" placeholder="¿Qué pasa después?" ref={(el) => queueMicrotask(() => el.focus())} onInput={(e) => { setQuery(e.currentTarget.value); setActive(0); }} onKeyDown={key} />
      <ul>
        <For each={found()}>
          {(p) => (
            <li>
              <Show when={found().indexOf(p) === 0 || (p.kind === "agent") !== (found()[found().indexOf(p) - 1]?.kind === "agent")}><p class="palette__group">{p.kind === "agent" ? "Agentes listos" : "Lógica"}</p></Show>
              <button type="button" tabindex="-1" data-kind={p.kind} data-active={found()[active()]?.key === p.key ? "" : undefined} onPointerEnter={() => setActive(found().findIndex((x) => x.key === p.key))} onClick={() => choose(p, props.spot)}>
                <span class="card__icon"><Icon d={p.icon ?? KIND[p.kind].icon} /></span>
                <span><b>{p.title}</b><small>{p.hint}</small></span>
              </button>
            </li>
          )}
        </For>
        <Show when={found().length === 0}><li class="palette__none">Nada con ese nombre.</li></Show>
      </ul>
    </div>
  );
}

function TopBar() {
  const todo = createMemo(() => problems(flow()));
  const empty = () => list().length < 2;
  const play = () => {
    const first = problems(now())[0];
    if (first) { select(first.id, true); return say(first.text); }
    setOpen(false);
    setSelected(null);
    askRun();
  };
  return (
    <header class="top">
      <span class="top__brand">Sam Studio</span>
      <input class="top__name" aria-label="Nombre del flujo" value={flow().name} onInput={(e) => { const name = e.currentTarget.value; change((f) => ({ ...f, name }), "name"); }} />
      <span class="top__space" />
      <Show when={!run().on && !empty() && todo().length > 0}>
        <button type="button" class="top__todo" onClick={() => { const p = todo()[0]!; select(p.id, true); say(p.text); }}>{todo().length === 1 ? "Falta 1 cosa" : `Faltan ${todo().length} cosas`}</button>
      </Show>
      <div class="top__more">
        <button type="button" class="top__button" aria-label="Más" aria-expanded={menu() ? "true" : "false"} onClick={() => setMenu(!menu())}>⋯</button>
        <Show when={menu()}>
          <ul onClick={() => setMenu(false)}>
            <li><button type="button" onClick={() => setSheet("help")}>Atajos de teclado</button></li>
            <li><button type="button" onClick={() => { change(tidy); setTimeout(fit, 30); }}>Ordenar el flujo</button></li>
            <li><button type="button" onClick={() => setSheet("code")}>Ver el código (para expertos)</button></li>
            <li><button type="button" onClick={() => { change(() => emptyFlow()); setSelected(null); setOpen(false); setTimeout(fit, 30); say("Flujo nuevo.", true); }}>Empezar de cero</button></li>
          </ul>
        </Show>
      </div>
      <Show when={!run().on || run().asking}><button type="button" class="top__run" disabled={empty()} onClick={play}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" /></svg>Ensayar</button></Show>
    </header>
  );
}

function Sheet() {
  return (
    <Show when={sheet()}>
      <div class="scrim" onClick={() => setSheet(null)}>
        <div class="sheet" role="dialog" aria-label={sheet() === "help" ? "Atajos" : "El archivo .sb"} onClick={(e) => e.stopPropagation()}>
          <Show when={sheet() === "help"} fallback={<><h2>Lo que estás dibujando</h2><pre>{toSb(flow())}</pre></>}>
            <h2>Todo sin soltar el teclado</h2>
            <dl>
              <For each={[["A", "Añadir después del paso elegido"], ["Enter", "Abrir el paso"], ["← → ↑ ↓", "Moverte entre pasos"], ["Supr", "Quitar (Ctrl Z lo devuelve)"], ["Ctrl D", "Duplicar"], ["Ctrl Z / Ctrl Y", "Deshacer / rehacer"], ["F", "Ver todo"], ["T", "Ordenar"], ["R", "Ensayar"], ["Esc", "Cerrar"]]}>
                {(row) => <><dt><kbd>{row[0]}</kbd></dt><dd>{row[1]}</dd></>}
              </For>
            </dl>
          </Show>
        </div>
      </div>
    </Show>
  );
}

function Hints() {
  const rows = (): [string, string][] => {
    if (run().on) return [["Clic en un paso", "ver su respuesta"], ["Esc", "volver a editar"]];
    if (!selected() && list().length < 2) return [["A", "añadir un paso"], ["?", "atajos"]];
    if (palette()) return [["↑ ↓", "elegir"], ["Enter", "añadir"], ["Esc", "cerrar"]];
    if (selected()) return [["A", "añadir después"], ["Enter", "abrir"], ["Ctrl D", "duplicar"], ["Supr", "quitar"]];
    return [["Arrastra un punto", "conectar o crear"], ["Rueda", "moverte"], ["Ctrl rueda", "zoom"], ["?", "atajos"]];
  };
  return <footer class="hints"><For each={rows()} keyed={false}>{(row) => <span><kbd>{row()[0]}</kbd>{row()[1]}</span>}</For></footer>;
}

function nearest(dir: string): void {
  const at = now().steps[selected() ?? "start"]!;
  if (!selected()) return select(at.id);
  const score = (s: { x: number; y: number }) => {
    const dx = s.x - at.x, dy = s.y - at.y;
    const main = dir === "ArrowRight" ? dx : dir === "ArrowLeft" ? -dx : dir === "ArrowDown" ? dy : -dy;
    const cross = dir === "ArrowRight" || dir === "ArrowLeft" ? Math.abs(dy) : Math.abs(dx);
    return main > 0 ? main + cross * 2 : Infinity;
  };
  const best = Object.values(now().steps).filter((s) => s.id !== at.id).sort((a, b) => score(a) - score(b))[0];
  if (best && score(best) < Infinity) select(best.id);
}

window.addEventListener("keydown", (e) => {
  // anything you can write in owns its keys
  const typing = (e.target as HTMLElement).closest("input, textarea, select, [contenteditable]");
  if (e.defaultPrevented) return;
  if (e.key === "Escape") {
    if (sheet()) setSheet(null);
    else if (palette()) setPalette(null);
    else if (typing) (typing as HTMLElement).blur();
    else if (run().on) stopRun();
    else if (menu()) setMenu(false);
    else if (open()) setOpen(false);
    else setSelected(null);
    return;
  }
  if (typing || palette() || sheet()) return;
  const id = selected();
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (mod && key === "z") { e.preventDefault(); if (e.shiftKey ? !redo() : !undo()) say("Nada que deshacer."); }
  else if (mod && key === "y") { e.preventDefault(); redo(); }
  else if (mod && key === "d" && id) { e.preventDefault(); duplicate(id); }
  else if (mod) return;
  else if (key === "a" && !run().on) { e.preventDefault(); addAfter(id ?? "start"); }
  else if (e.key === "Enter" && id && !(e.target as HTMLElement).closest("button:not(.card)")) { e.preventDefault(); select(id, true); }
  else if ((e.key === "Delete" || e.key === "Backspace") && id) { e.preventDefault(); drop(id); }
  else if (e.key.startsWith("Arrow")) { e.preventDefault(); nearest(e.key); }
  else if (key === "f") fit();
  else if (key === "t") { change(tidy); setTimeout(fit, 30); }
  else if (key === "r") (document.querySelector(".top__run") as HTMLButtonElement | null)?.click();
  else if (e.key === "?") setSheet("help");
});

function wheel(e: WheelEvent): void {
  e.preventDefault();
  const c = cameraNow();
  if (e.ctrlKey || e.metaKey) {
    const z = Math.min(1.6, Math.max(0.35, c.z * Math.exp(-e.deltaY * 0.0022)));
    look({ z, x: e.clientX - ((e.clientX - c.x) / c.z) * z, y: e.clientY - ((e.clientY - c.y) / c.z) * z });
  } else look({ ...c, x: c.x - e.deltaX - (e.shiftKey ? e.deltaY : 0), y: c.y - (e.shiftKey ? 0 : e.deltaY) });
}

function App() {
  createEffect(() => (run().on && !run().asking ? run().done : null), (done) => { if (done !== null) setTimeout(() => frameSteps(Object.keys(now().steps), true, 0.66), 0); });
  const empty = () => list().length < 2;
  animate();
  return (
    <main class="app" data-panel={open() || (run().on && !run().asking) ? "" : undefined} data-testing={run().on && !run().asking ? "" : undefined}>
      <div
        class="canvas"
        data-panning={panning() ? "" : undefined}
        data-wiring={wire() ? "" : undefined}
        ref={(el) => el.addEventListener("wheel", wheel, { passive: false })}
        onPointerDown={panStart}
        onDblClick={(e) => { if ((e.target as HTMLElement).closest("[data-card], button")) return; const at = world(e.clientX, e.clientY); setPalette({ at: { x: at.x - W / 2, y: at.y - H / 2 }, screen: { x: e.clientX, y: e.clientY } }); }}
        style={{ "background-position": `${view().x}px ${view().y}px`, "background-size": `${24 * view().z}px ${24 * view().z}px` }}
      >
        <div class="world" style={{ transform: `translate(${view().x}px, ${view().y}px) scale(${view().z})` }}>
          <Loops />
          <Wires />
          <For each={list()}>{(id) => <Card id={id} />}</For>
          <Show when={empty()}>
            <div class="first" style={{ transform: `translate(${place("start").x + W + 96}px, ${place("start").y}px)` }} onPointerDown={(e) => e.stopPropagation()}>
              <button type="button" class="first__add" style={{ width: `${W}px`, height: `${H}px` }} onClick={() => addAfter("start")}><b>+ Añade el primer paso</b><small>o pulsa A</small></button>
              <button type="button" class="first__example" onClick={example}>Ver un flujo de ejemplo</button>
            </div>
          </Show>
        </div>
      </div>
      <TopBar />
      <Show when={palette()} keyed>{(spot) => <><div class="catch" onPointerDown={() => setPalette(null)} /><PaletteBox spot={spot} /></>}</Show>
      <Show when={!run().on && open() && selected()} keyed>{(id) => <Inspector id={id} onClose={() => setOpen(false)} onRemove={() => drop(id)} />}</Show>
      <Show when={run().asking}><AskRun /></Show>
      <Show when={run().on && !run().asking}><RunPanel onAdd={(id, out) => { stopRun(); select(id, false); setTimeout(() => addAfter(id, out), 60); }} /></Show>
      <Show when={toast()} keyed>{(t) => <div class="toast" role="status">{t.text}<Show when={t.undo}><button type="button" onClick={() => { undo(); setToast(null); }}>Deshacer</button></Show></div>}</Show>
      <Sheet />
      <Hints />
    </main>
  );
}

render(() => <App />, document.getElementById("root")!);
