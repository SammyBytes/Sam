import { createMemo, createSignal } from "solid-js";
import { advice } from "../core/advice";
import { problems } from "../core/rules";
import { example, upgrade } from "../core/compose";
import { emptyFlow } from "../core/presets";
import { toSb } from "../core/sb";
import { lookForGit, usesGit } from "./runner";
import { type Flow } from "../core/types";
import { disk, flowName } from "./disk";
import { animate } from "./motion";

// opened from a project of the menu: each project keeps its own flow
export const project = new URLSearchParams(location.search).get("project");
/** A page that only shows one step of a `.sb`: the flow is lent to it, and nothing here is read or kept. */
const lent = new URLSearchParams(location.search).has("lent");

const KEY = project ? `sam-proto-flow:${project}${flowName ? `:${flowName}` : ""}` : "sam-proto-flow";

const fresh = (): Flow => (project ? { ...emptyFlow(), name: flowName || project.split(/[\\/]/).pop()! } : emptyFlow());

const read = (text: string | null): Flow | null => {
  try {
    const flow = JSON.parse(text ?? "null") as Flow | null;
    return flow?.steps?.start && Array.isArray(flow.links) ? upgrade(flow) : null;
  } catch {
    return null;
  }
};

const saved = (): Flow => (lent ? null : read(localStorage.getItem(KEY))) ?? fresh();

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
/** Where the agents work: the folder the person chose, or the project's. */
export const workFolder = (): string | null => flow().folder || project;

// in a project, the folder is where the flow lives; on its own, the browser keeps it
const folder = project ? disk() : undefined;
/** The drawing in the folder could not be read: it is set aside before the first write over it. */
let unreadable = false;

const write = () => {
  clearTimeout(saving);
  saving = undefined;
  if (lent) return;
  if (!folder) return localStorage.setItem(KEY, JSON.stringify(current));
  // the `.sb` is only written when it would run; until then the last complete one stays
  const complete = Object.values(current.steps).some((s) => s.kind === "agent") && problems(current).length === 0;
  folder.save(project!, flowName, JSON.stringify(current, null, 2), complete ? toSb(current, { git: usesGit() }) : null, unreadable);
  unreadable = false;
};

/** Puts a flow made elsewhere on screen, outside the history. */
export function lend(flow: Flow): void {
  current = flow;
  setFlow(flow);
}

/** Reads the project's flow; call before the first render. */
export async function load(): Promise<void> {
  if (!folder) return;
  await lookForGit(workFolder());
  const text = await folder.load(project!, flowName);
  const found = read(text);
  unreadable = text !== null && !found;
  if (found) {
    current = found;
    setFlow(found);
    return;
  }
  // a flow drawn before projects had folders moves into its own
  const draft = read(localStorage.getItem(KEY));
  // a flow just added is written at once, so that it is there the next time
  const added = !!flowName && text === null;
  // the menu opens a new project from an example
  const asked = new URLSearchParams(location.search);
  const key = asked.get("example");
  const made = !draft && text === null && key ? example(key, asked.get("agent")) : null;
  current = draft ?? made ?? fresh();
  setFlow(current);
  if ((draft || made || added) && text === null) write();
}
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
export const advices = createMemo(() => advice(flow()));
