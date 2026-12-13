import { describe, expect, test } from "bun:test";
import { Parser } from "../parser";
import { tokenize } from "../lexer";
import { analyze } from "./index";

function parse(source: string) {
  return new Parser(tokenize(source)).parse();
}

describe("analyze", () => {
  test("reports literal secrets, hardcoded models and absurd timeouts", () => {
    const program = parse(
      [
        "provider Main {",
        '  protocol: "openai-compatible",',
        '  base_url: "https://example.test",',
        '  api_key: "sk-live-secret",',
        "  strict_schema: true",
        "}",
        "",
        "agent Reviewer {",
        "  provider: Main,",
        '  model: "gpt-test",',
        "  timeout: 7200s",
        "}",
      ].join("\n"),
    );

    const diagnostics = analyze(program);

    expect(diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
      "lint/literal-secret",
      "lint/hardcoded-model",
      "lint/absurd-timeout",
    ]);
    expect(diagnostics[0]?.severity).toBe("error");
    expect(diagnostics[1]?.severity).toBe("warning");
    expect(diagnostics[2]?.severity).toBe("warning");
    expect(diagnostics.every((diagnostic) => diagnostic.span)).toBe(true);
    expect(diagnostics[0]?.span?.start.line).toBe(4);
    expect(diagnostics[0]?.span?.end.column).toBeGreaterThan(
      diagnostics[0]?.span?.start.column ?? 0,
    );
  });

  test("stays quiet when secrets, models and timeouts are declared safely", () => {
    const program = parse(
      [
        "provider Main {",
        '  protocol: "openai-compatible",',
        '  base_url: "https://example.test",',
        '  api_key: env("MAIN_API_KEY"),',
        "  strict_schema: true",
        "}",
        "",
        "agent Reviewer {",
        "  provider: Main,",
        '  model: env("MODEL"),',
        "  timeout: 60s",
        "}",
      ].join("\n"),
    );

    expect(analyze(program)).toEqual([]);
  });
});
