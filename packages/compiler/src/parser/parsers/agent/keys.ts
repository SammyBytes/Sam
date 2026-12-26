/** Closed sets of words an agent declaration accepts. */

export const PERMISSION_KEYS = new Set([
  "allowed_models",
  "allow_writes",
  "allow_paths",
  "allow_commands",
  "allow_web",
  "auth",
]);

/** Property names accepted inside a `permissions` block. */
export const PERMISSION_PROPERTIES: readonly string[] = Object.freeze([
  ...PERMISSION_KEYS,
]);

/** Values accepted by `permissions { auth: ... }`. */
export const PERMISSION_AUTH_VALUES = ["session", "api_key"] as const;

export const REASONING_EFFORTS = ["low", "medium", "high"] as const;

/** Values accepted by `reasoning_effort`. */
export const REASONING_EFFORT_VALUES: readonly string[] = REASONING_EFFORTS;
