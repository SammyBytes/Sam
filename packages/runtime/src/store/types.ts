import type { StoreProvider } from "@sam-lang/spec";
import type z from "zod";
import type { ProtectionMeta } from "./codec";

export type { StoreOperation } from "@sam-lang/spec";

/** One `store` declaration as the generated program hands it over. */
export interface StoreDefinition {
  name: string;
  provider: StoreProvider;
  schema: z.ZodTypeAny;
  /** Most records kept. Always set for `sqlite`. */
  keep?: number;
  /** Inside the workspace. Default `.sam/store/<name>.db`. */
  path?: string;
  /** Name of the variable with the encryption key. Never the key. */
  keyEnv?: string;
}

/** `[store]` of `sam.toml`: what the operator demands, whatever a program says. */
export interface StorePolicy {
  encrypt?: "sensitive" | "all";
  /** Variable with the key. It wins over the one a program names. */
  keyEnv?: string;
  /** Absolute folder for the files, instead of the project. */
  directory?: string;
  /** `false`: no step may be granted a private field. */
  allowGrants?: boolean;
}

/** What one operation is given. */
export interface StoreRequest {
  record?: unknown;
  where?: Record<string, unknown>;
  limit?: number;
  signal?: AbortSignal;
}

export type StoreErrorCode =
  | "STORE_CONFIG_ERROR"
  | "STORE_NOT_FOUND"
  | "STORE_DUPLICATE"
  | "STORE_RECORD_INVALID"
  | "STORE_PRIVATE_VALUE"
  | "STORE_SCHEMA_MISMATCH"
  | "STORE_TOO_LARGE"
  | "STORE_PROTECTION_ERROR"
  | "STORE_ERROR";

/** A failed operation. It never carries a record. */
export interface StoreError {
  code: StoreErrorCode;
  storeName: string;
  message: string;
}

/** Where records live, as text, oldest first. */
export interface Backend {
  /** The records, newest first, read only as far as the caller goes. */
  newestFirst(): Iterable<string>;
  /** Appends, indexes it under `keys` and drops what is over `keep`. */
  append(data: string, keep: number | undefined, keys?: readonly string[]): void;
  /** Whether a kept record is indexed under `key`. */
  has(key: string): boolean;
  /** Builds the index again from what is kept. */
  reindex(keys: (data: string) => readonly string[]): void;
  /** Deletes the records that match, and leaves no copy of them behind. */
  remove(matches: (data: string) => boolean): number;
  /** What a file remembers about its protection. Absent in memory. */
  protection?: { read(): ProtectionMeta | undefined; write(meta: ProtectionMeta): void };
  /** Runs `work` so that no other writer comes between its reads and writes. */
  exclusive<T>(work: () => T): T;
  close(): void;
}
