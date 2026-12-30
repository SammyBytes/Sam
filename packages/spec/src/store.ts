/** Contract of `store`, records a flow keeps between runs. */

export const STORE_PROVIDERS = ["memory", "sqlite"] as const;

export type StoreProvider = (typeof STORE_PROVIDERS)[number];

export const STORE_OPERATIONS = ["append", "latest", "last", "count"] as const;

export type StoreOperation = (typeof STORE_OPERATIONS)[number];

export const STORE_LIMITS = {
  /** Most records `keep` accepts. */
  keep: 1_000_000,
  /** Largest `n` of `last(n)`. */
  last: 1000,
  recordBytes: 64 * 1024,
  readBytes: 1024 * 1024,
} as const;
