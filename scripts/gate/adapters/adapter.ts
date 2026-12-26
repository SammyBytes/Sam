// Everything Gate needs to know about a language. The rest of Gate knows none.
// A new adapter must pass the contract in `contract.ts`.
import type { Box, Mutant, TestRun } from "../types";

export interface TestMarkers {
  tests: number;
  assertions: number;
  skips: number;
}

export interface Adapter {
  name: string;
  /** How a test must be named and written, told to the blind writer. */
  testGuide: string;
  /** A source file this adapter can verify. Test files are not. */
  handles(file: string): boolean;
  isTest(file: string): boolean;
  /** Numbers of the lines that can carry behavior. */
  codeLines(source: string): Set<number>;
  /** Line number to the line its statement starts on. */
  statements(source: string): Map<number, number>;
  /** Public names of the declarations that hold these lines. */
  declarationsAt(source: string, lines: number[]): string[];
  testMarkers(source: string): TestMarkers;
  /** Alerts about what a manifest change brings in. */
  manifestAlerts(file: string, before: string, after: string): string[];
  /** Public names a source file offers. */
  exports(source: string): string[];
  /** Where a blind test for this source file goes. */
  blindTestPath(source: string): string;
  /** Installs what running needs. Runs outside the box: it needs the network. */
  prepare(dir: string, mutation: boolean): Promise<void>;
  /** Tests of the repository that reach any of these files, the closest first. */
  relatedTests(dir: string, sources: string[]): Promise<string[]>;
  runTests(dir: string, files: string[], box: Box): Promise<TestRun>;
  /** Breaks each range on purpose and says whether the tests notice. */
  mutate(dir: string, request: MutationRequest, box: Box): Promise<Mutant[]>;
}

export interface MutationRequest {
  ranges: { file: string; from: number; to: number }[];
  tests: string[];
  /** Full names of tests that must not run, because they already fail. */
  skip: string[];
  /** Give up after this long. */
  timeoutMs?: number;
}
