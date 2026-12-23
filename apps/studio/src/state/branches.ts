// The agents' copies of the project, followed while a run goes so their branches can be drawn growing.
import { createSignal } from "solid-js";
import { runner, type Change } from "./runner";
import { tr } from "../i18n";

export type Branch = Change & {
  /** The agent's name in the flow file. */
  agent: string;
  /** Born during the run on screen, not left over from an earlier one. */
  fresh: boolean;
  /** What the person did with it; its drawing stays, so what happened can still be read. */
  fate?: "applied" | "discarded";
};

export const [branches, setBranches] = createSignal<Branch[]>([]);
export const [trouble, setTrouble] = createSignal("");
/** The branches panel, opened from a node of the board. */
export const [reviewing, setReviewing] = createSignal(false);

/**
 * `sam/run-1700000000000-ab12` is a whole run's; `sam/agent-Corrector-1700000000000-ab12` is one agent's, as
 * flows written without a shared copy leave. Both say when they started.
 */
export function readBranch(branch: string): { agent: string; at: number; run: boolean } {
  const run = /^sam\/run-(\d+)-[^-]+$/.exec(branch);
  if (run) return { agent: "", at: Number(run[1]), run: true };
  const [, agent = branch, at = "0"] = /^sam\/agent-(.*)-(\d+)-[^-]+$/.exec(branch) ?? [];
  return { agent, at: Number(at), run: false };
}

/** The files of a branch that are this agent's doing. `working` also hands it what is not committed yet. */
export function filesBy(branch: Change, agent: string, working: boolean): Change["files"] {
  const mine = new Set([...branch.steps.filter((s) => s.agent === agent).flatMap((s) => s.files), ...(working ? branch.pending : [])]);
  return branch.files.filter((f) => mine.has(f.path));
}

/** Joins what git says now with what is already drawn: a branch that was applied or discarded stays. */
export function merge(drawn: readonly Branch[], found: readonly Change[], since: number): Branch[] {
  const settled = drawn.filter((b) => b.fate);
  const live = found
    .filter((c) => !settled.some((b) => b.branch === c.branch))
    .map((c) => {
      const { agent, at, run } = readBranch(c.branch);
      return { ...c, agent: run ? [...new Set(c.steps.map((s) => s.agent))].join(" y ") || tr("this-run") : agent, fresh: at >= since };
    });
  // an old copy where nothing was done is noise
  return [...settled, ...live.filter((b) => b.fresh || b.files.length)].sort((a, b) => readBranch(a.branch).at - readBranch(b.branch).at);
}

// what was there before the editor opened is from an earlier run
let since = Date.now();
let drawn: Branch[] = [];
let timer: ReturnType<typeof setInterval> | undefined;

const put = (next: Branch[]) => { drawn = next; setBranches(next); };

export async function look(folder: string): Promise<void> {
  const real = runner();
  if (!real) return;
  try {
    put(merge(drawn, await real.changes(folder), since));
  } catch (error) {
    setTrouble(String(error));
  }
}

/** Looks again every second and a half until told to stop, then once more. */
export function watch(folder: string): () => void {
  since = Date.now();
  setReviewing(false);
  put([]);
  setTrouble("");
  clearInterval(timer);
  void look(folder);
  timer = setInterval(() => void look(folder), 1500);
  return () => { clearInterval(timer); void look(folder); };
}

export async function decide(folder: string, what: "apply" | "discard", branch: Branch): Promise<void> {
  try {
    await runner()![what](folder, branch.path);
    setTrouble("");
    put(drawn.map((b) => (b.branch === branch.branch ? { ...b, fate: what === "apply" ? "applied" : "discarded" } : b)));
  } catch (error) {
    setTrouble(String(error));
  }
}
