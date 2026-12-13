import type { SourceSpan } from "@sam-lang/diagnostics";
import type { Token } from "../lexer/tokens";

/**
 * Builds a half-open span from two tokens.
 *
 * @remarks
 * `start` is the first character of `start`. `end` is the first character after
 * `end`, so the token text is included in full. Strings are widened by their
 * quotes because the lexer stores the unquoted value.
 *
 * @param start - First token in the span.
 * @param end - Last token in the span. Defaults to `start`.
 */
export function spanFrom(start: Token, end: Token = start): SourceSpan {
  return {
    start: { line: start.line, column: start.column },
    end: { line: end.line, column: end.column + tokenWidth(end) },
  };
}

/** Characters a token occupies in the source, including its delimiters. */
function tokenWidth(token: Token): number {
  const length = token.value.length;

  switch (token.type) {
    case "STRING":
      return length + 2;
    default:
      return Math.max(length, 1);
  }
}
