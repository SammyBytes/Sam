import { createMemo, createSignal } from "solid-js";
import { problems } from "../core/rules";
import { example, upgrade } from "../core/compose";
import { emptyFlow } from "../core/presets";
import { fromDrawing, toDrawing } from "../core/drawing";
import { toSb } from "../core/sb";
import { editSource, placed, readSource } from "../core/source";
import { openedFile, setOpenedFile } from "./file";
import { tr } from "../i18n";
import { lookForGit, usesGit } from "./runner";
import { type Flow } from "../core/types";
import { disk, flowName } from "./disk";
import { animate } from "./motion";

// opened from a project of the menu: each project keeps its own flow
export const project = new URLSearchParams(location.search).get("project");
const KEY = project ? `sam-proto-flow:${project}${flowName ? `:${flowName}` : ""}` : "sam-proto-flow";

const fresh = (): Flow => (project ? { ...emptyFlow(), name: flowName || project.split(/[\\/]/).pop()! } : emptyFlow());

const read = (text: string | null): Flow | null => {
  try {
    const flow = fromDrawing(text);
    return flow && Array.isArray(flow.links) ? upgrade(flow) : null;
  } catch {
    return null;
  }
};

/** The project is a single `.sb`: its text is what counts, and only what was edited is written over it. */
export const fileMode = !!project?.endsWith(".sb");

const saved = (): Flow => (fileMode ? fresh() : read(localStorage.getItem(KEY)) ?? fresh());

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
// in a project, the folder is where the flow lives; on its own, the browser keeps it
const folder = project ? disk() : undefined;
/** The drawing in the folder could not be read: it is set aside before the first write over it. */
let unreadable = false;

/** The file as last read, what was drawn from it, and where each thing sits in it. */
export const [fileNotice, setFileNotice] = createSignal("");
export const [positionsKept, setPositionsKept] = createSignal(false);
/** One write at a time: the next one must start from what the last one left. */
let writing: Promise<unknown> = Promise.resolve();

/** Draws the file as it is now, leaving the cards that are still there where they were put. */
function redraw(text: string, at: Flow["steps"]): void {
  const read = readSource(text, project!.split(/[\\/]/).pop()!);
  current = setOpenedFile({ ...read, text, flow: placed(read.flow, at) }).flow;
  setFlow(current);
  // undoing into the file as it was before would write over what was changed outside
  past.length = 0;
  future.length = 0;
}

async function follow(): Promise<void> {
  if (saving !== undefined) return;
  try {
    const text = await folder!.source.read(project!);
    if (text === openedFile()?.text) return;
    redraw(text, current.steps);
    setFileNotice("");
    animate();
  } catch (error) {
    // half written, or with a mistake: what is on screen stays, and nothing is saved until it reads again
    setFileNotice(String(error instanceof Error ? error.message : error));
  }
}

async function writeFile(): Promise<void> {
  const file = openedFile();
  if (!file) return;
  const edit = editSource(file.text, file.flow, current);
  if ("error" in edit) {
    current = placed(file.flow, current.steps);
    setFlow(current);
    setFileNotice(tr("file-cannot-write"));
    return;
  }
  if (edit.text !== file.text) {
    if (!(await folder!.source.write(project!, file.text, edit.text))) {
      setFileNotice(tr("file-changed-outside"));
      redraw(await folder!.source.read(project!), current.steps);
      return;
    }
    const read = readSource(edit.text);
    setOpenedFile({ ...read, text: edit.text, flow: placed(read.flow, current.steps) });
    // steps that share an agent share its model and budget
    current = { ...current, steps: Object.fromEntries(Object.entries(current.steps).map(([id, s]) => [id, s.kind === "agent" && read.flow.steps[id] ? { ...s, model: read.flow.steps[id]!.model, budget: read.flow.steps[id]!.budget } : s])) };
    setFlow(current);
    setFileNotice("");
  }
  if (positionsKept()) await folder!.source.keepPositions(project!, toDrawing(current));
}

export function keepPositions(): void {
  folder!.source.keepPositions(project!, toDrawing(current)).then(() => setPositionsKept(true), (error: unknown) => setFileNotice(String(error)));
}

const write = () => {
  clearTimeout(saving);
  saving = undefined;
  if (fileMode) {
    writing = writing.then(writeFile).catch((error: unknown) => setFileNotice(String(error)));
    return;
  }
  if (!folder) return localStorage.setItem(KEY, JSON.stringify(current));
  // the `.sb` is only written when it would run; until then the last complete one stays
  const complete = Object.values(current.steps).some((s) => s.kind === "agent") && problems(current).length === 0;
  folder.save(project!, flowName, toDrawing(current), complete ? toSb(current, { git: usesGit() }) : null, unreadable);
  unreadable = false;
};

/** Reads the project's flow; call before the first render. */
export async function load(): Promise<void> {
  if (!folder) return;
  await lookForGit(project);
  if (fileMode) {
    const drawing = fromDrawing(await folder.source.positions(project!).catch(() => null));
    setPositionsKept(!!drawing);
    current = { ...current, steps: drawing?.steps ?? current.steps };
    await follow();
    // a change made in another editor shows up on its own
    setInterval(() => void (writing = writing.then(follow)), 1500);
    return;
  }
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
export const issues = createMemo(() => (fileMode ? [] : problems(flow())));
