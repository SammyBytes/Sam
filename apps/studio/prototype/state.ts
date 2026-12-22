// The one store of the prototype: the flow, what is selected, undo, and where each card is drawn right now.

import { createMemo, createSignal } from "solid-js";
import { emptyFlow, type Flow, H, rect, SIDE } from "./model";

const KEY = "sam-proto-flow";
const saved = (): Flow => {
  try {
    const raw = localStorage.getItem(KEY);
    const flow = raw ? (JSON.parse(raw) as Flow) : null;
    return flow?.steps?.start ? flow : emptyFlow();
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

/** Shows the whole flow in the room there is; past the smallest readable zoom it centres on `focus`. */
export function frameAll(side = open(), focus?: string): void {
  const { w, h } = room(side);
  const b = bounds(Object.keys(current.steps));
  const z = Math.max(side ? 0.6 : 0.68, Math.min(1.15, (w - 96) / (b.right - b.left), (h - 150) / (b.bottom - b.top)));
  let x = (w - (b.right - b.left) * z) / 2 - b.left * z;
  if ((b.right - b.left) * z > w - 96 && focus && current.steps[focus]) {
    const r = rect(current, focus);
    x = Math.min(48 - b.left * z, Math.max(w - 48 - b.right * z, w / 2 - (r.x + r.w / 2) * z));
  }
  let y = (h - (b.bottom - b.top) * z) / 2 - b.top * z + 16;
  if ((b.bottom - b.top) * z > h - 120 && focus && current.steps[focus]) y = h / 2 - (current.steps[focus]!.y + H / 2) * z;
  glide({ z, x, y });
}
export const fit = () => frameAll();
/** Slides the canvas, never zooming it, so the card and the one before it are clear of the side slot. */
export function makeSpace(id: string): void {
  if (!current.steps[id]) return;
  const before = current.links.find((l) => l.to === id)?.from;
  const r = rect(current, id);
  const from = before ? rect(current, before) : r;
  const { w, h } = room(true);
  const z = camera.z;
  let { x, y } = camera;
  if (r.x * z + x + (r.w + 90) * z > w - 16) x = w - 16 - (r.x + r.w + 90) * z;
  if (from.x * z + x < 16) x = Math.min(16 - from.x * z, w - 24 - (r.x + r.w) * z);
  if (r.y * z + y < 72) y = 72 - r.y * z;
  if ((r.y + r.h) * z + y > h - 24) y = h - 24 - (r.y + r.h) * z;
  if (x !== camera.x || y !== camera.y) glide({ x, y, z });
}
/** Keeps the running step in the middle of the free room, at a size that can be read. */
export function follow(id: string): void {
  if (!current.steps[id]) return;
  const { w, h } = room(true);
  const b = bounds(Object.keys(current.steps));
  const z = Math.max(0.86, Math.min(1, (w - 64) / (b.right - b.left)));
  const r = rect(current, id);
  const fits = (b.right - b.left) * z <= w - 48;
  const x = fits ? (w - (b.right - b.left) * z) / 2 - b.left * z : Math.min(32 - b.left * z, Math.max(w - 32 - b.right * z, w * 0.62 - (r.x + r.w / 2) * z));
  glide({ z, x, y: (h - (b.bottom - b.top) * z) / 2 - b.top * z });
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
