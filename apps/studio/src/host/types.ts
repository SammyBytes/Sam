import type { Diagnostic } from "../domain/diagnostics";
import type { Plan } from "../domain/plan";

/** The plan of the chosen flow, or why there is none (with the flow names to pick from when ambiguous). */
export type PlanOutcome = { ok: true; plan: Plan } | { ok: false; message: string; flows: string[] };

export type LoadResult = { path: string; diagnostics: Diagnostic[]; outcome: PlanOutcome };

/** What the native side returns: sam's raw stdout and stderr, untouched. */
export type RawLoad = { check: string | null; plan: string | null; planError: string | null; ast?: string | null };

/** A load of text that is not saved yet, with sam's AST of it (`null` when sam could not read it). */
export type Inspected = LoadResult & { ast: unknown | null };

/** What to run: a flow of a file, with the text arguments it takes. */
export type RunRequest = { path: string; flow?: string; args: string[]; dryRun: boolean };

/** A run in progress. */
export interface RunHandle {
  /** Stops the run and the agent processes it started. */
  cancel(): Promise<void>;
  /** Settles when the run ends; rejects with sam's message when it could not start. */
  finished: Promise<void>;
}

/** Files being dragged over the window: `paths` are real file paths (empty for `leave`). */
export type FileDrag = { type: "enter" | "leave" | "drop"; paths: string[] };

/** Everything the app needs from the outside world. Features never see Tauri, only this. */
export interface SamHost {
  /** The version of the bundled `sam`. */
  samVersion(): Promise<string>;
  /** Asks the user for a `.sb` file. `null` when they cancel. */
  openFlow(): Promise<string | null>;
  /** Checks a file and plans one of its flows (the entry flow when `flow` is omitted). */
  loadFlow(path: string, flow?: string): Promise<LoadResult>;
  /** Creates a project folder called `name` (asking where). Its `main.sb` path, or `null` when they cancel. */
  createProject(name: string): Promise<string | null>;
  /** The example flows that ship with the app, as absolute paths. */
  listExamples(): Promise<string[]>;
  /** Checks and plans `text` as if it were the file at `path`, without saving it, and returns sam's AST of it too. */
  inspectText(path: string, text: string, flow?: string): Promise<Inspected>;
  /** Saves the text of a flow that already exists. */
  writeFlow(path: string, text: string): Promise<void>;
  /** The text of a flow file. */
  readFlow(path: string): Promise<string>;
  /** Of these environment variable names, the ones that are not set (or are empty) for the app. Never their values. */
  unsetEnv(names: string[]): Promise<string[]>;
  /** The saved card positions of a flow (`<file>.layout.json`), or `null` when there are none. */
  readLayout(path: string): Promise<string | null>;
  /** Saves card positions next to the flow; `null` removes the file. Only that one file can be written. */
  writeLayout(path: string, text: string | null): Promise<void>;
  /** Listens for files dragged over the window. Returns a function that stops listening. */
  onFileDrag(handler: (drag: FileDrag) => void): () => void;
  /** Runs a flow, calling `onLine` with each line of `sam run --events` as it is printed. */
  runFlow(request: RunRequest, onLine: (line: string) => void): RunHandle;
}
