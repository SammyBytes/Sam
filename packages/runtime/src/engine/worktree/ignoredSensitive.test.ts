import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { SharedWorktrees, type SharedTurn } from "./sharedWorktree";
import { snapshotGuarded,validateWriteScope } from "./writeScope";

const IGNORED = [".env", ".env.*", "*.pem", "*.key", "id_rsa*", "secrets/", ".npmrc", ".pypirc", "node_modules/", ".venv/", "venv/", "vendor/", "dist/"];

const made: string[] = [];
const all: SharedWorktrees[] = [];

afterEach(() => {
  all.splice(0).forEach((copies) => copies.dispose());
  made.splice(0).forEach((folder) => rmSync(folder, { recursive: true, force: true }));
});

const git = (cwd: string, ...args: string[]) => Bun.spawnSync({ cmd: ["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], cwd });

function write(folder: string, file: string, text = "x\n"): void {
  mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
  writeFileSync(path.join(folder, file), text);
}

function repo(): string {
  const folder = realpathSync(mkdtempSync(path.join(os.tmpdir(), "sam-ignored-")));
  made.push(folder);
  git(folder, "init", "-q");
  write(folder, ".gitignore", `${IGNORED.join("\n")}\n`);
  git(folder, "add", "-A");
  git(folder, "commit", "-qm", "first");
  return folder;
}

function snapshot(folder: string) {
  const taken = snapshotGuarded(folder);
  if (!taken.ok) throw new Error(taken.error.message);
  return taken.value;
}

function refused(folder: string, baseline: ReturnType<typeof snapshot> = new Map()): string[] {
  const result = validateWriteScope("Writer", folder, "**", "HEAD", baseline);
  if (result.ok) return [];
  if (result.error.code !== "WRITE_SCOPE_VIOLATION") throw new Error(result.error.message);
  return result.error.violations.map((violation) => violation.path).sort();
}

describe("a git-ignored sensitive file", () => {
  test("is refused for every kind of sensitive path git can ignore, at any depth", () => {
    const folder = repo();
    const files = [".env.local", ".npmrc", "a/b/.env", "a/b/.pypirc", "a/id_rsa.pub", "a/secrets/token.txt", "dist/server.key", "name with space.pem"];
    files.forEach((file) => write(folder, file));

    expect(refused(folder)).toEqual([...files].sort());
  });

  test("is allowed inside installed dependency folders, however deep", () => {
    const folder = repo();
    for (const installed of ["node_modules", ".venv", "venv", "vendor"]) write(folder, `packages/a/${installed}/pkg/.env`);

    expect(refused(folder)).toEqual([]);
  });

  test("is not blamed on the agent when it was there and stayed the same", () => {
    const folder = repo();
    write(folder, ".env");

    expect(refused(folder, snapshot(folder))).toEqual([]);
  });

  test("is refused when the agent changes one that was there", () => {
    const folder = repo();
    write(folder, ".env", "OLD=1\n");
    const before = snapshot(folder);
    write(folder, ".env", "NEW=1\n");

    expect(refused(folder, before)).toEqual([".env"]);
  });
});

async function turn(copies: SharedWorktrees, folder: string): Promise<SharedTurn> {
  const got = await copies.turn("Writer", folder, { writes: true });
  if (!got.ok) throw new Error(got.error.message);
  made.push(got.value.worktreePath);
  return got.value;
}

function shared(): SharedWorktrees {
  const copies = new SharedWorktrees();
  all.push(copies);
  return copies;
}

const judge = (got: SharedTurn) => validateWriteScope("Writer", got.workspace, "**", got.baseCommit, got.baseline);

describe("a git-ignored sensitive file in a shared copy", () => {
  test("left by an earlier turn is not blamed on the next one", async () => {
    const folder = repo();
    const copies = shared();
    const first = await turn(copies, folder);
    write(first.workspace, ".env");
    first.finish(true);

    const second = await turn(copies, folder);
    expect(judge(second).ok).toBe(true);
    second.finish(true);
  });

  test("written by a rejected turn is deleted, and build output stays", async () => {
    const folder = repo();
    const copies = shared();
    const first = await turn(copies, folder);
    write(first.workspace, "a/.env");
    write(first.workspace, "dist/bundle.js");

    expect(judge(first).ok).toBe(false);
    first.finish(false);

    expect(existsSync(path.join(first.workspace, "a/.env"))).toBe(false);
    expect(existsSync(path.join(first.workspace, "dist/bundle.js"))).toBe(true);
  });
});

describe("what the baseline never excuses or hides", () => {
  test("agent configuration that was already there is still refused", () => {
    const folder = repo();
    write(folder, ".gitignore", `${IGNORED.join("\n")}\nopencode.json\n`);
    write(folder, "opencode.json", "{}\n");

    expect(refused(folder, snapshot(folder))).toContain("opencode.json");
  });

  // making a link on Windows needs a permission CI does not have
  test.skipIf(process.platform === "win32")("an ignored link pointed somewhere else is refused", () => {
    const folder = repo();
    symlinkSync("one", path.join(folder, ".env"));
    const before = snapshot(folder);
    rmSync(path.join(folder, ".env"));
    symlinkSync("two", path.join(folder, ".env"));

    expect(refused(folder, before)).toEqual([".env"]);
  });

  test("a file inside a nested repository in an ignored folder is refused", () => {
    const folder = repo();
    mkdirSync(path.join(folder, "dist/x"), { recursive: true });
    git(path.join(folder, "dist/x"), "init", "-q");
    write(folder, "dist/x/.env");

    expect(refused(folder)).toEqual(["dist/x/.env"]);
  });

  test("a folder git cannot read fails the check instead of passing it", () => {
    const folder = mkdtempSync(path.join(os.tmpdir(), "sam-not-a-repo-"));
    made.push(folder);

    expect(snapshotGuarded(folder)).toMatchObject({ ok: false, error: { code: "WRITE_SCOPE_CHECK_FAILED" } });
  });
});

describe("discarding a turn", () => {
  test("of a read-only agent deletes what appeared during it", async () => {
    const folder = repo();
    const copies = shared();
    const got = await copies.turn("Reader", folder, { writes: false });
    if (!got.ok) throw new Error(got.error.message);
    made.push(got.value.worktreePath);
    write(got.value.workspace, ".env");

    got.value.finish(true);

    expect(existsSync(path.join(got.value.workspace, ".env"))).toBe(false);
  });

  // permissions do not stop Windows or root from deleting
  test.skipIf(process.platform === "win32" || process.getuid?.() === 0)("that cannot clean up keeps the copy from taking more turns", async () => {
    const folder = repo();
    const copies = shared();
    const first = await turn(copies, folder);
    write(first.workspace, "secrets/token.txt");
    const locked = path.join(first.workspace, "secrets");
    chmodSync(locked, 0o500);

    try {
      expect(() => first.finish(false)).not.toThrow();
      const next = await copies.turn("Writer", folder, { writes: true });
      expect(next).toMatchObject({ ok: false, error: { code: "WRITE_SCOPE_CHECK_FAILED" } });
      // the lock was released: asking again answers instead of waiting
      expect((await copies.turn("Writer", folder, { writes: true })).ok).toBe(false);
    } finally {
      chmodSync(locked, 0o700);
    }
  });
});
