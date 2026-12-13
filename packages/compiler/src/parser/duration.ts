import { semanticError } from "@sam-lang/diagnostics";
import type { Token } from "../lexer/tokens";

/** Largest accepted timeout: 24 hours. */
export const MAX_TIMEOUT_MS = 24 * 60 * 60 * 1000;
/** Bare numbers are seconds; anything above this is almost certainly intended as ms. */
export const MAX_BARE_TIMEOUT_SECONDS = 3600;

/**
 * Converts a lexer duration token (`60s`, `500ms`) to milliseconds.
 *
 * @param raw - Token value, for example `"60s"`.
 * @param token - Token used to report the source position on failure.
 */
export function parseDuration(raw: string, token: Token): number {
  const match = /^(\d+(?:\.\d+)?)(ms|s)$/.exec(raw);
  if (!match) {
    semanticError(
      `SyntaxError: Invalid duration '${raw}' at line ${token.line}, column ${token.column}. Use '60s' or '500ms'.`,
    );
  }

  const amount = Number(match[1]);
  return match[2] === "ms" ? amount : amount * 1000;
}

/** Minimal shape shared by agent and check timeout properties. */
export interface TimeoutCandidate {
  type: string;
  value: unknown;
}

/**
 * Resolves a timeout property to milliseconds.
 *
 * @remarks
 * Durations (`60s`, `500ms`) are exact. Bare numbers are seconds and are capped
 * at {@link MAX_BARE_TIMEOUT_SECONDS}, because `timeout: 120000` almost always
 * means milliseconds. The resolved value is capped at {@link MAX_TIMEOUT_MS}.
 *
 * @param value - Parsed property value.
 * @param token - Declaration token used to name the source in errors.
 * @param context - Human-readable location, for example `in agent 'Fixer'`.
 * @returns The timeout in milliseconds.
 */
export function resolveTimeoutMs(
  value: TimeoutCandidate,
  token: Token,
  context: string,
): number {
  const prefix = `ValidationError ${context} (line ${token.line})`;

  if (value.type === "DurationLiteral") {
    const ms = value.value as number;
    if (!Number.isFinite(ms) || ms < 1 || ms > MAX_TIMEOUT_MS) {
      semanticError(
        `${prefix}: 'timeout' must be between 1ms and 24h (got ${ms}ms).`,
      );
    }
    return ms;
  }

  if (value.type === "NumberLiteral") {
    const seconds = value.value as number;
    if (!Number.isFinite(seconds) || seconds <= 0) {
      semanticError(
        `${prefix}: 'timeout' must be a positive number of seconds.`,
      );
    }
    if (seconds > MAX_BARE_TIMEOUT_SECONDS) {
      semanticError(
        `${prefix}: 'timeout: ${seconds}' means ${seconds} seconds (${Math.round(seconds / 3600)}h). Add an explicit unit, for example 'timeout: ${seconds}ms' or 'timeout: ${seconds}s'.`,
      );
    }
    return seconds * 1000;
  }

  semanticError(
    `${prefix}: 'timeout' must be a duration like '60s' or '500ms', or a number of seconds.`,
  );
}
