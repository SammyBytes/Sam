import { afterAll, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRuntime } from "../engine";
import { createAuditLog } from "./log";
import { verifyAudit } from "./verify";

/** Answers 503 once for each path, then a model's answer. */
const seen = new Set<string>();
const server = Bun.serve({
  port: 0,
  fetch: (request) => {
    const { pathname } = new URL(request.url);
    if (seen.has(pathname)) return Response.json({ choices: [{ message: { content: "done" } }] });
    seen.add(pathname);
    return new Response("", { status: 503, headers: { "retry-after": "0" } });
  },
});
const repo = fs.mkdtempSync(path.join(os.tmpdir(), "sam-retries-"));
afterAll(() => {
  server.stop(true);
  fs.rmSync(repo, { recursive: true, force: true });
});

function recording(content = false) {
  const lines: string[] = [];
  const audit = createAuditLog(async (line) => void lines.push(line), "r", content);
  return { audit, lines, entries: (kind: string) => lines.map((line) => JSON.parse(line)).filter((entry) => entry.kind === kind) };
}

describe("retries in the audit", () => {
  test("records an HTTP provider asked again", async () => {
    const { audit, entries } = recording();
    const url = `http://127.0.0.1:${server.port}/model`;
    const sam = createRuntime([{ name: "A", provider: "P", model: "m", retries: 2 }], [{ name: "P", protocol: "openai-compatible", baseUrl: url, apiKey: "key-for-test-only" }], { audit });

    await sam.useUnsafe("A", "hi");

    expect(entries("retry")).toMatchObject([{ agent: "A", attempt: 1, reason: "HTTP 503" }]);
  });

  test("records an api called again", async () => {
    const { audit, entries } = recording();
    const sam = createRuntime([], [], { audit });

    await sam.call({ name: "Status", method: "GET", baseUrl: `http://127.0.0.1:${server.port}`, path: "/status", params: [], retries: 1, maxCalls: 5, timeoutMs: 5000 }, []);

    expect(entries("retry")).toMatchObject([{ api: "Status", attempt: 1, reason: "HTTP 503" }]);
  });

  test("records each call of an agent sent back by 'verify'", async () => {
    for (const args of [["init", "-b", "main"], ["-c", "user.email=t@example.com", "-c", "user.name=T", "commit", "--allow-empty", "-m", "i"]]) {
      expect(Bun.spawnSync({ cmd: ["git", ...args], cwd: repo }).exitCode).toBe(0);
    }
    const { audit, entries } = recording(true);
    const sam = createRuntime([{ name: "Fixer", runner: "mock", workspace: repo, capabilities: ["W"] }], [], { audit }, [
      { name: "W", kind: "vcs", provider: "git", mode: "worktree", verify: ["exit 3"], verifyRetries: 2 },
    ]);

    await sam.useUnsafe("Fixer", "Fix the sum");

    expect(entries("attempt").map((entry) => entry.attempt)).toEqual([1, 2, 3]);
    expect(entries("attempt")[0].input).toBe("Fix the sum");
    expect(entries("attempt")[1].input).toContain("Verification failed");
    expect(entries("retry")).toHaveLength(2);
  });
});

describe("what an attacker could try on the record", () => {
  test("keeps what an approval quotes away from a record without content", async () => {
    const { audit, lines } = recording();
    const sam = createRuntime([], [], {
      audit,
      approver: async () => true,
      protector: async (text) => ({ text: text.replaceAll("Ana", "<name_1>"), replacements: text.includes("Ana") ? { "<name_1>": "Ana" } : {} }),
    });

    await sam.approve("Send to Ana?", "draft");

    expect(lines.join("")).not.toContain("Ana");
  });

  test("notices a repeated key, which a parser would hide", async () => {
    const { audit, lines } = recording();
    await audit.record({ kind: "agent", ok: false });
    await audit.record({ kind: "end" });

    const forged = lines.join("").replace('"ok":false', '"ok":true,"ok":false');

    expect(verifyAudit(lines.join("")).ok).toBe(true);
    expect(verifyAudit(forged).ok).toBe(false);
  });
});
