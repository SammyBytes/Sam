// The flows of each project and which one is in front. The first has no file name of its own.
import { createSignal } from "solid-js";
import { fromDrawing } from "../core/drawing";
import { backend } from "./backend";
import { freeName } from "./projects";

export type Tab = { name: string; title: string };

export const [tabs, setTabs] = createSignal<Record<string, Tab[]>>({});
const [chosen, setChosen] = createSignal<Record<string, string>>({});

export const front = (folder: string): string => chosen()[folder] ?? "";
export const show = (folder: string, name: string) => setChosen((all) => ({ ...all, [folder]: name }));

/** One editor per flow: what tells them apart. */
export const editorId = (folder: string, name: string) => `${folder}\n${name}`;

/** The title a saved drawing carries; `undefined` when it is not a drawing of Studio's. */
export function titleOf(text: string | null): string | undefined {
  const drawing = fromDrawing(text);
  if (!drawing) return undefined;
  return typeof drawing.name === "string" ? drawing.name : "";
}

/** Reads the project's flows from its folder. The one just made and not written yet stays. */
export async function lookForFlows(folder: string): Promise<void> {
  // a lone `.sb` is one flow, and nothing else in its folder is listed
  if (folder.endsWith(".sb")) return void setTabs((all) => ({ ...all, [folder]: [{ name: "", title: folder.split(/[\\/]/).pop()! }] }));
  const [first, others] = await Promise.all([backend.readFlow(folder, ""), backend.listFlows(folder)]);
  const found: Tab[] = [{ name: "", title: titleOf(first) || folder.split(/[\\/]/).pop()! }];
  for (const other of others) {
    const title = titleOf(other.flow);
    if (title !== undefined) found.push({ name: other.name, title: title || other.name });
  }
  setTabs((all) => ({ ...all, [folder]: [...found, ...(all[folder] ?? []).filter((t) => t.name === front(folder) && !found.some((f) => f.name === t.name))] }));
}

export const retitle = (folder: string, name: string, title: string) =>
  setTabs((all) => (all[folder]?.some((t) => t.name === name && t.title !== title) ? { ...all, [folder]: all[folder]!.map((t) => (t.name === name ? { name, title: title || t.title } : t)) } : all));

/** Adds an empty flow and puts it in front; its editor writes it. */
export async function addFlow(folder: string): Promise<void> {
  // every drawing there counts, ours or not: nothing is written over
  const taken = (await backend.listFlows(folder)).map((f) => f.name);
  const name = freeName("flow", ["flow", ...taken, ...(tabs()[folder] ?? []).map((t) => t.name)]);
  setTabs((all) => ({ ...all, [folder]: [...(all[folder] ?? []), { name, title: name }] }));
  show(folder, name);
}

export async function dropFlow(folder: string, name: string): Promise<void> {
  await backend.removeFlow(folder, name);
  show(folder, "");
  setTabs((all) => ({ ...all, [folder]: (all[folder] ?? []).filter((t) => t.name !== name) }));
}
