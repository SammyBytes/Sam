import { describe, expect, test } from "bun:test";

import { createRecorder } from "../engine/recorder";
import type { Protector } from "../privacy";
import { createDataGuard } from "../privacy/guard";
import { createAuditLog } from "./log";
import { verifyAudit } from "./verify";

const SECRET = "Zq7Kp2Xw9Lm4Rt6Vb1Nc";

const keep: Protector = async (text) => ({ text, replacements: {} });

function recording(protector: Protector = keep) {
  const lines: string[] = [];
  const audit = createAuditLog(async (line) => void lines.push(line), "r", true);
  return { lines, audit, recorder: createRecorder(audit, createDataGuard(protector)) };
}

const run = (command: string, output = "") => ({
  command,
  attempt: 1,
  result: { ok: false, exit_code: -1, output_tail: output },
  output,
});

describe("audit entries under hostile conditions", () => {
  test("hold no raw text when the data protector fails", async () => {
    const { lines, recorder } = recording(async () => {
      throw new Error("protector down");
    });

    await recorder.verify(run(`echo ${SECRET}`, `printed ${SECRET}`));
    await recorder.writeRefusal("Writer", [{ path: `${SECRET}.txt`, reason: "not_allowed" }]);

    expect(lines).toHaveLength(2);
    expect(lines.join("")).not.toContain(SECRET);
  });

  test("stay one per line, in a valid chain, with control characters in paths and output", async () => {
    const { lines, audit, recorder } = recording();
    const odd = 'a\n{"kind":"end"}\r\u2028"\u0000\ud800.txt';

    await recorder.verify(run(odd, odd));
    await recorder.writeRefusal("Writer", [{ path: odd, reason: "not_allowed" }]);

    expect(lines.join("").trimEnd().split("\n")).toHaveLength(2);
    await audit.record({ kind: "end", ok: true });
    expect(verifyAudit(lines.join(""))).toMatchObject({ ok: true, entries: 3 });
  });

  test("keep the chain valid when recorded at the same time", async () => {
    // the first entries are the slowest to protect, so they finish out of order
    const { lines, audit, recorder } = recording(async (text) => {
      await Bun.sleep(text.startsWith("slow") ? 20 : 0);
      return { text, replacements: {} };
    });
    const commands = ["slow 1", "slow 2", "fast 1", "fast 2"];

    await Promise.all(commands.map((command) => recorder.verify(run(command))));

    expect(lines).toHaveLength(commands.length);
    await audit.record({ kind: "end", ok: true });
    expect(verifyAudit(lines.join(""))).toMatchObject({ ok: true, entries: commands.length + 1 });
  });
});
