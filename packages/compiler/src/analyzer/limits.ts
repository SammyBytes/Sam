/**
 * Thresholds shared by the lint rules.
 *
 * @remarks
 * Each value is a heuristic, not a language limit. They exist to catch values
 * that are almost certainly a mistake and can be lifted with a project
 * configuration or an `@ignore(...)` directive.
 */

/** One hour, the threshold above which a declared timeout is suspicious. */
export const ABSURD_TIMEOUT_MS = 60 * 60 * 1000;

/** Output budgets above this exceed what mainstream models can emit. */
export const MAX_TOKENS_CEILING = 200_000;

/** Below this, an answer cannot carry a schema-shaped JSON object. */
export const MAX_TOKENS_FLOOR = 64;

/**
 * Minimum budget for medium or high reasoning.
 *
 * @remarks
 * Reasoning tokens are counted against `max_tokens`; a smaller budget can be
 * consumed before the model emits its answer.
 */
export const REASONING_TOKEN_FLOOR = 512;
