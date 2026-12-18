import { describe, expect, test } from "bun:test";
import {
  Parser,
  analyze,
  applySuppressions,
  parseSuppressions,
  tokenize,
} from "@sam-lang/compiler";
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
      if (key !== "span" && !key.endsWith("Span")) {
        result[key] = withoutSpans(item);
      }
    }
    return result;
  }
  return value;
}

/** Lint diagnostics that survive the source's inline suppressions. */
function lintCodes(source: string): string[] {
  const program = new Parser(tokenize(source)).parse();
  return applySuppressions(analyze(program), parseSuppressions(source)).map(
    (diagnostic) => diagnostic.code,
  );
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

  test("formats empty input to empty output", () => {
    expect(formatSource("")).toBe("");
  });

  test("adds exactly one trailing newline", () => {
    const output = formatSource("schema S{text:string}");
    expect(output).toBe("schema S {\n  text: string\n}\n");
    expect(output.endsWith("\n\n")).toBe(false);
  });

  test("normalizes CRLF input to LF output", () => {
    const source = "// top\r\nschema S{\r\n  text: string\r\n}\r\n";
    expect(formatSource(source)).toBe(
      "// top\nschema S {\n  text: string\n}\n",
    );
  });

  test("keeps a trailing comment after a top-level brace", () => {
    const source = [
      "schema S {",
      "  text: string",
      "} // done",
      "",
      "flow main() {",
      "  return 1",
      "}",
      "",
    ].join("\n");

    expect(formatSource(source)).toBe(source);
  });

  test("keeps a comment between a closing brace and else", () => {
    const source = [
      "flow main(x: string) {",
      "  if (x) {",
      "    return 1",
      "  }",
      "  // note",
      "  else {",
      "    return 2",
      "  }",
      "}",
      "",
    ].join("\n");

    expect(formatSource(source)).toBe(source);
  });

  test("keeps a standalone directive before the next declaration", () => {
    const source = [
      'provider P{protocol:"openai-compatible",base_url:env("U")}',
      "@ignore(lint/hardcoded-model)",
      'agent A{provider:P,model:"x",system_prompt:"hi"}',
      "",
    ].join("\n");

    const output = formatSource(source);
    expect(output).toContain("@ignore(lint/hardcoded-model)\nagent A {");
    expect(formatSource(output)).toBe(output);
  });

  test("keeps inline suppressions effective after formatting", () => {
    const unsuppressed = [
      "provider P {",
      '  protocol: "openai-compatible",',
      '  base_url: env("URL")',
      "}",
      "",
      "agent A {",
      "  provider: P,",
      '  model: "gpt-test",',
      '  system_prompt: "hi"',
      "}",
      "",
    ].join("\n");
    const suppressed = unsuppressed.replace(
      'model: "gpt-test",',
      'model: "gpt-test" @ignore(lint/hardcoded-model),',
    );

    expect(lintCodes(unsuppressed)).toContain("lint/hardcoded-model");
    const formatted = formatSource(suppressed);
    expect(formatted).toContain(
      'model: "gpt-test" @ignore(lint/hardcoded-model),',
    );
    expect(lintCodes(formatted)).not.toContain("lint/hardcoded-model");
    expect(formatSource(formatted)).toBe(formatted);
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

  test("formats programs with semantic errors", () => {
    expect(formatSource("schema Reply{message:Missing}")).toBe(
      "schema Reply {\n  message: Missing\n}\n",
    );
    expect(
      formatSource(
        [
          "schema Reply {",
          "  message: string",
          "}",
          "flow main() {",
          "  return use Missing<Reply>(\"hi\")",
          "}",
          "",
        ].join("\n"),
      ),
    ).toBe(
      [
        "schema Reply {",
        "  message: string",
        "}",
        "",
        "flow main() {",
        '  return use Missing<Reply>("hi")',
        "}",
        "",
      ].join("\n"),
    );
  });

  test("rejects syntax errors before formatting", () => {
    expect(() => formatSource("agent {")).toThrow();
  });

  test("formats whitespace-only input to empty output", () => {
    expect(formatSource("   \n\n\t\n  ")).toBe("");
  });

  test("keeps a comment-only document without adding blank lines", () => {
    expect(formatSource("// just a comment")).toBe("// just a comment\n");
    expect(formatSource("  // indented\n")).toBe("// indented\n");
  });

  test("keeps a comment at end of file after the last declaration", () => {
    const source = "schema S{text:string}\n// eof";
    expect(formatSource(source)).toBe(
      "schema S {\n  text: string\n}\n// eof\n",
    );
    expect(formatSource(formatSource(source))).toBe(
      "schema S {\n  text: string\n}\n// eof\n",
    );
  });

  test("keeps a compact trailing comment after the closing brace", () => {
    const source = "schema S{text:string}//done";
    expect(formatSource(source)).toBe(
      "schema S {\n  text: string\n} //done\n",
    );
  });

  test("formats empty blocks without interior blank lines", () => {
    expect(formatSource("flow main() {}")).toBe("flow main() {\n}\n");
    expect(formatSource("flow main() {\n\n}")).toBe("flow main() {\n}\n");
    expect(formatSource("flow main(){if(true){}}")).toBe(
      "flow main() {\n  if (true) {\n  }\n}\n",
    );
  });

  test("keeps deep nesting readable and idempotent", () => {
    const source = [
      "flow main(x: boolean) {",
      "  if (x) {",
      "    if (x) {",
      "      if (x) {",
      "        return 1",
      "      }",
      "    }",
      "  }",
      "}",
      "",
    ].join("\n");

    expect(formatSource(source)).toBe(source);
  });

  test("preserves Unicode and emoji inside string literals", () => {
    const source = [
      "agent A {",
      "  provider: P,",
      '  model: "🤖-model",',
      '  system_prompt: "ñandú 💡"',
      "}",
      "",
    ].join("\n");

    const output = formatSource(source);
    expect(output).toContain('"🤖-model"');
    expect(output).toContain('"ñandú 💡"');
    expect(formatSource(output)).toBe(output);
  });

  test("rejects declaration-level parse rules before formatting", () => {
    // `forge` without `provider` fails while parsing the declaration, so it is
    // a parse-time rule rather than a semantic check the formatter tolerates.
    expect(() => formatSource("forge Origin { auth: app }")).toThrow();
  });
});
