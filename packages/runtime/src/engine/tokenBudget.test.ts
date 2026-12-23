import { expect, test } from "bun:test";

import { createUsageCollector, emptyUsage } from "../usage/usage";
import type { AgentConfig } from "./agents/agentConfig";
import { createTokenBudget, type TokenNotice } from "./tokenBudget";

const agent = (name: string, extra: Partial<AgentConfig> = {}): AgentConfig => ({ name, runner: "mock", workspace: ".", ...extra }) as AgentConfig;

function setup(agents: AgentConfig[], run: { limit?: number; onLimit?: "stop" | "warn" } = {}) {
  const usage = createUsageCollector();
  const notices: TokenNotice[] = [];
  const budget = createTokenBudget({ agents: new Map(agents.map((a) => [a.name, a])), usage, notify: (n) => notices.push(n), ...run });
  const spend = (name: string, tokens: number) => usage.record(name, { ...emptyUsage(), inputTokens: tokens });
  return { budget, notices, spend, who: () => { const turn = budget.before(agents[0]!); return turn.ok ? turn.agent.name : turn.error.code; } };
}

test("a used-up agent hands over, along the chain, until it ends", () => {
  const all = [agent("A", { tokenLimit: 100, fallback: "B", systemPrompt: "job" }), agent("B", { tokenLimit: 50 })];
  const { budget, notices, spend, who } = setup(all);
  expect(who()).toBe("A");
  spend("A", 100);
  const turn = budget.before(all[0]!);
  expect(turn.ok && [turn.agent.name, turn.agent.systemPrompt]).toEqual(["B", "job"]);
  expect(notices.at(-1)).toMatchObject({ kind: "handover", agent: "A", to: "B" });
  spend("B", 50);
  expect(who()).toBe("TOKEN_LIMIT_REACHED");
});

test("an agent told to warn goes on and says so every time", () => {
  const { notices, spend, who } = setup([agent("A", { tokenLimit: 10, onTokenLimit: "warn" })]);
  spend("A", 10);
  expect([who(), who()]).toEqual(["A", "A"]);
  expect(notices.filter((n) => n.kind === "over")).toHaveLength(2);
});

test("close and reached are each told once", () => {
  const all = [agent("A", { tokenLimit: 100 })];
  const { budget, notices, spend } = setup(all, { limit: 1000 });
  for (const tokens of [80, 1, 19, 1]) { spend("A", tokens); budget.after(all[0]!); }
  expect(notices.map((n) => n.kind)).toEqual(["near", "reached"]);
});

test("the run's limit stops everything, or only warns when asked", () => {
  const stop = setup([agent("A")], { limit: 5 });
  stop.spend("A", 5);
  expect(stop.who()).toBe("TOKEN_LIMIT_REACHED");
  const warn = setup([agent("A")], { limit: 5, onLimit: "warn" });
  warn.spend("A", 5);
  expect(warn.who()).toBe("A");
  expect(warn.notices[0]!.kind).toBe("over");
});
