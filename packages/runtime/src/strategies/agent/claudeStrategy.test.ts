import { describe, expect, test } from "bun:test";
import { z } from "zod";
import type { LocalAgentConfig } from "../../engine/agents/agentConfig";
import { ClaudeStrategy } from "./claudeStrategy";

const strategy = new ClaudeStrategy();

const agent: LocalAgentConfig = {
  name: "ClaudeReviewer",
  runner: "claude",
  workspace: ".",
  model: "sonnet",
};

const ReviewSchema = z.object({
  approved: z.boolean(),
  risk_level: z.string(),
});

function argsFor(
  overrides: Partial<LocalAgentConfig> = {},
  schema?: z.ZodTypeAny,
): string[] {
  return strategy.buildArgs(
    { ...agent, ...overrides },
    "Review this change",
    schema,
  );
}

describe("ClaudeStrategy", () => {
  test("uses the claude binary", () => {
    // May resolve to the native claude.exe on Windows (see resolveClaudeBinary).
    expect(strategy.getBinaryName()).toMatch(/claude(\.exe)?$/);
  });

  test("runs in print mode with the model and without persisted sessions", () => {
    const args = argsFor();

    expect(args.slice(0, 3)).toEqual(["-p", "--model", "sonnet"]);
    expect(args).toContain("--no-session-persistence");
    expect(args.at(-1)).toBe("Review this change");
    expect(args[args.indexOf("--output-format") + 1]).toBe("json");
    expect(args).not.toContain("--json-schema");
  });

  test("never loads the machine's MCP servers", () => {
    expect(argsFor()).toContain("--strict-mcp-config");
  });

  test("appends the system prompt and maps reasoning effort", () => {
    const args = argsFor({
      systemPrompt: "Be terse.",
      reasoningEffort: "high",
    });

    expect(args).toContain("--append-system-prompt");
    expect(args[args.indexOf("--append-system-prompt") + 1]).toBe("Be terse.");
    expect(args[args.indexOf("--effort") + 1]).toBe("high");
  });

  test("maps permission, turn, model fallback, tools, budget, and bare options", () => {
    const args = argsFor({
      permissionMode: "acceptEdits",
      maxTurns: 4,
      fallbackModel: "haiku",
      allowedTools: "Read, Grep",
      disallowedTools: "Bash, Edit",
      maxBudgetUsd: 2.5,
      bare: true,
    });

    expect(args[args.indexOf("--permission-mode") + 1]).toBe("acceptEdits");
    expect(args[args.indexOf("--max-turns") + 1]).toBe("4");
    expect(args[args.indexOf("--fallback-model") + 1]).toBe("haiku");
    expect(
      args.flatMap((arg, index) =>
        arg === "--allowedTools" ? [args[index + 1]] : [],
      ),
    ).toEqual(["Read", "Grep"]);
    expect(
      args.flatMap((arg, index) =>
        arg === "--disallowedTools" ? [args[index + 1]] : [],
      ),
    ).toEqual(["Bash", "Edit"]);
    expect(args[args.indexOf("--max-budget-usd") + 1]).toBe("2.5");
    expect(args).toContain("--bare");
  });

  test("requests structured output when a schema is provided", () => {
    const args = argsFor({}, ReviewSchema);

    expect(args[args.indexOf("--output-format") + 1]).toBe("json");
    const schemaArg = args[args.indexOf("--json-schema") + 1];
    expect(schemaArg).toBeDefined();

    const jsonSchema = JSON.parse(schemaArg!) as {
      type: string;
      properties: Record<string, unknown>;
      required: string[];
    };

    expect(jsonSchema.type).toBe("object");
    expect(jsonSchema.properties).toHaveProperty("approved");
    expect(jsonSchema.properties).toHaveProperty("risk_level");
    expect(jsonSchema.required).toEqual(["approved", "risk_level"]);
  });
});

describe("ClaudeStrategy.extractOutput", () => {
  test("returns structured_output as JSON", () => {
    const output = strategy.extractOutput(
      JSON.stringify({
        type: "result",
        subtype: "success",
        is_error: false,
        structured_output: { approved: true, risk_level: "low" },
      }),
    );

    expect(JSON.parse(output)).toEqual({
      approved: true,
      risk_level: "low",
    });
  });

  test("returns the result text for non-structured runs", () => {
    const output = strategy.extractOutput(
      JSON.stringify({
        type: "result",
        subtype: "success",
        is_error: false,
        result: "plain answer",
      }),
    );

    expect(output).toBe("plain answer");
  });

  test("passes plain text through unchanged", () => {
    expect(strategy.extractOutput("plain text output")).toBe(
      "plain text output",
    );
  });

  test("does not treat a JSON-looking model reply as an envelope", () => {
    expect(strategy.extractOutput('{"result":"hola"}')).toBe(
      '{"result":"hola"}',
    );
    expect(
      strategy.extractOutput('{"result":"cuenta","is_error":true}'),
    ).toBe('{"result":"cuenta","is_error":true}');
  });

  test("throws when Claude Code reports an error result", () => {
    expect(() =>
      strategy.extractOutput(
        JSON.stringify({
          type: "result",
          subtype: "error_during_execution",
          is_error: true,
          result: "provider rejected the request",
        }),
      ),
    ).toThrow(/provider rejected the request/);
  });
});

describe("permission default", () => {
  test("defaults to the read-only plan mode", () => {
    const args = argsFor();

    expect(args[args.indexOf("--permission-mode") + 1]).toBe("plan");
  });
});

describe("budget detection", () => {
  test("detects Claude's budget-exhaustion envelope", () => {
    const rawOutput = JSON.stringify({
      type: "result",
      subtype: "error_max_budget_usd",
      is_error: true,
      max_budget_usd: 0.75,
      result: "partial work",
    });

    expect(strategy.detectBudgetExhaustion(rawOutput)).toEqual({
      budgetUsd: 0.75,
    });
  });

  test("returns undefined for ordinary output", () => {
    const rawOutput = JSON.stringify({
      type: "result",
      subtype: "success",
      result: "done",
    });

    expect(strategy.detectBudgetExhaustion(rawOutput)).toBeUndefined();
  });
});

describe("ClaudeStrategy.extractUsage", () => {
  test("maps the JSON envelope usage and cost", () => {
    const rawOutput = JSON.stringify({
      type: "result",
      is_error: false,
      result: "done",
      usage: {
        input_tokens: 1200,
        output_tokens: 340,
        cache_read_input_tokens: 8000,
        cache_creation_input_tokens: 120,
      },
      total_cost_usd: 0.0123,
    });

    expect(strategy.extractUsage?.(rawOutput)).toEqual({
      inputTokens: 1200,
      outputTokens: 340,
      cacheReadTokens: 8000,
      cacheWriteTokens: 120,
      reasoningTokens: 0,
      costUsd: 0.0123,
      source: "reported",
    });
  });

  test("keeps a missing cost as null", () => {
    const rawOutput = JSON.stringify({
      type: "result",
      result: "done",
      usage: { input_tokens: 5, output_tokens: 2 },
    });

    expect(strategy.extractUsage?.(rawOutput)?.costUsd).toBeNull();
  });

  test("returns undefined for plain text or a non-envelope", () => {
    expect(strategy.extractUsage?.("plain text")).toBeUndefined();
    expect(strategy.extractUsage?.('{"result":"hola"}')).toBeUndefined();
  });
});

describe("ClaudeStrategy while it runs", () => {
  const strategy = new ClaudeStrategy();
  const line = (content: unknown[]) => JSON.stringify({ type: "assistant", message: { content } });

  test("asks for a stream and tells tools and words, never what a file held", () => {
    expect(strategy.streamArgs(["-p", "--output-format", "json", "hi"])).toEqual(["-p", "--verbose", "--output-format", "stream-json", "hi"]);
    expect(strategy.activity(line([{ type: "tool_use", name: "Read", input: { file_path: "/a.txt" } }, { type: "text", text: "done" }]))).toEqual([
      { kind: "tool", text: "Read /a.txt" },
      { kind: "text", text: "done" },
    ]);
    expect(strategy.activity(JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", content: "secret" }] } }))).toEqual([]);
    expect(strategy.activity(line([{ type: "tool_use", name: "StructuredOutput", input: {} }]))).toEqual([]);
    expect(strategy.activity("not json")).toEqual([]);
  });

  test("the answer, the cost and a spent budget come from the last line", () => {
    const stream = `${line([{ type: "text", text: "error_max_budget_usd" }])}\n{"duration_ms":1,"result":"ok","total_cost_usd":0.5,"type":"result"}\n`;
    expect(strategy.extractOutput(stream)).toBe("ok");
    expect(strategy.extractUsage(stream)?.costUsd).toBe(0.5);
    expect(strategy.detectBudgetExhaustion(stream)).toBeUndefined();
  });
});

test("an agent in dontAsk can search its folder without being allowed to search elsewhere", () => {
  const args = new ClaudeStrategy().buildArgs({ name: "a", runner: "claude", workspace: ".", permissionMode: "dontAsk", allowedTools: "Bash(git log:*), Task" }, "hi");
  expect(args[args.indexOf("--tools") + 1]).toBe("Bash,Read,Edit,Write,Glob,Grep,WebFetch,WebSearch,Task");
  expect(args.indexOf("--allowedTools") >= 0 && args.includes("Glob")).toBe(false);
  expect(new ClaudeStrategy().buildArgs({ name: "a", runner: "claude", workspace: "." }, "hi")).not.toContain("--tools");
});
