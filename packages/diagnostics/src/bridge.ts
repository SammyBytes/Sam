import { DiagnosticError } from "./error";
import type { SourceSpan } from "./types";

/** Options for {@link createDiagnosticError}. */
export interface CreateDiagnosticErrorOptions {
  /** Primary location. */
  span?: SourceSpan;
  /** Optional actionable suggestion. */
  help?: string;
  /** Original error, if this diagnostic wraps one. */
  cause?: unknown;
  /**
   * Legacy human message override.
   *
   * @remarks
   * Producers migrating from plain `Error` pass their previous text so callers
   * and tests keep working while the structured diagnostic is adopted.
   */
  message?: string;
}

/**
 * Builds an `error` diagnostic without throwing it.
 *
 * @remarks
 * This is the shared bridge for every producer. The compiler uses
 * {@link syntaxError} and {@link semanticError}; runtime and analyzer code can
 * use this factory directly to avoid duplicating the severity and shorthand.
 *
 * @param code - Stable diagnostic code, for example `runtime/agent-not-found`.
 * @param message - Structured message. It must not embed a location.
 * @param options - Span, help, cause and legacy message override.
 */
export function createDiagnosticError(
  code: string,
  message: string,
  options: CreateDiagnosticErrorOptions = {},
): DiagnosticError {
  return new DiagnosticError(
    {
      code,
      severity: "error",
      message,
      ...(options.span ? { span: options.span } : {}),
      ...(options.help ? { help: options.help } : {}),
    },
    {
      ...(options.message === undefined ? {} : { message: options.message }),
      ...(options.cause === undefined ? {} : { cause: options.cause }),
    },
  );
}

/**
 * Throws a syntax diagnostic while preserving the legacy message.
 *
 * @param message - Existing human-readable message, optionally with a location.
 * @param span - Explicit location. When omitted, it is read from `message`.
 */
export function syntaxError(message: string, span?: SourceSpan): never {
  throw createDiagnosticError("syntax", cleanMessage(message), {
    span: span ?? spanFromMessage(message),
    message,
  });
}

/**
 * Throws a semantic diagnostic while preserving the legacy message.
 *
 * @param message - Existing human-readable message, optionally with a location.
 * @param span - Explicit location. When omitted, it is read from `message`.
 */
export function semanticError(message: string, span?: SourceSpan): never {
  throw createDiagnosticError("semantic", cleanMessage(message), {
    span: span ?? spanFromMessage(message),
    message,
  });
}

/**
 * Extracts `line N[, column M]` from a message.
 *
 * @param message - Message that may contain a location.
 * @returns A one-character span, or `undefined` when no line is present.
 */
export function spanFromMessage(message: string): SourceSpan | undefined {
  const match = /line +(\d+)(?:, *column *(\d+))?/i.exec(message);
  if (!match) return undefined;

  const line = Number(match[1]);
  const column = Number(match[2] ?? 1);

  return {
    start: { line, column },
    end: { line, column: column + 1 },
  };
}

function cleanMessage(message: string): string {
  return message
    .replace(/^(?:SyntaxError|SemanticError): ?/i, "")
    .replace(/^ValidationError ?/i, "")
    .replace(/ ?at line \d+(?:, ?column ?\d+)?/gi, "")
    .replace(/ ?\(line \d+\)/gi, "")
    .replace(/ ?line \d+(?:, ?column ?\d+)?/gi, "")
    .replace(/ ?column ?\d+/gi, "")
    .trim();
}
