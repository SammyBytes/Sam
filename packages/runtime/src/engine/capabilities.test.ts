import { afterEach, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { createRuntime } from "./index";
import type { LocalAgentConfig } from "./agents/agentConfig";
import type { CapabilityConfig } from "./capabilities";

const tempDirs: string[] = [];

function run(cwd: string, args: string[]) {
  return Bun.spawnSync({
    cmd: ["git", ...args],
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
}

function makeRepo(): string {  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sam-capability-test-"));
  tempDirs.push(dir);

  expect(run(dir, ["init", "-b", "main"]).exitCode).toBe(0);
  expect(run(dir, ["config", "user.email", "test@example.com"]).exitCode).toBe(
    0,
  );
  expect(run(dir, ["config", "user.name", "Test"]).exitCode).toBe(0);
  fs.writeFileSync(path.join(dir, "README.md"), "# test\n");
  expect(run(dir, ["add", "README.md"]).exitCode).toBe(0);
  expect(run(dir, ["commit", "-m", "initial"]).exitCode).toBe(0);

  return dir;
}

function addScript(repo: string, name: string, body: string): void {
  fs.writeFileSync(path.join(repo, name), body);
  expect(run(repo, ["add", name]).exitCode).toBe(0);
  expect(run(repo, ["commit", "-m", `add ${name}`]).exitCode).toBe(0);
}

function makeBareRemote(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sam-remote-"));
  tempDirs.push(dir);
  expect(run(dir, ["init", "--bare"]).exitCode).toBe(0);
  return dir;
}

function addOrigin(repo: string, remote: string): void {
  expect(run(repo, ["remote", "add", "origin", remote]).exitCode).toBe(0);
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("attaches the worktree path and branch to the agent result", async () => {
  const repo = makeRepo();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-capability-root-"));
  tempDirs.push(root);

  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    capabilities: ["Worktree"],
  };
  const capability: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    publish: "none",
  };

  const runtime = createRuntime([agent], [], {}, [capability]);
  const result = await runtime.use(
    "Fixer",
    "fix it",
    z.object({ summary: z.string() }),
  );

  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("Expected a successful result");

  expect(result.vcs?.branch).toStartWith("sam/agent-Fixer-");
  expect(fs.existsSync(result.vcs!.path)).toBe(true);

  expect(run(repo, ["worktree", "remove", "--force", result.vcs!.path]).exitCode).toBe(0);
  expect(run(repo, ["branch", "-D", result.vcs!.branch]).exitCode).toBe(0);
});

test("runs verify commands inside the worktree before returning success", async () => {
  const repo = makeRepo();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-verify-root-"));
  tempDirs.push(root);
  addScript(
    repo,
    "verify-ok.js",
    `require('node:fs').writeFileSync('verify-marker.txt','ok');\n`,
  );

  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    capabilities: ["Worktree"],
  };
  const capability: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    publish: "none",
    verify: ["bun verify-ok.js"],
  };

  const runtime = createRuntime([agent], [], {}, [capability]);
  const result = await runtime.use(
    "Fixer",
    "fix it",
    z.object({ summary: z.string() }),
  );

  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("Expected a successful result");

  expect(fs.existsSync(path.join(result.vcs!.path, "verify-marker.txt"))).toBe(
    true,
  );
  expect(fs.existsSync(path.join(repo, "verify-marker.txt"))).toBe(false);

  expect(
    run(repo, ["worktree", "remove", "--force", result.vcs!.path]).exitCode,
  ).toBe(0);
  expect(run(repo, ["branch", "-D", result.vcs!.branch]).exitCode).toBe(0);
});

test("rejects a run whose verify command fails and keeps the worktree", async () => {
  const repo = makeRepo();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-verify-root-"));
  tempDirs.push(root);
  addScript(repo, "verify-fail.js", `process.exit(7);\n`);

  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    capabilities: ["Worktree"],
  };
  const capability: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    publish: "none",
    verify: ["bun verify-fail.js"],
  };

  const runtime = createRuntime([agent], [], {}, [capability]);
  const result = await runtime.use(
    "Fixer",
    "fix it",
    z.object({ summary: z.string() }),
  );

  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("Expected a rejected result");

  expect(result.error.code).toBe("CAPABILITY_ERROR");
  if (result.error.code !== "CAPABILITY_ERROR") return;

  expect(result.error.outcome).toBe("rejected");
  expect(result.error.exit_code).toBe(7);
  expect(result.error.command).toBe("bun verify-fail.js");
  expect(typeof result.error.output_tail).toBe("string");
  expect(result.error.worktree?.branch).toStartWith("sam/agent-Fixer-");
  expect(fs.existsSync(result.error.worktree!.path)).toBe(true);

  expect(
    run(repo, [
      "worktree",
      "remove",
      "--force",
      result.error.worktree!.path,
    ]).exitCode,
  ).toBe(0);
  expect(
    run(repo, ["branch", "-D", result.error.worktree!.branch]).exitCode,
  ).toBe(0);
});

test("publishes a commit inside the worktree", async () => {
  const repo = makeRepo();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-publish-root-"));
  tempDirs.push(root);
  addScript(
    repo,
    "change.js",
    `require('node:fs').writeFileSync('change.txt','x');\n`,
  );

  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    capabilities: ["Worktree"],
  };
  const capability: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    publish: "commit",
    verify: ["bun change.js"],
  };

  const runtime = createRuntime([agent], [], {}, [capability]);
  const result = await runtime.use(
    "Fixer",
    "fix it",
    z.object({ summary: z.string() }),
  );

  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("Expected a successful result");

  const subject = run(result.vcs!.path, ["log", "-1", "--pretty=%s"])
    .stdout.toString()
    .trim();
  expect(subject).toBe("sam: changes from Fixer");
  expect(
    run(result.vcs!.path, ["status", "--porcelain"]).stdout.toString().trim(),
  ).toBe("");

  expect(
    run(repo, ["worktree", "remove", "--force", result.vcs!.path]).exitCode,
  ).toBe(0);
  expect(run(repo, ["branch", "-D", result.vcs!.branch]).exitCode).toBe(0);
});

test("pushes the worktree branch to origin", async () => {
  const repo = makeRepo();
  const remote = makeBareRemote();
  addOrigin(repo, remote);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-publish-root-"));
  tempDirs.push(root);
  addScript(
    repo,
    "change.js",
    `require('node:fs').writeFileSync('change.txt','x');\n`,
  );

  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    capabilities: ["Worktree"],
  };
  const capability: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    publish: "push",
    verify: ["bun change.js"],
  };

  const runtime = createRuntime([agent], [], {}, [capability]);
  const result = await runtime.use(
    "Fixer",
    "fix it",
    z.object({ summary: z.string() }),
  );

  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("Expected a successful result");

  expect(
    run(remote, ["rev-parse", "--verify", `refs/heads/${result.vcs!.branch}`])
      .exitCode,
  ).toBe(0);

  expect(
    run(repo, ["worktree", "remove", "--force", result.vcs!.path]).exitCode,
  ).toBe(0);
  expect(run(repo, ["branch", "-D", result.vcs!.branch]).exitCode).toBe(0);
});

test("publish: pr without a forge fails before running the agent", async () => {
  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: os.tmpdir(),
    capabilities: ["Worktree"],
  };
  const capability: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    publish: "pr",
  };

  const runtime = createRuntime([agent], [], {}, [capability]);
  const result = await runtime.use("Fixer", "fix it", z.object({}));

  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("Expected a rejected result");
  expect(result.error.code).toBe("CAPABILITY_MISSING");
  if (result.error.code === "CAPABILITY_MISSING") {
    expect(result.error.capability).toBe("forge");
  }
});

test("publish: pr pushes the branch and reports the forge URL", async () => {
  const repo = makeRepo();
  const remote = makeBareRemote();
  addOrigin(repo, remote);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-publish-root-"));
  tempDirs.push(root);
  addScript(
    repo,
    "change.js",
    `require('node:fs').writeFileSync('change.txt','x');\n`,
  );

  let requestedUrl = "";
  let requestBody: Record<string, unknown> = {};
  let requestHeaders: Record<string, string> = {};
  const fakeFetch = (async (input: string, init?: RequestInit) => {
    requestedUrl = input;
    requestBody = JSON.parse(String(init?.body));
    requestHeaders = init?.headers as Record<string, string>;
    return new Response(
      JSON.stringify({
        html_url: "https://github.com/owner/repo/pull/42",
        number: 42,
      }),
      { status: 201, headers: { "content-type": "application/json" } },
    );
  }) as unknown as typeof fetch;

  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    capabilities: ["Worktree", "Origin"],
  };
  const vcs: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    base: "main",
    publish: "pr",
    verify: ["bun change.js"],
  };
  const forge: CapabilityConfig = {
    name: "Origin",
    kind: "forge",
    provider: "github",
    auth: "none",
    repository: "owner/repo",
  };

  const runtime = createRuntime(
    [agent],
    [],
    { forgeFetch: fakeFetch },
    [vcs, forge],
  );
  const result = await runtime.use(
    "Fixer",
    "fix it",
    z.object({ summary: z.string() }),
  );

  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("Expected a successful result");

  expect(result.forge?.pr_url).toBe("https://github.com/owner/repo/pull/42");
  expect(result.forge?.number).toBe(42);
  expect(requestedUrl).toContain("/repos/owner/repo/pulls");
  expect(requestHeaders["X-GitHub-Api-Version"]).toBe("2026-03-10");
  expect(requestBody.head).toBe(result.vcs!.branch);
  expect(requestBody.base).toBe("main");
  expect(requestBody.body).toBe("mock_summary");
  expect(requestBody.draft).toBe(false);
  expect(result.forge?.draft).toBe(false);
  expect(
    run(remote, ["rev-parse", "--verify", `refs/heads/${result.vcs!.branch}`])
      .exitCode,
  ).toBe(0);

  expect(
    run(repo, ["worktree", "remove", "--force", result.vcs!.path]).exitCode,
  ).toBe(0);
  expect(run(repo, ["branch", "-D", result.vcs!.branch]).exitCode).toBe(0);
});

test("opens the pull request as a draft when draft is true", async () => {
  const repo = makeRepo();
  const remote = makeBareRemote();
  addOrigin(repo, remote);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-publish-root-"));
  tempDirs.push(root);
  addScript(
    repo,
    "change.js",
    `require('node:fs').writeFileSync('change.txt','x');\n`,
  );

  let requestBody: Record<string, unknown> = {};
  const fakeFetch = (async (_input: string, init?: RequestInit) => {
    requestBody = JSON.parse(String(init?.body));
    return new Response(
      JSON.stringify({
        html_url: "https://github.com/owner/repo/pull/43",
        number: 43,
      }),
      { status: 201, headers: { "content-type": "application/json" } },
    );
  }) as unknown as typeof fetch;

  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    capabilities: ["Worktree", "Origin"],
  };
  const vcs: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    base: "main",
    publish: "pr",
    draft: true,
    verify: ["bun change.js"],
  };
  const forge: CapabilityConfig = {
    name: "Origin",
    kind: "forge",
    provider: "github",
    auth: "none",
    repository: "owner/repo",
  };

  const runtime = createRuntime(
    [agent],
    [],
    { forgeFetch: fakeFetch },
    [vcs, forge],
  );
  const result = await runtime.use(
    "Fixer",
    "fix it",
    z.object({ summary: z.string() }),
  );

  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("Expected a successful result");

  expect(requestBody.draft).toBe(true);
  expect(result.forge?.draft).toBe(true);
  expect(result.forge?.pr_url).toBe("https://github.com/owner/repo/pull/43");

  expect(
    run(repo, ["worktree", "remove", "--force", result.vcs!.path]).exitCode,
  ).toBe(0);
  expect(run(repo, ["branch", "-D", result.vcs!.branch]).exitCode).toBe(0);
});

test("labels the pull request once it is open", async () => {
  const repo = makeRepo();
  const remote = makeBareRemote();
  addOrigin(repo, remote);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-publish-root-"));
  tempDirs.push(root);
  addScript(
    repo,
    "change.js",
    `require('node:fs').writeFileSync('change.txt','x');\n`,
  );

  let requestBody: Record<string, unknown> = {};
  let labelled: unknown;
  const fakeFetch = (async (input: string, init?: RequestInit) => {
    if (String(input).endsWith("/issues/43/labels")) {
      labelled = JSON.parse(String(init?.body));
      return new Response("[]", { status: 200 });
    }
    requestBody = JSON.parse(String(init?.body));
    return new Response(
      JSON.stringify({
        html_url: "https://github.com/owner/repo/pull/43",
        number: 43,
      }),
      { status: 201, headers: { "content-type": "application/json" } },
    );
  }) as unknown as typeof fetch;

  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    capabilities: ["Worktree", "Origin"],
  };
  const vcs: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    base: "main",
    publish: "pr",
    draft: true,
    labels: ["generated-by-sam"],
    verify: ["bun change.js"],
  };
  const forge: CapabilityConfig = {
    name: "Origin",
    kind: "forge",
    provider: "github",
    auth: "none",
    repository: "owner/repo",
  };

  const runtime = createRuntime(
    [agent],
    [],
    { forgeFetch: fakeFetch },
    [vcs, forge],
  );
  const result = await runtime.use(
    "Fixer",
    "fix it",
    z.object({ summary: z.string() }),
  );

  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("Expected a successful result");
  expect(labelled).toEqual({ labels: ["generated-by-sam"] });

  expect(
    run(repo, ["worktree", "remove", "--force", result.vcs!.path]).exitCode,
  ).toBe(0);
  expect(run(repo, ["branch", "-D", result.vcs!.branch]).exitCode).toBe(0);
});

test("fails, naming the pull request, when its labels cannot be added", async () => {
  const repo = makeRepo();
  const remote = makeBareRemote();
  addOrigin(repo, remote);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-publish-root-"));
  tempDirs.push(root);
  addScript(
    repo,
    "change.js",
    `require('node:fs').writeFileSync('change.txt','x');\n`,
  );

  let requestBody: Record<string, unknown> = {};
  let labelled: unknown;
  const fakeFetch = (async (input: string, init?: RequestInit) => {
    if (String(input).endsWith("/issues/43/labels")) {
      labelled = JSON.parse(String(init?.body));
      return new Response("[]", { status: 403 });
    }
    requestBody = JSON.parse(String(init?.body));
    return new Response(
      JSON.stringify({
        html_url: "https://github.com/owner/repo/pull/43",
        number: 43,
      }),
      { status: 201, headers: { "content-type": "application/json" } },
    );
  }) as unknown as typeof fetch;

  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    capabilities: ["Worktree", "Origin"],
  };
  const vcs: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    base: "main",
    publish: "pr",
    draft: true,
    labels: ["generated-by-sam"],
    verify: ["bun change.js"],
  };
  const forge: CapabilityConfig = {
    name: "Origin",
    kind: "forge",
    provider: "github",
    auth: "none",
    repository: "owner/repo",
  };

  const runtime = createRuntime(
    [agent],
    [],
    { forgeFetch: fakeFetch },
    [vcs, forge],
  );
  const result = await runtime.use(
    "Fixer",
    "fix it",
    z.object({ summary: z.string() }),
  );

  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("Expected a failure");
  expect(result.error.message).toContain("https://github.com/owner/repo/pull/43");
});

test("keep: never removes the worktree after a successful run", async () => {
  const repo = makeRepo();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-keep-root-"));
  tempDirs.push(root);

  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    capabilities: ["Worktree"],
  };
  const capability: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    publish: "none",
    keep: "never",
  };

  const runtime = createRuntime([agent], [], {}, [capability]);
  const result = await runtime.use(
    "Fixer",
    "fix it",
    z.object({ summary: z.string() }),
  );

  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("Expected a successful result");

  expect(result.vcs?.kept).toBe(false);
  expect(fs.existsSync(result.vcs!.path)).toBe(false);
  expect(
    run(repo, ["branch", "--list", `sam/agent-Fixer-*`]).stdout.toString().trim(),
  ).toBe("");
});

test("keep: never removes the worktree when verify fails", async () => {
  const repo = makeRepo();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-keep-root-"));
  tempDirs.push(root);
  addScript(repo, "verify-fail.js", `process.exit(7);\n`);

  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    capabilities: ["Worktree"],
  };
  const capability: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    publish: "none",
    keep: "never",
    verify: ["bun verify-fail.js"],
  };

  const runtime = createRuntime([agent], [], {}, [capability]);
  const result = await runtime.use(
    "Fixer",
    "fix it",
    z.object({ summary: z.string() }),
  );

  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("Expected a rejected result");
  expect(result.error.code).toBe("CAPABILITY_ERROR");
  expect(result.error.worktree).toBeUndefined();
  expect(fs.readdirSync(root)).toEqual([]);
  expect(
    run(repo, ["branch", "--list", `sam/agent-Fixer-*`]).stdout.toString().trim(),
  ).toBe("");
});

test("keep: always keeps the worktree when the run is rejected", async () => {
  const repo = makeRepo();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-keep-root-"));
  tempDirs.push(root);

  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    model: "gpt-4",
    allowedModels: "claude",
    capabilities: ["Worktree"],
  };
  const capability: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    publish: "none",
    keep: "always",
  };

  const runtime = createRuntime([agent], [], {}, [capability]);
  const result = await runtime.use(
    "Fixer",
    "fix it",
    z.object({ summary: z.string() }),
  );

  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("Expected a rejected result");
  expect(result.error.code).toBe("MODEL_NOT_ALLOWED");
  expect(result.error.worktree?.branch).toStartWith("sam/agent-Fixer-");
  expect(fs.existsSync(result.error.worktree!.path)).toBe(true);

  expect(
    run(repo, ["worktree", "remove", "--force", result.error.worktree!.path])
      .exitCode,
  ).toBe(0);
  expect(
    run(repo, ["branch", "-D", result.error.worktree!.branch]).exitCode,
  ).toBe(0);
});

test("a failed push keeps the worktree and reports the stage", async () => {
  const repo = makeRepo();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-publish-root-"));
  tempDirs.push(root);
  addScript(
    repo,
    "change.js",
    `require('node:fs').writeFileSync('change.txt','x');\n`,
  );

  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: repo,
    capabilities: ["Worktree"],
  };
  const capability: CapabilityConfig = {
    name: "Worktree",
    kind: "vcs",
    provider: "git",
    mode: "worktree",
    root,
    publish: "push",
    verify: ["bun change.js"],
  };

  const runtime = createRuntime([agent], [], {}, [capability]);
  const result = await runtime.use(
    "Fixer",
    "fix it",
    z.object({ summary: z.string() }),
  );

  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("Expected a failed publish");
  expect(result.error.code).toBe("PUBLISH_FAILED");
  if (result.error.code !== "PUBLISH_FAILED") return;

  expect(result.error.stage).toBe("push");
  expect(result.error.worktree?.branch).toStartWith("sam/agent-Fixer-");
  expect(fs.existsSync(result.error.worktree!.path)).toBe(true);

  expect(
    run(repo, [
      "worktree",
      "remove",
      "--force",
      result.error.worktree!.path,
    ]).exitCode,
  ).toBe(0);
  expect(
    run(repo, ["branch", "-D", result.error.worktree!.branch]).exitCode,
  ).toBe(0);
});

test("reports a missing capability instead of running the agent", async () => {
  const agent: LocalAgentConfig = {
    name: "Fixer",
    runner: "mock",
    workspace: os.tmpdir(),
    capabilities: ["Missing"],
  };

  const runtime = createRuntime([agent]);
  const result = await runtime.use("Fixer", "fix it", z.object({}));

  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe("CAPABILITY_MISSING");
});
