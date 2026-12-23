import { createSignal } from "solid-js";
import { current } from "./store";

// --- motion: cards are drawn at a place that springs toward where the flow says they are -----------------------------
type Spot = { x: number; y: number };

export const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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

/** Where a card is drawn in this frame. */
export function place(id: string): Spot {
  frame();
  return drawn.get(id) ?? current.steps[id] ?? { x: 0, y: 0 };
}
