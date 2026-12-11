import { errorCategory, type ErrorCategory } from "@sam-lang/runtime";

/**
 * Process exit codes used by `sam`.
 *
 * @remarks
 * The numbers are part of the CLI contract. Scripts should branch on these
 * constants or on the documented table, not on the human message.
 */
export const ExitCode = {
  /** The command completed successfully. */
  Success: 0,
  /** Unexpected failure with no stable category. */
  Internal: 1,
  /** Invalid arguments, missing input or an invalid flow argument. */
  Usage: 2,
  /** The `.sb` source could not be parsed or generated. */
  Compile: 3,
  /** The agent runner failed, timed out excluded. */
  Agent: 4,
  /** The runner exceeded its declared timeout. */
  Timeout: 5,
  /** A provider or remote API failed. */
  Provider: 6,
  /** A permission, model or write-scope check rejected the run. */
  Permission: 7,
  /** A capability, worktree or publish operation failed. */
  Capability: 8,
  /** The runner reported budget exhaustion. */
  Budget: 9,
  /** A `file("...")` read failed. */
  File: 10,
} as const;

/** A valid process exit code. */
export type ExitCode = (typeof ExitCode)[keyof typeof ExitCode];

const byCategory: Record<ErrorCategory, number> = {
  usage: ExitCode.Usage,
  agent: ExitCode.Agent,
  timeout: ExitCode.Timeout,
  provider: ExitCode.Provider,
  permission: ExitCode.Permission,
  capability: ExitCode.Capability,
  budget: ExitCode.Budget,
  file: ExitCode.File,
  internal: ExitCode.Internal,
};

/**
 * Maps a Sam error code to a process exit code.
 *
 * @param code - `error.code` from a failed `Result`.
 * @returns The documented exit code for that error category.
 */
export function exitCodeForError(code: string): number {
  return byCategory[errorCategory(code)];
}
