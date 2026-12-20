import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { createEventTap, type RuntimeEvent } from "./events";
import { err, ok } from "./result";
import type { Runtime } from "./types";
import { createUsageCollector } from "./usage/usage";

function baseRuntime(overrides: Partial<Runtime> = {}): Runtime {
  const usage = createUsageCollector();
  return {
    use: async () => ok({}) as never,
    useUnsafe: async () => ok("out"),
    file: async () => "",
    mark: () => {},
    getUsageReport: () => usage.report(),
    resetUsage: () => usage.reset(),
    dispose: () => {},
    mapParallel: async (items, _options, worker) => {
      const values: unknown[] = [];
      for (const item of items) {
        const outcome = await worker(item, new AbortController().signal);
        if (outcome.kind === "yield") values.push(outcome.value);
      }
      return { kind: "done", values } as never;
    },
    ...overrides,
  };
}

function tap() {
  const events: RuntimeEvent[] = [];
  return { events, ...{ tap: createEventTap((e) => events.push(e)) } };
}

describe("createEventTap", () => {
  test("stamps events with a monotonic seq", () => {
    const { events, tap: t } = tap();
    t.emit({ type: "mark", node: "main:1:1", phase: "then" });
    t.emit({ type: "mark", node: "main:1:1", phase: "else" });
    expect(events.map((e) => e.seq)).toEqual([0, 1]);
  });

  test("emits step:start and step:end around an agent call", async () => {
    const { events, tap: t } = tap();
    const runtime = t.wrapRuntime(baseRuntime());
    await runtime.use("Fixer", "SECRET PROMPT", z.object({}), { node: "main:2:3" });

    expect(events.map((e) => e.type)).toEqual(["step:start", "step:end"]);
    expect(events[0]).toMatchObject({ node: "main:2:3", kind: "agent", name: "Fixer" });
    expect(events[1]).toMatchObject({ ok: true, node: "main:2:3" });
    expect(JSON.stringify(events)).not.toContain("SECRET PROMPT");
  });

  test("reports the error code of a failed call", async () => {
    const { events, tap: t } = tap();
    const runtime = t.wrapRuntime(
      baseRuntime({
        useUnsafe: async () =>
          err({ code: "AGENT_TIMEOUT", agentName: "A", message: "x" } as never),
      }),
    );
    const result = await runtime.useUnsafe("A", "p");
    expect(result.ok).toBe(false);
    expect(events[1]).toMatchObject({ ok: false, error: { code: "AGENT_TIMEOUT" } });
  });

  test("emits step:end with EXCEPTION when the call throws", async () => {
    const { events, tap: t } = tap();
    const runtime = t.wrapRuntime(
      baseRuntime({
        useUnsafe: async () => {
          throw new Error("boom");
        },
      }),
    );
    await expect(runtime.useUnsafe("A", "p")).rejects.toThrow("boom");
    expect(events[1]).toMatchObject({ ok: false, error: { code: "EXCEPTION" } });
  });

  test("attributes usage to the step that recorded it", async () => {
    const { events, tap: t } = tap();
    const collector = t.wrapUsage(createUsageCollector());
    const usage = {
      inputTokens: 5,
      outputTokens: 2,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      costUsd: null,
      source: "reported" as const,
    };
    const runtime = t.wrapRuntime(
      baseRuntime({
        useUnsafe: async (name) => {
          collector.record(name, usage);
          return ok("x");
        },
      }),
    );
    await runtime.useUnsafe("A", "p");
    expect(events[1]).toMatchObject({ usage: { inputTokens: 5 } });
    expect(collector.report().totals.inputTokens).toBe(5);
  });

  test("tags worker events with their index and brackets the for", async () => {
    const { events, tap: t } = tap();
    const runtime = t.wrapRuntime(baseRuntime());
    await runtime.mapParallel(
      ["a", "b"],
      { parallel: 2, node: "main:3:1" },
      async (item) => {
        await runtime.useUnsafe("A", String(item), { node: "main:3:30" });
        return { kind: "continue" } as never;
      },
    );

    const phases = events
      .filter((e) => e.type === "mark")
      .map((e) => (e as { phase: string }).phase);
    expect(phases).toEqual(["enter", "iteration", "iteration", "exit"]);
    const workers = events
      .filter((e) => e.type === "step:start")
      .map((e) => (e as { worker?: number }).worker);
    expect(workers).toEqual([0, 1]);
  });

  test("wrapCheck reports exit code and keeps the result", async () => {
    const { events, tap: t } = tap();
    const check = t.wrapCheck(async () => ({
      ok: false,
      exit_code: 2,
      output_tail: "secret output",
    }));
    const result = await check(
      { name: "Tests", command: "x", cwd: ".", timeoutMs: 1 },
      { node: "main:4:1" },
    );
    expect(result.exit_code).toBe(2);
    expect(events[1]).toMatchObject({ kind: "check", name: "Tests", ok: false, exit_code: 2 });
    expect(JSON.stringify(events)).not.toContain("secret output");
  });

  test("emits step:retry inside the call, keeping start/end balanced", async () => {
    const { events, tap: t } = tap();
    const runtime = t.wrapRuntime(
      baseRuntime({
        useUnsafe: async (_name, _prompt, options) => {
          options?.onRetry?.({ attempt: 1, reason: "HTTP 429", delayMs: 250 });
          return ok("x");
        },
      }),
    );
    await runtime.useUnsafe("A", "p", { node: "main:1:1" });

    expect(events.map((e) => e.type)).toEqual([
      "step:start",
      "step:retry",
      "step:end",
    ]);
    expect(events[1]).toMatchObject({
      node: "main:1:1",
      attempt: 1,
      reason: "HTTP 429",
      delay_ms: 250,
    });
  });

  test("verbose adds prompts, outputs and error messages; default does not", async () => {
    const calls = async (verbose: boolean) => {
      const events: RuntimeEvent[] = [];
      const t = createEventTap((e) => events.push(e), { verbose });
      const runtime = t.wrapRuntime(
        baseRuntime({ useUnsafe: async () => ok("the answer") }),
      );
      await runtime.useUnsafe("A", "the prompt");
      return JSON.stringify(events);
    };

    const quiet = await calls(false);
    expect(quiet).not.toContain("the prompt");
    expect(quiet).not.toContain("the answer");

    const loud = await calls(true);
    expect(loud).toContain('"prompt":"the prompt"');
    expect(loud).toContain('"output":"the answer"');
  });

  test("verbose check events carry the command and output tail", async () => {
    const events: RuntimeEvent[] = [];
    const t = createEventTap((e) => events.push(e), { verbose: true });
    const check = t.wrapCheck(async () => ({
      ok: true,
      exit_code: 0,
      output_tail: "tail text",
    }));
    await check({ name: "T", command: "echo hi", cwd: ".", timeoutMs: 1 });
    expect(events[0]).toMatchObject({ prompt: "echo hi" });
    expect(events[1]).toMatchObject({ output: "tail text" });
  });
});
