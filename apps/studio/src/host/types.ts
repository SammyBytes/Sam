import type { Diagnostic } from "../domain/diagnostics";
import type { Plan } from "../domain/plan";

/** The plan of the chosen flow, or why there is none (with the flow names to pick from when ambiguous). */
export type PlanOutcome = { ok: true; plan: Plan } | { ok: false; message: string; flows: string[] };

export type LoadResult = { path: string; diagnostics: Diagnostic[]; outcome: PlanOutcome };

/** What the native side returns: sam's raw stdout and stderr, untouched. */
export type RawLoad = { check: string | null; plan: string | null; planError: string | null };

/** Everything the app needs from the outside world. Features never see Tauri, only this. */
export interface SamHost {
  /** The version of the bundled `sam`. */
  samVersion(): Promise<string>;
  /** Asks the user for a `.sb` file. `null` when they cancel. */
  openFlow(): Promise<string | null>;
  /** Checks a file and plans one of its flows (the entry flow when `flow` is omitted). */
  loadFlow(path: string, flow?: string): Promise<LoadResult>;
}
