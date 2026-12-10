import type { VcsSessionInfo } from "./engine/capabilities";

/** Runtime-owned data that travels with a successful result. */
export interface ResultMeta {
  /** Worktree the agent ran in, when an isolated `vcs` capability created one. */
  vcs?: VcsSessionInfo;
}

export type Result<T, E = Error> =
  | { ok: true; value: T; vcs?: VcsSessionInfo; error?: never }
  | { ok: false; value?: never; error: E };

export function ok<T>(value: T, meta?: ResultMeta): Result<T, never> {
  return meta?.vcs ? { ok: true, value, vcs: meta.vcs } : { ok: true, value };
}

export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}

export type WorkerOutcome<T> =
  | { kind: "yield"; value: T }
  | { kind: "continue" }
  | { kind: "return"; value: unknown };

export type ParallelResult<T> =
  | { kind: "values"; values: T[] }
  | { kind: "return"; value: unknown };
