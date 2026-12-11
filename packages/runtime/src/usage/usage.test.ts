import { describe, expect, test } from "bun:test";
import {
  createUsageCollector,
  emptyUsage,
  mergeUsage,
  totalTokens,
  type RunnerUsage,
} from "./usage";

function usage(overrides: Partial<RunnerUsage> = {}): RunnerUsage {
  return {
    inputTokens: 10,
    outputTokens: 2,
    cacheReadTokens: 3,
    cacheWriteTokens: 1,
    reasoningTokens: 0,
    costUsd: 0.5,
    source: "reported",
    ...overrides,
  };
}

describe("usage", () => {
  test("merges every bucket and sums costs", () => {
    const merged = mergeUsage(usage(), usage({ costUsd: 0.25 }));

    expect(merged.inputTokens).toBe(20);
    expect(merged.outputTokens).toBe(4);
    expect(merged.cacheReadTokens).toBe(6);
    expect(merged.cacheWriteTokens).toBe(2);
    expect(merged.costUsd).toBe(0.75);
    expect(merged.source).toBe("reported");
  });

  test("keeps a known cost when the other side is unknown", () => {
    expect(mergeUsage(usage(), usage({ costUsd: null })).costUsd).toBe(0.5);
    expect(
      mergeUsage(usage({ costUsd: null }), usage({ costUsd: null })).costUsd,
    ).toBeNull();
  });

  test("marks the merged value as estimated when either side is estimated", () => {
    expect(mergeUsage(usage(), usage({ source: "estimated" })).source).toBe(
      "estimated",
    );
  });

  test("counts total tokens across prompt, completion and cache", () => {
    expect(totalTokens(usage())).toBe(16);
  });

  test("aggregates by agent and preserves call counts", () => {
    const collector = createUsageCollector();
    collector.record("Fixer", usage());
    collector.record("Fixer", usage({ outputTokens: 3 }));
    collector.record("Reviewer", usage({ inputTokens: 100, costUsd: null }));

    const report = collector.report();

    expect(report.agents.map((entry) => entry.agent)).toEqual([
      "Fixer",
      "Reviewer",
    ]);
    expect(report.agents[0]!.calls).toBe(2);
    expect(report.agents[0]!.usage.outputTokens).toBe(5);
    expect(report.agents[1]!.usage.inputTokens).toBe(100);
    expect(report.totals.inputTokens).toBe(120);
    expect(report.totals.costUsd).toBe(1);
  });

  test("reports zero usage with no cost when nothing was recorded", () => {
    const report = createUsageCollector().report();

    expect(report.agents).toEqual([]);
    expect(report.totals.inputTokens).toBe(0);
    expect(report.totals.costUsd).toBeNull();
  });

  test("reset clears every bucket", () => {
    const collector = createUsageCollector();
    collector.record("Fixer", usage());
    collector.reset();

    expect(collector.report().agents).toEqual([]);
  });

  test("emptyUsage marks mock calls as reported zeroes", () => {
    const value = emptyUsage();

    expect(value.costUsd).toBe(0);
    expect(totalTokens(value)).toBe(0);
  });
});
