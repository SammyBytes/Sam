import { describe, expect, test } from "bun:test";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openAuditFile } from "./file";
import { createAuditLog } from "./log";
import { verifyAudit } from "./verify";

async function record(entries = 3) {
  const lines: string[] = [];
  const log = createAuditLog(async (line) => void lines.push(line), "r1");
  await Promise.all(Array.from({ length: entries }, (_, index) => log.record({ kind: "agent", agent: `A${index}` })));
  await log.record({ kind: "end", ok: true });
  return { lines, log, text: lines.join("") };
}

describe("audit record", () => {
  test("verifies an untouched run and gives its head", async () => {
    const { text, log } = await record();

    expect(verifyAudit(text)).toEqual({ ok: true, entries: 4, head: log.head() });
  });

  test("shows edited, removed, reordered and cut entries", async () => {
    const { lines, text } = await record();

    expect(verifyAudit(text.replace('"A1"', '"B1"'))).toMatchObject({ ok: false, line: 2, reason: "was changed" });
    expect(verifyAudit([lines[0], lines[2], lines[3]].join(""))).toMatchObject({ ok: false, line: 2 });
    expect(verifyAudit([lines[1], lines[0]].join(""))).toMatchObject({ ok: false, line: 1 });
    expect(verifyAudit(lines.slice(0, 3).join(""))).toMatchObject({ ok: false, reason: expect.stringContaining("did not finish") });
    expect(verifyAudit("not json\n")).toMatchObject({ ok: false, line: 1 });
  });

  test("stops recording, and so the run, once a write fails", async () => {
    let writes = 0;
    const log = createAuditLog(async () => {
      if (++writes === 2) throw new Error("disk full");
    }, "r1");

    await log.record({ kind: "run" });
    await expect(log.record({ kind: "agent" })).rejects.toThrow("disk full");
    await expect(log.record({ kind: "agent" })).rejects.toThrow("disk full");
    expect(writes).toBe(2);
  });

  test("keeps one private file per run", async () => {
    const directory = await mkdtemp(join(tmpdir(), "sam-audit-"));
    const first = await openAuditFile(directory);
    const second = await openAuditFile(directory);
    await first.record({ kind: "end", ok: true });

    expect(first.path).not.toBe(second.path);
    expect(verifyAudit(await readFile(first.path, "utf8")).ok).toBe(true);
    // Windows has no owner-only file mode
    if (process.platform !== "win32") expect((await stat(first.path)).mode & 0o777).toBe(0o600);
  });
});
