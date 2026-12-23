import { t } from "./i18n";
import { createSignal } from "solid-js";
import { smooth } from "./motion";
import { SAMPLE, freeName, type Project, type Provider } from "./projects";

export type Variant = "sidebar" | "rail" | "switcher";
export type Page = "home" | "project" | "keys" | "settings" | "help";

/** `/menu?empty` shows the app as someone sees it the first time. */
const FIRST_RUN = new URLSearchParams(location.search).has("empty");

export const LAYOUTS: Variant[] = ["sidebar", "rail", "switcher"];
const LAYOUT_KEY = "sam-proto-layout";
const kept = localStorage.getItem(LAYOUT_KEY) as Variant;
export const [variant, setVariant] = createSignal<Variant>(LAYOUTS.includes(kept) ? kept : "sidebar");
export const [page, setPage] = createSignal<Page>("home");
export const [projects, setProjects] = createSignal<Project[]>(FIRST_RUN ? [] : SAMPLE);
export const [current, setCurrent] = createSignal<string | null>(null);
export const [collapsed, setCollapsed] = createSignal(false);
export const [creating, setCreating] = createSignal(false);
export const [searching, setSearching] = createSignal(false);
export const [rowMenu, setRowMenu] = createSignal<{ id: string; x: number; y: number; back: HTMLElement } | null>(null);
export const [toast, setToast] = createSignal<{ text: string; undo?: () => void } | null>(null);

export const [providers, setProviders] = createSignal<Provider[]>([
  { name: "OpenAI", hue: "ok", profiles: [{ name: "Personal", saved: true }, { name: "Work", saved: true }] },
  { name: "Groq", hue: "object", profiles: [{ name: "Personal", saved: true }] },
  { name: "OpenRouter", hue: "choice", profiles: [] },
  { name: "Claude Code", hue: "decide", own: true, profiles: [] },
  { name: "OpenCode", hue: "each", own: true, profiles: [] },
]);

let timer: ReturnType<typeof setTimeout> | undefined;
/** The sidebar widens by itself (CSS); the rail's panel would otherwise push the page in one jump. */
export function toggleMenu(): void {
  if (variant() === "rail") smooth(() => setCollapsed(!collapsed()));
  else setCollapsed(!collapsed());
}

export function closeDialog(): void {
  smooth(() => setCreating(false));
}

export function say(text: string, undo?: () => void): void {
  clearTimeout(timer);
  setToast({ text, undo });
  timer = setTimeout(() => setToast(null), 5000);
}

export function setLayout(next: Variant): void {
  smooth(() => {
    localStorage.setItem(LAYOUT_KEY, next);
    setVariant(next);
    setCollapsed(false);
    setSearching(false);
  });
}

export function go(to: Page): void {
  smooth(() => {
    setPage(to);
    setSearching(false);
    setRowMenu(null);
  });
}

/** What exists on disk. Taking a project off the list leaves its folder there, so its name stays taken. */
export const [folders, setFolders] = createSignal<string[]>(FIRST_RUN ? [] : SAMPLE.map((p) => `${p.folder}/${p.name}`));
export const takenIn = (folder: string) => folders().filter((f) => f.startsWith(`${folder}/`)).map((f) => f.slice(folder.length + 1));

export function openProject(id: string): void {
  smooth(() => {
    setProjects((all) => all.map((p) => (p.id === id ? { ...p, minutesAgo: 0 } : p)));
    setCurrent(id);
    go("project");
  });
}

export function create(wanted: string, folder: string): void {
  smooth(() => {
    const name = freeName(wanted, takenIn(folder));
    const id = `${folder}/${name}`;
    setFolders((all) => [...all, id]);
    setProjects((all) => [{ id, name, folder, hue: "agent", minutesAgo: 0, pinned: false, running: false, agents: 0 }, ...all]);
    setCreating(false);
    setCurrent(id);
    go("project");
    say(name === wanted ? t("created", { path: `${folder}/${name}` }) : t("created-as", { wanted, name }));
  });
}

/** Stands in for the system folder picker. */
export function openFolder(): void {
  smooth(() => {
    const found = { id: "~/Downloads/imported-flow", name: "imported-flow", folder: "~/Downloads", hue: "check", minutesAgo: 0, pinned: false, running: false, agents: 2 };
    setProjects((all) => [found, ...all.filter((p) => p.id !== found.id)]);
    openProject(found.id);
    say(t("opened-made-up"));
  });
}

export function pin(id: string): void {
  smooth(() => {
    setProjects((all) => all.map((p) => (p.id === id ? { ...p, pinned: !p.pinned } : p)));
    setRowMenu(null);
  });
}

export function forget(id: string): void {
  smooth(() => {
    const before = projects();
    const gone = before.find((p) => p.id === id)!;
    setProjects(before.filter((p) => p.id !== id));
    setRowMenu(null);
    say(t("removed", { name: gone.name }), () => setProjects(before));
  });
}
