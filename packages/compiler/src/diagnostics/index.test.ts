import { describe, expect, test } from "bun:test";
import { isDiagnosticError } from "@sam-lang/diagnostics";
import { Parser } from "../parser";
import { tokenize } from "../lexer";
import { semanticError, spanFromMessage, syntaxError } from "./index";

function capture(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error("Expected the call to throw");
}

describe("compiler diagnostics", () => {
  test("turns a lexer error into a syntax diagnostic with a span", () => {
    const error = capture(() => tokenize("@"));

    expect(isDiagnosticError(error)).toBe(true);
    if (!isDiagnosticError(error)) return;

    expect(error.message).toBe("Unexpected character '@' at line 1, column1");
    expect(error.diagnostic.code).toBe("syntax");
    expect(error.diagnostic.severity).toBe("error");
    expect(error.diagnostic.message).toBe("Unexpected character '@'");
    expect(error.diagnostic.span).toEqual({
      start: { line: 1, column: 1 },
      end: { line: 1, column: 2 },
    });
  });

  test("turns a parser error into a syntax diagnostic", () => {
    const error = capture(() => new Parser(tokenize("agent {")).parse());

    expect(isDiagnosticError(error)).toBe(true);
    if (!isDiagnosticError(error)) return;

    expect(error.message).toContain("SyntaxError:");
    expect(error.diagnostic.code).toBe("syntax");
    expect(error.diagnostic.span).toBeDefined();
    expect(error.diagnostic.message).not.toContain("line");
  });

  test("turns a validator error into a semantic diagnostic", () => {
    const source = [
      "provider Main {",
      '  protocol: "openai-compatible",',
      '  base_url: "https://example.test",',
      '  api_key: env("TEST_KEY")',
      "}",
    ].join("\n");

    const error = capture(() => new Parser(tokenize(source)).parse());

    expect(isDiagnosticError(error)).toBe(true);
    if (!isDiagnosticError(error)) return;

    expect(error.message).toBe(
      "SemanticError: Provider 'Main' declared but not used by any agent.",
    );
    expect(error.diagnostic.code).toBe("semantic");
    expect(error.diagnostic.message).toBe(
      "Provider 'Main' declared but not used by any agent.",
    );
  });
});

describe("spanFromMessage", () => {
  test("reads line and column", () => {
    expect(spanFromMessage("Failure at line 4, column 12")).toEqual({
      start: { line: 4, column: 12 },
      end: { line: 4, column: 13 },
    });
  });

  test("reads a line with a missing space before column", () => {
    expect(spanFromMessage("Failure at line 2, column7")).toEqual({
      start: { line: 2, column: 7 },
      end: { line: 2, column: 8 },
    });
  });

  test("defaults the column to 1", () => {
    expect(spanFromMessage("ValidationError in check 'Build' (line 9)")).toEqual({
      start: { line: 9, column: 1 },
      end: { line: 9, column: 2 },
    });
  });

  test("returns undefined without a line", () => {
    expect(spanFromMessage("Provider is unused.")).toBeUndefined();
  });
});

describe("diagnostic helpers", () => {
  test("syntaxError always throws a syntax diagnostic", () => {
    const error = capture(() => syntaxError("unexpected '}'"));

    expect(isDiagnosticError(error)).toBe(true);
    if (!isDiagnosticError(error)) return;

    expect(error.diagnostic.code).toBe("syntax");
    expect(error.diagnostic.severity).toBe("error");
    expect(error.message).toBe("unexpected '}'");
    expect(error.diagnostic.span).toBeUndefined();
  });

  test("semanticError always throws a semantic diagnostic", () => {
    const error = capture(() => semanticError("duplicate name"));

    expect(isDiagnosticError(error)).toBe(true);
    if (!isDiagnosticError(error)) return;

    expect(error.diagnostic.code).toBe("semantic");
    expect(error.diagnostic.severity).toBe("error");
    expect(error.message).toBe("duplicate name");
  });

  test("a parser syntax error stops parsing the remaining source", () => {
    const source = [
      "provider Main {",
      "  protocol: \"openai-compatible\",",
      "  base_url: \"https://example.test\",",
      "  api_key: env(\"TEST_KEY\"),",
      "  unknown_property: true",
      "}",
      "agent Reviewer {",
      "  provider: Main,",
      "  model: \"test\"",
      "}",
    ].join("\n");

    const error = capture(() => new Parser(tokenize(source)).parse());

    expect(isDiagnosticError(error)).toBe(true);
    if (!isDiagnosticError(error)) return;

    expect(error.diagnostic.code).toBe("syntax");
    expect(error.diagnostic.message).toContain("provider 'Main'");
    expect(error.diagnostic.span).toBeDefined();
  });
});
