// Gives the editor's frame real runs: which saved key fills each variable is decided here.
import { detected } from "./detected";
import { brandOf } from "./AgentMark";
import { backend } from "./backend";
import { editorId } from "./flows";
import { keepEditor, setBusy } from "./running";
import { providers } from "./state";
import { type Needed } from "../core/sb";

/** The saved key behind a variable: the chosen profile's, or the usual one. A profile that is not here falls back to the usual. */
export function keyFor(need: Needed, all = providers()): string {
  // the key of an api card goes by its own name
  if (!need.provider) return need.base;
  const found = all.find((p) => p.env && brandOf(p.name) === need.provider);
  if (!found || need.base !== found.env) return need.base;
  const by = (name: string | undefined) => found.profiles.find((x) => x.name === name)?.var;
  return by(need.profile) ?? by(found.main) ?? found.profiles[0]?.var ?? need.base;
}

// `agy` takes its time listing them: the last list serves at once, and a fresh one replaces it for the next time
const MODELS = "sam-studio:antigravity-models";
let antigravity: Promise<string[]> | undefined;
const kept = (): string[] => JSON.parse(localStorage.getItem(MODELS) ?? "[]") as string[];
export const antigravityModels = (): Promise<string[]> => {
  antigravity ??= backend.antigravityModels().catch(() => []).then((found) => {
    if (found.length) localStorage.setItem(MODELS, JSON.stringify(found));
    else antigravity = undefined;
    return found.length ? found : kept();
  });
  const last = kept();
  return last.length ? Promise.resolve(last) : antigravity;
};

/** One look at the computer's agents for the menu and every editor. */
export const agentsHere = detected(() => backend.detectAgents(), localStorage);

window.studioRun = {
  antigravityModels,
  hasHistory: (folder) => backend.hasHistory(folder),
  changes: (folder) => backend.changes(folder),
  diff: (folder, copy, file) => backend.diff(folder, copy, file),
  apply: (folder, copy) => backend.apply(folder, copy),
  discard: (folder, copy) => backend.discard(folder, copy),
  show: (path) => backend.show(path),
  quota: () => backend.quota().catch(() => ""),
  models: () => agentsHere.models(),
  lacking: async (needed) => {
    // Claude Code signs in by itself: its key is optional
    const must = needed.filter((n) => n.base !== "ANTHROPIC_API_KEY");
    const saved = new Set(await backend.savedKeys(must.map((n) => keyFor(n))));
    return must.filter((n) => !saved.has(keyFor(n)));
  },
  start: (folder, { needed, ...run }, onLine) => {
    const id = editorId(folder, run.name);
    keepEditor(id);
    setBusy((all) => [...all, id]);
    const going = backend.runProject(folder, { ...run, wanted: Object.fromEntries(needed.map((n) => [n.variable, keyFor(n)])) }, onLine);
    const over = () => setBusy((all) => all.filter((x) => x !== id));
    void going.done.then(over, over);
    return going;
  },
};
