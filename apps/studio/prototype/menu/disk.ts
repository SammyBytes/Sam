// Gives the editor's frame its folder. Writes to one folder happen one after another, and reading waits for them.
import { backend } from "./backend";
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
  load: (folder) => after(folder, () => backend.readFlow(folder)),
  save: (folder, flow, sb, keepOld) => {
    setAgents(folder, agentsIn(flow));
    after(folder, () => backend.saveFlow(folder, flow, sb, keepOld)).then(
      (copies) => copies.length > 0 && say(t("kept-copy", { names: copies.join(", ") })),
      (error) => say(t("not-saved", { why: String(error) })),
    );
  },
};
