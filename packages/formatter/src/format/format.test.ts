import { describe, expect, test } from "bun:test";
import { Parser, tokenize } from "@sam-lang/compiler";
import { formatSource, isFormatted } from "../index";

const messy = [
  'edition "2026"',
  "",
  "provider Groq{",
  ' protocol:"openai-compatible",',
  ' base_url: env("GROQ_BASE_URL")',
  "}",
  "",
  "schema Answer{text:string,confident:boolean}",
  "",
  "agent Assistant{provider:Groq,model:\"openai/gpt-oss-20b\",system_prompt:\"Answer\",max_tokens:400,timeout:20s,retries:1}",
  "",
  "flow main(question:string){",
  "let res=use Assistant<Answer>(question)",
  "if(!res.ok){return res}",
  "return res.value",
  "}",
  "",
].join("\n");

const canonical = [
  'edition "2026"',
  "",
  "provider Groq {",
  '  protocol: "openai-compatible",',
  '  base_url: env("GROQ_BASE_URL")',
  "}",
  "",
  "schema Answer {",
  "  text: string,",
  "  confident: boolean",
  "}",
  "",
  "agent Assistant {",
  "  provider: Groq,",
  '  model: "openai/gpt-oss-20b",',
  '  system_prompt: "Answer",',
  "  max_tokens: 400,",
  "  timeout: 20s,",
  "  retries: 1",
  "}",
  "",
  "flow main(question: string) {",
  "  let res = use Assistant<Answer>(question)",
  "  if (!res.ok) {",
  "    return res",
  "  }",
  "  return res.value",
  "}",
  "",
].join("\n");

function withoutSpans(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutSpans);
  if (value !== null && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (key !== "span") result[key] = withoutSpans(item);
    }
    return result;
  }
  return value;
}

describe("formatSource", () => {
  test("prints canonical declarations, properties and statements", () => {
    expect(formatSource(messy)).toBe(canonical);
  });

  test("is idempotent", () => {
    expect(formatSource(canonical)).toBe(canonical);
    expect(isFormatted(canonical)).toBe(true);
    expect(isFormatted(messy)).toBe(false);
  });

  test("preserves comments and ignore directives", () => {
    const source = [
      "// top comment",
      "provider P {",
      '  protocol: "openai-compatible", // trailing',
      '  base_url: env("URL")',
      "}",
      "",
      "// about the agent",
      "agent A {",
      "  provider: P,",
      '  model: "x" @ignore(lint/hardcoded-model),',
      '  system_prompt: "hi"',
      "}",
      "",
      "flow main(x: string) {",
      "  // leading",
      "  let y = use unsafe A(x) // after use",
      "  return y",
      "}",
      "",
    ].join("\n");

    const output = formatSource(source);
    expect(output).toContain("// top comment");
    expect(output).toContain('protocol: "openai-compatible", // trailing');
    expect(output).toContain("// about the agent");
    expect(output).toContain('model: "x" @ignore(lint/hardcoded-model),');
    expect(output).toContain("// leading");
    expect(output).toContain("let y = use unsafe A(x) // after use");
    expect(formatSource(output)).toBe(output);
  });

  test("preserves string and template escapes", () => {
    const source = [
      "provider P {",
      '  protocol: "openai-compatible",',
      '  base_url: env("URL")',
      "}",
      "",
      "agent A {",
      "  provider: P,",
      '  model: "x",',
      '  system_prompt: "first\\nsecond\\tthird"',
      "}",
      "",
      "flow main(name: string) {",
      "  let text = `Hi ${name}\\n`",
      "  return text",
      "}",
      "",
    ].join("\n");

    const output = formatSource(source);
    expect(output).toContain('"first\\nsecond\\tthird"');
    expect(output).toContain("`Hi ${name}\\n`");
    expect(formatSource(output)).toBe(output);
  });

  test("preserves comments inside template interpolations", () => {
    const source = [
      "flow main(name: string) {",
      "  let text = `Hi ${name // note",
      "}`",
      "  return text",
      "}",
      "",
    ].join("\n");

    const output = formatSource(source);
    expect(output).toContain("// note");
    expect(formatSource(output)).toBe(output);
  });

  test("does not change the AST", () => {
    const before = withoutSpans(new Parser(tokenize(messy)).parse());
    const after = withoutSpans(
      new Parser(tokenize(formatSource(messy))).parse(),
    );
    expect(after).toEqual(before);
  });

  test("preserves blank lines inside blocks", () => {
    const source = [
      "flow main(x: string) {",
      "  let a = x",
      "",
      "  return a",
      "}",
      "",
    ].join("\n");

    expect(formatSource(source)).toBe(
      [
        "flow main(x: string) {",
        "  let a = x",
        "",
        "  return a",
        "}",
        "",
      ].join("\n"),
    );
  });

  test("rejects invalid programs before formatting", () => {
    expect(() => formatSource("agent {")).toThrow();
  });
});
