import { describe, expect, test } from "bun:test";
import type { LocalAgentConfig } from "../engine/agents/agentConfig";
import { ClaudeStrategy } from "../strategies/agent/claudeStrategy";
import type { RunnerUsage } from "../usage/usage";
import { askProcess } from "./processAdapter";

/** A `claude` that prints one result envelope and exits with the given code. */
class FakeClaude extends ClaudeStrategy {
  constructor(private readonly envelope: unknown, private readonly exitCode: number) {
    super();
  }
  override getBinaryName(): string {
    return process.execPath;
  }
  override buildArgs(): string[] {
    return ["-e", `console.log(${JSON.stringify(JSON.stringify(this.envelope))}); process.exit(${this.exitCode})`];
  }
}

async function ask(envelope: unknown, exitCode: number) {
  const spent: RunnerUsage[] = [];
  const agent = { name: "Writer", runner: "claude", workspace: "." } as LocalAgentConfig;
  const result = await askProcess(new FakeClaude(envelope, exitCode), {
    agent,
    prompt: "hi",
    options: { recordUsage: (_name: string, usage: RunnerUsage) => spent.push(usage) },
  });
  return { result, spent };
}

describe("askProcess", () => {
  const exhausted = { type: "result", subtype: "error_max_budget_usd", is_error: true, total_cost_usd: 0.2 };

  test("counts what a call spent when it fails on its budget", async () => {
    const { result, spent } = await ask(exhausted, 1);

    expect(result.ok === false && result.error.code).toBe("BUDGET_EXHAUSTED");
    expect(spent).toMatchObject([{ costUsd: 0.2 }]);
  });

  test("returns an answer that only talks about the budget error", async () => {
    const { result } = await ask({ type: "result", subtype: "success", result: "error_max_budget_usd" }, 0);

    expect(result).toEqual({ ok: true, value: "error_max_budget_usd" });
  });
});
