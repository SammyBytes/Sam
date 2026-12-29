import type { StoreProvider } from "@sam-lang/spec";
import type z from "zod";

export type { StoreOperation } from "@sam-lang/spec";

/** One `store` declaration as the generated program hands it over. */
export interface StoreDefinition {
  name: string;
  provider: StoreProvider;
  schema: z.ZodTypeAny;
  /** Most records kept. Always set for `sqlite`. */
  keep?: number;
  unique?: string;
  /** Inside the workspace. Default `.sam/store/<name>.db`. */
  path?: string;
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
  | "STORE_SCHEMA_MISMATCH"
  | "STORE_TOO_LARGE"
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
  /** Appends and drops what is over `keep`. */
  append(data: string, keep: number | undefined): void;
  /** Runs `work` so that no other writer comes between its reads and writes. */
  exclusive<T>(work: () => T): T;
  close(): void;
}
