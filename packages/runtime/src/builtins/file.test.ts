import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileReadError, MAX_FILE_BYTES, readWorkspaceFile } from "./file";

const workDir = mkdtempSync(join(tmpdir(), "sam-file-"));

afterAll(() => {
  rmSync(workDir, { recursive: true, force: true });
});

test("reads a UTF-8 file relative to the workspace", () => {
  writeFileSync(join(workDir, "spec.md"), "hello\nworld\n");

  expect(readWorkspaceFile("spec.md", workDir)).toBe("hello\nworld\n");
});

test("strips a leading BOM", () => {
  writeFileSync(join(workDir, "bom.txt"), "\uFEFFcontent");

  expect(readWorkspaceFile("bom.txt", workDir)).toBe("content");
});

test("rejects an absolute path", () => {
  expect(() => readWorkspaceFile("/etc/passwd", workDir)).toThrow(
    /must be relative to the workspace/,
  );
});

test("rejects a path that escapes the workspace", () => {
  expect(() => readWorkspaceFile("../outside.txt", workDir)).toThrow(
    /inside the workspace/,
  );
});

test("rejects a missing file", () => {
  expect(() => readWorkspaceFile("missing.md", workDir)).toThrow(
    /file not found/,
  );
});

test("rejects a directory", () => {
  mkdirSync(join(workDir, "folder"));

  expect(() => readWorkspaceFile("folder", workDir)).toThrow(
    /not a regular file/,
  );
});

test("rejects a file above the size limit", () => {
  writeFileSync(join(workDir, "big.txt"), Buffer.alloc(MAX_FILE_BYTES + 1));

  expect(() => readWorkspaceFile("big.txt", workDir)).toThrow(
    /exceeds the .* limit/,
  );
});

test("rejects a missing workspace", () => {
  expect(() => readWorkspaceFile("spec.md", undefined)).toThrow(
    FileReadError,
  );
});

test.skipIf(process.platform === "win32")(
  "rejects a symlink that escapes the workspace",
  () => {
    const outside = mkdtempSync(join(tmpdir(), "sam-file-outside-"));
    try {
      writeFileSync(join(outside, "secret.txt"), "secret");
      symlinkSync(join(outside, "secret.txt"), join(workDir, "link.txt"));

      expect(() => readWorkspaceFile("link.txt", workDir)).toThrow(
        /inside the workspace/,
      );
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  },
);
