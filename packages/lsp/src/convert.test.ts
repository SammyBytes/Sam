import { describe, expect, test } from "bun:test";
import type { Diagnostic } from "@sam-lang/diagnostics";
import {
  comparePositions,
  containsPosition,
  diagnosticToLsp,
  fullDocumentRange,
  spanToRange,
} from "./convert";

describe("spanToRange", () => {
  test("converts 1-based UTF-16 positions to 0-based LSP positions", () => {
    expect(
      spanToRange({
        start: { line: 3, column: 5 },
        end: { line: 3, column: 12 },
      }),
    ).toEqual({
      start: { line: 2, character: 4 },
      end: { line: 2, character: 11 },
    });
  });

  test("keeps a zero-width span zero-width", () => {
    const position = { line: 1, column: 1 };
    expect(spanToRange({ start: position, end: position })).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 0, character: 0 },
    });
  });

  test("keeps UTF-16 code-unit columns, including astral characters", () => {
    const range = spanToRange({
      start: { line: 1, column: 1 },
      end: { line: 1, column: 13 },
    });
    expect(range.end.character).toBe(12);
  });
});

describe("diagnosticToLsp", () => {
  const base: Diagnostic = {
    code: "lint/example",
    severity: "warning",
    message: "Something is off.",
  };

  test("maps a shared diagnostic without a span to the document start", () => {
    expect(diagnosticToLsp(base)).toEqual({
      range: {
        start: { line: 0, character: 0 },
        end: { line: 0, character: 0 },
      },
      severity: 2,
      code: "lint/example",
      source: "sam",
      message: "Something is off.",
    });
  });

  test("converts the span and appends help on a second line", () => {
    expect(
      diagnosticToLsp({
        ...base,
        severity: "error",
        span: {
          start: { line: 2, column: 3 },
          end: { line: 2, column: 8 },
        },
        help: "Do the other thing.",
      }),
    ).toEqual({
      range: {
        start: { line: 1, character: 2 },
        end: { line: 1, character: 7 },
      },
      severity: 1,
      code: "lint/example",
      source: "sam",
      message: "Something is off.\nDo the other thing.",
    });
  });

  test("maps every severity to its LSP constant", () => {
    const severities = ["error", "warning", "info", "hint"] as const;
    const expected = [1, 2, 3, 4];
    for (const [index, severity] of severities.entries()) {
      expect(diagnosticToLsp({ ...base, severity }).severity).toBe(
        expected[index],
      );
    }
  });
});

describe("position helpers", () => {
  test("comparePositions orders line first and character second", () => {
    expect(
      comparePositions({ line: 1, character: 5 }, { line: 2, character: 0 }),
    ).toBeLessThan(0);
    expect(
      comparePositions({ line: 1, character: 5 }, { line: 1, character: 6 }),
    ).toBeLessThan(0);
    expect(
      comparePositions({ line: 1, character: 5 }, { line: 1, character: 5 }),
    ).toBe(0);
  });

  test("containsPosition uses a half-open range", () => {
    const range = {
      start: { line: 1, character: 2 },
      end: { line: 1, character: 5 },
    };
    expect(containsPosition(range, { line: 1, character: 2 })).toBe(true);
    expect(containsPosition(range, { line: 1, character: 4 })).toBe(true);
    expect(containsPosition(range, { line: 1, character: 5 })).toBe(false);
    expect(containsPosition(range, { line: 1, character: 1 })).toBe(false);
    expect(containsPosition(range, { line: 0, character: 3 })).toBe(false);
  });
});

describe("fullDocumentRange", () => {
  test("returns a zero range for empty text", () => {
    expect(fullDocumentRange("")).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 0, character: 0 },
    });
  });

  test("ends at the last line without a final newline", () => {
    expect(fullDocumentRange("schema S {\n  text: string\n}")).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 2, character: 1 },
    });
  });

  test("ends at the empty line after a trailing newline", () => {
    expect(fullDocumentRange("schema S {\n  text: string\n}\n")).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 3, character: 0 },
    });
  });

  test("does not count a trailing carriage return in CRLF text", () => {
    expect(fullDocumentRange("schema S {\r\n  text: string\r\n}")).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 2, character: 1 },
    });
    expect(fullDocumentRange("first\r\nsecond\r")).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 1, character: 6 },
    });
  });

  test("counts UTF-16 code units for astral characters", () => {
    expect(fullDocumentRange("🤖")).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 0, character: 2 },
    });
  });
});
