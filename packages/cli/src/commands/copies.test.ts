import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const cli = path.join(import.meta.dir, "..", "cli.ts");
const sam = (...args: string[]) => Bun.spawnSync({ cmd: [process.execPath, cli, "copies", ...args] });

test("copies lists a folder with none and explains what is missing", () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), "sam-cli-copies-"));
  writeFileSync(path.join(folder, "a.txt"), "a\n");
  const listed = sam("list", "--project", folder);
  expect([listed.exitCode, listed.stdout.toString().trim()]).toEqual([0, "[]"]);
  expect(sam("apply", "--project", folder).exitCode).toBe(2);
  expect(sam("apply", "--project", folder, "--copy", "/nowhere").stderr.toString()).toContain("no longer there");
  expect(existsSync(path.join(folder, ".sam"))).toBe(false);
  rmSync(folder, { recursive: true, force: true });
});
