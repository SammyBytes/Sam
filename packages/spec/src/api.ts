/** Contract of `api`, an HTTP call Sam makes itself. */

export const API_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

export type ApiMethod = (typeof API_METHODS)[number];

export const API_DEFAULTS = { timeoutMs: 30_000, retries: 0, maxCalls: 100 } as const;

/** Whether a base URL may carry data: `https`, or `http` on this machine. */
export function isSafeBaseUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash) return false;
  return url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
}
