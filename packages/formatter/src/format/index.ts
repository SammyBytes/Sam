import { Parser, tokenize } from "@sam-lang/compiler";
import { formatProgram } from "./declarations";
import { lineStarts, scanTrivia } from "./source";
import { Writer } from "./writer";
import type { FormatContext } from "./core";

/**
 * Formats Sam source code.
 *
 * @remarks
 * The source is parsed first, so invalid programs are rejected instead of
 * being partially rewritten. Comments and `@ignore(...)` directives are
 * preserved. The result is deterministic and idempotent.
 *
 * @param source - Original `.sb` text.
 * @returns Canonical `.sb` text with one trailing newline.
 * @throws {@link DiagnosticError} when the source cannot be parsed.
 */
export function formatSource(source: string): string {
  const tokens = tokenize(source);
  new Parser(tokens).parse();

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
  return writer.finish();
}

/** Returns `true` when the source is already in canonical form. */
export function isFormatted(source: string): boolean {
  return formatSource(source) === source;
}
