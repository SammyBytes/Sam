import { existsSync, statSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { MAX_OUTPUT_TAIL, type CheckResult, type CheckSpec } from "../../builtins/check";

/**
 * PoC: run a `check`/`verify` command inside a rootless Podman container.
 *
 * @remarks
 * Threat model: the command can run code written by an agent. It must not see
 * the host environment, network, credentials or any file outside the worktree.
 * The module fails closed: if Podman or the pinned image is not available the
 * command is NOT run on the host, the result is `ok: false`.
 */

/** Image must be pinned by digest so the sandbox never changes silently. */
const PINNED_IMAGE = /^[^\s@]+@sha256:[0-9a-f]{64}$/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const CONTAINER_WORKSPACE = "/workspace";

/** User-facing sandbox configuration. Everything not listed here is denied. */
export interface PodmanSandboxConfig {
  /** Image reference pinned by digest, e.g. `docker.io/oven/bun@sha256:...`. */
  image: string;
  /** Memory limit passed to `--memory`. Default `512m`. */
  memory?: string;
  /** CPU limit passed to `--cpus`. Default `1`. */
  cpus?: number;
  /** Maximum processes (`--pids-limit`). Default `256`. */
  pids?: number;
  /** Size of the writable `/tmp` tmpfs. Default `64m`. */
  tmpfs?: string;
  /** The only environment the command receives. The host env is never copied. */
  env?: Readonly<Record<string, string>>;
  /**
   * `none` (default) has no network. `default` is Podman's rootless network and
   * is meant only for a dependency-install phase; it is always reported.
   */
  network?: "none" | "default";
  /** Podman executable. Resolved from `PATH` when omitted. */
  podmanPath?: string;
}

/** What actually isolated the run; reported next to the check result. */
export interface SandboxRunInfo {
  engine: "podman";
  image: string;
  network: "none" | "default";
  mounts: readonly string[];
}

export interface SandboxCheckResult extends CheckResult {
  sandbox?: SandboxRunInfo;
}

/** Minimal process surface so tests can inject a fake engine. */
export interface ProcessHandle {
  stdout: ReadableStream<Uint8Array>;
  stderr: ReadableStream<Uint8Array>;
  exited: Promise<number>;
  kill(): void;
}
export type Spawn = (
  cmd: string[],
  options?: { signal?: AbortSignal },
) => ProcessHandle;

const defaultSpawn: Spawn = (cmd, options) =>
  Bun.spawn({
    cmd,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    signal: options?.signal,
  }) as unknown as ProcessHandle;

/** Throws a plain Error for invalid configuration; callers turn it into a result. */
export function validateConfig(config: PodmanSandboxConfig): void {
  if (!PINNED_IMAGE.test(config.image)) {
    throw new Error(
      `Sandbox image must be pinned by digest (name@sha256:<64 hex>), got '${config.image}'.`,
    );
  }
  for (const key of Object.keys(config.env ?? {})) {
    if (!ENV_NAME.test(key)) throw new Error(`Invalid sandbox env name '${key}'.`);
  }
}

/**
 * Builds the `podman run` argv. Pure and deterministic so the security posture
 * can be asserted without Podman installed.
 */
export function buildPodmanRunArgs(
  config: PodmanSandboxConfig,
  run: { command: string; workspace: string; name: string },
): string[] {
  validateConfig(config);
  if (!isAbsolute(run.workspace)) {
    throw new Error("Sandbox workspace must be an absolute path.");
  }
  const args = [
    "run",
    "--rm",
    "--name", run.name,
    // No network unless the caller opted in for an install phase.
    ...(config.network === "default" ? [] : ["--network", "none"]),
    // No pull: a missing image is an error, never a silent download.
    "--pull", "never",
    // Rootless identity maps to the host user, so worktree files stay owned by them.
    "--userns", "keep-id",
    "--cap-drop", "all",
    "--security-opt", "no-new-privileges",
    "--read-only",
    "--tmpfs", `/tmp:rw,noexec,nosuid,size=${config.tmpfs ?? "64m"}`,
    "--memory", config.memory ?? "512m",
    // Without this podman allows 2x the memory as swap: slow and nondeterministic.
    "--memory-swap", config.memory ?? "512m",
    "--cpus", String(config.cpus ?? 1),
    "--pids-limit", String(config.pids ?? 256),
    "--init",
    // The worktree is the only mount.
    "--volume", `${run.workspace}:${CONTAINER_WORKSPACE}:rw`,
    "--workdir", CONTAINER_WORKSPACE,
    // Explicit environment only; podman does not forward the host env by default.
    "--env", "HOME=/tmp",
  ];
  for (const [key, value] of Object.entries(config.env ?? {})) {
    args.push("--env", `${key}=${value}`);
  }
  args.push(config.image, "/bin/sh", "-c", run.command);
  return args;
}

const stripAnsi = (text: string): string =>
  text.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, "").trim();
const tail = (text: string): string =>
  text.length <= MAX_OUTPUT_TAIL ? text : `…${text.slice(-MAX_OUTPUT_TAIL)}`;

const failClosed = (message: string): SandboxCheckResult => ({
  ok: false,
  exit_code: -1,
  output_tail: tail(`Sandbox refused to run the command on the host: ${message}`),
});

/**
 * Runs `spec.command` in the sandbox. Never falls back to the host.
 *
 * @param spec - Command, worktree path (`cwd`) and timeout.
 * @param config - Pinned image and limits.
 * @param options - Cancellation signal and injectable `spawn`/`which` for tests.
 */
export async function runSandboxedCheck(
  spec: CheckSpec,
  config: PodmanSandboxConfig,
  options: {
    signal?: AbortSignal;
    spawn?: Spawn;
    which?: (name: string) => string | null;
  } = {},
): Promise<SandboxCheckResult> {
  const spawn = options.spawn ?? defaultSpawn;
  const which = options.which ?? ((name: string) => Bun.which(name));
  const podman = config.podmanPath ?? which("podman");
  if (!podman) return failClosed("podman was not found on PATH.");

  const workspace = resolve(spec.cwd);
  if (!existsSync(workspace) || !statSync(workspace).isDirectory()) {
    return failClosed(`workspace '${workspace}' is not a directory.`);
  }

  const name = `sam-sandbox-${randomUUID()}`;
  let args: string[];
  try {
    args = buildPodmanRunArgs(config, { command: spec.command, workspace, name });
  } catch (error) {
    return failClosed(error instanceof Error ? error.message : String(error));
  }

  const info: SandboxRunInfo = {
    engine: "podman",
    image: config.image,
    network: config.network ?? "none",
    mounts: [`${workspace} -> ${CONTAINER_WORKSPACE} (rw)`],
  };

  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const removeContainer = async (): Promise<void> => {
    try {
      await spawn([podman, "rm", "--force", "--ignore", name]).exited;
    } catch {
      // Best effort: `--rm` already removes the container on a normal exit.
    }
  };

  try {
    const proc = spawn([podman, ...args], { signal: options.signal });
    timer = setTimeout(() => {
      timedOut = true;
      void removeContainer();
      proc.kill();
    }, spec.timeoutMs);

    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    const output = stripAnsi([stdout, stderr].filter(Boolean).join("\n"));

    if (timedOut) {
      return {
        ok: false,
        exit_code: -1,
        output_tail: tail(
          [`Check timed out after ${spec.timeoutMs}ms.`, output].filter(Boolean).join("\n"),
        ),
        sandbox: info,
      };
    }
    return { ok: exitCode === 0, exit_code: exitCode, output_tail: tail(output), sandbox: info };
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    return { ...failClosed(`podman failed to start: ${details}`), sandbox: info };
  } finally {
    if (timer) clearTimeout(timer);
    await removeContainer();
  }
}
