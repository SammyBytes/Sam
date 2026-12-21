import { expect, test } from "bun:test";
import { findBlock, type Block } from "./properties";
import { newValue, settingsOf, valueFor } from "./settings";
import { samAst } from "./testing";

const SRC = `provider P {
  protocol: "openai-compatible",
  base_url: env("X")
}
agent A {
  provider: P,
  model: "gpt \\"5\\"",
  timeout: 30,
  system_prompt: "line one\\nline two"
}
flow F(x: string) {
  return x
}
`;

test("settings show strings without quotes, numbers as they are, names as written", () => {
  const block = findBlock(samAst(SRC) as { body: Block[] }, "agent", "A");
  const [provider, model, timeout, prompt] = settingsOf(SRC, block);
  expect(provider).toMatchObject({ name: "provider", text: "P", literal: false });
  expect(model).toMatchObject({ label: "Model", text: 'gpt "5"', literal: true });
  expect(timeout).toMatchObject({ label: "Time limit", text: "30", literal: false, kind: "number" });
  expect(prompt!.text).toBe("line one\nline two");
});

test("what was typed goes back the way it was written", () => {
  expect(valueFor({ kind: "text", literal: true }, 'a "b"')).toBe('"a \\"b\\""');
  expect(valueFor({ kind: "number", literal: false }, " 45 ")).toBe("45");
  expect(valueFor({ kind: "text", literal: false }, "Groq")).toBe("Groq");
  expect(newValue("model", "x")).toBe('"x"');
  expect(newValue("timeout", "9")).toBe("9");
});

// The panel only offers a setting where the compiler accepts it, and offers every one the compiler accepts for the kind.
import { AGENT_SETTINGS, agentKind, type AgentKind } from "./settings";
import { samAccepts } from "./testing";

const HEADS: Record<AgentKind, string> = { claude: 'runner: claude,\n  workspace: "."', opencode: 'runner: opencode,\n  workspace: "."', mock: 'runner: mock,\n  workspace: "."', provider: 'provider: P,\n  model: "base"' };
const SAMPLE: Record<string, string> = { model: '"m"', system_prompt: '"s"', timeout: "30", max_turns: "4", max_budget_usd: "0.25", temperature: "0.2", max_tokens: "100", retries: "2" };
const PROVIDER = 'provider P {\n  protocol: "openai-compatible",\n  base_url: env("X")\n}\n';
const FLOW = "flow F(x: string) {\n  return x\n}\n";

test("the settings offered for each kind of agent are exactly what sam accepts", () => {
  for (const kind of Object.keys(HEADS) as AgentKind[]) {
    for (const setting of AGENT_SETTINGS) {
      if (kind === "provider" && setting.name === "model") continue; // a provider agent must have one already
      const text = `${kind === "provider" ? PROVIDER : ""}agent A {\n  ${HEADS[kind]},\n  ${setting.name}: ${SAMPLE[setting.name]}\n}\n${FLOW}`;
      expect({ kind, name: setting.name, accepted: samAccepts(text) }).toEqual({ kind, name: setting.name, accepted: setting.for.includes(kind) });
    }
  }
});

test("an agent's kind is its runner, or provider", () => {
  const src = (head: string) => `${head.includes("provider") ? PROVIDER : ""}agent A {\n  ${head}\n}\n${FLOW}`;
  for (const kind of ["claude", "opencode", "mock", "provider"] as const) {
    const text = src(HEADS[kind].replace(/,\n  /g, ",\n  "));
    const block = findBlock(samAst(text) as { body: Block[] }, "agent", "A");
    expect(agentKind(text, block)).toBe(kind);
  }
});
