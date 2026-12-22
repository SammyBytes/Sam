// The one store of the prototype: the flow, what is selected, undo, and where each card is drawn right now.

import { createMemo, createSignal } from "solid-js";
import { emptyFlow, upgrade, type Flow, rect, SIDE } from "./model";

const KEY = "sam-proto-flow";
const saved = (): Flow => {
  try {
    const raw = localStorage.getItem(KEY);
    const flow = raw ? (JSON.parse(raw) as Flow) : null;
    return flow?.steps?.start ? upgrade(flow) : emptyFlow();
  } catch {
    return emptyFlow();
  }
};

let current = saved();
const [flowSignal, setFlow] = createSignal<Flow>(current);
export const flow = flowSignal;
/** The newest flow, readable at once (signal writes show up after the batch). */
export const now = () => current;

const past: Flow[] = [];
const future: Flow[] = [];
let lastTag = "";

/** Changes the flow. Changes with the same `tag` in a row (typing, dragging) undo as one. */
export function change(fn: (f: Flow) => Flow, tag = ""): void {
  const next = fn(current);
  if (next === current) return;
  if (!tag || tag !== lastTag) past.push(current);
  if (past.length > 200) past.shift();
  lastTag = tag;
  future.length = 0;
  put(next);
}
export function undo(): boolean {
  const prev = past.pop();
  if (!prev) return false;
  future.push(current);
  lastTag = "";
  put(prev);
  return true;
}
export function redo(): boolean {
  const next = future.pop();
  if (!next) return false;
  past.push(current);
  put(next);
  return true;
}

export const [selected, setSelected] = createSignal<string | null>(null);
export const [open, setOpen] = createSignal(false);
/** A card lit up because one of its fields is under the pointer in the panel. */
export const [hint, setHint] = createSignal<string | null>(null);

// --- motion: cards are drawn at a place that springs toward where the flow says they are -----------------------------
type Spot = { x: number; y: number };
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const drawn = new Map<string, Spot>();
const speed = new Map<string, Spot>();
const [frame, setFrame] = createSignal(0);
let running = false;
let ticks = 0;
/** The card being dragged follows the pointer with no spring. */
export const drag = { id: "" };

function tick(): void {
  let moving = false;
  for (const step of Object.values(current.steps)) {
    const at = drawn.get(step.id) ?? { x: step.x, y: step.y };
    const v = speed.get(step.id) ?? { x: 0, y: 0 };
    if (step.id === drag.id || reduced()) { drawn.set(step.id, { x: step.x, y: step.y }); speed.set(step.id, { x: 0, y: 0 }); continue; }
    v.x = (v.x + (step.x - at.x) * 0.16) * 0.66;
    v.y = (v.y + (step.y - at.y) * 0.16) * 0.66;
    const next = { x: at.x + v.x, y: at.y + v.y };
    if (Math.abs(step.x - next.x) + Math.abs(step.y - next.y) + Math.abs(v.x) + Math.abs(v.y) > 0.4) moving = true;
    else Object.assign(next, { x: step.x, y: step.y });
    drawn.set(step.id, next);
    speed.set(step.id, v);
  }
  setFrame(++ticks);
  running = moving;
  if (moving) requestAnimationFrame(tick);
}
export function animate(): void {
  if (running) return;
  running = true;
  requestAnimationFrame(tick);
}
function put(flow: Flow): void {
  current = flow;
  setFlow(flow);
  localStorage.setItem(KEY, JSON.stringify(flow));
  animate();
}

/** Where a card is drawn in this frame. */
export function place(id: string): Spot {
  frame();
  return drawn.get(id) ?? current.steps[id] ?? { x: 0, y: 0 };
}

// --- camera ----------------------------------------------------------------------------------------------------------
export type Camera = { x: number; y: number; z: number };
let camera: Camera = { x: 140, y: 260, z: 1 };
const [cam, setCam] = createSignal<Camera>(camera);
export const view = cam;
export const cameraNow = () => camera;
let gliding = 0;
export function look(next: Camera): void {
  gliding++;
  camera = next;
  setCam(next);
}
export function glide(to: Camera): void {
  const id = ++gliding;
  if (reduced()) return look(to);
  const from = camera;
  const start = performance.now();
  const step = (t: number) => {
    if (id !== gliding) return;
    const k = Math.min(1, (t - start) / 420);
    const e = 1 - Math.pow(1 - k, 4);
    camera = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, z: from.z + (to.z - from.z) * e };
    setCam(camera);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
/** The room left of the side slot, when it is open. */
const room = (side: boolean) => ({ w: window.innerWidth - (side ? SIDE : 0), h: window.innerHeight });
const bounds = (ids: string[]) => {
  const all = ids.map((id) => rect(current, id));
  return { left: Math.min(...all.map((r) => r.x)), right: Math.max(...all.map((r) => r.x + r.w)) + 110, top: Math.min(...all.map((r) => r.y)) - 16, bottom: Math.max(...all.map((r) => r.y + r.h)) + 16 };
};

/** The size work happens at: never shrunk below what can be read, only "Ver todo" goes further out. */
const working = () => Math.max(0.9, Math.min(1, camera.z));
export function frameAll(side = open(), focus?: string, zoomOut = false): void {
  const { w, h } = room(side);
  const b = reach(Object.keys(current.steps));
  const z = zoomOut ? Math.max(0.45, Math.min(1, (w - 64) / (b.right - b.left), (h - 150) / (b.bottom - b.top))) : 1;
  let x = (w - (b.right - b.left) * z) / 2 - b.left * z;
  if (!zoomOut && (b.right - b.left) * z > w - 32) {
    if (focus && current.steps[focus]) return settle(focus, side, 0.9);
    x = Math.max(w - 32 - b.right * z, 32 - b.left * z);
    const small = Math.max(0.9, Math.min(1, (w - 32) / (b.right - b.left)));
    return glide({ z: small, x: (w - (b.right - b.left) * small) / 2 - b.left * small, y: (h - (b.bottom - b.top) * small) / 2 - b.top * small + 16 });
  }
  glide({ z, x, y: (h - (b.bottom - b.top) * z) / 2 - b.top * z + 16 });
}
export const fit = () => frameAll(open() || document.querySelector(".bench--side") !== null, undefined, true);
/** Pans, at a readable size, so a step and its neighbours sit in the free room. */
function settle(id: string, side: boolean, z = working()): void {
  const { w, h } = room(side);
  const near = [id, ...current.links.flatMap((l) => (l.from === id ? [l.to] : l.to === id ? [l.from] : []))];
  const all = reach(Object.keys(current.steps));
  const fits = (b: ReturnType<typeof reach>) => (b.right - b.left) * z <= w - 32;
  const group = fits(all) ? all : fits(reach(near)) ? reach(near) : reach([id]);
  let x = (w - (group.right - group.left) * z) / 2 - group.left * z;
  // no empty room on one side while the flow goes on past the other
  if (!fits(all)) x = Math.min(32 - all.left * z, Math.max(w - 32 - all.right * z, x));
  const r = rect(current, id);
  x = Math.max(16 - r.x * z, Math.min(x, w - 16 - (r.x + r.w + tail(id)) * z));
  let y = (h - (all.bottom - all.top) * z) / 2 - all.top * z + 16;
  if ((all.bottom - all.top) * z > h - 120) y = h / 2 - (r.y + r.h / 2) * z;
  glide({ z, x, y });
}
/**
 * Makes room for the side slot: the whole flow if it can stay readable beside it, otherwise the card with the ones
 * before and after. The view from before is kept to go back to when the slot closes.
 */
let before: Camera | null = null;
/** What hangs to the right of a card: the two ways out of a decision are wider than a plain "+". */
const tail = (id: string): number => (current.steps[id]!.kind === "if" ? 170 : 60);
const reach = (ids: string[]) => {
  const b = bounds(ids);
  return { ...b, right: Math.max(b.right, ...ids.map((id) => rect(current, id).x + rect(current, id).w + tail(id))) };
};
export function makeSpace(id: string): void {
  if (!current.steps[id]) return;
  before ??= { ...camera };
  settle(id, true);
}
export function restore(): void {
  if (before) glide(before);
  before = null;
}
/** Keeps the running step in sight. */
export function follow(id: string): void {
  if (!current.steps[id]) return;
  const b = reach(Object.keys(current.steps));
  settle(id, true, Math.max(0.75, Math.min(1, (window.innerWidth - SIDE - 32) / (b.right - b.left))));
}
/** Moves the camera only when the card is not already in sight. */
export function focusOn(id: string, side = open()): void {
  if (!current.steps[id]) return;
  const { w, h } = room(side);
  const r = rect(current, id);
  const x = r.x * camera.z + camera.x, y = r.y * camera.z + camera.y;
  if (x >= 16 && y >= 56 && x + r.w * camera.z <= w - 16 && y + r.h * camera.z <= h - 16) return;
  frameAll(side, id);
}

export const list = createMemo(() => Object.keys(flow().steps));
