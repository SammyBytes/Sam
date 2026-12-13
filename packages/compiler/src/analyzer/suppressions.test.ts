import { describe, expect, test } from "bun:test";
import type { Diagnostic } from "@sam-lang/diagnostics";
import { applySuppressions, parseSuppressions } from "./suppressions";
import { matchesDiagnosticCode } from "./codes";

function diagnostic(
  code: string,
  line: number,
  severity: Diagnostic["severity"] = "warning",
): Diagnostic {
  return {
    code,
    severity,
    message: code,
    span: {
      start: { line, column: 1 },
      end: { line, column: 2 },
    },
  };
}

describe("matchesDiagnosticCode", () => {
  test("matches exact codes, namespaces and the wildcard", () => {
    expect(matchesDiagnosticCode("lint/literal-secret", "lint/literal-secret")).toBe(true);
    expect(matchesDiagnosticCode("lint/*", "lint/hardcoded-model")).toBe(true);
    expect(matchesDiagnosticCode("lint/*", "syntax")).toBe(false);
    expect(matchesDiagnosticCode("*", "anything")).toBe(true);
    expect(matchesDiagnosticCode("lint", "lint/foo")).toBe(false);
  });
});

describe("parseSuppressions", () => {
  test("reads same-line and next-line directives", () => {
    const source = [
      "agent A {",
      '  model: "x" // sam-ignore lint/hardcoded-model',
      "  // sam-ignore-next-line lint/absurd-timeout, lint/hardcoded-model",
      "  timeout: 7200s",
      "}",
    ].join("\n");

    expect(parseSuppressions(source)).toEqual([
      { line: 2, codes: ["lint/hardcoded-model"], nextLine: false },
      {
        line: 3,
        codes: ["lint/absurd-timeout", "lint/hardcoded-model"],
        nextLine: true,
      },
    ]);
  });

  test("ignores markers inside strings and directives without codes", () => {
    const source = [
      'let text = "// sam-ignore lint/literal-secret"',
      "// sam-ignore",
      "// sam-ignore-next-line",
    ].join("\n");

    expect(parseSuppressions(source)).toEqual([]);
  });

  test("recognizes a comment after a multi-line template", () => {
    const source = [
      "let text = `line one",
      '  // sam-ignore lint/literal-secret',
      "` // sam-ignore lint/literal-secret",
    ].join("\n");

    expect(parseSuppressions(source)).toEqual([
      { line: 3, codes: ["lint/literal-secret"], nextLine: false },
    ]);
  });
});

describe("applySuppressions", () => {
  test("drops only the matching code on the target line", () => {
    const diagnostics = [
      diagnostic("lint/hardcoded-model", 2),
      diagnostic("lint/absurd-timeout", 2),
      diagnostic("lint/literal-secret", 4, "error"),
    ];
    const directives = parseSuppressions(
      [
        "// line 1",
        'model: "x" // sam-ignore lint/hardcoded-model',
        "// sam-ignore-next-line lint/*",
      ].join("\n"),
    );

    expect(applySuppressions(diagnostics, directives)).toEqual([
      diagnostic("lint/absurd-timeout", 2),
    ]);
  });

  test("keeps diagnostics without a span", () => {
    const fileLevel: Diagnostic = {
      code: "lint/literal-secret",
      severity: "error",
      message: "file-level",
    };

    expect(applySuppressions([fileLevel], parseSuppressions("// sam-ignore *"))).toEqual([
      fileLevel,
    ]);
  });
});
