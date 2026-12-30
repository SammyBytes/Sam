import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chunk } from "./chunk";
import { readWorkspaceFile } from "./file";

test.skipIf(process.platform === "win32")("a .env that is a link is refused", () => {
  const folder = mkdtempSync(join(tmpdir(), "sam-envlink-"));
  try {
    writeFileSync(join(folder, "env.real"), "A=1");
    symlinkSync("env.real", join(folder, ".env"));
    expect(() => readWorkspaceFile(".env", folder)).toThrow(/environment variables/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("a value that starts with a space is not cut", () => {
  expect(chunk("aaaaaaa SECRET-42 tail", 8, [[7, 17]]).join("")).toContain(" SECRET-42");
});
