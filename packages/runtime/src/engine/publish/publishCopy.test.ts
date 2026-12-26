import { afterEach, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { createAuditLog } from "../../audit/log";
import { createRuntime } from "..";
import type { LocalAgentConfig } from "../agents/agentConfig";
import type { CapabilityConfig } from "../capabilities";

const temporary: string[] = [];
afterEach(() => {
  for (const folder of temporary.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

function folder(): string {
  const made = fs.mkdtempSync(path.join(os.tmpdir(), "sam-publish-copy-"));
  temporary.push(made);
  return made;
}

function git(cwd: string, ...args: string[]): string {
  const done = Bun.spawnSync(["git", ...args], { cwd });
  if (done.exitCode !== 0) throw new Error(done.stderr.toString());
  return done.stdout.toString().trim();
}

/** A repository with a remote, a shared copy and a fake GitHub. */
function setup(vcs: Partial<Extract<CapabilityConfig, { kind: "vcs" }>> = {}, options: Parameters<typeof createRuntime>[2] = {}) {
  const repo = folder();
  const remote = folder();
  git(remote, "init", "-q", "--bare");
  git(repo, "init", "-q", "-b", "main");
  git(repo, "config", "user.email", "t@example.com");
  git(repo, "config", "user.name", "T");
  fs.writeFileSync(path.join(repo, "README.md"), "hi\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", "init");
  git(repo, "remote", "add", "origin", remote);

  const requests: { url: string; body: any }[] = [];
  const forgeFetch = (async (url: string, init?: RequestInit) => {
    requests.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({ html_url: "https://github.com/o/r/pull/7", number: 7 }), { status: 201 });
  }) as unknown as typeof fetch;

  const agent: LocalAgentConfig = { name: "Writer", runner: "mock", workspace: repo, capabilities: ["Copy"] };
  const copy: CapabilityConfig = { name: "Copy", kind: "vcs", provider: "git", mode: "worktree", share: "run", publish: "pr", root: folder(), labels: ["generated-by-sam"], ...vcs };
  const forge: CapabilityConfig = { name: "Origin", kind: "forge", provider: "github", auth: "none", repository: "o/r" };
  const runtime = createRuntime([agent], [], { forgeFetch, ...options }, [copy, forge]);
  const work = () => runtime.use("Writer", "work", z.object({ summary: z.string() }));
  /** What an agent's turn leaves: a commit in the copy. */
  const commitInCopy = async () => {
    const answer = await work();
    if (!answer.ok) throw new Error(answer.error.message);
    const worktree = answer.vcs!.path;
    fs.writeFileSync(path.join(worktree, "feature.txt"), "done\n");
    git(worktree, "add", "-A");
    git(worktree, "commit", "-qm", "feature");
    return worktree;
  };
  return { repo, remote, requests, runtime, work, commitInCopy };
}

test("publishes what the agents committed, with the flow's title and body", async () => {
  const { remote, requests, runtime, commitInCopy } = setup({ verify: ["echo left > leftover.txt"] });
  await commitInCopy();

  const published = await runtime.publish("Copy", "A title", "What each stage did");

  expect(published.ok).toBe(true);
  if (!published.ok) return;
  expect(published.value.location).toBe("https://github.com/o/r/pull/7");
  expect(requests[0]!.body).toMatchObject({ title: "A title", body: "What each stage did", base: "main", });
  const head: string = requests[0]!.body.head;
  expect(head).toStartWith("sam/run-");
  expect(requests[1]!.body).toEqual({ labels: ["generated-by-sam"] });
  const files = git(remote, "ls-tree", "--name-only", head);
  expect(files).toContain("feature.txt");
  expect(files).not.toContain("leftover.txt");
});

test("publishes nothing when verify fails, though the agent's own turn went through", async () => {
  const { remote, requests, runtime, commitInCopy } = setup({ verify: ["exit 1"] });
  await commitInCopy();

  const published = await runtime.publish("Copy", "t", "b");

  expect(published.ok).toBe(false);
  if (!published.ok) expect(published.error).toMatchObject({ code: "CAPABILITY_ERROR", command: "exit 1" });
  expect(requests).toHaveLength(0);
  expect(git(remote, "branch", "--list")).toBe("");
});

test("never publishes work the user had not committed", async () => {
  const { repo, remote, requests, runtime, commitInCopy } = setup();
  fs.writeFileSync(path.join(repo, "draft.txt"), "private\n");
  const worktree = await commitInCopy();

  expect(fs.existsSync(path.join(worktree, "draft.txt"))).toBe(false);
  const published = await runtime.publish("Copy", "t", "b");
  expect(published.ok).toBe(true);
  if (published.ok) expect(git(remote, "ls-tree", "--name-only", requests[0]!.body.head)).not.toContain("draft.txt");
});

test("refuses to publish before any agent worked, or with nothing committed", async () => {
  const { requests, runtime, work } = setup();
  const early = await runtime.publish("Copy", "t", "b");
  expect(early.ok).toBe(false);

  await work();
  const empty = await runtime.publish("Copy", "t", "b");
  expect(empty.ok).toBe(false);
  if (!empty.ok) expect(empty.error.message).toContain("No changes");
  expect(requests).toHaveLength(0);
});

test.each([
  ["the destination asks", { approve: true }, {}],
  ["the project requires it", {}, { requireApproval: true }],
])("asks a person when %s, showing what would leave, and a no publishes nothing", async (_why, vcs, project) => {
  const asked: string[] = [];
  const approver = async (request: { data: string }) => {
    asked.push(request.data);
    return false;
  };
  const { remote, requests, runtime, commitInCopy } = setup(vcs, { ...project, approver });
  await commitInCopy();

  const published = await runtime.publish("Copy", "A title", "The body");

  expect(published.ok).toBe(false);
  if (!published.ok) expect(published.error.code).toBe("APPROVAL_DENIED");
  expect(asked[0]).toContain("A title");
  expect(asked[0]).toContain("feature.txt");
  expect(requests).toHaveLength(0);
  expect(git(remote, "branch", "--list")).toBe("");
});

test("publishes after a yes, and nobody to ask means no", async () => {
  const yes = setup({ approve: true }, { approver: async () => true });
  await yes.commitInCopy();
  expect((await yes.runtime.publish("Copy", "t", "b")).ok).toBe(true);

  const nobody = setup({ approve: true });
  await nobody.commitInCopy();
  expect((await nobody.runtime.publish("Copy", "t", "b")).ok).toBe(false);
});

const verifyEntries = (lines: string[]) => lines.map((line) => JSON.parse(line)).filter((entry) => entry.kind === "verify");

test.each([
  ["passes", "exit 0", true, 0],
  ["refuses the publish", "exit 1", false, 1],
])("records the verification of the copy when it %s", async (_outcome, command, passes, exitCode) => {
  const lines: string[] = [];
  const audit = createAuditLog(async (line) => void lines.push(line), "r");
  const { runtime, commitInCopy } = setup({ verify: [command] }, { audit });
  await commitInCopy();

  const published = await runtime.publish("Copy", "t", "b");

  expect(published.ok).toBe(passes);
  expect(verifyEntries(lines)).toMatchObject([{ command, attempt: 1, ok: passes, exitCode }]);
});

test("publishes nothing when the verification cannot be recorded", async () => {
  const audit = createAuditLog(async (line) => {
    if (JSON.parse(line).kind === "verify") throw new Error("disk full");
  }, "r");
  const { remote, requests, runtime, commitInCopy } = setup({ verify: ["exit 0"] }, { audit });
  await commitInCopy();

  await expect(runtime.publish("Copy", "t", "b")).rejects.toThrow("disk full");

  expect(requests).toHaveLength(0);
  expect(git(remote, "branch", "--list")).toBe("");
});
