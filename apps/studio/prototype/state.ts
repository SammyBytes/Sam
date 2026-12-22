// The one store of the prototype: the flow, what is selected, undo, and where each card is drawn right now.

import { createMemo, createSignal } from "solid-js";
import { emptyFlow, type Flow, H, W } from "./model";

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
/** Room the details panel takes on the right. */
export const PANEL = 360;
const room = () => ({ w: window.innerWidth - (open() ? PANEL : 0), h: window.innerHeight });
export function fit(): void {
  const all = Object.values(current.steps);
  const left = Math.min(...all.map((s) => s.x)), right = Math.max(...all.map((s) => s.x)) + W;
  const top = Math.min(...all.map((s) => s.y)), bottom = Math.max(...all.map((s) => s.y)) + H;
  const { w, h } = room();
  const z = Math.max(0.45, Math.min(1, (w - 160) / (right - left + 220), (h - 240) / (bottom - top)));
  glide({ z, x: (w - (right - left + 140) * z) / 2 - left * z, y: (h - (bottom - top) * z) / 2 - top * z });
}
/** Frames the work on a card together with everything that leads to it, zooming out before cutting anything off. */
export function focusOn(id: string, panel = open()): void {
  if (!current.steps[id]) return;
  const near = [id, ...current.links.flatMap((l) => (l.from === id ? [l.to] : l.to === id ? [l.from] : []))];
  const w = window.innerWidth - (panel ? PANEL : 0), h = window.innerHeight;
  const seen = (other: string) => {
    const at = current.steps[other]!;
    const x = at.x * camera.z + camera.x, y = at.y * camera.z + camera.y;
    return x >= 8 && y >= 60 && x + W * camera.z <= w - 8 && y + H * camera.z <= h - 40;
  };
  // the canvas stays put while the work is already in sight
  if (near.every(seen)) return;
  const all = Object.keys(current.steps);
  frameSteps(zoomFor(all, w, h) >= 0.9 ? all : near, panel);
}
const zoomFor = (ids: string[], w: number, h: number) => {
  const some = ids.map((id) => current.steps[id]!);
  const width = Math.max(...some.map((s) => s.x)) - Math.min(...some.map((s) => s.x)) + W + 100;
  const height = Math.max(...some.map((s) => s.y)) - Math.min(...some.map((s) => s.y)) + H + 60;
  return Math.min(1, (w - 80) / width, (h - 200) / height);
};
export function frameSteps(ids: string[], panel = open(), floor = 0.9): void {
  const some = ids.map((id) => current.steps[id]!).filter(Boolean);
  if (!some.length) return;
  const w = window.innerWidth - (panel ? PANEL : 0), h = window.innerHeight;
  const left = Math.min(...some.map((s) => s.x)), right = Math.max(...some.map((s) => s.x)) + W + 190;
  const top = Math.min(...some.map((s) => s.y)) - 30, bottom = Math.max(...some.map((s) => s.y)) + H + 30;
  const z = Math.max(floor, Math.min(1, (w - 80) / (right - left), (h - 200) / (bottom - top)));
  // if even so it does not fit, the newest end wins
  const x = (right - left) * z <= w - 80 ? (w - (right - left) * z) / 2 - left * z : w - 40 - right * z;
  glide({ z, x, y: (h - (bottom - top) * z) / 2 - top * z });
}
/** Brings a card into view if it is not, keeping the zoom. `panel` says the details panel is about to be open. */
export function reveal(id: string, panel = open()): void {
  const s = current.steps[id];
  if (!s) return;
  const z = camera.z;
  const w = window.innerWidth - (panel ? PANEL : 0), h = window.innerHeight;
  const sx = s.x * z + camera.x, sy = s.y * z + camera.y;
  let { x, y } = camera;
  if (sx < 80) x += 80 - sx;
  else if (sx + W * z > w - 160) x -= sx + W * z - (w - 160);
  if (sy < 100) y += 100 - sy;
  else if (sy + H * z > h - 120) y -= sy + H * z - (h - 120);
  if (x !== camera.x || y !== camera.y) glide({ x, y, z });
}

export const list = createMemo(() => Object.keys(flow().steps));
