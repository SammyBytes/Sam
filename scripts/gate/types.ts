/** A changed file, with the line ranges it has on the head side. */
export interface ChangedFile {
  path: string;
  status: "added" | "modified" | "deleted";
  ranges: [number, number][];
  added: string[];
}

export type Outcome = "pass" | "assertion" | "error" | "skipped";

export interface TestResult {
  file: string;
  name: string;
  /** Describe blocks and name, as the runner matches them. */
  fullName: string;
  outcome: Outcome;
  /** Why it failed, in the runner's words. */
  message?: string;
}

export interface TestRun {
  results: TestResult[];
  /** Files asked for that reported no test: they did not load. */
  unloaded: string[];
}

export interface Mutant {
  file: string;
  line: number;
  column: number;
  mutator: string;
  replacement: string;
  status: "killed" | "survived";
}

/** Runs a command inside a workspace, contained or not. */
export type Box = (command: string[], dir: string, timeoutMs?: number) => Promise<{ code: number; output: string }>;

export interface PromiseVerdict {
  id: string;
  text: string;
  state: "held" | "broken" | "weak" | "untested";
  tests: string[];
  /** The assertions that failed on the head, to tell a broken promise from a wrong test. */
  failures: string[];
}

export type LineState = "new-tests" | "old-tests" | "survived" | "unchecked";

export interface LineVerdict {
  file: string;
  line: number;
  text: string;
  state: LineState;
  sensitive: boolean;
  /** Every survivor only changes the text of a string. */
  textOnly: boolean;
}

export interface Receipt {
  title: string;
  promises: PromiseVerdict[];
  lines: LineVerdict[];
  notChecked: { file: string; lines: number }[];
  alerts: string[];
  costUsd: number;
}
