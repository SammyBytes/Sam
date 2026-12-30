import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readWorkspaceFile } from "./file";

const workspace = mkdtempSync(join(tmpdir(), "sam-env-"));
afterAll(() => rmSync(workspace, { recursive: true, force: true }));
for (const name of [".env", ".env.production", ".env.example"]) writeFileSync(join(workspace, name), "KEY=value");

test("environment files cannot be read, their examples can", () => {
  for (const name of [".env", ".env.production"]) expect(() => readWorkspaceFile(name, workspace)).toThrow(/environment variables/);
  expect(readWorkspaceFile(".env.example", workspace)).toBe("KEY=value");
});

test.skipIf(process.platform === "win32")("nor through a link", () => {
  symlinkSync(join(workspace, ".env"), join(workspace, "notes.txt"));
  expect(() => readWorkspaceFile("notes.txt", workspace)).toThrow(/environment variables/);
});
