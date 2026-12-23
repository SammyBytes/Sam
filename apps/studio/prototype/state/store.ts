import { createMemo, createSignal } from "solid-js";
import { problems } from "../core/rules";
import { upgrade } from "../core/compose";
import { emptyFlow } from "../core/presets";
import { type Flow } from "../core/types";
import { animate } from "./motion";

// opened from a project of the menu prototype: each project keeps its own flow
const project = new URLSearchParams(location.search).get("project");
const KEY = project ? `sam-proto-flow:${project}` : "sam-proto-flow";

const fresh = (): Flow => (project ? { ...emptyFlow(), name: project.split(/[\\/]/).pop()! } : emptyFlow());

const saved = (): Flow => {
  try {
    const raw = localStorage.getItem(KEY);
    const flow = raw ? (JSON.parse(raw) as Flow) : null;
    return flow?.steps?.start ? upgrade(flow) : fresh();
  } catch {
    return fresh();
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

let saving: ReturnType<typeof setTimeout> | undefined;
const write = () => { clearTimeout(saving); saving = undefined; localStorage.setItem(KEY, JSON.stringify(current)); };
/** Saved once the changes pause: a drag changes the flow on every movement of the pointer. */
function persist(): void {
  clearTimeout(saving);
  saving = setTimeout(write, 250);
}
window.addEventListener("pagehide", () => { if (saving !== undefined) write(); });

function put(flow: Flow): void {
  current = flow;
  setFlow(flow);
  persist();
  animate();
}

export const list = createMemo(() => Object.keys(flow().steps));

/** What is still missing in the flow; shared by the top bar and the cards. */
export const issues = createMemo(() => problems(flow()));
