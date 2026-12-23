// Real runs, as the editor asks the window around its frame for them.
import { type Installed } from "../core/providers";
import { type Needed } from "../core/sb";

export type Runner = {
  /** The models the local tools can run; empty if it cannot be told. */
  models: () => Promise<Installed>;
  /** Which of these have no key saved, by provider and profile. */
  lacking: (needed: Needed[]) => Promise<Needed[]>;
  start: (folder: string, run: { flow: string; sb: string; input: string; needed: Needed[] }, onLine: (line: string) => void) => { done: Promise<void>; stop: () => void };
};

declare global {
  interface Window { studioRun?: Runner }
}

export const runner = (): Runner | undefined => (window.parent === window ? undefined : window.parent.studioRun);
