import { afterEach, describe, expect, test } from "bun:test";
import { createRunnerSupervisor, type RunnerSupervisor } from "./runnerSupervisor";

const supervisors: RunnerSupervisor[] = [];

function makeSupervisor(options?: Parameters<typeof createRunnerSupervisor>[0]): RunnerSupervisor {
  const created = createRunnerSupervisor(options);
  supervisors.push(created);
  return created;
}

afterEach(() => {
  for (const created of supervisors.splice(0)) created.dispose();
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

describe("RunnerSupervisor", () => {
  test("bounds concurrency per runner and model", async () => {
    const supervisor = makeSupervisor({ maxConcurrentPerRunner: 2 });
    let active = 0;
    let maxActive = 0;
    const release = deferred();

    const tasks = Array.from({ length: 5 }, () =>
      supervisor.run("claude:sonnet", async () => {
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

  test("is unbounded by default", async () => {
    const supervisor = createRunnerSupervisor();
    supervisors.push(supervisor);
    let active = 0;
    const release = deferred();

    const tasks = Array.from({ length: 6 }, () =>
      supervisor.run("claude:sonnet", async () => {
        active += 1;
        await release.promise;
        active -= 1;
      }),
    );

    await waitFor(() => active === 6);
    expect(active).toBe(6);

    release.resolve();
    await Promise.all(tasks);
  });

  test("keeps independent slots per runner and model", async () => {
    const supervisor = makeSupervisor({ maxConcurrentPerRunner: 1 });
    let active = 0;
    let maxActive = 0;
    const release = deferred();

    const task = (key: string) =>
      supervisor.run(key, async () => {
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
    const supervisor = makeSupervisor();
    const proc = longRunningProcess();

    const unregister = supervisor.track(proc);
    expect(supervisor.size()).toBe(1);

    unregister();
    expect(supervisor.size()).toBe(0);

    proc.kill("SIGKILL");
    await within(proc.exited);
  });

  test("dispose kills tracked process trees", async () => {
    const supervisor = makeSupervisor();
    const proc = longRunningProcess();

    supervisor.track(proc);
    supervisor.dispose();

    await within(proc.exited);
    expect(supervisor.size()).toBe(0);
  });

  test("rejects work after dispose", async () => {
    const supervisor = makeSupervisor();
    supervisor.dispose();

    await expect(supervisor.run("claude:sonnet", async () => 1)).rejects.toThrow(
      "disposed",
    );
  });

  test("rejects invalid concurrency limits", () => {
    expect(() => createRunnerSupervisor({ maxConcurrentPerRunner: 0 })).toThrow(
      RangeError,
    );
    expect(() => createRunnerSupervisor({ maxConcurrentPerRunner: 1.5 })).toThrow(
      RangeError,
    );
  });
});
