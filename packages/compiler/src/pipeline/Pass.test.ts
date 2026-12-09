import { describe, expect, test } from "bun:test";
import { pass, PassSequence, sequence } from "./Pass";

describe("PassSequence", () => {
  test("runs passes in order and feeds each output to the next", () => {
    const pipeline = sequence<number, string>(
      "math",
      pass("double", (n: number) => n * 2),
      pass("label", (n: number) => `value:${n}`),
    );

    expect(pipeline.run(3)).toBe("value:6");
  });

  test("nests sequences as ordinary passes", () => {
    const inner = sequence<number, number>(
      "inner",
      pass("inc", (n: number) => n + 1),
      pass("triple", (n: number) => n * 3),
    );
    const outer = new PassSequence<number, string>("outer", [
      inner,
      pass("label", (n: number) => String(n)),
    ]);

    expect(outer.run(1)).toBe("6");
  });

  test("returns the input when empty", () => {
    expect(sequence("empty").run(42)).toBe(42);
  });

  test("propagates the first error and stops", () => {
    const calls: string[] = [];
    const pipeline = sequence(
      "failing",
      pass("first", () => {
        calls.push("first");
        return 1;
      }),
      pass("boom", () => {
        calls.push("boom");
        throw new Error("stop");
      }),
      pass("never", () => {
        calls.push("never");
        return 2;
      }),
    );

    expect(() => pipeline.run(undefined)).toThrow("stop");
    expect(calls).toEqual(["first", "boom"]);
  });

  test("copies the pass list so later mutation does not change it", () => {
    const stages = [pass("only", (n: number) => n)];
    const pipeline = new PassSequence<number, number>("stable", stages);
    stages.push(pass("late", (n: number) => n + 1));

    expect(pipeline.run(1)).toBe(1);
  });
});
