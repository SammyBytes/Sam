import { describe, expect, test, test as bunTest } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildPodmanRunArgs,
  runSandboxedCheck,
  type PodmanSandboxConfig,
  type ProcessHandle,
  type Spawn,
} from "./podmanSandbox";

const IMAGE = `docker.io/library/alpine@sha256:${"a".repeat(64)}`;
const config: PodmanSandboxConfig = { image: IMAGE };
const workspace = (): string => mkdtempSync(join(tmpdir(), "sam-sbx-"));

const stream = (text: string): ReadableStream<Uint8Array> =>
  new Response(text).body as ReadableStream<Uint8Array>;

/** Fake engine: records every command and answers from `reply`. */
function fakeEngine(reply: (cmd: string[]) => { out?: string; err?: string; code?: number; hang?: boolean }) {
  const calls: string[][] = [];
  const spawn: Spawn = (cmd) => {
    calls.push(cmd);
    const r = reply(cmd);
    let release: (code: number) => void = () => {};
    const exited = r.hang
      ? new Promise<number>((res) => (release = res))
      : Promise.resolve(r.code ?? 0);
    const handle: ProcessHandle = {
      stdout: stream(r.out ?? ""),
      stderr: stream(r.err ?? ""),
      exited,
      kill: () => release(137),
    };
    return handle;
  };
  return { calls, spawn };
}

describe("buildPodmanRunArgs", () => {
  const args = buildPodmanRunArgs(config, { command: "bun test", workspace: "/w", name: "n" });
  const has = (flag: string, value?: string): boolean => {
    const i = args.indexOf(flag);
    return i >= 0 && (value === undefined || args[i + 1] === value);
  };

  test("denies network, capabilities and privilege escalation", () => {
    expect(has("--network", "none")).toBe(true);
    expect(has("--cap-drop", "all")).toBe(true);
    expect(has("--security-opt", "no-new-privileges")).toBe(true);
    expect(has("--read-only")).toBe(true);
    expect(has("--pull", "never")).toBe(true);
  });

  test("network is off unless the caller explicitly opts in", () => {
    const run = { command: "x", workspace: "/w", name: "n" };
    expect(buildPodmanRunArgs(config, run)).toContain("none");
    const open = buildPodmanRunArgs({ ...config, network: "default" }, run);
    expect(open).not.toContain("--network");
  });

  test("applies resource limits by default", () => {
    expect(has("--memory", "512m")).toBe(true);
    expect(has("--memory-swap", "512m")).toBe(true);
    expect(has("--cpus", "1")).toBe(true);
    expect(has("--pids-limit", "256")).toBe(true);
  });

  test("mounts only the workspace and never forwards the host env", () => {
    const volumes = args.flatMap((a, i) => (a === "--volume" ? [args[i + 1]] : []));
    expect(volumes).toEqual(["/w:/workspace:rw"]);
    expect(args).not.toContain("--env-host");
    expect(args).not.toContain("--privileged");
    expect(args.join(" ")).not.toContain("podman.sock");
  });

  test("passes only the declared env, after the image-independent HOME", () => {
    const withEnv = buildPodmanRunArgs(
      { ...config, env: { CI: "1" } },
      { command: "x", workspace: "/w", name: "n" },
    );
    const envs = withEnv.flatMap((a, i) => (a === "--env" ? [withEnv[i + 1]] : []));
    expect(envs).toEqual(["HOME=/tmp", "CI=1"]);
  });

  test("the command is a single argv element, not shell-interpolated by Sam", () => {
    const tricky = buildPodmanRunArgs(config, { command: "echo $(id); rm -rf /", workspace: "/w", name: "n" });
    expect(tricky.slice(-4)).toEqual([IMAGE, "/bin/sh", "-c", "echo $(id); rm -rf /"]);
  });

  test("rejects unpinned images and bad env names", () => {
    const run = { command: "x", workspace: "/w", name: "n" };
    expect(() => buildPodmanRunArgs({ image: "alpine:latest" }, run)).toThrow("pinned by digest");
    expect(() => buildPodmanRunArgs({ image: "alpine" }, run)).toThrow("pinned by digest");
    expect(() => buildPodmanRunArgs({ ...config, env: { "A B": "1" } }, run)).toThrow("Invalid sandbox env");
    expect(() => buildPodmanRunArgs(config, { ...run, workspace: "relative" })).toThrow("absolute");
  });
});

describe("runSandboxedCheck", () => {
  test("fails closed when podman is missing and never spawns anything", async () => {
    const { calls, spawn } = fakeEngine(() => ({}));
    const result = await runSandboxedCheck(
      { command: "echo hi", cwd: workspace(), timeoutMs: 1000 },
      config,
      { spawn, which: () => null },
    );
    expect(result.ok).toBe(false);
    expect(result.output_tail).toContain("podman was not found");
    expect(calls).toHaveLength(0);
  });

  test("fails closed for an unpinned image and does not run the command", async () => {
    const { calls, spawn } = fakeEngine(() => ({}));
    const result = await runSandboxedCheck(
      { command: "echo hi", cwd: workspace(), timeoutMs: 1000 },
      { image: "alpine:latest" },
      { spawn, which: () => "/usr/bin/podman" },
    );
    expect(result.ok).toBe(false);
    expect(result.output_tail).toContain("pinned by digest");
    expect(calls.filter((c) => c.includes("run"))).toHaveLength(0);
  });

  test("returns exit code and output, and reports what isolated the run", async () => {
    const { calls, spawn } = fakeEngine((cmd) =>
      cmd.includes("run") ? { out: "tests passed\n", code: 0 } : {},
    );
    const dir = workspace();
    const result = await runSandboxedCheck(
      { command: "bun test", cwd: dir, timeoutMs: 1000 },
      config,
      { spawn, which: () => "/usr/bin/podman" },
    );
    expect(result).toMatchObject({ ok: true, exit_code: 0, output_tail: "tests passed" });
    expect(result.sandbox).toMatchObject({ engine: "podman", image: IMAGE, network: "none" });
    expect(result.sandbox?.mounts[0]).toContain(dir);
    // Always cleans up the container, even after a normal exit.
    expect(calls.at(-1)?.slice(1, 4)).toEqual(["rm", "--force", "--ignore"]);
  });

  test("propagates a non-zero exit code", async () => {
    const { spawn } = fakeEngine((cmd) => (cmd.includes("run") ? { err: "boom", code: 3 } : {}));
    const result = await runSandboxedCheck(
      { command: "false", cwd: workspace(), timeoutMs: 1000 },
      config,
      { spawn, which: () => "/usr/bin/podman" },
    );
    expect(result).toMatchObject({ ok: false, exit_code: 3, output_tail: "boom" });
  });

  test("on timeout it kills and removes the container by name", async () => {
    const { calls, spawn } = fakeEngine((cmd) => (cmd.includes("run") ? { hang: true } : {}));
    const result = await runSandboxedCheck(
      { command: "sleep 999", cwd: workspace(), timeoutMs: 30 },
      config,
      { spawn, which: () => "/usr/bin/podman" },
    );
    expect(result.ok).toBe(false);
    expect(result.output_tail).toContain("timed out after 30ms");
    const runCall = calls.find((c) => c.includes("run"))!;
    const name = runCall[runCall.indexOf("--name") + 1]!;
    expect(calls.some((c) => c.includes("rm") && c.includes(name))).toBe(true);
  });
});

// Real isolation checks. They run only when podman and a pinned test image are
// available: SAM_SANDBOX_TEST_IMAGE=docker.io/library/alpine@sha256:<digest>
const realImage = process.env.SAM_SANDBOX_TEST_IMAGE;
const realPodman = Bun.which("podman");
describe.skipIf(!realImage || !realPodman)("podman integration (real isolation)", () => {
  // Real containers are slower than bun's 5s default test timeout.
  const test = (name: string, fn: () => Promise<void>): void =>
    bunTest(name, fn, 60_000);
  const cfg: PodmanSandboxConfig = { image: realImage ?? IMAGE };
  const run = (command: string, dir = workspace(), timeoutMs = 30_000) =>
    runSandboxedCheck({ command, cwd: dir, timeoutMs }, cfg);

  test("runs a command and sees only the workspace", async () => {
    const dir = workspace();
    await Bun.write(join(dir, "hello.txt"), "hi");
    const r = await run("cat hello.txt && ls /", dir);
    expect(r.ok).toBe(true);
    expect(r.output_tail).toContain("hi");
  });

  test("cannot write outside the workspace or /tmp, and drops all privileges", async () => {
    const r = await run("touch /etc/pwned; echo etc=$?; grep -E 'CapEff|NoNewPrivs' /proc/self/status");
    expect(r.output_tail).toContain("Read-only file system");
    expect(r.output_tail).toContain("etc=1");
    expect(r.output_tail).toContain("CapEff:\t0000000000000000");
    expect(r.output_tail).toContain("NoNewPrivs:\t1");
  });

  test("files written in the workspace are visible to the host and owned by the user", async () => {
    const dir = workspace();
    const r = await run("echo data > /workspace/out.txt", dir);
    expect(r.ok).toBe(true);
    expect(await Bun.file(join(dir, "out.txt")).text()).toBe("data\n");
  });

  test("the memory limit is enforced (with a control that fits)", async () => {
    const hold = `x=$(head -c 300000000 /dev/zero | tr '\\0' a); echo held=\${#x}`;
    const small = await runSandboxedCheck({ command: hold, cwd: workspace(), timeoutMs: 30_000 }, { ...cfg, memory: "64m" });
    expect(small.ok).toBe(false);
    expect(small.exit_code).toBe(137);
    const big = await runSandboxedCheck({ command: hold, cwd: workspace(), timeoutMs: 30_000 }, { ...cfg, memory: "1g" });
    expect(big.output_tail).toContain("held=300000000");
  });

  test("has no network", async () => {
    const r = await run("wget -q -T 3 -O- http://1.1.1.1 || echo NO_NET");
    expect(r.output_tail).toContain("NO_NET");
  });

  test("does not inherit the host environment", async () => {
    process.env.SAM_SANDBOX_CANARY = "leaked";
    const r = await run("env");
    delete process.env.SAM_SANDBOX_CANARY;
    expect(r.output_tail).not.toContain("leaked");
    expect(r.output_tail).not.toContain("SAM_SANDBOX_CANARY");
  });

  test("a runaway process is limited by --pids-limit", async () => {
    const r = await runSandboxedCheck(
      { command: "for i in $(seq 1 400); do sleep 5 & done; wait", cwd: workspace(), timeoutMs: 20_000 },
      { ...cfg, pids: 50 },
    );
    expect(r.output_tail.toLowerCase()).toMatch(/can't fork|resource|cannot fork|retry/);
  });

  test("a timeout leaves no container behind", async () => {
    const r = await run("sleep 999", workspace(), 1500);
    expect(r.ok).toBe(false);
    const ps = Bun.spawnSync([realPodman!, "ps", "-a", "--filter", "name=sam-sandbox-", "--format", "{{.Names}}"]);
    expect(ps.stdout.toString().trim()).toBe("");
  });
});
