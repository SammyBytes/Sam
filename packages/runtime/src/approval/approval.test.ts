import { describe, expect, test } from "bun:test";
import { createApprove, printable } from "./approval";

describe("approve", () => {
  test("gives the data back only on a yes", async () => {
    const asked: string[] = [];
    const approve = createApprove(async ({ message, data }) => {
      asked.push(`${message} ${data}`);
      return message === "send?";
    });

    expect(await approve("send?", { to: "a" })).toEqual({ ok: true, value: { to: "a" } });
    expect(await approve("delete?", "x")).toMatchObject({ ok: false, error: { code: "APPROVAL_DENIED" } });
    expect(asked[0]).toBe('send? {\n  "to": "a"\n}');
  });

  test("says no without an approver, when it fails, or after cancelling", async () => {
    const aborted = AbortSignal.abort();
    const failing = createApprove(async () => {
      throw new Error("closed");
    });

    expect((await createApprove()("m", 1)).ok).toBe(false);
    expect((await failing("m", 1)).ok).toBe(false);
    expect((await createApprove(async () => true)("m", 1, { signal: aborted })).ok).toBe(false);
  });

  test("writes out characters that would change what the screen shows", () => {
    expect(printable("pay \u001b[2K\u202e001\u200b\r\nok")).toBe("pay \\u{1b}[2K\\u{202e}001\\u{200b}\\u{d}\nok");
    expect(printable("a\ufe0f\u3164b é")).toBe("a\\u{fe0f}\\u{3164}b é");
  });

  test("asks one question at a time", async () => {
    let open = 0;
    let most = 0;
    const approve = createApprove(async () => {
      most = Math.max(most, ++open);
      await Bun.sleep(5);
      open--;
      return true;
    });

    await Promise.all([approve("a", 1), approve("b", 2), approve("c", 3)]);

    expect(most).toBe(1);
  });
});
