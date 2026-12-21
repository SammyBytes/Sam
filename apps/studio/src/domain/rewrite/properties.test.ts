import { describe, expect, test } from "bun:test";
import { applyEdits, invert, RewriteError } from "./edit";
import { addProperty, findBlock, removeProperty, setProperty, type Block } from "./properties";
import { samAst } from "./testing";

const SRC = `// keep me
provider Groq {
  protocol: "openai-compatible", // why
  base_url: env("GROQ_BASE_URL")
}

agent Fixer {
  provider: Groq,
  model: "a",  // fast one
  timeout: 30
}

flow F(x: string) {
  return x
}
`;

const PRE = 'provider P {\n  protocol: "openai-compatible",\n  base_url: env("X")\n}\n';

const run = (source: string, make: (b: (kind: "agent" | "provider", n: string) => Block) => ReturnType<typeof setProperty>) => {
  const ast = samAst(source) as { body: Block[] };
  const edits = make((k, n) => findBlock(ast, k, n));
  const out = applyEdits(source, edits);
  expect(applyEdits(out, invert(source, edits))).toBe(source);
  return out;
};

describe("setProperty", () => {
  test("changes the value and nothing else", () => {
    const out = run(SRC, (b) => setProperty(SRC, b("agent", "Fixer"), "model", '"b"'));
    expect(out).toBe(SRC.replace('model: "a",', 'model: "b",'));
    expect(out).toContain("// fast one");
  });
  test("the same value is no change", () => {
    expect(run(SRC, (b) => setProperty(SRC, b("agent", "Fixer"), "timeout", "30"))).toBe(SRC);
  });
  test("a property that is not there is refused with its name", () => {
    const ast = samAst(SRC) as { body: Block[] };
    expect(() => setProperty(SRC, findBlock(ast, "agent", "Fixer"), "nope", "1")).toThrow("no nope");
  });
  test("an api_key must come from the environment", () => {
    const ast = samAst(SRC) as { body: Block[] };
    expect(() => setProperty(SRC, findBlock(ast, "provider", "Groq"), "api_key", '"sk-123"')).toThrow(RewriteError);
    expect(() => addProperty(SRC, findBlock(ast, "provider", "Groq"), "api_key", '"sk-123"')).toThrow("environment");
  });
  test("accents and emoji before the edit, even on the same line, do not shift it", () => {
    const text = PRE + 'agent A {\n  provider: P,\n  model: "ñ😀", timeout: 5 // 日本\n}\n';
    const out = run(text, (b) => setProperty(text, b("agent", "A"), "timeout", "9"));
    expect(out).toBe(PRE + 'agent A {\n  provider: P,\n  model: "ñ😀", timeout: 9 // 日本\n}\n');
  });
  test("CRLF files keep their line endings", () => {
    const text = SRC.replace(/\n/g, "\r\n");
    const out = run(text, (b) => setProperty(text, b("agent", "Fixer"), "timeout", "60"));
    expect(out).toBe(text.replace("timeout: 30", "timeout: 60"));
  });
});

describe("strings with escapes", () => {
  test("sam's span of \"a \\\"b\\\"\" ends early; the whole value is still replaced", () => {
    const text = PRE + 'agent A {\n  provider: P,\n  model: "a \\"b\\"",\n  timeout: 5\n}\n';
    const out = run(text, (b) => setProperty(text, b("agent", "A"), "model", '"c"'));
    expect(out).toBe(PRE + 'agent A {\n  provider: P,\n  model: "c",\n  timeout: 5\n}\n');
  });
});

describe("escaped strings as the last property", () => {
  const text = PRE + 'agent A {\n  provider: P,\n  model: "a \\"b\\""\n}\n';
  test("add after it", () => {
    expect(run(text, (b) => addProperty(text, b("agent", "A"), "timeout", "5"))).toBe(PRE + 'agent A {\n  provider: P,\n  model: "a \\"b\\"",\n  timeout: 5\n}\n');
  });
  test("remove it", () => {
    expect(run(text, (b) => removeProperty(text, b("agent", "A"), "model"))).toBe(PRE + 'agent A {\n  provider: P,\n}\n');
  });
});

describe("addProperty", () => {
  test("after the last one, with its indentation, adding the comma it lacked", () => {
    const out = run(SRC, (b) => addProperty(SRC, b("agent", "Fixer"), "max_turns", "4"));
    expect(out).toContain("  timeout: 30,\n  max_turns: 4\n}");
  });
  test("follows a trailing comma style and a trailing comment", () => {
    const out = run(SRC, (b) => addProperty(SRC, b("provider", "Groq"), "extra", "1"));
    expect(out).toContain('  protocol: "openai-compatible", // why\n  base_url: env("GROQ_BASE_URL"),\n  extra: 1\n}');
  });
  test("a comment after the last property stays on its line", () => {
    const text = PRE + 'agent A {\n  provider: P,\n  model: "a" // note\n}\n';
    const out = run(text, (b) => addProperty(text, b("agent", "A"), "timeout", "5"));
    expect(out).toBe(PRE + 'agent A {\n  provider: P,\n  model: "a", // note\n  timeout: 5\n}\n');
  });
  test("into an empty block, one level deeper", () => {
    // sam rejects an agent with no provider, so the block is described by hand here.
    const text = "agent Empty {\n}\n";
    const block: Block = { type: "AgentDeclaration", name: "Empty", properties: [], span: { start: { line: 1, column: 1 }, end: { line: 2, column: 2 } }, nameSpan: { start: { line: 1, column: 7 }, end: { line: 1, column: 12 } } };
    expect(applyEdits(text, addProperty(text, block, "model", '"x"'))).toBe('agent Empty {\n  model: "x"\n}\n');
  });
  test("uses the file's own indentation", () => {
    const text = PRE + 'agent A {\n    provider: P,\n    model: "a"\n}\n';
    expect(run(text, (b) => addProperty(text, b("agent", "A"), "timeout", "5"))).toBe(PRE + 'agent A {\n    provider: P,\n    model: "a",\n    timeout: 5\n}\n');
  });
  test("a property that exists is refused", () => {
    const ast = samAst(SRC) as { body: Block[] };
    expect(() => addProperty(SRC, findBlock(ast, "agent", "Fixer"), "model", '"z"')).toThrow("already has");
  });
  test("a block written on one line is refused, not guessed", () => {
    const text = PRE + 'agent A { provider: P, model: "a" }\n';
    const ast = samAst(text) as { body: Block[] };
    expect(() => addProperty(text, findBlock(ast, "agent", "A"), "timeout", "5")).toThrow("one line");
  });
});

describe("removeProperty", () => {
  test("takes the line, the comma and the comment of that line with it", () => {
    const out = run(SRC, (b) => removeProperty(SRC, b("agent", "Fixer"), "model"));
    expect(out).toContain("  provider: Groq,\n  timeout: 30\n}");
  });
  test("the last one leaves the rest as it was", () => {
    const out = run(SRC, (b) => removeProperty(SRC, b("agent", "Fixer"), "timeout"));
    expect(out).toContain('  model: "a",  // fast one\n}');
  });
});
