import { describe, expect, test } from "bun:test";
import { z } from "zod";

import { totalTokens } from "../../usage/usage";
import type { LocalAgentConfig } from "../../engine/agents/agentConfig";
import { AntigravityStrategy } from "./antigravityStrategy";

const strategy = new AntigravityStrategy();
const agent: LocalAgentConfig = { name: "A", runner: "antigravity", workspace: "." };

const args = (overrides: Partial<LocalAgentConfig> = {}, schema?: z.ZodTypeAny) => strategy.buildArgs({ ...agent, ...overrides }, "Do it", schema);
const settings = (list: string[]) => JSON.parse(list[list.indexOf("--settings") + 1]!) as { permissions: { allow: string[]; deny: string[] } };

describe("AntigravityStrategy", () => {
  test("by default nothing may be written or run, whatever the person allowed for themselves", () => {
    for (const given of [{}, { permissionMode: "plan" }, { allowWrites: true }, { permissionMode: "acceptEdits" }] as Partial<LocalAgentConfig>[]) {
      expect(settings(args(given)).permissions.allow).toEqual([]);
      expect(settings(args(given)).permissions.deny).toEqual(expect.arrayContaining(["command(*)", "write_file(*)", "mcp(*)"]));
    }
  });

  test("a writer may edit files and still not run anything", () => {
    const { deny } = settings(args({ permissionMode: "acceptEdits", allowWrites: true })).permissions;
    expect(deny).not.toContain("write_file(*)");
    expect(deny).toContain("command(*)");
  });

  test("the system prompt goes before the task, which is last", () => {
    expect(args({ systemPrompt: "Be terse.", model: "m" }).at(-1)).toBe("System instructions:\nBe terse.\n\nDo it");
    expect(args().slice(-2)).toEqual(["--print", "Do it"]);
    expect(args()).not.toContain("--dangerously-skip-permissions");
  });

  test("asks for the shape it needs and takes it from the envelope", () => {
    const list = args({}, z.object({ ok: z.boolean() }));
    expect(JSON.parse(list[list.indexOf("--json-schema") + 1]!).properties).toHaveProperty("ok");
    expect(strategy.extractOutput(JSON.stringify({ status: "SUCCESS", response: "Sure. {}", structured_output: { ok: true } }))).toBe('{"ok":true}');
  });

  test("an error, or a refusal with no answer, is a failure", () => {
    expect(() => strategy.extractOutput(JSON.stringify({ status: "ERROR", error: "boom" }))).toThrow("boom");
    expect(() => strategy.extractOutput(JSON.stringify({ status: "SUCCESS", response: "", denied_actions: [{ action: "command" }] }))).toThrow("command");
    expect(strategy.extractOutput(JSON.stringify({ status: "SUCCESS", response: "done\n", denied_actions: [{ action: "command" }] }))).toBe("done");
  });

  test("reports tokens; there is no price", () => {
    const usage = strategy.extractUsage(JSON.stringify({ status: "SUCCESS", usage: { input_tokens: 5, output_tokens: 2, thinking_tokens: 1, cache_read_tokens: 3 } }));
    expect(usage).toMatchObject({ inputTokens: 2, outputTokens: 1, reasoningTokens: 1, cacheReadTokens: 3, costUsd: null });
    // the same total `agy` reports: input plus output
    expect(totalTokens(usage!)).toBe(7);
  });
});
