import { describe, expect, test } from "bun:test";
import { firstFailure, replayDelay, stateAt, timeAt } from "./replay";
import type { RunEvent } from "./run";

const events: RunEvent[] = [
  { type: "run:start", flow: "F", dryRun: false, t: 0 },
  { type: "step:start", node: "a", kind: "agent", name: "A", t: 10 },
  { type: "step:end", node: "a", ok: true, durationMs: 1000, usage: null, t: 1010 },
  { type: "step:start", node: "b", kind: "agent", name: "B", t: 1020 },
  { type: "step:end", node: "b", ok: false, durationMs: 20, usage: null, error: "E", t: 1040 },
  { type: "run:end", ok: false, exitCode: 4, usage: null, t: 1050 },
];

describe("stateAt", () => {
  test("shows the run as it was after the first N events", () => {
    expect(stateAt(events, 0).status).toBe("idle");
    expect(stateAt(events, 2)).toMatchObject({ status: "running", active: "a", steps: { a: { status: "running" } } });
    expect(stateAt(events, 3).steps.a?.status).toBe("ok");
    expect(stateAt(events, 6).status).toBe("failed");
  });
  test("asking for more than there is shows the end, and less than zero the start", () => {
    expect(stateAt(events, 99)).toEqual(stateAt(events, 6));
    expect(stateAt(events, -3).status).toBe("idle");
  });
  test("a stopped run replays as stopped", () => {
    const stopped: RunEvent[] = [events[0]!, events[1]!, { type: "run:stopped", t: 50 }];
    expect(stateAt(stopped, 3)).toMatchObject({ status: "cancelled", steps: { a: { status: "failed", error: "cancelled" } } });
  });
});

test("timeAt is the time of the last event shown", () => {
  expect(timeAt(events, 0)).toBe(0);
  expect(timeAt(events, 3)).toBe(1010);
  expect(timeAt(events, 99)).toBe(1050);
  expect(timeAt([{ type: "run:start", flow: "F", dryRun: false }], 1)).toBe(0);
});

describe("firstFailure", () => {
  test("is the count that shows the first failed step", () => {
    expect(firstFailure(events)).toBe(5);
    expect(stateAt(events, firstFailure(events)!).steps.b?.status).toBe("failed");
  });
  test("a run that only fails at the end points at the end", () => {
    expect(firstFailure([events[0]!, { type: "run:end", ok: false, exitCode: 6, usage: null }])).toBe(2);
  });
  test("a stopped run counts, a clean run has none", () => {
    expect(firstFailure([events[0]!, { type: "run:stopped" }])).toBe(2);
    expect(firstFailure([events[0]!, events[1]!, events[2]!, { type: "run:end", ok: true, exitCode: 0, usage: null }])).toBeNull();
  });
});

describe("replayDelay", () => {
  test("the first event shows at once", () => {
    expect(replayDelay(events, 0, 1)).toBe(0);
  });
  test("short gaps are lifted to a minimum and long ones capped, then divided by speed", () => {
    expect(replayDelay(events, 1, 1)).toBe(120);
    expect(replayDelay(events, 2, 1)).toBe(900);
    expect(replayDelay(events, 2, 2)).toBe(450);
    expect(replayDelay(events, 4, 4)).toBe(30);
  });
  test("events without times play at the minimum pace", () => {
    expect(replayDelay([{ type: "run:stopped" }, { type: "run:stopped" }], 1, 1)).toBe(120);
  });
});
