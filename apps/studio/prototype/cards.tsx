// What is drawn on the canvas: step cards, loop boxes and the lines between them.

import { createMemo, For, Show } from "solid-js";
import { after, bodyOf, conditionText, H, isLoop, KIND, memoryOf, outputs, outY, pretty, problems, rect, says, W } from "./model";
import { providerOf } from "./providers";
import { Mark } from "./agent-parts";
import { flow, hint, list, now, place, selected, setSelected } from "./state";
import { run } from "./run";
import { addAfter, cardStart, drop, duplicate, insertOn, wire, wireStart } from "./actions";

export function Icon(props: { d: string }) {
  return <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={props.d} /></svg>;
}

const boxOf = (id: string) => (flow().steps[id] ? rect(flow(), id, place) : { x: 0, y: 0, w: 0, h: 0 });
/** Where a wire leaves a step: a loop is left by the edge of its box. */
export function exit(id: string, out: string): { x: number; y: number } {
  const a = place(id);
  const kind = flow().steps[id]?.kind ?? "agent";
  if (isLoop(kind)) { const b = boxOf(id); return { x: b.x + b.w, y: a.y + H / 2 }; }
  return { x: a.x + W, y: a.y + outY(kind, out) };
}
const entry = (id: string) => { const a = place(id); const b = flow().steps[id] && isLoop(flow().steps[id]!.kind) ? boxOf(id) : a; return { x: b.x, y: a.y + H / 2 }; };

export const curve = (x1: number, y1: number, x2: number, y2: number) => {
  const bend = Math.max(36, Math.abs(x2 - x1) / 2);
  return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
};

const feeding = createMemo(() => {
  const id = selected();
  return new Set(id && flow().steps[id] ? Object.keys(flow().steps).filter((other) => other !== id && after(flow(), other).has(id)) : []);
});
const missing = createMemo(() => new Map(problems(flow()).map((p) => [p.id, p.short])));
/** After a rehearsal, what it never reached fades. */
const skipped = (id: string) => run().done && id !== "start" && !run().entries.some((e) => e.id === id);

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
          return (
            <g class="wire" data-skipped={run().done && !run().wires.includes(`${from}:${out}`) ? "" : undefined} data-live={run().live === `${from}:${out}` ? "" : undefined} data-past={run().wires.includes(`${from}:${out}`) ? "" : undefined} data-feeds={feeding().has(from) && (selected() === to || feeding().has(to)) ? "" : undefined}>
              <path class="wire__hit" d={d()} />
              <path class="wire__line" d={d()} />
              <path class="wire__flow" d={d()} pathLength="100" />
              <foreignObject x={mid().x - 14} y={mid().y - 14} width="28" height="28" class="wire__tools">
                <button type="button" class="wire__add" aria-label="Añadir un paso aquí" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => insertOn(from, out, to, { x: e.clientX, y: e.clientY })}>+</button>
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

const TOKEN = /(\{[^{}]+\.[^{}]+\})/;
function summary(id: string): string {
  const s = flow().steps[id]!;
  if (s.kind === "agent") return s.prompt.replace(/\s+/g, " ").trim() || "¿Qué tiene que hacer?";
  if (s.kind === "check") return s.command || "¿Qué comando?";
  if (s.kind === "if") return conditionText(s);
  if (s.kind === "end") return s.result ? `Entrega {${s.result}}` : "Entrega lo último que se respondió";
  return `Ejemplo: «${run().input}»`;
}
/** Text with its data as pills. */
function Words(props: { text: string }) {
  return <For each={props.text.split(TOKEN).filter(Boolean)}>{(part) => (TOKEN.test(part) ? <span class="token">{pretty(part.slice(1, -1))}</span> : part)}</For>;
}
/** What a loop does, as a sentence. */
function rule(id: string): string {
  const s = flow().steps[id];
  if (!s) return "";
  if (s.kind === "repeat") return s.cond.ref ? `hasta que ${says(s.cond.ref)} · máx. ${s.rounds}` : `máximo ${s.rounds} veces`;
  return s.list ? `una vez por cada ${s.item}` : "elige de qué lista";
}
const answered = (id: string) => {
  const mine = run().entries.filter((e) => e.id === id).at(-1);
  if (!mine) return undefined;
  if (mine.state === "running") return { state: mine.state, note: mine.note, badge: mine.kind === "if" ? "Decidiendo…" : "Trabajando…", good: true };
  const approved = mine.answer.find((a) => a.label === "aprobado");
  const no = mine.answer.find((a) => a.value === "no" || a.value === "falló");
  const list = mine.answer.find((a) => a.value.startsWith("• "));
  const count = list ? ` · ${list.value.split("\n").length} ${list.label}` : "";
  const badge = mine.kind === "if" ? `Fue por «${mine.answer[0]?.value}»` : approved ? (approved.value === "sí" ? "Aprobado" : `No aprobado${count}`) : no ? `${no.label}: ${no.value}${count}` : mine.turn ? `Listo · ${mine.turn.toLowerCase()}` : "Listo";
  return { state: mine.state, note: mine.note, badge, good: !no };
};
function Outputs(props: { id: string }) {
  const step = () => flow().steps[props.id]!;
  const shown = () => outputs(step().kind).filter((o) => o.id !== "body");
  const origin = () => (isLoop(step().kind) ? boxOf(props.id) : { ...place(props.id), w: W });
  const free = (out: string) => !flow().links.some((l) => l.from === props.id && l.out === out) && !(props.id === "start" && list().length < 2);
  const inside = () => Object.values(flow().steps).some((s) => isLoop(s.kind) && bodyOf(flow(), s.id).includes(props.id));
  return (
    <For each={shown()}>
      {(o) => (
        <div class="out" style={{ top: `${exit(props.id, o.id).y - origin().y}px` }} data-free={free(o.id) ? "" : undefined} data-branch={step().kind === "if" ? o.id : undefined}>
          <button type="button" class="port port--out" aria-label={`Añadir o conectar después de ${step().name} ${o.label}`} onPointerDown={(e) => wireStart(e, { id: props.id, out: o.id })} onClick={(e) => e.stopPropagation()} />
          <Show when={o.label && !free(o.id)}><span class="out__label">{o.label}</span></Show>
          <span class="out__stub"><button type="button" tabindex="-1" class="out__add" data-named={step().kind === "if" ? "" : undefined} data-inside={inside() && !o.label ? "" : undefined} title={inside() ? "Añadir otro paso dentro" : undefined} aria-label={`Añadir después de ${step().name} ${o.label}`} onPointerDown={(e) => wireStart(e, { id: props.id, out: o.id })}>{step().kind === "if" ? <><b>{o.id === "yes" ? "Sí" : "No"} · termina aquí</b><small>+ añadir un paso</small></> : "+"}</button></span>
        </div>
      )}
    </For>
  );
}

function Tools(props: { id: string; copy?: boolean }) {
  return (
    <div class="card__tools" onPointerDown={(e) => e.stopPropagation()}>
      <Show when={props.copy}><button type="button" title="Duplicar (Ctrl D)" aria-label="Duplicar" onClick={() => duplicate(props.id)}><Icon d="M9 9h10v11H9zM15 9V4H5v11h4" /></button></Show>
      <button type="button" title="Quitar (Supr)" aria-label="Quitar" onClick={() => drop(props.id)}><Icon d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" /></button>
    </div>
  );
}

export function Card(props: { id: string }) {
  const step = createMemo(() => flow().steps[props.id]!);
  const pills = () => (step().kind === "check" ? [{ name: "ok" }] : step().fields);
  const todo = () => (!run().on ? missing().get(props.id) : undefined);
  /** How many answer names fit on the card. */
  const shown = () => (memoryOf(flow(), props.id) === "reads" ? 0 : (pills()[0]?.name.length ?? 0) + (pills()[1]?.name.length ?? 0) > 15 ? 1 : 2);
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
        onFocus={() => setSelected(props.id)}
      >
        <div class="card__in">
          <header class="card__head">
            <Show when={step().kind === "agent"} fallback={<span class="card__icon"><Icon d={step().icon || KIND[step().kind].icon} /></span>}><Mark id={step().provider} /></Show>
            <span class="card__names"><span class="card__name">{step().name}</span><Show when={step().kind === "agent"}><span class="card__who">{step().name.includes(providerOf(step().provider).title) ? "" : `${providerOf(step().provider).title} · `}{providerOf(step().provider).models.find((m) => m.id === step().model)?.short ?? step().model}</span></Show></span>
          </header>
          <p class="card__summary" data-missing={todo() ? "" : undefined}><Show when={todo()} fallback={<Words text={summary(props.id)} />}>⚠ {todo()}</Show></p>
          <div class="card__pills">
            <Show when={answered(props.id)} fallback={<><Show when={pills().length > 0}><span class="answers">{step().kind === "start" ? "trae" : "responde"}</span></Show><For each={pills().slice(0, shown())}>{(f) => <span class="pill">{f.name}</span>}</For><Show when={pills().length > shown()}><span class="pill">+{pills().length - shown()}</span></Show><Show when={memoryOf(flow(), props.id) === "reads"}><span class="pill pill--memory">lee las notas</span></Show><Show when={step().writes}><span class="pill pill--writes" title={`Puede cambiar archivos: ${step().writes}`}>✎ cambia archivos</span></Show></>}>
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
        onFocus={() => setSelected(props.id)}
      >
        <header class="loop__head">
          <span class="card__icon"><Icon d={KIND[step().kind].icon} /></span>
          <b>{step().name}</b>
          <span class="loop__break" />
          <span class="loop__rule" data-missing={todo() ? "" : undefined}>{todo() ? `⚠ ${todo()}` : answered(props.id)?.note ? `${step().kind === "repeat" ? "vuelta" : "elemento"} ${answered(props.id)!.note}` : rule(props.id)}</span>
        </header>
        <Show when={!empty()}>
          <svg class="loop__back" width={box().w} height="24">
            <path d={`M ${box().w - 70} 0 C ${box().w - 70} 14, ${box().w - 82} 14, ${box().w - 96} 14 L 52 14 C 40 14, 36 10, 36 2`} />
            <path d="M 31 7 L 36 0 L 41 7" />
          </svg>
          <span class="loop__again">{step().kind === "each" ? `siguiente ${step().item}` : bodyOf(flow(), step().id).some((id) => memoryOf(flow(), id) === "reads") ? "vuelve, con las notas del revisor" : "vuelve a empezar"}</span>
        </Show>
        <Show when={empty()}>
          <button type="button" class="loop__slot" style={{ width: `${W}px`, height: `${H}px`, left: `${place(props.id).x - box().x}px`, top: `${place(props.id).y - box().y}px` }} onPointerDown={(e) => e.stopPropagation()} onClick={() => addAfter(now().steps[props.id]!.id, "body")}>+ Añadir lo que se repite</button>
        </Show>
        <span class="port port--in port--box" style={{ top: `${place(props.id).y + H / 2 - box().y - 5}px` }} />
        <Outputs id={props.id} />
        <Tools id={props.id} />
      </div>
    </Show>
  );
}
