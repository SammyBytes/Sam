import { describe, expect, test } from "bun:test";
import type { LocalAgentConfig } from "../../engine/agents/agentConfig";
import { OpenCodeStrategy } from "./opencodeStrategy";

function agent(overrides: Partial<LocalAgentConfig> = {}): LocalAgentConfig {
  return {
    name: "Reviewer",
    runner: "opencode",
    workspace: ".",
    ...overrides,
  };
}

describe("OpenCodeStrategy", () => {
  test("runs with a private server so it cannot attach to another project", () => {
    const args = new OpenCodeStrategy().buildArgs(agent(), "hello");

    expect(args).toEqual(["run", "--standalone", "hello"]);
  });

  test("passes the configured model", () => {
    const args = new OpenCodeStrategy().buildArgs(
      agent({ model: "opencode/deepseek-v4.1-flash-free" }),
      "hello",
    );

    expect(args).toEqual([
      "run",
      "--standalone",
      "--model",
      "opencode/deepseek-v4.1-flash-free",
      "hello",
    ]);
  });

  test("extracts the final JSON object from surrounding prose", () => {
    const strategy = new OpenCodeStrategy();
    const raw = `I'll explore the repo first.\n{"summary":"done","ok":true}\n`;

    expect(strategy.extractOutput(raw)).toBe('{"summary":"done","ok":true}');
  });

  test("prefers the last JSON object when several are printed", () => {
    const strategy = new OpenCodeStrategy();

    expect(
      strategy.extractOutput(
        '{"progress":"reading"}\nmore text\n{"summary":"final"}',
      ),
    ).toBe('{"summary":"final"}');
  });

  test("handles braces and quotes inside JSON strings", () => {
    const strategy = new OpenCodeStrategy();
    const raw = 'note: {"summary":"uses { and } and \\"quotes\\"","ok":true}';

    expect(strategy.extractOutput(raw)).toBe(
      '{"summary":"uses { and } and \\"quotes\\"","ok":true}',
    );
  });

  test("returns trimmed plain text when there is no JSON", () => {
    const strategy = new OpenCodeStrategy();

    expect(strategy.extractOutput("  plain answer  \n")).toBe("plain answer");
  });

  test("clears inherited OpenCode session markers", () => {
    expect(new OpenCodeStrategy().buildEnv()).toEqual({
      OPENCODE: undefined,
      OPENCODE_SESSION_ID: undefined,
      OPENCODE_TERMINAL: undefined,
    });
  });
});
