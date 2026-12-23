import { createSignal } from "solid-js";
import { forget, parseRecents, togglePin, touch, type Recent } from "../domain/recents";
import { lastFile } from "./settings";

const KEY = "sam-studio-recents";

// Someone who already used the app starts with the flow they had open last.
const stored = (): Recent[] => {
  const saved = localStorage.getItem(KEY);
  const last = lastFile();
  return saved === null && last ? touch([], last, Date.now()) : parseRecents(saved);
};

const [recents, setRecents] = createSignal<Recent[]>(stored());

/** The projects opened on this machine. They live here only. */
export { recents };

let current = stored();
function put(next: Recent[]): void {
  current = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  setRecents(next);
}

export const rememberProject = (file: string): void => put(touch(current, file, Date.now()));
export const pinProject = (file: string): void => put(togglePin(current, file));
/** Takes it off the list. Its files are not touched. */
export const forgetProject = (file: string): void => put(forget(current, file));
