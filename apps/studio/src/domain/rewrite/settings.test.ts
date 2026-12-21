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
