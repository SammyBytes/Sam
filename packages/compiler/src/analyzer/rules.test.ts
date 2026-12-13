import { describe, expect, test } from "bun:test";
import { tokenize } from "../lexer";
import { Parser } from "../parser";
import { analyze } from "./index";

function analyzeSource(source: string) {
  return analyze(new Parser(tokenize(source)).parse());
}

function codes(source: string): string[] {
  return analyzeSource(source).map((diagnostic) => diagnostic.code);
}

const provider = (strictSchema: boolean) => [
  "provider Main {",
  '  protocol: "openai-compatible",',
  '  base_url: "https://example.test",',
  '  api_key: env("MAIN_API_KEY"),',
  ...(strictSchema ? ["  strict_schema: true"] : []),
  "}",
  "",
].join("\n");

describe("lint/retries-clamped", () => {
  test("warns when retries exceed the runtime limit", () => {
    const source = [
      provider(true),
      "agent A {",
      "  provider: Main,",
      '  model: env("MODEL"),',
      "  retries: 8",
      "}",
    ].join("\n");

    const diagnostics = analyzeSource(source);

    expect(diagnostics.map((diagnostic) => diagnostic.code)).toContain(
      "lint/retries-clamped",
    );
    expect(
      diagnostics.find((diagnostic) => diagnostic.code === "lint/retries-clamped")
        ?.message,
    ).toContain("clamps retries to 5");
  });

  test("accepts the limit and lower values", () => {
    for (const retries of [0, 5]) {
      const source = [
        provider(true),
        "agent A {",
        "  provider: Main,",
        '  model: env("MODEL"),',
        `  retries: ${retries}`,
        "}",
      ].join("\n");

      expect(codes(source)).not.toContain("lint/retries-clamped");
    }
  });
});

describe("lint/absurd-max-tokens", () => {
  test("warns above the ceiling and below the floor", () => {
    const source = [
      provider(true),
      "agent Huge {",
      "  provider: Main,",
      '  model: env("MODEL"),',
      "  max_tokens: 500000",
      "}",
      "",
      "agent Tiny {",
      "  provider: Main,",
      '  model: env("MODEL"),',
      "  max_tokens: 32",
      "}",
    ].join("\n");

    const diagnostics = analyzeSource(source);
    const maxTokens = diagnostics.filter(
      (diagnostic) => diagnostic.code === "lint/absurd-max-tokens",
    );

    expect(maxTokens).toHaveLength(2);
    expect(maxTokens[0]?.message).toContain("above the 200000 ceiling");
    expect(maxTokens[1]?.message).toContain("too small to return");
  });

  test("accepts a normal output budget", () => {
    const source = [
      provider(true),
      "agent A {",
      "  provider: Main,",
      '  model: env("MODEL"),',
      "  max_tokens: 4096",
      "}",
    ].join("\n");

    expect(codes(source)).not.toContain("lint/absurd-max-tokens");
  });
});

describe("lint/reasoning-budget", () => {
  test("warns when medium or high reasoning has little room", () => {
    for (const effort of ["medium", '"high"', "high"]) {
      const source = [
        provider(true),
        "agent A {",
        "  provider: Main,",
        '  model: env("MODEL"),',
        `  reasoning_effort: ${effort},`,
        "  max_tokens: 256",
        "}",
      ].join("\n");

      expect(codes(source)).toContain("lint/reasoning-budget");
    }
  });

  test("stays quiet with low reasoning or a larger budget", () => {
    const low = [
      provider(true),
      "agent A {",
      "  provider: Main,",
      '  model: env("MODEL"),',
      "  reasoning_effort: low,",
      "  max_tokens: 256",
      "}",
    ].join("\n");

    const roomy = [
      provider(true),
      "agent A {",
      "  provider: Main,",
      '  model: env("MODEL"),',
      "  reasoning_effort: high,",
      "  max_tokens: 4096",
      "}",
    ].join("\n");

    expect(codes(low)).not.toContain("lint/reasoning-budget");
    expect(codes(roomy)).not.toContain("lint/reasoning-budget");
  });

  test("ignores reasoning_effort without max_tokens", () => {
    const source = [
      provider(true),
      "agent A {",
      "  provider: Main,",
      '  model: env("MODEL"),',
      "  reasoning_effort: high",
      "}",
    ].join("\n");

    expect(codes(source)).not.toContain("lint/reasoning-budget");
  });
});

describe("lint/unenforced-schema", () => {
  const flow = [
    "schema Output {",
    "  ok: boolean",
    "}",
    "",
    "flow main() {",
    '  let result = use Reviewer<Output>("review this")',
    '  return "done"',
    "}",
  ].join("\n");

  test("warns when a schema-backed agent uses a lax provider", () => {
    const source = [
      provider(false),
      "agent Reviewer {",
      "  provider: Main,",
      '  model: env("MODEL")',
      "}",
      "",
      flow,
    ].join("\n");

    const diagnostics = analyzeSource(source);
    const finding = diagnostics.find(
      (diagnostic) => diagnostic.code === "lint/unenforced-schema",
    );

    expect(finding).toBeDefined();
    expect(finding?.message).toContain("schema 'Output'");
    expect(finding?.span?.start.line).toBe(1);
  });

  test("reports one diagnostic per provider and schema pair", () => {
    const source = [
      provider(false),
      "agent Reviewer {",
      "  provider: Main,",
      '  model: env("MODEL")',
      "}",
      "",
      "schema Output {",
      "  ok: boolean",
      "}",
      "",
      "flow main() {",
      '  let first = use Reviewer<Output>("one")',
      '  let second = use Reviewer<Output>("two")',
      '  return "done"',
      "}",
    ].join("\n");

    expect(
      codes(source).filter((code) => code === "lint/unenforced-schema"),
    ).toHaveLength(1);
  });

  test("stays quiet when the provider enforces the schema", () => {
    const source = [
      provider(true),
      "agent Reviewer {",
      "  provider: Main,",
      '  model: env("MODEL")',
      "}",
      "",
      flow,
    ].join("\n");

    expect(codes(source)).not.toContain("lint/unenforced-schema");
  });

  test("finds uses nested inside control flow", () => {
    const source = [
      provider(false),
      "agent Reviewer {",
      "  provider: Main,",
      '  model: env("MODEL")',
      "}",
      "",
      "schema Output {",
      "  ok: boolean",
      "}",
      "",
      "flow main(flag: boolean) {",
      "  if (flag == true) {",
      '    let result = use Reviewer<Output>("review this")',
      "  }",
      '  return "done"',
      "}",
    ].join("\n");

    expect(codes(source)).toContain("lint/unenforced-schema");
  });

  test("skips local runner agents because they have no provider", () => {
    const source = [
      "agent Reviewer {",
      "  runner: mock,",
      '  workspace: "."',
      "}",
      "",
      "schema Output {",
      "  ok: boolean",
      "}",
      "",
      "flow main() {",
      '  let result = use Reviewer<Output>("review this")',
      '  return "done"',
      "}",
    ].join("\n");

    expect(codes(source)).not.toContain("lint/unenforced-schema");
  });
});
