import type { Subprocess } from "bun";

/**
 * Configuration for a {@link RunnerPool}.
 *
 * @remarks
 * The pool lives for one runtime instance. Hosts that run several flows can
 * create one pool, inject it with the `runnerPool` runtime option and dispose it
 * when the run ends.
 */
export interface RunnerPoolOptions {
  /**
   * Maximum number of child processes per runner and model.
   *
   * @remarks
   * Defaults to `4`. Use `Infinity` to keep the previous unbounded behaviour.
   */
  maxConcurrentPerRunner?: number;
}

/** A tracked child process and the pool it belongs to. */
interface TrackedProcess {
  pid: number;
  process: Subprocess;
}

/**
 * Bounds and tracks local runner processes.
 *
 * @remarks
 * Current runners (`claude -p`, `opencode run`) are one-shot commands, so the
 * pool does not keep a warm process between calls. What it reuses is a
 * concurrency slot: parallel flows no longer spawn one process per agent
 * unbounded, and every process it starts is registered so a timeout, abort or
 * `dispose()` can kill the whole tree.
 *
 * The pool is not a service locator. `createRuntime` owns one instance and
 * threads it explicitly through `executeAgent` to `agentExecute`.
 */
export interface RunnerPool {
  /**
   * Runs `fn` while holding a slot for `key`.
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

const DEFAULT_MAX_CONCURRENT = 4;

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
 * Creates a runner pool.
 *
 * @example
 * ```ts
 * const pool = createRunnerPool({ maxConcurrentPerRunner: 2 });
 * const runtime = createRuntime(agents, providers, { runnerPool: pool });
 * // ...
 * pool.dispose();
 * ```
 */
export function createRunnerPool(options: RunnerPoolOptions = {}): RunnerPool {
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
      return Promise.reject(new Error("Runner pool has been disposed."));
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
