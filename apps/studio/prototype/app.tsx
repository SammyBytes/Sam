import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "../src/tokens/tokens.css";
import "./style.css";
import { render } from "@solidjs/web";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { emptyFlow, isLoop, KIND, presets, problems, STARTERS, tidy, W } from "./model";
import { usedProviders } from "./model";
import { connections, Connections, hideConnections, showConnections } from "./connections";
import { loadEnv, missingFor } from "./env";
import { AGENT_GROUPS, Mark, Ready } from "./agent-parts";
import { PROVIDERS, type ProviderId } from "./providers";
import { animate, cameraNow, change, fit, flow, focusOn, follow, place, list, restore, look, now, open, redo, selected, setOpen, setSelected, undo, view } from "./state";
import { askRun, run, startRun, stopRun } from "./run";
import { addAfter, asking, begin, centre, choose, drop, duplicate, type Palette, palette, panning, panStart, say, select, setAsking, setPalette, setToast, toast, wire, world } from "./actions";
import { Card, Icon, Loop, Wires } from "./cards";
import { AskRun, RunPanel } from "./run-panel";
import { Inspector } from "./inspector";
import { toSb } from "./sb";

const [sheet, setSheet] = createSignal<"help" | "code" | null>(null);
const [menu, setMenu] = createSignal(false);
const testing = () => run().on && !run().asking;

/** Rehearses at once with the last text and answers; "Cambiar datos" changes them. */
function play(): void {
  const first = problems(now())[0];
  if (first) { select(first.id, true); return say(first.text); }
  setOpen(false);
  setSelected(null);
  void startRun(now(), run().input, run().choices);
}

const ROLES = ["review", "summary", "plan"];
function PaletteBox(props: { spot: Palette }) {
  const [query, setQuery] = createSignal("");
  const [active, setActive] = createSignal(0);
  const all = presets();
  const found = createMemo(() => { const q = query().trim().toLowerCase(); // the ready-made roles are offered inside the agent, or here when asked for by name
    const byModel = PROVIDERS.filter((v) => q && v.models.some((m) => m.id.includes(q))).map((v) => `ai-${v.id}`);
    return all.filter((p) => (byModel.includes(p.key)) || (q ? `${p.title} ${p.hint}`.toLowerCase().includes(q) : p.kind !== "check" && !ROLES.includes(p.key))); });
  const agentOf = (k: string) => (k.startsWith("ai-") ? (k.slice(3) as ProviderId) : undefined);
  const group = (p: { key: string; kind: string }) => { const id = agentOf(p.key); return id ? AGENT_GROUPS.find((g) => g.ids.includes(id))! : p.kind === "agent" ? { title: "Agentes listos", note: "" } : { title: "Cómo sigue", note: "" }; };
  /** The heading above the first of each group. */
  const head = (p: { key: string; kind: string }) => { const i = found().findIndex((x) => x.key === p.key); const before = found()[i - 1]; return !before || group(before) .title !== group(p).title ? group(p) : undefined; };
  const key = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") setPalette(null);
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const n = found().length || 1; setActive((active() + (e.key === "ArrowDown" ? 1 : n - 1)) % n); }
    else if (e.key === "Enter") { e.preventDefault(); const p = found()[active()]; if (p) choose(p.key, props.spot); }
  };
  const left = Math.max(12, Math.min(props.spot.screen.x, window.innerWidth - 432));
  const top = Math.max(64, Math.min(props.spot.screen.y - 40, window.innerHeight - 590));
  return (
    <div class="palette" role="dialog" aria-label="Añadir un paso" style={{ left: `${left}px`, top: `${top}px` }} onPointerDown={(e) => e.stopPropagation()}>
      <input class="palette__search" placeholder="¿Qué pasa después?" ref={(el) => queueMicrotask(() => el.focus())} onInput={(e) => { setQuery(e.currentTarget.value); setActive(0); }} onKeyDown={key} />
      <ul>
        <For each={found()}>
          {(p) => (
            <>
            <Show when={head(p)}>{(h) => <li class="palette__wide"><p class="palette__group">{h().title}<small>{h().note}</small></p></li>}</Show>
            <li class={p.key.startsWith("ai-") ? "palette__ai" : "palette__wide"}>
              <button type="button" tabindex="-1" data-kind={p.kind} data-active={found()[active()]?.key === p.key ? "" : undefined} onPointerEnter={() => setActive(found().findIndex((x) => x.key === p.key))} onClick={() => choose(p.key, props.spot)}>
                <Show when={agentOf(p.key)} fallback={<span class="card__icon"><Icon d={p.icon ?? KIND[p.kind].icon} /></span>}>{(id) => <Mark id={id()} />}</Show>
                <span><b>{p.title}</b><small>{p.hint}</small></span>
                <Show when={agentOf(p.key)}>{(id) => <Ready id={id()} />}</Show>
              </button>
            </li>
            </>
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
  const lacking = () => usedProviders(flow()).flatMap(missingFor).length;
  /** The beginning of the flow is out of sight to the left. */
  const offLeft = () => (place("start").x + W) * view().z + view().x < 40;
  return (
    <header class="top">
      <span class="top__brand">Sam Studio</span>
      <input class="top__name" aria-label="Nombre del flujo" value={flow().name} onInput={(e) => { const name = e.currentTarget.value; change((f) => ({ ...f, name }), "name"); }} />
      <span class="top__space" />
      <Show when={!run().on && !empty() && todo().length > 0}>
        <button type="button" class="top__todo" onClick={() => { const p = todo()[0]!; select(p.id, true); say(p.text); }}>{todo().length === 1 ? "Falta 1 cosa" : `Faltan ${todo().length} cosas`}</button>
      </Show>
      <Show when={!run().on && !empty()}>
        <button type="button" class="top__button" title="Deshacer (Ctrl Z)" aria-label="Deshacer" onClick={() => { if (!undo()) say("Nada que deshacer."); }}><Icon d="M9 7L4 12l5 5M4 12h10a6 6 0 016 6" /></button>
        <button type="button" class="top__button" title="Rehacer (Ctrl Y)" aria-label="Rehacer" onClick={() => { redo(); }}><Icon d="M15 7l5 5-5 5M20 12H10a6 6 0 00-6 6" /></button>
        
      </Show>
      <Show when={!empty() && offLeft()}><button type="button" class="offstage" onClick={() => focusOn("start")}>← Entrada</button></Show>
      <Show when={!empty()}><button type="button" class="top__button" title="Ver todo (F)" onClick={fit}>Ver todo</button></Show>
      <button type="button" class="top__button" data-connections="" data-missing={lacking() > 0 ? "" : undefined} onClick={() => showConnections()}>{lacking() > 0 ? `Conexiones · falta${lacking() > 1 ? "n" : ""} ${lacking()}` : "Conexiones"}</button>
      <div class="top__more">
        <button type="button" class="top__button" aria-label="Más" aria-expanded={menu() ? "true" : "false"} onClick={() => setMenu(!menu())}>⋯</button>
        <Show when={menu()}>
          <ul onClick={() => setMenu(false)}>
            <li><button type="button" onClick={() => setSheet("help")}>Atajos de teclado</button></li>
            <li><button type="button" onClick={() => { change(tidy); setTimeout(fit, 30); }}>Ordenar el flujo</button></li>
            <li><button type="button" onClick={() => setSheet("code")}>Ver el código (para expertos)</button></li>
            <li><button type="button" onClick={() => { stopRun(); change(() => emptyFlow()); setSelected(null); setOpen(false); setTimeout(fit, 30); say("Flujo nuevo.", true); }}>Empezar de cero</button></li>
          </ul>
        </Show>
      </div>
      <Show when={!testing()} fallback={<button type="button" class="top__run" onClick={stopRun}>Seguir editando</button>}><button type="button" class="top__run" data-quiet={todo().length > 0 || lacking() > 0 ? "" : undefined} disabled={empty()} onClick={play}><Icon d="M8 5.5v13l10.5-6.5z" />Ensayar</button></Show>
    </header>
  );
}

function Sheet() {
  return (
    <>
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
      <Show when={asking()} keyed>
        {(id) => (
          <div class="scrim" onClick={() => setAsking(null)}>
            <div class="sheet ask" role="dialog" aria-label="Quitar la decisión" onClick={(e) => e.stopPropagation()}>
              <h2>Quitar «{flow().steps[id]?.name}»: ¿qué camino se queda?</h2>
              <p class="help">El otro se quita con la decisión. Ctrl Z lo devuelve.</p>
              <footer>
                <button type="button" class="top__button" onClick={() => setAsking(null)}>Cancelar</button>
                <button type="button" class="top__button" onClick={() => drop(id, "yes")}>Queda «si es sí»</button>
                <button type="button" class="top__button" onClick={() => drop(id, "no")}>Queda «si es no»</button>
                <button type="button" class="top__button top__button--danger" onClick={() => drop(id, "none")}>Quitar los dos</button>
              </footer>
            </div>
          </div>
        )}
      </Show>
    </>
  );
}

function Hints() {
  const rows = (): [string, string][] => {
    if (palette()) return [["↑ ↓", "elegir"], ["Enter", "añadir"], ["Esc", "cerrar"]];
    if (list().length < 2) return [];
    if (selected()) return [["A", "añadir después"], ["Enter", "abrir"], ["Supr", "quitar"]];
    return [["A", "añadir un paso"], ["?", "atajos"]];
  };
  return <Show when={!open() && !testing() && rows().length > 0}><footer class="hints"><For each={rows()} keyed={false}>{(row) => <span><kbd>{row()[0]}</kbd>{row()[1]}</span>}</For></footer></Show>;
}

/** Each starting flow drawn small, with the colour of each kind of step: [x, y, width, height, kind]. */
const SHAPES: Record<string, { boxes: [number, number, number, number, string][]; wires: string }> = {
  fix: { boxes: [[2, 16, 16, 12, "start"], [30, 16, 16, 12, "agent"], [58, 16, 16, 12, "if"], [88, 2, 18, 12, "end"], [88, 30, 18, 12, "agent"]], wires: "M18 22h12M46 22h12M74 22c8 0 6-14 14-14M74 22c8 0 6 14 14 14" },
  plan: { boxes: [[2, 16, 14, 12, "start"], [24, 16, 14, 12, "agent"], [46, 6, 34, 32, "each"], [55, 16, 16, 12, "agent"], [90, 16, 16, 12, "agent"]], wires: "M16 22h8M38 22h8M80 22h10" },
  loop: { boxes: [[2, 16, 14, 12, "start"], [28, 6, 56, 32, "repeat"], [34, 14, 18, 12, "agent"], [60, 14, 18, 12, "agent"], [92, 16, 14, 12, "end"]], wires: "M16 22h12M52 20h8M84 22h8M69 26c0 10-26 10-26 0" },
};

/** The first screen: three flows that already work, or a blank one. */
function Starters() {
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
    if (connections()) hideConnections();
    else if (sheet()) setSheet(null);
    else if (asking()) setAsking(null);
    else if (palette()) setPalette(null);
    else if (typing) (typing as HTMLElement).blur();
    else if (run().on) stopRun();
    else if (menu()) setMenu(false);
    else if (open()) setOpen(false);
    else setSelected(null);
    return;
  }
  if (typing || palette() || sheet() || asking()) return;
  const id = selected();
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (mod && key === "z") { e.preventDefault(); if (e.shiftKey ? !redo() : !undo()) say("Nada que deshacer."); }
  else if (mod && key === "y") { e.preventDefault(); redo(); }
  else if (mod && key === "d" && id) { e.preventDefault(); duplicate(id); }
  else if (mod) return;
  else if (key === "a" && !run().on) { e.preventDefault(); addAfter(id ?? "start"); }
  else if (e.key === "Enter" && id && !(e.target as HTMLElement).closest("button")) { e.preventDefault(); select(id, true); }
  else if ((e.key === "Delete" || e.key === "Backspace") && id && !run().on) { e.preventDefault(); drop(id); }
  else if (e.key.startsWith("Arrow")) { e.preventDefault(); nearest(e.key); }
  else if (key === "f") fit();
  else if (key === "t") { change(tidy); setTimeout(fit, 30); }
  else if (key === "r" && list().length > 1) play();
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
  // the whole path in view when a rehearsal starts and when it ends
  createEffect(() => (testing() ? (run().entries.at(-1)?.id ?? "start") : null), (id) => { if (id) setTimeout(() => follow(id), 0); });
  createEffect(() => open() || testing(), (side, was) => { if (!side && was) setTimeout(restore, 0); });
  const empty = () => list().length < 2;
  const cards = createMemo(() => list().filter((id) => !isLoop(flow().steps[id]!.kind)));
  const loops = createMemo(() => list().filter((id) => isLoop(flow().steps[id]!.kind)));
  animate();
  return (
    <main class="app">
      <div
        class="canvas"
        data-panning={panning() ? "" : undefined}
        data-wiring={wire() ? "" : undefined}
        ref={(el) => el.addEventListener("wheel", wheel, { passive: false })}
        onPointerDown={panStart}
        onDblClick={(e) => { if ((e.target as HTMLElement).closest("[data-card], button")) return; setPalette({ at: centre(world(e.clientX, e.clientY)), screen: { x: e.clientX, y: e.clientY } }); }}
        style={{ "background-position": `${view().x}px ${view().y}px`, "background-size": `${24 * view().z}px ${24 * view().z}px` }}
      >
        <div class="world" data-hidden={empty() && !palette() ? "" : undefined} style={{ transform: `translate(${view().x}px, ${view().y}px) scale(${view().z})` }}>
          <For each={loops()}>{(id) => <Loop id={id} />}</For>
          <Wires />
          <For each={cards()}>{(id) => <Card id={id} />}</For>
        </div>
      </div>
      <TopBar />
      <Show when={empty() && !palette()}><Starters /></Show>
      <Show when={palette()} keyed>{(spot) => <><div class="catch" onPointerDown={() => setPalette(null)} /><PaletteBox spot={spot} /></>}</Show>
      <Show when={!run().on && open() && selected()} keyed>{(id) => <Inspector id={id} onClose={() => setOpen(false)} onRemove={() => drop(id)} />}</Show>
      <Show when={run().asking}><AskRun /></Show>
      <Show when={testing()}><RunPanel onAdd={(id, out) => { stopRun(); setSelected(id); setTimeout(() => addAfter(id, out), 60); }} onChange={askRun} /></Show>
      <Show when={toast()} keyed>{(t) => <div class="toast" data-side={open() || testing() ? "" : undefined} role="status">{t.text}<Show when={t.undo}><button type="button" onClick={() => { undo(); setToast(null); }}>Deshacer</button></Show></div>}</Show>
      <Show when={connections()}><Connections used={usedProviders(flow())} /></Show>
      <Sheet />
      <Hints />
    </main>
  );
}

render(() => <App />, document.getElementById("root")!);

void loadEnv();
