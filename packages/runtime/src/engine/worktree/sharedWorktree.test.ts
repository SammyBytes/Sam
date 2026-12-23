import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { runCheck } from "../../builtins/check";
import { STARTING_POINT, SharedWorktrees, type SharedTurn } from "./sharedWorktree";

const git = (cwd: string, ...args: string[]) => Bun.spawnSync({ cmd: ["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], cwd }).stdout.toString().trim();

const made: string[] = [];
const all: SharedWorktrees[] = [];

function repo(): string {
  const folder = realpathSync(mkdtempSync(path.join(os.tmpdir(), "sam-shared-")));
  made.push(folder);
  git(folder, "init", "-q");
  // Git for Windows would otherwise check the copy out with other line endings
  git(folder, "config", "core.autocrlf", "false");
  writeFileSync(path.join(folder, "a.txt"), "one\n");
  git(folder, "add", "-A");
  git(folder, "commit", "-qm", "first");
  return folder;
}

const shared = () => {
  const made_ = new SharedWorktrees();
  all.push(made_);
  return made_;
};

async function turn(copies: SharedWorktrees, name: string, folder: string, writes = true): Promise<SharedTurn> {
  const got = await copies.turn(name, folder, { writes });
  if (!got.ok) throw new Error(got.error.message);
  made.push(got.value.worktreePath);
  return got.value;
}

afterEach(() => {
  all.splice(0).forEach((copies) => copies.dispose());
  made.splice(0).forEach((folder) => rmSync(folder, { recursive: true, force: true }));
});

describe("a worktree shared by a run", () => {
  test("the next agent sees what the earlier one wrote, and the project is left alone", async () => {
    const folder = repo();
    const copies = shared();
    const writer = await turn(copies, "Writer", folder);
    writeFileSync(path.join(writer.workspace, "a.txt"), "two\n");
    writer.finish(true);

    const reviewer = await turn(copies, "Reviewer", folder, false);
    expect(reviewer.worktreePath).toBe(writer.worktreePath);
    expect(readFileSync(path.join(reviewer.workspace, "a.txt"), "utf8")).toBe("two\n");
    expect(reviewer.baseCommit).not.toBe(writer.baseCommit);
    reviewer.finish(true);

    expect(git(writer.worktreePath, "log", "--format=%s", `${writer.baseCommit}..HEAD`)).toBe("sam: Writer");
    expect(readFileSync(path.join(folder, "a.txt"), "utf8")).toBe("one\n");
  });

  test("starts from what the user has, committed or not", async () => {
    const folder = repo();
    writeFileSync(path.join(folder, "a.txt"), "unsaved\n");
    writeFileSync(path.join(folder, "new.txt"), "new\n");
    const first = await turn(shared(), "A", folder);
    expect(readFileSync(path.join(first.workspace, "a.txt"), "utf8")).toBe("unsaved\n");
    expect(existsSync(path.join(first.workspace, "new.txt"))).toBe(true);
    expect(git(first.worktreePath, "log", "-1", "--format=%s")).toBe(STARTING_POINT);
    first.finish(true);
  });

  test("a failed agent, or one that may not write, leaves nothing", async () => {
    const folder = repo();
    const copies = shared();
    for (const [writes, keep] of [[true, false], [false, true]] as const) {
      const got = await turn(copies, "A", folder, writes);
      writeFileSync(path.join(got.workspace, "a.txt"), "no\n");
      writeFileSync(path.join(got.workspace, "junk.txt"), "no\n");
      got.finish(keep);
    }
    const after = await turn(copies, "B", folder);
    expect(readFileSync(path.join(after.workspace, "a.txt"), "utf8")).toBe("one\n");
    expect(existsSync(path.join(after.workspace, "junk.txt"))).toBe(false);
    after.finish(true);
  });

  test("the installed dependencies are there, and the project's own packages are the copy's", async () => {
    const folder = repo();
    const put = (file: string, text: string) => {
      mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
      writeFileSync(path.join(folder, file), text);
    };
    put(".gitignore", "node_modules/\n");
    put("packages/lib/index.js", "module.exports = 'old';\n");
    put("show.js", "console.log(require('dep'), require('@own/lib'));\n");
    git(folder, "add", "-A");
    git(folder, "commit", "-qm", "lib");
    put("node_modules/dep/index.js", "module.exports = 'dep';\n");
    mkdirSync(path.join(folder, "node_modules/@own"), { recursive: true });
    symlinkSync("../../packages/lib", path.join(folder, "node_modules/@own/lib"), "junction");

    const got = await turn(shared(), "A", folder);
    writeFileSync(path.join(got.workspace, "packages/lib/index.js"), "module.exports = 'new';\n");
    const run = await runCheck({ command: "bun show.js", cwd: got.workspace, timeoutMs: 20_000 });
    expect(run.output_tail).toContain("dep new");
    got.finish(true);
    expect(git(got.worktreePath, "status", "--porcelain")).toBe("");
    expect(git(got.worktreePath, "show", "--name-only", "--format=", "HEAD")).toBe("packages/lib/index.js");
  });

  test("agents take turns", async () => {
    const folder = repo();
    const copies = shared();
    const first = await turn(copies, "A", folder);
    let second = false;
    const waiting = turn(copies, "B", folder).then((got) => ((second = true), got));
    await Bun.sleep(20);
    expect(second).toBe(false);
    first.finish(true);
    (await waiting).finish(true);
    expect(second).toBe(true);
  });

  test("a check runs where the work is", async () => {
    const folder = repo();
    const copies = shared();
    const writer = await turn(copies, "A", folder);
    writeFileSync(path.join(writer.workspace, "a.txt"), "changed\n");
    writer.finish(true);
    const seen = await runCheck({ command: "cat a.txt", cwd: folder, timeoutMs: 10_000 });
    expect(seen.output_tail).toContain("changed");
    copies.dispose();
    expect((await runCheck({ command: "cat a.txt", cwd: folder, timeoutMs: 10_000 })).output_tail).toContain("one");
  });

  test("a folder that is not a repository is refused", async () => {
    const folder = mkdtempSync(path.join(os.tmpdir(), "sam-plain-"));
    made.push(folder);
    const got = await shared().turn("A", folder, { writes: true });
    expect(got.ok ? "" : got.error.code).toBe("WORKSPACE_NOT_GIT_REPO");
  });
});
