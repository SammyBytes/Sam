import type { Subprocess } from "bun";

/**
 * Configuration for a {@link RunnerSupervisor}.
 *
 * @remarks
 * The supervisor lives for one runtime instance. Hosts that run several flows
 * can create one supervisor, inject it with the `runnerSupervisor` runtime
 * option and dispose it when the run ends.
 */
export interface RunnerSupervisorOptions {
  /**
   * Maximum number of child processes per runner and model.
   *
   * @remarks
   * Defaults to `Infinity` (unbounded), so existing flows keep their behaviour.
   * Set a positive integer to bound concurrency for parallel flows.
   */
  maxConcurrentPerRunner?: number;
}

/** A tracked child process and the supervisor it belongs to. */
interface TrackedProcess {
  pid: number;
  process: Subprocess;
}

/**
 * Tracks and cleans up local runner processes.
 *
 * @remarks
 * Current runners (`claude -p`, `opencode run`) are one-shot commands, so the
 * supervisor does not keep a warm process between calls. It guarantees that
 * every child it starts is registered and that timeouts, aborts and
 * `dispose()` kill the whole process tree. Concurrency is unbounded by default;
 * `maxConcurrentPerRunner` opts into a per-runner/model limit.
 *
 * The supervisor is not a service locator. `createRuntime` owns one instance
 * and threads it explicitly through `executeAgent` to `agentExecute`.
 */
export interface RunnerSupervisor {
  /**
   * Runs `fn` while holding a slot for `key` when a limit is configured.
   *
   * @param key - Runner and model identity, for example `claude:sonnet`.
   * @param fn - Work that spawns at most one child process.
   * @param signal - Cancels the wait for a free slot.
   */
  run<T>(key: string, fn: () => Promise<T>, signal?: AbortSignal): Promise<T>;

  /**
   * Registers a child process so `dispose()` can terminate it.
   *
   * @returns A function that removes the process from the registry.
   */
  track(process: Subprocess): () => void;

  /** Number of child processes currently tracked. */
  size(): number;

  /** Kills every tracked process tree and removes the exit hook. */
  dispose(): void;
}

const DEFAULT_MAX_CONCURRENT = Number.POSITIVE_INFINITY;

/**
 * Kills a child and every process it started.
 *
 * @remarks
 * POSIX children are spawned as process-group leaders, so a negative PID
 * reaches the whole group. Windows needs `taskkill /T`; `proc.kill()` alone
 * leaves grandchildren behind.
 */
export function killProcessTree(
  process: Pick<Subprocess, "pid" | "kill">,
): void {
  if (globalThis.process.platform === "win32") {
    try {
      Bun.spawnSync(["taskkill", "/pid", String(process.pid), "/T", "/F"], {
        stdout: "ignore",
        stderr: "ignore",
      });
      return;
    } catch {
      // Fall through to proc.kill when taskkill is unavailable.
    }
  }

  try {
    globalThis.process.kill(-process.pid, "SIGKILL");
  } catch {
    try {
      process.kill("SIGKILL");
    } catch {
      // Already gone.
    }
  }
}

/**
 * Creates a runner supervisor.
 *
 * @example
 * ```ts
 * const supervisor = createRunnerSupervisor({ maxConcurrentPerRunner: 2 });
 * const runtime = createRuntime(agents, providers, {
 *   runnerSupervisor: supervisor,
 * });
 * // ...
 * supervisor.dispose();
 * ```
 */
export function createRunnerSupervisor(
  options: RunnerSupervisorOptions = {},
): RunnerSupervisor {
  const maxConcurrent = normalizeLimit(options.maxConcurrentPerRunner);
  const active = new Map<string, number>();
  const waiting = new Map<string, Array<() => void>>();
  const tracked = new Set<TrackedProcess>();
  let disposed = false;

  const release = (key: string): void => {
    const current = (active.get(key) ?? 1) - 1;
    if (current <= 0) {
      active.delete(key);
    } else {
      active.set(key, current);
    }

    const next = waiting.get(key)?.shift();
    if (next) next();
  };

  const acquire = (key: string, signal?: AbortSignal): Promise<void> => {
    if (disposed) {
      return Promise.reject(new Error("Runner supervisor has been disposed."));
    }
    if (signal?.aborted) {
      return Promise.reject(signal.reason ?? new Error("Aborted."));
    }

    const current = active.get(key) ?? 0;
    if (current < maxConcurrent) {
      active.set(key, current + 1);
      return Promise.resolve();
    }

    return new Promise<void>((resolve, reject) => {
      const queue = waiting.get(key) ?? [];
      let settled = false;

      const onAbort = (): void => {
        if (settled) return;
        settled = true;
        const index = queue.indexOf(grant);
        if (index >= 0) queue.splice(index, 1);
        reject(signal?.reason ?? new Error("Aborted."));
      };

      const grant = (): void => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener("abort", onAbort);
        active.set(key, (active.get(key) ?? 0) + 1);
        resolve();
      };

      queue.push(grant);
      waiting.set(key, queue);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    globalThis.process.removeListener("exit", dispose);

    for (const entry of tracked) {
      killProcessTree(entry.process);
    }
    tracked.clear();

    for (const queue of waiting.values()) {
      for (const grant of queue.splice(0)) grant();
    }
    waiting.clear();
  };

  globalThis.process.once("exit", dispose);

  return {
    async run<T>(
      key: string,
      fn: () => Promise<T>,
      signal?: AbortSignal,
    ): Promise<T> {
      await acquire(key, signal);
      try {
        return await fn();
      } finally {
        release(key);
      }
    },

    track(process: Subprocess): () => void {
      const entry: TrackedProcess = { pid: process.pid, process };
      if (disposed) {
        killProcessTree(entry.process);
        return () => {};
      }
      tracked.add(entry);
      return () => {
        tracked.delete(entry);
      };
    },

    size(): number {
      return tracked.size;
    },

    dispose,
  };
}

function normalizeLimit(limit: number | undefined): number {
  if (limit === undefined) return DEFAULT_MAX_CONCURRENT;
  if (limit === Number.POSITIVE_INFINITY) return limit;
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError(
      "maxConcurrentPerRunner must be a positive integer or Infinity.",
    );
  }
  return limit;
}
