import { createSignal } from "solid-js";

/** What the app does when it starts: show nothing, or reopen the file it had open last time. */
export type Startup = "empty" | "last";

const KEY = "sam-studio-settings";
const LAST = "sam-studio-last-file";

const stored = (): Startup => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}").startup === "last" ? "last" : "empty";
  } catch {
    return "empty";
  }
};

const [startup, setStartupSignal] = createSignal<Startup>(stored());

/** The one place for preferences. They live on this machine only. */
export { startup };

export function setStartup(value: Startup): void {
  localStorage.setItem(KEY, JSON.stringify({ startup: value }));
  setStartupSignal(value);
}

const [last, setLast] = createSignal<string | null>(localStorage.getItem(LAST));

/** The path of the flow open last time (never an example, whose path changes per install). */
export const lastFile = last;
export function rememberFile(path: string): void {
  localStorage.setItem(LAST, path);
  setLast(path);
}
export function forgetFile(): void {
  localStorage.removeItem(LAST);
  setLast(null);
}
