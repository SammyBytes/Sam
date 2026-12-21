import { describe, expect, test } from "bun:test";
import { cancelRun, explainStartFailure, idleRun, nodeRun, parseRunEvent, reduceRun, type RunEvent, type RunState } from "./run";

const play = (events: RunEvent[]): RunState => events.reduce(reduceRun, idleRun());
const start = (node: string): RunEvent => ({ type: "step:start", node, kind: "agent", name: "A" });
const end = (node: string, ok = true, costUsd: number | null = null): RunEvent => ({
  type: "step:end", node, ok, durationMs: 10, usage: { inputTokens: 5, outputTokens: 2, costUsd },
});
const begin: RunEvent = { type: "run:start", flow: "F", dryRun: false };

describe("parseRunEvent", () => {
  test("reads the events sam prints", () => {
    expect(parseRunEvent('{"type":"run:start","schema":1,"flow":"Tour","dry_run":true,"seq":0,"t":1}')).toMatchObject({ type: "run:start", flow: "Tour", dryRun: true, t: 1 });
    expect(parseRunEvent('{"type":"mark","node":"F:1:1","phase":"else","seq":1,"t":2}')).toMatchObject({ type: "mark", node: "F:1:1", phase: "else", t: 2 });
    expect(parseRunEvent('{"type":"step:end","node":"F:1:1","kind":"agent","name":"A","ok":false,"duration_ms":7,"error":{"code":"TIMEOUT"},"seq":2,"t":3}')).toMatchObject({ ok: false, durationMs: 7, error: "TIMEOUT" });
  });
  test("reads the run total from the usage report", () => {
    const e = parseRunEvent('{"type":"run:end","ok":true,"exit_code":0,"usage":{"totals":{"inputTokens":9,"outputTokens":4,"costUsd":0.02}},"seq":9,"t":9}');
    expect(e).toMatchObject({ type: "run:end", usage: { inputTokens: 9, outputTokens: 4, costUsd: 0.02 } });
  });
  test("ignores what it does not know instead of failing", () => {
    for (const line of ["", "not json", "[]", '{"type":"future:thing"}', '{"type":"step:start"}', '{"type":"mark","node":"x","phase":"sideways"}'])
      expect(parseRunEvent(line)).toBeNull();
  });
});

describe("reduceRun", () => {
  test("a step goes from running to ok and the camera target follows it", () => {
    let s = play([begin, start("a")]);
    expect(s).toMatchObject({ status: "running", active: "a", steps: { a: { status: "running", runs: 1 } } });
    s = reduceRun(s, end("a"));
    expect(s.steps.a).toMatchObject({ status: "ok", durationMs: 10 });
    expect(s.active).toBeNull();
  });
  test("a call site inside a loop counts its runs", () => {
    const s = play([begin, start("a"), end("a"), start("a"), end("a", false)]);
    expect(s.steps.a).toMatchObject({ status: "failed", runs: 2 });
  });
  test("a retry is shown while waiting and cleared when the step ends", () => {
    let s = play([begin, start("a"), { type: "step:retry", node: "a", attempt: 1, reason: "HTTP 429", delayMs: 500 }]);
    expect(s.steps.a?.retry).toEqual({ attempt: 1, reason: "HTTP 429" });
    s = reduceRun(s, end("a"));
    expect(s.steps.a?.retry).toBeUndefined();
  });
  test("cost adds up per step, and the final report replaces the sum", () => {
    let s = play([begin, start("a"), end("a", true, 0.01), start("b"), end("b", true, 0.02)]);
    expect(s.usage).toEqual({ inputTokens: 10, outputTokens: 4, costUsd: 0.03 });
    expect(s.priced).toBe(true);
    s = reduceRun(s, { type: "run:end", ok: true, exitCode: 0, usage: { inputTokens: 12, outputTokens: 5, costUsd: 0.04 } });
    expect(s).toMatchObject({ status: "done", usage: { inputTokens: 12, costUsd: 0.04 } });
  });
  test("a run with no prices is not shown as free", () => {
    expect(play([begin, start("a"), end("a")]).priced).toBe(false);
  });
  test("marks keep the last phase and count rounds", () => {
    const s = play([begin, { type: "mark", node: "L", phase: "enter" }, { type: "mark", node: "L", phase: "iteration" }, { type: "mark", node: "L", phase: "iteration" }, { type: "mark", node: "B", phase: "then" }]);
    expect(s.marks).toEqual({ L: "iteration", B: "then" });
    expect(s.rounds).toEqual({ L: 2 });
  });
  test("a failed run keeps its message", () => {
    const s = play([begin, { type: "run:end", ok: false, exitCode: 4, usage: null, error: "boom" }]);
    expect(s).toMatchObject({ status: "failed", error: "boom" });
  });
  test("a new run starts clean", () => {
    const s = play([begin, start("a"), end("a"), begin]);
    expect(s.steps).toEqual({});
    expect(s.usage.inputTokens).toBe(0);
  });
  test("cancelling stops what was running", () => {
    const s = cancelRun(play([begin, start("a"), start("b"), end("a")]));
    expect(s).toMatchObject({ status: "cancelled", active: null });
    expect(s.steps.a?.status).toBe("ok");
    expect(s.steps.b).toMatchObject({ status: "failed", error: "cancelled" });
  });
});

describe("nodeRun", () => {
  test("a call shows its status, and how often it ran when more than once", () => {
    const once = play([begin, start("a"), end("a")]);
    expect(nodeRun(once, "a")).toEqual({ status: "ok", note: undefined });
    expect(nodeRun(play([begin, start("a"), end("a"), start("a")]), "a")).toEqual({ status: "running", note: "×2" });
    expect(nodeRun(once, "other")).toEqual({});
  });
  test("a loop is running until it exits and shows its round", () => {
    const inside = play([begin, { type: "mark", node: "L", phase: "enter" }, { type: "mark", node: "L", phase: "iteration" }, { type: "mark", node: "L", phase: "iteration" }]);
    expect(nodeRun(inside, "L")).toEqual({ status: "running", note: "round 2" });
    expect(nodeRun(reduceRun(inside, { type: "mark", node: "L", phase: "exit" }), "L")).toEqual({ status: "ok", note: "round 2" });
  });
  test("a branch is done once it chose a side", () => {
    expect(nodeRun(play([begin, { type: "mark", node: "B", phase: "else" }]), "B")).toEqual({ status: "ok", note: undefined });
  });
});

describe("content of a verbose run", () => {
  test("keeps what each call was asked, answered and why it failed", () => {
    const s = play([
      begin,
      parseRunEvent('{"type":"step:start","node":"a","kind":"agent","name":"A","prompt":"say hi"}')!,
      parseRunEvent('{"type":"step:end","node":"a","kind":"agent","name":"A","ok":false,"duration_ms":3,"output":{"x":1},"error":{"code":"E","message":"it broke"}}')!,
    ]);
    expect(s.steps.a).toMatchObject({ prompt: "say hi", output: '{\n  "x": 1\n}', error: "E", errorMessage: "it broke" });
  });
});

describe("explainStartFailure", () => {
  test("a missing input is said in plain words and says where to type it", () => {
    expect(explainStartFailure("Flow 'Tour' expects 1 argument(s), got 0.")).toContain("needs an input");
    expect(explainStartFailure("Flow 'Tour' expects 3 argument(s), got 1.")).toContain("3 inputs");
  });
  test("an input the flow does not take", () => {
    expect(explainStartFailure("Flow 'Tour' expects 0 argument(s), got 1.")).toContain("takes no input");
  });
  test("anything else is left as sam said it", () => {
    expect(explainStartFailure("Something else.")).toBe("Something else.");
  });
});
