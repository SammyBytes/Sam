import { createSignal } from "solid-js";
import { withTransition } from "./transition";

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

const SIDEBAR = "sam-studio-sidebar";
const [sidebarOpen, setSidebarSignal] = createSignal(localStorage.getItem(SIDEBAR) !== "closed");

/** Whether the left menu is expanded (labels) or collapsed (icons only). */
export { sidebarOpen };
export function toggleSidebar(): void {
  const next = !sidebarOpen();
  localStorage.setItem(SIDEBAR, next ? "open" : "closed");
  setSidebarSignal(next);
}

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

/** How the left menu is laid out: a sidebar, a rail of icons with a panel, or a switcher above the flow. */
export const LAYOUTS = ["sidebar", "rail", "switcher"] as const;
export type MenuLayout = (typeof LAYOUTS)[number];
const LAYOUT = "sam-studio-menu-layout";
const storedLayout = localStorage.getItem(LAYOUT) as MenuLayout;
const [menuLayout, setMenuLayoutSignal] = createSignal<MenuLayout>(LAYOUTS.includes(storedLayout) ? storedLayout : "sidebar");
export { menuLayout };
export function setMenuLayout(layout: MenuLayout): void {
  withTransition(() => {
    localStorage.setItem(LAYOUT, layout);
    setMenuLayoutSignal(layout);
  });
}

const RUNS = "sam-studio-max-runs";
/** How many runs may be in progress at once, across all tabs (1 to 6). */
export const MAX_RUNS = 6;
const storedRuns = (): number => {
  const n = Number(localStorage.getItem(RUNS));
  return Number.isInteger(n) && n >= 1 && n <= MAX_RUNS ? n : 3;
};
const [maxRuns, setMaxRunsSignal] = createSignal(storedRuns());
export { maxRuns };

export function setMaxRuns(value: number): void {
  const n = Math.min(MAX_RUNS, Math.max(1, Math.round(value)));
  localStorage.setItem(RUNS, String(n));
  setMaxRunsSignal(n);
}

const AUTOSAVE = "sam-studio-autosave";
/** Whether a change is saved to the file by itself a moment after it is made. Only changes sam accepts are ever made, so what is saved is always valid. On unless turned off. */
const [autosave, setAutosaveSignal] = createSignal(localStorage.getItem(AUTOSAVE) !== "off");
export { autosave };

export function setAutosave(on: boolean): void {
  localStorage.setItem(AUTOSAVE, on ? "on" : "off");
  setAutosaveSignal(on);
}
