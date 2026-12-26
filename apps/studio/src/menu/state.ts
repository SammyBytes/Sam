import { busy, forgetEditor, ran } from "./running";
import { antigravityModels, agentsHere } from "./runner";
import { t } from "./i18n";
import { createSignal } from "solid-js";
import { smooth } from "./motion";
import { backend, type Agent } from "./backend";
import { agentsIn } from "./disk";
import { SAMPLE, matchKeys, readProfiles, writeProfiles, readStored, short, toProject, toStored, type Project, type Provider } from "./projects";

export type Variant = "sidebar" | "rail" | "switcher";
export type Page = "home" | "project" | "keys" | "settings" | "help" | "learn";

/** `/menu?empty` shows the app as someone sees it the first time. */
const FIRST_RUN = new URLSearchParams(location.search).has("empty");

export const LAYOUTS: Variant[] = ["sidebar", "rail", "switcher"];
const LAYOUT_KEY = "sam-proto-layout";
const kept = localStorage.getItem(LAYOUT_KEY) as Variant;
export const [variant, setVariant] = createSignal<Variant>(LAYOUTS.includes(kept) ? kept : "sidebar");
export const [page, setPage] = createSignal<Page>("home");
const KEY = "sam-studio-projects";
// a browser starts from the made-up list every time; the app, from what the person has really opened
const remembered = (): Project[] => (backend.demo ? (FIRST_RUN ? [] : SAMPLE) : readStored(localStorage.getItem(KEY)).map((s) => toProject(s, "")));
export const [projects, setProjects] = createSignal<Project[]>(remembered());
export const [home, setHome] = createSignal("");
/** `undefined` until the computer has been looked at. */
export const [agents, setDetected] = createSignal<Agent[]>();

export function detect(): void {
  agentsHere.look().then((found) => {
  setDetected(found);
  if (found.some((a) => a.id === "antigravity" && a.installed)) void antigravityModels();
}, () => setDetected([]));
}

function keep(list: Project[]): void {
  if (!backend.demo) localStorage.setItem(KEY, JSON.stringify(list.map(toStored)));
  setProjects(list);
}

export function setAgents(id: string, agents: number | undefined): void {
  if (projects().find((p) => p.id === id)?.agents !== agents) setProjects((all) => all.map((p) => (p.id === id ? { ...p, agents } : p)));
}

/** Once on screen: shorten the paths, mark the projects whose folder is gone and count each one's agents. */
export async function refresh(): Promise<void> {
  detect();
  checkKeys().catch((error) => say(String(error)));
  const [own, there] = await Promise.all([backend.home(), backend.exist(projects().map((p) => p.id))]);
  setHome(own);
  if (backend.demo) return;
  const ids = projects().map((p) => p.id);
  const drawings = await Promise.all(ids.map((id, i) => (there[i] && !id.endsWith(".sb") ? backend.readFlow(id, "").catch(() => null) : null)));
  setProjects((all) => all.map((p) => {
    const i = ids.indexOf(p.id);
    return i < 0 ? p : { ...p, folder: short(p.folder, own), missing: there[i] === false, agents: agentsIn(drawings[i] ?? null) };
  }));
}
export const [current, setCurrent] = createSignal<string | null>(null);
// a small screen, or a large scale, leaves no room for the list: it starts as a rail, and can be opened
const small = globalThis.matchMedia?.("(max-width: 800px), (max-height: 520px)");
export const [collapsed, setCollapsed] = createSignal(small?.matches ?? false);
small?.addEventListener("change", (e) => setCollapsed(e.matches));
export const [creating, setCreating] = createSignal(false);
export const [searching, setSearching] = createSignal(false);
export const [rowMenu, setRowMenu] = createSignal<{ id: string; x: number; y: number; back: HTMLElement } | null>(null);
export const [toast, setToast] = createSignal<{ text: string; undo?: () => void } | null>(null);

const PROFILES = "sam-studio-profiles";
const DEMO_PROFILES = JSON.stringify({ OpenAI: { profiles: [{ name: "Personal", var: "OPENAI_API_KEY" }, { name: "Work", var: "OPENAI_API_KEY_WORK" }] }, Groq: { profiles: [{ name: "Personal", var: "GROQ_API_KEY" }] } });
export const [providers, setProviders] = createSignal<Provider[]>(readProfiles(backend.demo ? DEMO_PROFILES : localStorage.getItem(PROFILES)));

export function keepProfiles(next: Provider[]): void {
  if (!backend.demo) localStorage.setItem(PROFILES, writeProfiles(next));
  setProviders(next);
}

/** Asks the keychain what there is, for every profile and for the variables asked about. */
export async function checkKeys(extra: string[] = []): Promise<string[]> {
  const all = providers();
  const names = [...new Set([...all.flatMap((p) => (p.env ? [p.env, ...p.profiles.map((x) => x.var)] : [])), ...extra])];
  const saved = await backend.savedKeys(names);
  keepProfiles(matchKeys(all, saved));
  return saved;
}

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

/** Puts the project first among the recent ones (adding it if it is new) and shows its flow. */
function enter(path: string): void {
  // one write with the whole list: a second read before the screen updates would still see the old one
  const list = projects();
  const at = Date.now();
  keep(list.some((p) => p.id === path) ? list.map((p) => (p.id === path ? { ...p, openedAt: at } : p)) : [toProject({ path, at, pinned: false }, home()), ...list]);
  setCurrent(path);
  go("project");
}

export function openProject(id: string): void {
  if (projects().find((p) => p.id === id)?.missing) return say(t("missing-folder", { path: id }));
  smooth(() => enter(id));
}

export async function create(wanted: string, parent: string): Promise<void> {
  try {
    const path = await backend.createProject(parent, wanted);
    const made = toProject({ path, at: Date.now(), pinned: false }, home());
    smooth(() => {
      setCreating(false);
      enter(path);
      say(made.name === wanted ? t("created", { path: `${made.folder}/${made.name}` }) : t("created-as", { wanted, name: made.name }));
    });
  } catch (error) {
    say(String(error));
  }
}

/** The agent an example is built with: the best one this computer has. */
export const bestAgent = (): string => ["claude", "antigravity", "opencode", "ollama"].find((id) => agents()?.some((a) => a.id === id && a.installed)) ?? (agents() ? "none" : "claude");

/** The example just asked for: its editor builds it into the new, empty project. */
export const [example, setExample] = createSignal<{ path: string; key: string; agent: string } | null>(null);

export async function openExample(key: "fix" | "plan" | "loop"): Promise<void> {
  try {
    const path = await backend.createProject(await backend.defaultFolder(), t(`example-folder-${key}`));
    const agent = bestAgent();
    smooth(() => {
      setExample({ path, key, agent });
      enter(path);
    });
  } catch (error) {
    say(String(error));
  }
}

/** The project whose next editor opens with the guide. */
let wanted: string | null = null;
let chapter = 1;
export function takeGuide(path: string): string {
  if (wanted !== path) return "";
  wanted = null;
  return `&guide=${chapter}&agent=${bestAgent()}&found=${(agents() ?? []).filter((a) => a.installed).map((a) => a.id).join(",")}`;
}

/** One folder for all the lessons, until the person works in it on their own (the editor then forgets it). */
const TUTORIAL_FOLDER = "sam-tutorial-folder";
async function tutorialFolder(): Promise<string> {
  const kept = localStorage.getItem(TUTORIAL_FOLDER);
  const there = projects().some((p) => p.id === kept && !p.missing);
  // an editor still open on it is taken down, so the lesson starts afresh; one with agents at work is left alone
  const open = ran().filter((id) => id.split("\n")[0] === kept);
  if (kept && there && !open.some((id) => busy().includes(id))) {
    open.forEach(forgetEditor);
    return kept;
  }
  const path = await backend.createProject(await backend.defaultFolder(), t("tutorial-folder"));
  localStorage.setItem(TUTORIAL_FOLDER, path);
  return path;
}

/** The tutorial: the lessons happen in a project of their own. */
export async function tutorial(which = 1): Promise<void> {
  try {
    const path = await tutorialFolder();
    wanted = path;
    chapter = which;
    smooth(() => enter(path));
  } catch (error) {
    say(String(error));
  }
}

export async function openFolder(): Promise<void> {
  try {
    const path = await backend.pickFolder();
    if (path) smooth(() => enter(path));
  } catch (error) {
    say(String(error));
  }
}

/** Any `.sb`, wherever it is. The `main.sb` of a Studio project opens as that project. */
export async function openFile(): Promise<void> {
  try {
    const path = await backend.pickSource();
    if (!path) return;
    const project = /[\\/]main\.sb$/.test(path) && (await backend.readSource(path)).startsWith("// Written by Sam Studio");
    smooth(() => enter(project ? path.replace(/[\\/]main\.sb$/, "") : path));
  } catch (error) {
    say(String(error));
  }
}

export function show(id: string): void {
  backend.show(id).catch((error) => say(String(error instanceof Error ? error.message : error)));
}

export function pin(id: string): void {
  smooth(() => {
    keep(projects().map((p) => (p.id === id ? { ...p, pinned: !p.pinned } : p)));
    setRowMenu(null);
  });
}

export function forget(id: string): void {
  smooth(() => {
    const before = projects();
    const gone = before.find((p) => p.id === id)!;
    keep(before.filter((p) => p.id !== id));
    setRowMenu(null);
    say(t("removed", { name: gone.name }), () => keep(before));
  });
}
