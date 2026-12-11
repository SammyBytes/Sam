import { afterEach, describe, expect, test } from "bun:test";
import { createRunnerPool, type RunnerPool } from "./runnerPool";

const pools: RunnerPool[] = [];

function pool(options?: Parameters<typeof createRunnerPool>[0]): RunnerPool {
  const created = createRunnerPool(options);
  pools.push(created);
  return created;
}

afterEach(() => {
  for (const created of pools.splice(0)) created.dispose();
});

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** A portable child that stays alive until killed. */
function longRunningProcess() {
  return Bun.spawn({
    cmd: [process.execPath, "-e", "await Bun.sleep(30000)"],
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
    detached: true,
  });
}

async function waitFor(predicate: () => boolean, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error("condition not met");
    await Bun.sleep(10);
  }
}

async function within<T>(promise: Promise<T>, timeoutMs = 5000): Promise<T> {
  const timeout = Bun.sleep(timeoutMs).then(() => {
    throw new Error("timed out waiting for process exit");
  });
  return Promise.race([promise, timeout]);
}

describe("RunnerPool", () => {
  test("bounds concurrency per runner and model", async () => {
    const runnerPool = pool({ maxConcurrentPerRunner: 2 });
    let active = 0;
    let maxActive = 0;
    const release = deferred();

    const tasks = Array.from({ length: 5 }, () =>
      runnerPool.run("claude:sonnet", async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await release.promise;
        active -= 1;
      }),
    );

    await waitFor(() => active === 2);
    expect(active).toBe(2);

    release.resolve();
    await Promise.all(tasks);
    expect(maxActive).toBe(2);
  });

  test("keeps independent slots per runner and model", async () => {
    const runnerPool = pool({ maxConcurrentPerRunner: 1 });
    let active = 0;
    let maxActive = 0;
    const release = deferred();

    const task = (key: string) =>
      runnerPool.run(key, async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await release.promise;
        active -= 1;
      });

    const tasks = [task("claude:sonnet"), task("opencode:free")];
    await waitFor(() => active === 2);

    release.resolve();
    await Promise.all(tasks);
    expect(maxActive).toBe(2);
  });

  test("tracks and releases child processes", async () => {
    const runnerPool = pool();
    const proc = longRunningProcess();

    const unregister = runnerPool.track(proc);
    expect(runnerPool.size()).toBe(1);

    unregister();
    expect(runnerPool.size()).toBe(0);

    proc.kill("SIGKILL");
    await within(proc.exited);
  });

  test("dispose kills tracked process trees", async () => {
    const runnerPool = pool();
    const proc = longRunningProcess();

    runnerPool.track(proc);
    runnerPool.dispose();

    await within(proc.exited);
    expect(runnerPool.size()).toBe(0);
  });

  test("rejects work after dispose", async () => {
    const runnerPool = pool();
    runnerPool.dispose();

    await expect(runnerPool.run("claude:sonnet", async () => 1)).rejects.toThrow(
      "disposed",
    );
  });

  test("rejects invalid concurrency limits", () => {
    expect(() => createRunnerPool({ maxConcurrentPerRunner: 0 })).toThrow(
      RangeError,
    );
    expect(() => createRunnerPool({ maxConcurrentPerRunner: 1.5 })).toThrow(
      RangeError,
    );
  });
});
