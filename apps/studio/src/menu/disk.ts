// Gives the editor's frame its folder. Writes to one folder happen one after another, and reading waits for them.
import { backend } from "./backend";
import { retitle, titleOf } from "./flows";
import { t } from "./i18n";
import { say, setAgents } from "./state";

const busy = new Map<string, Promise<unknown>>();
const after = <T,>(folder: string, work: () => Promise<T>): Promise<T> => {
  const next = (busy.get(folder) ?? Promise.resolve()).then(work, work);
  busy.set(folder, next.catch(() => {}));
  return next;
};

/** How many agents a saved drawing has; `undefined` if it cannot be told. */
export function agentsIn(text: string | null): number | undefined {
  try {
    const steps: unknown = JSON.parse(text ?? "null")?.steps;
    return steps ? Object.values(steps as Record<string, { kind?: string }>).filter((s) => s.kind === "agent").length : undefined;
  } catch {
    return undefined;
  }
}

window.studioDisk = {
  pickFolder: () => backend.pickFolder(),
  saveAs: (name, content) => backend.saveAs(name, content),
  show: (folder) => backend.show(folder),
  pickFiles: (folder) => backend.pickFiles(folder),
  folderInfo: (folder) => backend.folderInfo(folder),
  attach: (folder, paths) => after(folder, () => backend.attach(folder, paths)),  load: (folder, name) => after(folder, () => backend.readFlow(folder, name)),
  keepRun: (folder, name, at, record) => void after(folder, () => backend.saveRun(folder, name, at, record)).catch((error) => say(t("not-saved", { why: String(error) }))),
  runs: (folder, name) => after(folder, () => backend.runs(folder, name)),
  save: (folder, name, flow, sb, keepOld) => {
    // the menu counts the agents of the project's first flow
    if (!name) setAgents(folder, agentsIn(flow));
    retitle(folder, name, titleOf(flow) ?? "");
    after(folder, () => backend.saveFlow(folder, name, flow, sb, keepOld)).then(
      (copies) => copies.length > 0 && say(t("kept-copy", { names: copies.join(", ") })),
      (error) => say(t("not-saved", { why: String(error) })),
    );
  },
};
