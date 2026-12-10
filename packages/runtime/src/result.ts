import type { ForgeSessionInfo, VcsSessionInfo } from "./engine/capabilities";

/** Runtime-owned data that travels with a successful result. */
export interface ResultMeta {
  /** Worktree the agent ran in, when an isolated `vcs` capability created one. */
  vcs?: VcsSessionInfo;
  /** Pull request the runtime opened, when `publish: pr` ran. */
  forge?: ForgeSessionInfo;
}

export type Result<T, E = Error> =
  | {
      ok: true;
      value: T;
      vcs?: VcsSessionInfo;
      forge?: ForgeSessionInfo;
      error?: never;
    }
  | { ok: false; value?: never; error: E };

export function ok<T>(value: T, meta?: ResultMeta): Result<T, never> {
  if (!meta?.vcs && !meta?.forge) return { ok: true, value };
  return {
    ok: true,
    value,
    ...(meta.vcs ? { vcs: meta.vcs } : {}),
    ...(meta.forge ? { forge: meta.forge } : {}),
  };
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
