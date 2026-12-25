import { describe, expect, test } from "bun:test";
import { createApprovals } from "./approvals";

const question = { run: "r1", trigger: "/claims", message: "Pay?", data: "100" };

describe("createApprovals", () => {
  test("waits for a decision and takes it once", async () => {
    const approvals = createApprovals(60_000);
    const answer = approvals.ask(question);
    const [pending] = approvals.list();

    expect(pending).toMatchObject(question);
    expect(approvals.decide(pending!.id, true)).toBe(true);
    expect(approvals.decide(pending!.id, false)).toBe(false);
    expect(await answer).toBe(true);
    expect(approvals.list()).toEqual([]);
  });

  test("denies when the time runs out", async () => {
    expect(await createApprovals(5).ask(question)).toBe(false);
  });

  test("denies what a finished run or a closing server leaves", async () => {
    const approvals = createApprovals(60_000);
    const first = approvals.ask(question);
    approvals.forget("r1");
    const second = approvals.ask({ ...question, run: "r2" });
    approvals.close();

    expect([await first, await second, await approvals.ask(question)]).toEqual([false, false, false]);
  });
});
