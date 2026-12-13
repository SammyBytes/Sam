import { describe, expect, test } from "bun:test";
import type { Diagnostic } from "@sam-lang/diagnostics";
import { tokenize } from "../lexer";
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
    expect(
      matchesDiagnosticCode("lint/literal-secret", "lint/literal-secret"),
    ).toBe(true);
    expect(matchesDiagnosticCode("lint/*", "lint/hardcoded-model")).toBe(true);
    expect(matchesDiagnosticCode("lint/*", "syntax")).toBe(false);
    expect(matchesDiagnosticCode("*", "anything")).toBe(true);
    expect(matchesDiagnosticCode("lint", "lint/foo")).toBe(false);
  });
});

describe("parseSuppressions", () => {
  test("reads trailing and standalone directives", () => {
    const source = [
      "agent A {",
      '  model: "x" @ignore(lint/hardcoded-model)',
      "  @ignore(lint/absurd-timeout, lint/hardcoded-model)",
      "  timeout: 7200s",
      "}",
    ].join("\n");

    expect(parseSuppressions(source)).toEqual([
      {
        line: 2,
        codes: ["lint/hardcoded-model"],
        standalone: false,
      },
      {
        line: 3,
        codes: ["lint/absurd-timeout", "lint/hardcoded-model"],
        standalone: true,
      },
    ]);
  });

  test("ignores markers inside strings and empty directives", () => {
    const source = [
      'let text = "@ignore(lint/literal-secret)"',
      '@ignore()',
      "// @ignore(lint/literal-secret)",
    ].join("\n");

    expect(parseSuppressions(source)).toEqual([]);
  });

  test("ignores markers inside a multi-line template", () => {
    const source = [
      "let text = `line one",
      "  @ignore(lint/literal-secret)",
      "` @ignore(lint/literal-secret)",
    ].join("\n");

    expect(parseSuppressions(source)).toEqual([
      {
        line: 3,
        codes: ["lint/literal-secret"],
        standalone: false,
      },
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
        'model: "x" @ignore(lint/hardcoded-model)',
        "@ignore(lint/*)",
        'api_key: "x"',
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

    expect(
      applySuppressions([fileLevel], parseSuppressions("@ignore(*)")),
    ).toEqual([fileLevel]);
  });
});

describe("tokenize with directives", () => {
  test("masks a trailing directive without changing positions", () => {
    const source = [
      "agent A {",
      '  model: "x" @ignore(lint/hardcoded-model)',
      "}",
    ].join("\n");

    const tokens = tokenize(source);

    expect(tokens.some((token) => token.type === "IDENTIFIER" && token.value === "ignore")).toBe(false);
    expect(tokens.find((token) => token.value === "model")).toMatchObject({
      line: 2,
      column: 3,
    });
  });

  test("masks a standalone directive on its own line", () => {
    const source = [
      "@ignore(lint/hardcoded-model)",
      'agent A { model: "x" }',
    ].join("\n");

    const tokens = tokenize(source);

    expect(tokens[0]).toMatchObject({ type: "AGENT", line: 2, column: 1 });
  });
});
