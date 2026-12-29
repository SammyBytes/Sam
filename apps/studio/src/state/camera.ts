import { createSignal } from "solid-js";
import { SIDE, rect } from "../core/geometry";
import { reduced } from "./motion";
import { current, open } from "./store";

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

/** Closer or further, around the middle of the window. */
export function zoomBy(factor: number): void {
  const c = camera;
  const z = Math.min(1.6, Math.max(0.35, c.z * factor));
  const x = window.innerWidth / 2, y = window.innerHeight / 2;
  glide({ z, x: x - ((x - c.x) / c.z) * z, y: y - ((y - c.y) / c.z) * z });
}

/** The room left of the side slot, when it is open. On a phone the slot comes from the bottom instead (narrow.css). */
const room = (side: boolean) =>
  window.innerWidth <= 640
    ? { w: window.innerWidth, h: window.innerHeight * (side ? 0.32 : 1) }
    : { w: window.innerWidth - (side ? SIDE : 0), h: window.innerHeight };

const bounds = (ids: string[]) => {
  const all = ids.map((id) => rect(current, id));
  return { left: Math.min(...all.map((r) => r.x)), right: Math.max(...all.map((r) => r.x + r.w)) + 110, top: Math.min(...all.map((r) => r.y)) - 16, bottom: Math.max(...all.map((r) => r.y + r.h)) + 16 };
};

/** The size work happens at: never shrunk below what can be read, only tr("see-all") goes further out. */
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
    return glide({ z: small, x: (w - (b.right - b.left) * small) / 2 - b.left * small, y: (h - (b.bottom - b.top) * small) / 2 - b.top * small - 16 });
  }
  glide({ z, x, y: (h - (b.bottom - b.top) * z) / 2 - b.top * z - 16 });
}

export const fit = () => frameAll(open() || document.querySelector(".bench--side") !== null, undefined, true);

/** A flow just opened. All of it, except on a phone, where that cannot be read: there it starts at its first step. */
export function arrive(): void {
  if (window.innerWidth > 640) return fit();
  const z = 0.8;
  const b = reach(Object.keys(current.steps));
  glide({ z, x: 16 - b.left * z, y: (window.innerHeight - (b.bottom - b.top) * z) / 2 - b.top * z - 16 });
}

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
  let y = (h - (all.bottom - all.top) * z) / 2 - all.top * z - 16;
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
  if (x >= 16 && y >= 16 && x + r.w * camera.z <= w - 16 && y + r.h * camera.z <= h - 72) return;
  frameAll(side, id);
}
