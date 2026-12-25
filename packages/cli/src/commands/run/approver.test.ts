import { describe, expect, test } from "bun:test";
import { PassThrough } from "node:stream";
import { terminalApprover } from "./approver";

const terminal = (isTTY: boolean) => ({ input: Object.assign(new PassThrough(), { isTTY }), output: Object.assign(new PassThrough(), { isTTY }) });

describe("terminal approver", () => {
  test("is absent without a terminal, so approve denies", () => {
    expect(terminalApprover(terminal(false))).toBeUndefined();
  });

  test.each([
    ["y", true],
    ["sí", true],
    ["", false],
    ["no", false],
    ["yesterday", false],
  ])("reads %p as %p", async (typed, approved) => {
    const io = terminal(true);
    const answer = terminalApprover(io)!({ message: "send?", data: "x" });
    io.input.write(`${typed}\n`);

    expect(await answer).toBe(approved);
  });
});
