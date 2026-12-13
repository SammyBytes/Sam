import { describe, expect, test } from "bun:test";
import {
  createDiagnosticError,
  isDiagnosticError,
  semanticError,
  spanFromMessage,
  syntaxError,
} from "./index";

function capture(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error("Expected the call to throw");
}

describe("createDiagnosticError", () => {
  test("builds an error diagnostic and keeps the legacy message", () => {
    const error = createDiagnosticError("runtime/agent-not-found", "Agent 'X' is missing", {
      span: {
        start: { line: 2, column: 3 },
        end: { line: 2, column: 9 },
      },
      help: "Declare the agent.",
      message: "AgentError: Agent 'X' is missing",
    });

    expect(error.diagnostic.code).toBe("runtime/agent-not-found");
    expect(error.diagnostic.severity).toBe("error");
    expect(error.diagnostic.span).toEqual({
      start: { line: 2, column: 3 },
      end: { line: 2, column: 9 },
    });
    expect(error.diagnostic.help).toBe("Declare the agent.");
    expect(error.message).toBe("AgentError: Agent 'X' is missing");
  });
});

describe("syntaxError", () => {
  test("always throws a syntax diagnostic", () => {
    const error = capture(() => syntaxError("unexpected '}'"));

    expect(isDiagnosticError(error)).toBe(true);
    if (!isDiagnosticError(error)) return;

    expect(error.diagnostic.code).toBe("syntax");
    expect(error.diagnostic.severity).toBe("error");
    expect(error.message).toBe("unexpected '}'");
    expect(error.diagnostic.span).toBeUndefined();
  });

  test("reads a location from the legacy message", () => {
    const error = capture(() =>
      syntaxError("SyntaxError: Unexpected token at line 3, column 5"),
    );

    expect(isDiagnosticError(error)).toBe(true);
    if (!isDiagnosticError(error)) return;

    expect(error.diagnostic.message).toBe("Unexpected token");
    expect(error.diagnostic.span).toEqual({
      start: { line: 3, column: 5 },
      end: { line: 3, column: 6 },
    });
    expect(error.message).toBe("SyntaxError: Unexpected token at line 3, column 5");
  });
});

describe("semanticError", () => {
  test("always throws a semantic diagnostic", () => {
    const error = capture(() => semanticError("duplicate name"));

    expect(isDiagnosticError(error)).toBe(true);
    if (!isDiagnosticError(error)) return;

    expect(error.diagnostic.code).toBe("semantic");
    expect(error.diagnostic.severity).toBe("error");
    expect(error.message).toBe("duplicate name");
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
