import {
  DiagnosticError,
  type SourceSpan,
} from "@sam-lang/diagnostics";

/**
 * Throws a syntax diagnostic while preserving the legacy message.
 *
 * @param message - Existing human-readable message, optionally with a location.
 * @param span - Explicit location. When omitted, it is read from `message`.
 */
export function syntaxError(message: string, span?: SourceSpan): never {
  throw diagnostic("syntax", message, span);
}

/**
 * Throws a semantic diagnostic while preserving the legacy message.
 *
 * @param message - Existing human-readable message, optionally with a location.
 * @param span - Explicit location. When omitted, it is read from `message`.
 */
export function semanticError(message: string, span?: SourceSpan): never {
  throw diagnostic("semantic", message, span);
}

/**
 * Extracts `line N[, column M]` from a message.
 *
 * @param message - Message that may contain a location.
 * @returns A one-character span, or `undefined` when no line is present.
 */
export function spanFromMessage(message: string): SourceSpan | undefined {
  const match = /line\s+(\d+)(?:,\s*column\s*(\d+))?/i.exec(message);
  if (!match) return undefined;

  const line = Number(match[1]);
  const column = Number(match[2] ?? 1);

  return {
    start: { line, column },
    end: { line, column: column + 1 },
  };
}

function diagnostic(
  code: string,
  message: string,
  span: SourceSpan | undefined,
): DiagnosticError {
  return new DiagnosticError(
    {
      code,
      severity: "error",
      message: cleanMessage(message),
      span: span ?? spanFromMessage(message),
    },
    { message },
  );
}

function cleanMessage(message: string): string {
  return message
    .replace(/^(?:SyntaxError|SemanticError):\s*/i, "")
    .replace(/^ValidationError\s*/i, "")
    .replace(/\s+at\s+line\s+\d+(?:,\s*column\s*\d+)?/gi, "")
    .replace(/\s*\(line\s+\d+\)/gi, "")
    .replace(/\s+line\s+\d+(?:,\s*column\s*\d+)?/gi, "")
    .replace(/\s+column\s*\d+/gi, "")
    .trim();
}
