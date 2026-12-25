/** Contract of `api`, an HTTP call Sam makes itself. */

export const API_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

export type ApiMethod = (typeof API_METHODS)[number];

export const API_DEFAULTS = { timeoutMs: 30_000, retries: 0, maxCalls: 100 } as const;
