import { describe, expect, test } from "bun:test";
import type { FlowUsageReport } from "@sam-lang/runtime";
import { formatUsageReport } from "./output";

function report(overrides: Partial<FlowUsageReport> = {}): FlowUsageReport {
  return {
    totals: {
      inputTokens: 100,
      outputTokens: 20,
      cacheReadTokens: 40,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      costUsd: 0.0123,
      source: "reported",
    },
    agents: [
      {
        agent: "Fixer",
        calls: 1,
        usage: {
          inputTokens: 100,
          outputTokens: 20,
          cacheReadTokens: 40,
          cacheWriteTokens: 0,
          reasoningTokens: 0,
          costUsd: 0.0123,
          source: "reported",
        },
      },
    ],
    ...overrides,
  };
}

describe("formatUsageReport", () => {
  test("prints totals and per-agent lines", () => {
    const text = formatUsageReport(report());

    expect(text).toContain("usage: 160 tokens · $0.0123");
    expect(text).toContain("Fixer");
    expect(text).toContain("100 in (40 cached) · 20 out · $0.0123");
  });

  test("says cost unknown instead of zero when the runner reports none", () => {
    const text = formatUsageReport(
      report({
        totals: { ...report().totals, costUsd: null },
        agents: [
          { ...report().agents[0]!, usage: { ...report().agents[0]!.usage, costUsd: null } },
        ],
      }),
    );

    expect(text).toContain("cost unknown");
  });

  test("labels estimated usage", () => {
    const text = formatUsageReport(
      report({
        totals: { ...report().totals, source: "estimated" },
        agents: [
          {
            ...report().agents[0]!,
            usage: { ...report().agents[0]!.usage, source: "estimated" },
          },
        ],
      }),
    );

    expect(text).toContain("(estimated)");
  });

  test("prints small non-zero costs instead of rounding to zero", () => {
    const text = formatUsageReport(
      report({
        totals: { ...report().totals, costUsd: 0.00001 },
        agents: [],
      }),
    );

    expect(text).toContain("$0.000010");
  });
});
