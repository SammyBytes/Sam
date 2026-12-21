import { describe, expect, test } from "bun:test";
import { applyEdits, invert } from "./edit";
import { changeHowItRuns, type Target } from "./agent";
import { findBlock, type Block } from "./properties";
import { agentKind } from "./settings";
import { samAccepts, samAst } from "./testing";

const FLOW = "flow F(x: string) {\n  return x\n}\n";
const PROV = 'provider P {\n  protocol: "openai-compatible",\n  base_url: env("P_BASE_URL"),\n  api_key: env("P_API_KEY"),\n  strict_schema: true\n}\n\n';
const FILE = (body: string, provider = false) => `${provider ? PROV : ""}agent A {\n${body}\n}\n\n${FLOW}`;

function change(source: string, to: Target) {
  const ast = samAst(source) as { body: Block[] };
  const edits = changeHowItRuns(source, ast, "A", to);
  const out = applyEdits(source, edits);
  expect(samAccepts(out)).toBe(true);
  expect(applyEdits(out, invert(source, edits))).toBe(source);
  return { out, kind: agentKind(out, findBlock(samAst(out) as { body: Block[] }, "agent", "A")) };
}

describe("changing how an agent runs", () => {
  test("runner to a new provider: it is declared, the runner and claude-only settings go, its own model stays", () => {
    const src = FILE('  runner: claude,\n  workspace: ".",\n  model: "sonnet",\n  // keep this\n  max_turns: 4,\n  timeout: 30');
    const { out, kind } = change(src, { kind: "provider", provider: "Groq", model: "x" });
    expect(kind).toBe("provider");
    expect(out).toContain('provider Groq {');
    expect(out).toContain("provider: Groq,");
    expect(out).toContain('model: "sonnet"');
    expect(out).toContain("// keep this");
    expect(out).not.toContain("max_turns");
    expect(out).not.toContain("runner:");
  });
  test("a model is added when the agent had none", () => {
    const { out } = change(FILE('  runner: mock,\n  workspace: ".",\n  timeout: 30'), { kind: "provider", provider: "OpenAI", model: "gpt-5" });
    expect(out).toContain('model: "gpt-5",');
  });
  test("provider to the claude runner: the provider nobody uses any more is removed, HTTP-only settings go", () => {
    const src = FILE('  provider: P,\n  model: "m",\n  temperature: 0.2,\n  retries: 2,\n  timeout: 30', true);
    const { out, kind } = change(src, { kind: "runner", runner: "claude" });
    expect(kind).toBe("claude");
    expect(out).not.toContain("provider P");
    expect(out).not.toContain("temperature");
    expect(out).toContain("timeout: 30");
  });
  test("a provider another agent still uses stays", () => {
    const src = `${PROV}agent A {\n  provider: P,\n  model: "m"\n}\n\nagent B {\n  provider: P,\n  model: "n"\n}\n\nflow F(x: string) {\n  let a = use unsafe A(x)\n  let b = use unsafe B(x)\n  return b\n}\n`;
    const { out } = change(src, { kind: "runner", runner: "mock" });
    expect(out).toContain("provider P {");
  });
  test("provider to another provider", () => {
    const src = FILE('  provider: P,\n  model: "m"', true);
    const { out } = change(src, { kind: "provider", provider: "Groq", model: "x" });
    expect(out).toContain("provider: Groq");
    expect(out).toContain("provider Groq {");
    expect(out).not.toContain("provider P {");
  });
  test("claude to opencode: claude-only settings go", () => {
    const { out, kind } = change(FILE('  runner: claude,\n  workspace: ".",\n  max_turns: 4,\n  max_budget_usd: 0.25'), { kind: "runner", runner: "opencode" });
    expect(kind).toBe("opencode");
    expect(out).not.toContain("max_turns");
  });
  test("the same runner is no change", () => {
    const src = FILE('  runner: mock,\n  workspace: "."');
    expect(change(src, { kind: "runner", runner: "mock" }).out).toBe(src);
  });
  test("CRLF files keep their line endings", () => {
    const src = FILE('  runner: mock,\n  workspace: ".",\n  timeout: 30').replace(/\n/g, "\r\n");
    const { out } = change(src, { kind: "provider", provider: "Groq", model: "x" });
    expect(out.replace(/\r\n/g, "")).not.toContain("\n");
  });
  test("an agent written on one line is refused", () => {
    const src = FILE('  runner: mock, workspace: "."');
    expect(() => changeHowItRuns(src, samAst(src) as { body: Block[] }, "A", { kind: "runner", runner: "claude" })).toThrow("one line");
  });
});
