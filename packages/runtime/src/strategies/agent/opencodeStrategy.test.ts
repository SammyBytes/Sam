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

    expect(args).toEqual([
      "run",
      "--standalone",
      "--format",
      "json",
      "hello",
    ]);
  });

  test("passes the configured model", () => {
    const args = new OpenCodeStrategy().buildArgs(
      agent({ model: "opencode/deepseek-v4.1-flash-free" }),
      "hello",
    );

    expect(args).toEqual([
      "run",
      "--standalone",
      "--format",
      "json",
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

  test("reads the reply from text events in JSON mode", () => {
    const strategy = new OpenCodeStrategy();
    const raw = [
      '{"type":"step_start","part":{"id":"p1"}}',
      '{"type":"text","part":{"type":"text","text":"{\\"summary\\":\\"done\\"}"}}',
      '{"type":"step_finish","part":{"tokens":{"input":10,"output":2}}}',
    ].join("\n");

    expect(strategy.extractOutput(raw)).toBe('{"summary":"done"}');
  });

  test("joins several text events with a newline", () => {
    const strategy = new OpenCodeStrategy();
    const raw = [
      '{"type":"text","part":{"text":"first"}}',
      '{"type":"text","part":{"text":"second"}}',
    ].join("\n");

    expect(strategy.extractOutput(raw)).toBe("first\nsecond");
  });

  test("clears inherited OpenCode session markers", () => {
    expect(new OpenCodeStrategy().buildEnv()).toEqual({
      OPENCODE: undefined,
      OPENCODE_SESSION_ID: undefined,
      OPENCODE_TERMINAL: undefined,
    });
  });
});

describe("OpenCodeStrategy.extractUsage", () => {
  test("sums step_finish tokens and costs", () => {
    const strategy = new OpenCodeStrategy();
    const raw = [
      '{"type":"step_finish","part":{"cost":0,"tokens":{"input":100,"output":5,"reasoning":0,"cache":{"read":200,"write":0}}}}',
      '{"type":"step_finish","part":{"cost":0.002,"tokens":{"input":50,"output":7,"reasoning":3,"cache":{"read":10,"write":4}}}}',
    ].join("\n");

    expect(strategy.extractUsage(raw)).toEqual({
      inputTokens: 150,
      outputTokens: 12,
      cacheReadTokens: 210,
      cacheWriteTokens: 4,
      reasoningTokens: 3,
      costUsd: 0.002,
      source: "reported",
    });
  });

  test("keeps cost unknown when no step reports it", () => {
    const raw =
      '{"type":"step_finish","part":{"tokens":{"input":10,"output":2}}}';

    expect(new OpenCodeStrategy().extractUsage(raw)?.costUsd).toBeNull();
  });

  test("returns undefined without step_finish events", () => {
    const raw = '{"type":"text","part":{"text":"hello"}}';

    expect(new OpenCodeStrategy().extractUsage(raw)).toBeUndefined();
  });
});

test("OpenCode tells what it writes while it runs", () => {
  const strategy = new OpenCodeStrategy();
  expect(strategy.activity('{"type":"text","part":{"text":"reading"}}')).toEqual([{ kind: "text", text: "reading" }]);
  expect(strategy.activity('{"type":"step_finish","part":{}}')).toEqual([]);
  expect(strategy.activity("noise")).toEqual([]);
});
