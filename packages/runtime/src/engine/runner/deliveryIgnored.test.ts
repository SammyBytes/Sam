import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { err, ok } from "../../result";
import { deliver } from "./delivery";
import type { Workspace } from "./workspace";

// stands for a `verify` command that writes `.env` and fails the first time only
const VERIFY = `
const fs = require("node:fs");
if (!fs.existsSync("dist.log")) {
  fs.writeFileSync(".env", "FROM=verify\\n");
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
  const folder = realpathSync(mkdtempSync(path.join(os.tmpdir(), "sam-delivery-")));
  made.push(folder);
  git(folder, "init", "-q");
  writeFileSync(path.join(folder, ".gitignore"), ".env\n*.key\ndist.log\n");
  writeFileSync(path.join(folder, "verify.js"), VERIFY);
  git(folder, "add", "-A");
  git(folder, "commit", "-qm", "first");
  return folder;
}

function writer(folder: string): Workspace {
  return {
    agent: { name: "Writer", runner: "mock", workspace: folder, allowWrites: true, allowPaths: "**" },
    session: { baseCommit: "HEAD" },
    fail: (error) => err(error),
    succeed: (value) => ok(value),
  };
}

/** Delivers with one retry, during which the agent does `onRetry`. */
function deliverWithRetry(folder: string, onRetry: () => void) {
  return deliver(
    {
      workspace: writer(folder),
      policy: { vcs: { kind: "vcs", name: "git", provider: "git", verify: ["bun verify.js"], verifyRetries: 1 } },
      githubEnv: null,
      askAgain: async () => {
        onRetry();
        return ok("again");
      },
    },
    "first",
  );
}

describe("deliver, with git-ignored sensitive files", () => {
  test("does not blame the retrying agent for what `verify` wrote", async () => {
    const result = await deliverWithRetry(repo(), () => {});

    expect(result).toEqual(ok("again"));
  });

  test("refuses one the agent writes while retrying", async () => {
    const folder = repo();

    const result = await deliverWithRetry(folder, () => writeFileSync(path.join(folder, "server.key"), "x\n"));

    expect(result.ok ? "" : result.error.code).toBe("WRITE_SCOPE_VIOLATION");
  });

  test("refuses a change the retrying agent makes to the file `verify` wrote", async () => {
    const folder = repo();

    const result = await deliverWithRetry(folder, () => writeFileSync(path.join(folder, ".env"), "FROM=agent\n"));

    expect(result.ok ? "" : result.error.code).toBe("WRITE_SCOPE_VIOLATION");
  });
});
