import { Parser, tokenize, type ProgramNode } from "@sam-lang/compiler";
import { formatProgram } from "./declarations";
import { lineStarts, scanTrivia } from "./source";
import { FormatterInvariantError, sameAst } from "./verify";
import { Writer } from "./writer";
import type { FormatContext } from "./core";

/**
 * Formats Sam source code.
 *
 * @remarks
 * The source is parsed with `parseOnly()`, so semantic errors such as
 * undeclared types or unused providers do not block formatting. Syntax errors
 * are still rejected instead of being partially rewritten. Comments and
 * `@ignore(...)` directives are preserved. The result is deterministic and
 * idempotent.
 *
 * The formatted text is parsed again and compared with the original AST. A
 * mismatch means the printer is broken, so it throws
 * {@link FormatterInvariantError} instead of returning corrupted source.
 *
 * @param source - Original `.sb` text.
 * @returns Canonical `.sb` text with one trailing newline.
 * @throws {@link DiagnosticError} when the source has a syntax error.
 * @throws {@link FormatterInvariantError} when the output fails verification.
 */
export function formatSource(source: string): string {
  const tokens = tokenize(source);
  const program = new Parser(tokens).parseOnly();

  const writer = new Writer();
  const context: FormatContext = {
    source,
    tokens,
    trivia: scanTrivia(source),
    tokenIndex: 0,
    triviaIndex: 0,
    writer,
    lineStarts: lineStarts(source),
    lastLine: 0,
  };

  formatProgram(context);
  const formatted = writer.finish();
  verifyOutput(program, formatted);
  return formatted;
}

/** Re-parses the output and rejects any printer that changes the AST. */
function verifyOutput(program: ProgramNode, formatted: string): void {
  let reparsed: ProgramNode;

  try {
    reparsed = new Parser(tokenize(formatted)).parseOnly();
  } catch (error) {
    throw new FormatterInvariantError(
      "Formatter produced output that the parser rejects",
      { cause: error },
    );
  }

  if (!sameAst(program, reparsed)) {
    throw new FormatterInvariantError(
      "Formatter changed the program AST while printing",
    );
  }
}

/** Returns `true` when the source is already in canonical form. */
export function isFormatted(source: string): boolean {
  return formatSource(source) === source;
}
