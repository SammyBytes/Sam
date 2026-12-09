import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { err, ok } from "../result";
import { createFlow } from "./FlowBuilder";
import { agentStep, unsafeAgentStep } from "./agentStep";
import { Loop, Sequence, step } from "./step";

const ctx = { workspace: "/tmp/work" };

describe("Sequence", () => {
  test("runs steps in order and passes the previous value", () => {
    const seen: unknown[] = [];
    const sequence = new Sequence("chain", [
      step("first", async () => ok(1)),
      step("second", async (_ctx, previous) => {
        seen.push(previous);
        return ok(2);
      }),
    ]);

    return sequence.execute(ctx).then((result) => {
      expect(result).toEqual({ ok: true, value: [1, 2] });
      expect(seen).toEqual([1]);
    });
  });

  test("stops at the first failure", async () => {
    const calls: string[] = [];
    const sequence = new Sequence("failing", [
      step("ok", async () => {
        calls.push("ok");
        return ok(1);
      }),
      step("bad", async () => {
        calls.push("bad");
        return err({
          code: "AGENT_NOT_FOUND",
          agentName: "Missing",
          message: "missing",
        });
      }),
      step("never", async () => {
        calls.push("never");
        return ok(3);
      }),
    ]);

    const result = await sequence.execute(ctx);
    expect(result.ok).toBe(false);
    expect(calls).toEqual(["ok", "bad"]);
  });
});

describe("Loop", () => {
  test("stops when the condition returns false", async () => {
    let runs = 0;
    const loop = new Loop("bounded", 10, (iteration) => iteration < 3, step("body", async () => {
      runs++;
      return ok(runs);
    }));

    const result = await loop.execute(ctx);
    expect(result).toEqual({ ok: true, value: [1, 2, 3] });
    expect(runs).toBe(3);
  });

  test("respects the mandatory cap", async () => {
    const loop = new Loop("capped", 2, () => true, step("body", async () => ok("x")));
    const result = await loop.execute(ctx);
    expect(result.ok).toBe(true);
    expect(result.ok && result.value).toHaveLength(2);
  });

  test("rejects a non-positive cap", () => {
    expect(() => new Loop("bad", 0, () => true, step("body", async () => ok(1)))).toThrow(
      "positive integer",
    );
  });
});

describe("FlowBuilder", () => {
  test("builds an immutable chain", () => {
    const base = createFlow("main").input("name", z.string());
    const withStep = base.step(step("greet", async () => ok("hello")));

    expect(base).not.toBe(withStep);
    expect(() => base.build()).toThrow("has no steps");
  });

  test("validates input and passes the input record to the first step", async () => {
    const flow = createFlow("main")
      .input("name", z.string())
      .step(
        step("greet", async (_ctx, previous) =>
          ok(`hi ${(previous as { name: string }).name}`),
        ),
      )
      .build();

    const result = await flow.run({ name: "Sam" }, ctx);
    expect(result).toEqual({ ok: true, value: ["hi Sam"] });
  });

  test("returns FLOW_INPUT_INVALID for bad input", async () => {
    const flow = createFlow("main")
      .input("age", z.number())
      .step(step("noop", async () => ok(true)))
      .build();

    const result = await flow.run({ age: "old" }, ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("FLOW_INPUT_INVALID");
  });

  test("supports branches and bounded loops", async () => {
    const flow = createFlow("branchy")
      .step(step("value", async () => ok(2)))
      .branch((previous) => previous === 2, step("even", async () => ok("even")))
      .loop("twice", 2, () => true, step("tick", async () => ok("tick")))
      .build();

    const result = await flow.run({}, ctx);
    expect(result).toEqual({ ok: true, value: [2, "even", ["tick", "tick"]] });
  });
});

describe("agentStep", () => {
  test("calls the runtime port with the selected prompt", async () => {
    const calls: string[] = [];
    const runtime = {
      use: async <T>(_agent: string, prompt: string, schema: z.ZodType<T>) => {
        calls.push(prompt);
        return ok(schema.parse({ score: 7 }));
      },
    };
    const schema = z.object({ score: z.number() });
    const classify = agentStep(runtime, "Classifier", schema, (previous) => `score ${previous}`);

    const result = await classify.execute(ctx, 4);
    expect(result).toEqual({ ok: true, value: { score: 7 } });
    expect(calls).toEqual(["score 4"]);
  });

  test("useUnsafe is available for raw textual agents", async () => {
    const runtime = {
      useUnsafe: async (_agent: string, prompt: string) => ok(prompt.toUpperCase()),
    };
    const upper = unsafeAgentStep(runtime, "Echo", (previous) => String(previous));

    const result = await upper.execute(ctx, "hi");
    expect(result).toEqual({ ok: true, value: "HI" });
  });
});
