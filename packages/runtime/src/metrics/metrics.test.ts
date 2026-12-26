import { describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventTap } from "../events";
import { createMetricsCollector } from "./collect";
import { appendMetrics, parseMetrics, METRICS_FILE } from "./file";
import { summarize } from "./summarize";

const identity = {
  flow: "Fix",
  file: "fix.sb",
  source: "flow Fix() {}",
  agents: new Map([["Writer", { runner: "claude", model: "claude-sonnet-5-6" }]]),
};

const usage = { inputTokens: 10, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0, costUsd: 0.02, source: "reported" as const };

/** A record of one agent step that needed a `verify` retry, and one check. */
async function sample() {
  const collector = createMetricsCollector(identity);
  const tap = createEventTap(collector.observe, { verbose: true });
  tap.emit({ type: "step:start", kind: "agent", name: "Writer", prompt: "secret prompt" });
  tap.emit({ type: "step:retry", kind: "agent", name: "Writer", attempt: 2, reason: "verify failed: bun test --token=abc", delay_ms: 0 });
  tap.emit({ type: "step:end", kind: "agent", name: "Writer", ok: true, duration_ms: 100, usage, output: "secret answer" });
  tap.emit({ type: "step:end", kind: "check", name: "Tests", ok: false, duration_ms: 20, exit_code: 1, output: "secret tail" });
  return collector.finish({ ok: false, error: "CHECK_FAILED" });
}

describe("run metrics", () => {
  test("counts retries and keeps the model", async () => {
    const [writer, tests] = (await sample()).steps;
    expect(writer).toMatchObject({ runner: "claude", model: "claude-sonnet-5-6", retries: 1, verify_retries: 1, usage });
    expect(tests).toMatchObject({ kind: "check", ok: false, error: "EXIT_1", usage: null });
  });

  test("keeps no prompts, answers, commands or output", async () => {
    const stored = JSON.stringify(await sample());
    expect(stored).not.toContain("secret");
    expect(stored).not.toContain("--token");
  });

  test("appends one line per run and skips a broken one", async () => {
    const directory = await mkdtemp(join(tmpdir(), "sam-metrics-"));
    try {
      await Promise.all([appendMetrics(directory, await sample()), appendMetrics(directory, await sample())]);
      const text = await readFile(join(directory, METRICS_FILE), "utf8");
      const parsed = parseMetrics(`${text}{"v":1,"ste`);
      expect(parsed.records).toHaveLength(2);
      expect(parsed.skipped).toBe(1);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  test("summarizes by step and leaves an unknown cost unknown", async () => {
    const record = await sample();
    const unpriced = { ...record, steps: [{ ...record.steps[0]!, retries: 0, usage: null }] };
    const [writer, tests] = summarize([record, unpriced]);
    expect(writer).toMatchObject({ calls: 2, ok: 2, first_try: 1, retries: 1, tokens: 15, cost_usd: 0.02, unpriced: 1 });
    expect(tests).toMatchObject({ calls: 1, ok: 0, cost_usd: null, unpriced: 0 });
    expect(summarize([record, { ...record, source: "other" }], { byVersion: true })).toHaveLength(4);
  });
});
