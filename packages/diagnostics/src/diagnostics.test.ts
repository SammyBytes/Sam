import { describe, expect, test } from "bun:test";
import {
  DiagnosticError,
  createDiagnosticReport,
  emptySummary,
  formatDiagnostic,
  isDiagnosticError,
  sortDiagnostics,
  summarizeDiagnostics,
  type Diagnostic,
} from "./index";

const located: Diagnostic = {
  code: "syntax/unexpected-token",
  severity: "error",
  message: "Unexpected token '}'",
  span: {
    start: { line: 3, column: 5 },
    end: { line: 3, column: 6 },
  },
};

const fileLevel: Diagnostic = {
  code: "semantic/provider-unused",
  severity: "warning",
  message: "Provider 'Main' is declared but never used",
};

describe("formatDiagnostic", () => {
  test("formats a located diagnostic with its file", () => {
    expect(formatDiagnostic(located, { file: "review.sb" })).toBe(
      "review.sb:3:5: error [syntax/unexpected-token]: Unexpected token '}'",
    );
  });

  test("formats a file-level diagnostic without a span", () => {
    expect(formatDiagnostic(fileLevel, { file: "review.sb" })).toBe(
      "review.sb: warning [semantic/provider-unused]: Provider 'Main' is declared but never used",
    );
  });

  test("formats help and related notes", () => {
    const diagnostic: Diagnostic = {
      ...located,
      help: "expected an agent name",
      related: [
        {
          message: "declared here",
          span: { start: { line: 1, column: 1 }, end: { line: 1, column: 7 } },
        },
        { message: "see the provider", file: "providers.sb" },
      ],
    };

    expect(formatDiagnostic(diagnostic, { file: "review.sb" })).toBe(
      [
        "review.sb:3:5: error [syntax/unexpected-token]: Unexpected token '}'",
        "  help: expected an agent name",
        "  note: declared here (1:1)",
        "  note: providers.sb: see the provider",
      ].join("\n"),
    );
  });

  test("can omit related notes", () => {
    const diagnostic: Diagnostic = {
      ...located,
      related: [{ message: "declared here" }],
    };

    expect(
      formatDiagnostic(diagnostic, { file: "review.sb", includeRelated: false }),
    ).toBe(
      "review.sb:3:5: error [syntax/unexpected-token]: Unexpected token '}'",
    );
  });
});

describe("sortDiagnostics", () => {
  test("orders by line, column, code and message without mutating input", () => {
    const later: Diagnostic = {
      code: "lint/b",
      severity: "warning",
      message: "later",
      span: { start: { line: 9, column: 1 }, end: { line: 9, column: 2 } },
    };
    const earlier: Diagnostic = {
      code: "lint/a",
      severity: "warning",
      message: "earlier",
      span: { start: { line: 2, column: 8 }, end: { line: 2, column: 9 } },
    };
    const input = [later, fileLevel, earlier];

    const sorted = sortDiagnostics(input);

    expect(sorted).toEqual([fileLevel, earlier, later]);
    expect(input).toEqual([later, fileLevel, earlier]);
  });
});

describe("summarizeDiagnostics", () => {
  test("counts every severity and starts from zero", () => {
    expect(emptySummary()).toEqual({
      error: 0,
      warning: 0,
      info: 0,
      hint: 0,
    });

    expect(
      summarizeDiagnostics([
        located,
        fileLevel,
        { code: "lint/x", severity: "info", message: "info" },
        { code: "lint/y", severity: "hint", message: "hint" },
      ]),
    ).toEqual({ error: 1, warning: 1, info: 1, hint: 1 });
  });
});

describe("createDiagnosticReport", () => {
  test("builds a versioned report with sorted diagnostics and summary", () => {
    const report = createDiagnosticReport([
      { file: "review.sb", diagnostics: [located, fileLevel] },
    ]);

    expect(report.version).toBe(1);
    expect(report.files[0]?.file).toBe("review.sb");
    expect(report.files[0]?.diagnostics).toEqual([fileLevel, located]);
    expect(report.summary).toEqual({
      error: 1,
      warning: 1,
      info: 0,
      hint: 0,
    });
    expect(JSON.parse(JSON.stringify(report))).toEqual(report);
  });
});

describe("DiagnosticError", () => {
  test("uses the formatted diagnostic as its message", () => {
    const error = new DiagnosticError(located);

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("DiagnosticError");
    expect(error.message).toBe(
      "3:5: error [syntax/unexpected-token]: Unexpected token '}'",
    );
    expect(error.diagnostic).toBe(located);
    expect(isDiagnosticError(error)).toBe(true);
  });

  test("accepts a legacy message and a cause", () => {
    const cause = new Error("parser stopped");
    const error = new DiagnosticError(located, {
      message: "SyntaxError: Unexpected token '}' at line 3, column 5",
      cause,
    });

    expect(error.message).toBe(
      "SyntaxError: Unexpected token '}' at line 3, column 5",
    );
    expect(error.cause).toBe(cause);
  });

  test("does not classify unrelated values as diagnostic errors", () => {
    expect(isDiagnosticError(new Error("nope"))).toBe(false);
    expect(isDiagnosticError(null)).toBe(false);
    expect(isDiagnosticError({ name: "DiagnosticError" })).toBe(false);
  });
});
