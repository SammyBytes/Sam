// Real runs, as the editor asks the window around its frame for them.
import { type Installed } from "../core/providers";
import { type Needed } from "../core/sb";

export type Change = { path: string; branch: string; base: string; commits: string[]; files: { path: string; status: string; added: number; removed: number }[];
  /** On the run's shared copy: who committed which files, in order, and what is not committed yet. */
  steps: { agent: string; files: string[] }[]; pending: string[] };

export type Runner = {
  hasHistory: (folder: string) => Promise<boolean>;
  changes: (folder: string) => Promise<Change[]>;
  diff: (folder: string, copy: string, file: string) => Promise<string>;
  apply: (folder: string, copy: string) => Promise<void>;
  discard: (folder: string, copy: string) => Promise<void>;
  show: (path: string) => Promise<void>;
  /** What `agy usage` says is left of the Antigravity quota; empty if it cannot be told. */
  quota: () => Promise<string>;
  /** The models the local tools can run; empty if it cannot be told. */
  models: () => Promise<Installed>;
  /** Apart from the rest, and slower: nothing should wait for it to show. */
  antigravityModels: () => Promise<string[]>;
  /** Which of these have no key saved, by provider and profile. */
  lacking: (needed: Needed[]) => Promise<Needed[]>;
  start: (folder: string, run: { name: string; flow: string; sb: string; work?: string; input: string; needed: Needed[]; tokenLimit?: number; onTokenLimit?: "warn" }, onLine: (line: string) => void) => { done: Promise<void>; stop: () => void; answer: (id: number, approved: boolean) => void };
};

declare global {
  interface Window { studioRun?: Runner }
}

export const runner = (): Runner | undefined => (window.parent === window ? undefined : window.parent?.studioRun);

// Agents change a git worktree where the project has a history, and a copy of the folder where it does not.
let git = true;
export const usesGit = () => git;
export async function lookForGit(folder: string | null): Promise<boolean> {
  const real = runner();
  if (real && folder) git = await real.hasHistory(folder).catch(() => git);
  return git;
}
