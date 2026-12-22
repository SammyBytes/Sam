// What the person can do on the canvas, shared by the cards, the keyboard and the panels.

import { createSignal } from "solid-js";
import { canConnect, connect, freeName, H, insert, isLoop, next, outputs, patch, placeAfter, prefill, remove, rect, starter, uid, add, bodyOf, W, GAP_X } from "./model";
import { rename, type Step } from "./model";
import { copyField } from "./schema";
import { isDefaultName, providerOf, type ProviderId } from "./providers";
import { animate, cameraNow, change, drag, fit, focusOn, look, makeSpace, now, open, setOpen, setSelected } from "./state";
import { run } from "./run";

export type From = { id: string; out: string };
/** The palette open at a point: what a new card would hang from, and where it would sit. */
export type Palette = { from?: From; at: { x: number; y: number }; screen: { x: number; y: number } };
export type Wire = { from: From; x: number; y: number; over: string | null };

export const [palette, setPalette] = createSignal<Palette | null>(null);
export const [wire, setWire] = createSignal<Wire | null>(null);
export const [toast, setToast] = createSignal<{ text: string; undo: boolean; key: number } | null>(null);
export const [panning, setPanning] = createSignal(false);
/** A decision with two sides being removed: which one stays is asked first. */
export const [asking, setAsking] = createSignal<string | null>(null);
let toasts = 0;
export function say(text: string, withUndo = false): void {
  const key = ++toasts;
  setToast({ text, undo: withUndo, key });
  setTimeout(() => { if (toasts === key) setToast(null); }, 3600);
}

export const world = (x: number, y: number) => { const c = cameraNow(); return { x: (x - c.x) / c.z, y: (y - c.y) / c.z }; };
const snap = (v: number) => Math.round(v / 8) * 8;

export function select(id: string | null, edit = false): void {
  if (run().on) return void setSelected(id);
  const bench = id !== null && (edit || open());
  setSelected(id);
  setOpen(bench);
  if (id && bench) makeSpace(id);
  else if (id) focusOn(id);
}

/** Opens the palette to add after an output (by default the first free or main one). */
export function addAfter(id: string, out?: string, screen?: { x: number; y: number }): void {
  const step = now().steps[id];
  if (!step) return;
  const all = outputs(step.kind).filter((o) => o.id !== "body" || out === "body");
  if (!all.length) return say("El resultado es el final del flujo.");
  const chosen = out ?? (all.find((o) => !next(now(), id, o.id)) ?? all.at(-1))!.id;
  const at = placeAfter(now(), id, chosen);
  const c = cameraNow();
  setPalette({ from: { id, out: chosen }, at, screen: screen ?? { x: at.x * c.z + c.x, y: at.y * c.z + c.y } });
}

export function insertOn(from: string, out: string, to: string, screen: { x: number; y: number }): void {
  const a = rect(now(), from), b = now().steps[to]!;
  setPalette({ from: { id: from, out }, at: { x: Math.max(a.x + a.w + GAP_X, b.x), y: b.y }, screen });
}

/** A kind of agent being dragged from the menu onto a step, to change who does it. */
export const [dragged, setDragged] = createSignal<ProviderId | null>(null);
export const [carried, setCarried] = createSignal({ x: 0, y: 0 });
export function convert(id: string, to: ProviderId): void {
  const s = now().steps[id];
  if (!s || s.kind !== "agent" || s.provider === to) return;
  const p = providerOf(to);
  const name = isDefaultName(s.name) ? freeName(now(), `Agente ${p.title}`) : s.name;
  change((f) => patch(rename(f, id, name), id, { provider: to, model: p.models[0]!.id, ...(to === "claude" ? {} : { writes: "" }) }));
  setDragged(null);
  setPalette(null);
  say(`Ahora lo hace ${p.title}.${s.writes && to !== "claude" ? " Ya no cambia archivos." : ""}`, true);
}

/** Picks a kind of agent up with the pointer; dropped on a step, that step changes hands. */
export function dragAgent(e: PointerEvent, to: ProviderId): void {
  if (e.button !== 0) return;
  const from = { x: e.clientX, y: e.clientY };
  const move = (ev: PointerEvent) => { if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) > 6) { setDragged(to); setCarried({ x: ev.clientX, y: ev.clientY }); document.body.style.cursor = "grabbing"; } };
  const up = (ev: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    document.body.style.cursor = "";
    if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) <= 6) return;
    const card = document.elementsFromPoint(ev.clientX, ev.clientY).map((el) => el.closest<HTMLElement>(".card[data-agent]")).find(Boolean);
    if (card) convert(card.dataset.card!, to);
    else setDragged(null);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

export function choose(key: string, spot: Palette, extra: Partial<Step> = {}): void {
  let made = "";
  change((f) => { const result = insert(f, key, spot.at, spot.from, extra); made = result.id; return result.flow; });
  setPalette(null);
  setSelected(made);
  setOpen(true);
  // a new step past the edge comes into view first, then room is made under it
  focusOn(made);
  setTimeout(() => makeSpace(made), 440);
}

export function duplicate(id: string): void {
  const s = now().steps[id];
  if (!s || s.kind === "start" || isLoop(s.kind)) return;
  const name = freeName(now(), `${s.name} copia`);
  const copy = { ...s, id: uid(), name, x: s.x + 32, y: s.y + H + 32, fields: s.fields.map(copyField) };
  change((f) => add(f, copy));
  setSelected(copy.id);
  say("Duplicado. Arrastra desde un punto para conectarlo.", true);
}

export function drop(id: string, keep?: "yes" | "no" | "none"): void {
  if (id === "start") return say("La entrada no se puede quitar.");
  const step = now().steps[id]!;
  if (step.kind === "if" && !keep && next(now(), id, "yes") && next(now(), id, "no")) return void setAsking(id);
  const inside = isLoop(step.kind) ? bodyOf(now(), id).length : 0;
  change((f) => remove(f, id, keep ?? (step.kind === "if" ? (next(f, id, "yes") ? "yes" : "no") : undefined)));
  setAsking(null);
  setSelected(null);
  setOpen(false);
  say(inside ? `Quitado: ${step.name} y lo que repetía` : `Quitado: ${step.name}`, true);
}

export function begin(key: string): void {
  change(() => starter(key));
  setSelected(null);
  setOpen(false);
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

export function panStart(event: PointerEvent): void {
  if (event.button !== 0 && event.button !== 1) return;
  const from = cameraNow();
  track(event, (_, dx, dy) => { setPanning(true); look({ ...from, x: from.x + dx, y: from.y + dy }); }, (_, moved) => {
    setPanning(false);
    if (!moved) { setSelected(null); setOpen(false); setPalette(null); }
  });
}

export function cardStart(event: PointerEvent, id: string): void {
  if (event.button !== 0) return;
  event.stopPropagation();
  // a loop carries what it repeats along
  const moving = [id, ...(isLoop(now().steps[id]!.kind) ? bodyOf(now(), id) : [])].map((key) => ({ ...now().steps[key]! }));
  const tag = `move-${uid()}`;
  track(event, (_, dx, dy) => {
    drag.id = moving.length === 1 ? id : "";
    const z = cameraNow().z;
    change((f) => moving.reduce((out, s) => patch(out, s.id, { x: snap(s.x + dx / z), y: snap(s.y + dy / z) }), f), tag);
  }, (_, moved) => { drag.id = ""; animate(); if (!moved) select(id, true); else setSelected(id); });
}

const cardAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest("[data-card]") as HTMLElement | null)?.dataset.card ?? null;

export function wireStart(event: PointerEvent, from: From): void {
  event.stopPropagation();
  event.preventDefault();
  track(event, (e) => {
    const over = cardAt(e.clientX, e.clientY);
    setWire({ from, ...world(e.clientX, e.clientY), over: over && canConnect(now(), from.id, over) ? over : null });
  }, (e, moved) => {
    setWire(null);
    if (!moved) return addAfter(from.id, from.out);
    const over = cardAt(e.clientX, e.clientY);
    if (over && over !== from.id) {
      if (canConnect(now(), from.id, over)) change((f) => prefill(connect(f, from.id, from.out, over), over));
      else say("Eso haría un círculo. Para repetir usa «Repetir», que siempre tiene un máximo.");
    } else {
      const at = world(e.clientX, e.clientY);
      setPalette({ from, at: { x: at.x, y: at.y - H / 2 }, screen: { x: e.clientX, y: e.clientY } });
    }
  });
}

export const centre = (at: { x: number; y: number }) => ({ x: at.x - W / 2, y: at.y - H / 2 });
