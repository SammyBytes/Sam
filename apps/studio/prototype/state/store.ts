import { createMemo, createSignal } from "solid-js";
import { upgrade } from "../core/compose";
import { emptyFlow } from "../core/presets";
import { type Flow } from "../core/types";
import { animate } from "./motion";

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

export let current = saved();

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

function put(flow: Flow): void {
  current = flow;
  setFlow(flow);
  localStorage.setItem(KEY, JSON.stringify(flow));
  animate();
}

export const list = createMemo(() => Object.keys(flow().steps));
