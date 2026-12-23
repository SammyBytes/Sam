// Which projects keep their editor. One that started a real run keeps it, hidden, when the person goes elsewhere:
// taking it away would leave the agents working with nobody to watch or stop them.
import { createSignal } from "solid-js";

export const [ran, setRan] = createSignal<string[]>([]);

export const keepEditor = (folder: string) => setRan((all) => (all.includes(folder) ? all : [...all, folder]));

/** The editors to have on the page, in the order they were made: moving a frame would load it again. */
export function editors(before: string[], shown: string | null, kept: string[]): string[] {
  const wanted = shown && !kept.includes(shown) ? [...kept, shown] : kept;
  return [...before.filter((id) => wanted.includes(id)), ...wanted.filter((id) => !before.includes(id))];
}
