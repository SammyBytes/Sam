import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { createRecorder } from "../engine/recorder";
import { deliver, type Delivery } from "../engine/runner/delivery";
import type { Workspace } from "../engine/runner/workspace";
import { createDataGuard } from "../privacy/guard";
import type { Protector } from "../privacy";
import { err, ok } from "../result";
import { createAuditLog } from "./log";
import { verifyAudit } from "./verify";

const SECRET = "Zq7Kp2Xw9Lm4Rt6Vb1Nc";
const CONTENT = "written-into-a-refused-file";

// fails the first time only, so the agent gets one retry
const FAILS_ONCE = `
const fs = require("node:fs");
if (!fs.existsSync("dist.log")) {
  fs.writeFileSync("dist.log", "ran\\n");
  process.exit(1);
}
`;

const made: string[] = [];
afterEach(() => {
  made.splice(0).forEach((folder) => rmSync(folder, { recursive: true, force: true }));
});

const git = (cwd: string, ...args: string[]) => Bun.spawnSync({ cmd: ["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args], cwd });

function repo(): string {
  const folder = realpathSync(mkdtempSync(path.join(os.tmpdir(), "sam-refusal-")));
  made.push(folder);
  git(folder, "init", "-q");
  writeFileSync(path.join(folder, ".gitignore"), "dist.log\n");
  writeFileSync(path.join(folder, "verify.js"), FAILS_ONCE);
  git(folder, "add", "-A");
  git(folder, "commit", "-qm", "first");
  return folder;
}

function write(folder: string, ...files: string[]): void {
  for (const file of files) {
    mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    writeFileSync(path.join(folder, file), `${CONTENT}\n`);
  }
}

function writer(folder: string, turn?: Workspace["turn"]): Workspace {
  return {
    agent: { name: "Writer", runner: "mock", workspace: folder, allowWrites: true, allowPaths: "src/**" },
    session: { baseCommit: "HEAD" } as Workspace["session"],
    turn,
    fail: (error) => err(error),
    succeed: (value) => ok(value),
  };
}

const hideSecret: Protector = async (text) => ({
  text: text.replaceAll(SECRET, "<secret_1>"),
  replacements: text.includes(SECRET) ? { "<secret_1>": SECRET } : {},
});

function recording(content = false) {
  const lines: string[] = [];
  const audit = createAuditLog(async (line) => void lines.push(line), "r", content);
  const recorder = createRecorder(audit, createDataGuard(hideSecret));
  return { lines, audit, recorder };
}

type Recording = ReturnType<typeof recording>;

const delivered = (record: Recording, workspace: Workspace, more: Partial<Delivery> = {}) =>
  deliver({ workspace, policy: {}, githubEnv: null, options: { recorder: record.recorder }, ...more }, "done");

/** Delivers with one retry, during which the agent does `onRetry`. */
const deliveredWithRetry = (record: Recording, folder: string, onRetry: () => void) =>
  delivered(record, writer(folder), {
    policy: { vcs: { kind: "vcs", name: "git", provider: "git", verify: ["bun verify.js"], verifyRetries: 1 } },
    askAgain: async () => {
      onRetry();
      return ok("again");
    },
  });

const entries = (lines: string[]) => lines.map((line) => JSON.parse(line));
const refusals = (lines: string[]) => entries(lines).filter((entry) => entry.kind === "write_refusal");

describe("a refused write in the audit", () => {
  test("adds one entry with the agent and every path with its reason", async () => {
    const record = recording();
    const folder = repo();
    write(folder, "other.txt", ".env", "opencode.json");

    await delivered(record, writer(folder));

    expect(refusals(record.lines)).toHaveLength(1);
    const [entry] = refusals(record.lines);
    expect(entry.agent).toBe("Writer");
    expect(entry.refused).toHaveLength(3);
    expect(entry.refused).toEqual(
      expect.arrayContaining([
        { path: "other.txt", reason: "not_allowed" },
        { path: ".env", reason: "sensitive" },
        { path: "opencode.json", reason: "agent_config" },
      ]),
    );
  });

  test("is recorded on a retry too", async () => {
    const record = recording();
    const folder = repo();

    await deliveredWithRetry(record, folder, () => write(folder, "other.txt"));

    expect(refusals(record.lines)).toMatchObject([{ refused: [{ path: "other.txt", reason: "not_allowed" }] }]);
  });

  test("is recorded for a turn that reports its own changes", async () => {
    const record = recording();
    const turn = { changedPaths: () => ["other.txt"] } as unknown as Workspace["turn"];

    await delivered(record, writer(repo(), turn));

    expect(refusals(record.lines)).toMatchObject([{ refused: [{ path: "other.txt", reason: "not_allowed" }] }]);
  });

  test("never holds what was written into the file", async () => {
    const record = recording(true);
    const folder = repo();
    write(folder, "other.txt");

    await delivered(record, writer(folder));

    expect(refusals(record.lines)).toHaveLength(1);
    expect(record.lines.join("")).not.toContain(CONTENT);
  });

  test("protects the path", async () => {
    const record = recording();
    const folder = repo();
    write(folder, `${SECRET}.txt`);

    await delivered(record, writer(folder));

    expect(refusals(record.lines)).toMatchObject([{ refused: [{ path: "<secret_1>.txt" }] }]);
    expect(record.lines.join("")).not.toContain(SECRET);
  });

  test("is not added for a run that stays in scope", async () => {
    const record = recording();
    const folder = repo();
    write(folder, "src/fine.ts");

    const result = await delivered(record, writer(folder));

    expect(result.ok).toBe(true);
    expect(refusals(record.lines)).toEqual([]);
  });

  test("is part of a chain that verifies, next to verify entries", async () => {
    const record = recording();
    const folder = repo();

    await deliveredWithRetry(record, folder, () => write(folder, "other.txt"));
    await record.audit.record({ kind: "end", ok: false });

    expect(entries(record.lines).map((entry) => entry.kind)).toEqual(["verify", "write_refusal", "end"]);
    expect(verifyAudit(record.lines.join(""))).toMatchObject({ ok: true, entries: 3 });
  });
});
