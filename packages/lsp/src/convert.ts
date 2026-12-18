import type { Diagnostic, SourceSpan } from "@sam-lang/diagnostics";
import {
  LspDiagnosticSeverity,
  type LspDiagnostic,
  type Position,
  type Range,
} from "./protocol";

/** Converts a 1-based UTF-16 source span to a 0-based LSP range. */
export function spanToRange(span: SourceSpan): Range {
  return {
    start: { line: span.start.line - 1, character: span.start.column - 1 },
    end: { line: span.end.line - 1, character: span.end.column - 1 },
  };
}

/** Converts a shared diagnostic to the LSP diagnostic shape. */
export function diagnosticToLsp(diagnostic: Diagnostic): LspDiagnostic {
  const range: Range = diagnostic.span
    ? spanToRange(diagnostic.span)
    : {
        start: { line: 0, character: 0 },
        end: { line: 0, character: 0 },
      };

  return {
    range,
    severity: severityToLsp(diagnostic.severity),
    code: diagnostic.code,
    source: "sam",
    message: diagnostic.help
      ? `${diagnostic.message}\n${diagnostic.help}`
      : diagnostic.message,
  };
}

function severityToLsp(severity: Diagnostic["severity"]): number {
  switch (severity) {
    case "error":
      return LspDiagnosticSeverity.Error;
    case "warning":
      return LspDiagnosticSeverity.Warning;
    case "info":
      return LspDiagnosticSeverity.Information;
    case "hint":
      return LspDiagnosticSeverity.Hint;
  }
}

/** Returns `true` when `position` is inside the half-open range. */
export function containsPosition(range: Range, position: Position): boolean {
  return (
    comparePositions(range.start, position) <= 0 &&
    comparePositions(position, range.end) < 0
  );
}

/** Compares two LSP positions lexicographically. */
export function comparePositions(left: Position, right: Position): number {
  if (left.line !== right.line) return left.line - right.line;
  return left.character - right.character;
}

/** Returns the range that covers the entire document text. */
export function fullDocumentRange(text: string): Range {
  const lines = text.split("\n");
  const lastLine = lines.length - 1;
  // A trailing `\r` belongs to a CRLF line terminator, not to line content.
  const lastLineText = (lines[lastLine] ?? "").replace(/\r$/, "");
  return {
    start: { line: 0, character: 0 },
    end: { line: lastLine, character: lastLineText.length },
  };
}
