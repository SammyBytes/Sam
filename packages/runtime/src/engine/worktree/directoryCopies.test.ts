import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { runCheck } from "../../builtins/check";
import { applyCopy, copyDiff, discardCopy, DirectoryCopies, listCopies } from "./directoryCopies";
import { lineDiff } from "./lineDiff";
import type { SharedTurn } from "./sharedWorktree";
import { checkWriteScope } from "./writeScope";

const made: string[] = [];
const all: DirectoryCopies[] = [];

const put = (folder: string, file: string, text: string) => {
  mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
  writeFileSync(path.join(folder, file), text);
};
const read = (folder: string, file: string) => readFileSync(path.join(folder, file), "utf8");

/** A project that no version control knows about. */
function folder(): string {
  const at = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), "sam-folder-")));
  made.push(at);
  put(at, "a.txt", "one\ntwo\n");
  put(at, "old.txt", "bye\n");
  put(at, ".env", "KEY=secret\n");
  put(at, "node_modules/dep/index.js", "module.exports = 'dep';\n");
  return at;
}

const copies = () => {
  const one = new DirectoryCopies();
  all.push(one);
  return one;
};

async function turn(from: DirectoryCopies, name: string, at: string, writes = true): Promise<SharedTurn> {
  const got = await from.turn(name, at, { writes });
  if (!got.ok) throw new Error(got.error.message);
  made.push(got.value.worktreePath);
  return got.value;
}

/** One run in which a writer changes, adds and removes a file. */
async function written(at: string) {
  const run = copies();
  const writer = await turn(run, "Writer", at);
  put(writer.workspace, "a.txt", "one\nTWO\n");
  put(writer.workspace, "src/new.txt", "new\n");
  rmSync(path.join(writer.workspace, "old.txt"));
  writer.finish(true);
  return { run, copy: writer.worktreePath };
}

afterEach(() => {
  all.splice(0).forEach((one) => one.dispose());
  made.splice(0).forEach((at) => rmSync(at, { recursive: true, force: true }));
});

describe("a shared copy of a folder, without git", () => {
  test("the next agent and the checks see the work; the project is left alone", async () => {
    const at = folder();
    const { run } = await written(at);
    const reviewer = await turn(run, "Reviewer", at, false);
    expect(read(reviewer.workspace, "a.txt")).toBe("one\nTWO\n");
    reviewer.finish(true);
    expect((await runCheck({ command: "cat a.txt", cwd: at, timeoutMs: 10_000 })).output_tail).toContain("TWO");
    expect(read(at, "a.txt")).toBe("one\ntwo\n");
  });

  test("secrets stay out and installed dependencies are there", async () => {
    const at = folder();
    const got = await turn(copies(), "A", at);
    expect(existsSync(path.join(got.workspace, ".env"))).toBe(false);
    expect(read(got.workspace, "node_modules/dep/index.js")).toContain("dep");
    put(got.workspace, ".env", "KEY=mine\n");
    expect(checkWriteScope("A", got.changedPaths!(), "**").ok).toBe(false);
    got.finish(false);
    expect(existsSync(path.join(got.workspace, ".env"))).toBe(false);
  });

  test("a failed agent, or one that may not write, leaves nothing", async () => {
    const at = folder();
    const run = copies();
    for (const [writes, keepIt] of [[true, false], [false, true]] as const) {
      const got = await turn(run, "A", at, writes);
      put(got.workspace, "a.txt", "no\n");
      put(got.workspace, "junk.txt", "no\n");
      expect(got.changedPaths!()).toEqual(["a.txt", "junk.txt"]);
      got.finish(keepIt);
    }
    const after = await turn(run, "B", at);
    expect(read(after.workspace, "a.txt")).toBe("one\ntwo\n");
    expect(existsSync(path.join(after.workspace, "junk.txt"))).toBe(false);
    after.finish(true);
  });

  test("what each agent did can be reviewed", async () => {
    const at = folder();
    const { copy } = await written(at);
    const [info] = listCopies(at);
    expect(info!.path).toBe(copy);
    expect(info!.steps).toEqual([{ agent: "Writer", files: ["a.txt", "old.txt", "src/new.txt"] }]);
    expect(info!.files.map((f) => [f.path, f.status, f.added, f.removed])).toEqual([["a.txt", "M", 1, 1], ["old.txt", "D", 0, 1], ["src/new.txt", "A", 1, 0]]);
    expect(copyDiff(at, copy, "a.txt")).toContain("-two\n+TWO");
    expect(() => copyDiff(at, copy, ".env")).toThrow();
  });

  test("applying brings every change home and removes the copy", async () => {
    const at = folder();
    const { copy } = await written(at);
    applyCopy(at, copy);
    expect([read(at, "a.txt"), read(at, "src/new.txt")]).toEqual(["one\nTWO\n", "new\n"]);
    expect(existsSync(path.join(at, "old.txt"))).toBe(false);
    expect([existsSync(copy), listCopies(at).length]).toEqual([false, 0]);
    expect(read(at, "node_modules/dep/index.js")).toContain("dep");
    expect(read(at, ".env")).toBe("KEY=secret\n");
  });

  test("nothing is applied over what the person changed meanwhile", async () => {
    const at = folder();
    const { copy } = await written(at);
    put(at, "a.txt", "mine\n");
    expect(() => applyCopy(at, copy)).toThrow("a.txt");
    expect([read(at, "a.txt"), existsSync(path.join(at, "src/new.txt")), existsSync(copy)]).toEqual(["mine\n", false, true]);
  });

  test("a link in the project is never written through", async () => {
    const at = folder();
    const outside = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), "sam-outside-")));
    made.push(outside);
    const { copy } = await written(at);
    symlinkSync(outside, path.join(at, "src"), "junction");
    expect(() => applyCopy(at, copy)).toThrow("src/new.txt");
    expect(existsSync(path.join(outside, "new.txt"))).toBe(false);
  });

  test("discarding takes the copy and leaves the project and its dependencies", async () => {
    const at = folder();
    const { copy } = await written(at);
    discardCopy(at, copy);
    expect([existsSync(copy), listCopies(at).length]).toEqual([false, 0]);
    expect(read(at, "node_modules/dep/index.js")).toContain("dep");
    expect(() => discardCopy(at, at)).toThrow();
  });

  test("the work survives the temporary folder being cleared", async () => {
    const at = folder();
    const { run, copy } = await written(at);
    run.dispose();
    rmSync(copy, { recursive: true, force: true });
    expect(listCopies(at)[0]!.files).toHaveLength(3);
    applyCopy(at, copy);
    expect(read(at, "src/new.txt")).toBe("new\n");
  });
});

describe("what was not recorded by an agent", () => {
  test("is pending, never applied; notes stay behind unless the project had them", async () => {
    const at = folder();
    const run = copies();
    const writer = await turn(run, "Writer", at);
    put(writer.workspace, "a.txt", "done\n");
    put(writer.workspace, "PENDIENTE.md", "todo\n");
    writer.finish(true);
    const copy = writer.worktreePath;
    put(copy, "coverage/out.txt", "from a check\n");
    const [info] = listCopies(at, ["PENDIENTE.md"]);
    expect(info!.files.map((f) => f.path)).toEqual(["a.txt"]);
    expect(info!.pending).toEqual(["coverage/out.txt"]);
    applyCopy(at, copy, ["PENDIENTE.md"]);
    expect(read(at, "a.txt")).toBe("done\n");
    expect([existsSync(path.join(at, "coverage")), existsSync(path.join(at, "PENDIENTE.md"))]).toEqual([false, false]);
  });
});

describe("line differences", () => {
  const told = (a: string, b: string) => lineDiff(new TextEncoder().encode(a), new TextEncoder().encode(b));
  test("only what changed is counted, with a little around it", () => {
    const long = Array.from({ length: 20 }, (_, i) => `l${i}`).join("\n");
    const got = told(long, long.replace("l10", "x"));
    expect([got.added, got.removed]).toEqual([1, 1]);
    expect(got.text.split("\n")[0]).toBe("@@ -8 +8 @@");
    expect(got.text).not.toContain("l2\n");
    expect(told("a\n", "a\n").text).toBe("");
    expect(told("", "a\nb\n").added).toBe(2);
    expect(told("\0", "a").text).toBe("(not text)");
  });
});
