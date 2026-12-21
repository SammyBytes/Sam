import { expect, test } from "bun:test";
import { createRoot, flush } from "solid-js";
import { isServer } from "@solidjs/web";
import { stubHost } from "../host/testing";
import type { LoadResult, RunRequest, SamHost } from "../host";
import { createFlowSession } from "./flow";
import { createRunSession } from "./run";

const loaded: LoadResult = {
  path: "/a.sb",
  diagnostics: [],
  outcome: { ok: true, plan: { flow: "F", agents: 1, checks: 0, steps: [{ kind: "agent", id: "F:1:1", agent: "A", variant: "safe" }] } },
};
const lines = [
  '{"type":"run:start","schema":1,"flow":"F","dry_run":false,"seq":0,"t":0}',
  '{"type":"step:start","node":"F:1:1","kind":"agent","name":"A","seq":1,"t":1}',
  '{"type":"step:end","node":"F:1:1","kind":"agent","name":"A","ok":true,"duration_ms":5,"seq":2,"t":6}',
  '{"type":"run:end","ok":true,"exit_code":0,"usage":null,"seq":3,"t":7}',
];

function host(onRun: (r: RunRequest) => void, behave: (emit: (l: string) => void) => Promise<void>): SamHost {
  return stubHost({
    openFlow: async () => "/a.sb",
    loadFlow: async () => loaded,
    runFlow: (request, onLine) => {
      onRun(request);
      return { finished: behave(onLine), cancel: async () => {} };
    },
  });
}

test.skipIf(isServer)("a run reduces the stream into state and passes the input after the flow", async () => {
  await createRoot(async (dispose) => {
    let seen: RunRequest | undefined;
    const h = host((r) => (seen = r), async (emit) => lines.forEach(emit));
    const flow = createFlowSession(h);
    await flow.open();
    const run = createRunSession(h, flow);
    await run.start("  fix the bug ", true);
    flush();
    expect(seen).toEqual({ path: "/a.sb", flow: "F", args: ["  fix the bug "], dryRun: true });
    expect(run.state()).toMatchObject({ status: "done", steps: { "F:1:1": { status: "ok" } } });
    dispose();
  });
});

test.skipIf(isServer)("a run that cannot start says why in plain words and leaves the flow at rest", async () => {
  await createRoot(async (dispose) => {
    const h = host(() => {}, async () => { throw new Error("Flow 'F' expects 1 argument(s), got 0."); });
    const flow = createFlowSession(h);
    await flow.open();
    const run = createRunSession(h, flow);
    await run.start("", false);
    flush();
    expect(run.failure()).toBe("The flow F needs an input. Type it in the box next to Dry run and run it again.");
    expect(run.state().status).toBe("idle");
    dispose();
  });
});

test.skipIf(isServer)("a stream that ends without run:end does not leave the run looking alive", async () => {
  await createRoot(async (dispose) => {
    const h = host(() => {}, async (emit) => lines.slice(0, 2).forEach(emit));
    const flow = createFlowSession(h);
    await flow.open();
    const run = createRunSession(h, flow);
    await run.start("", false);
    flush();
    expect(run.state().status).toBe("cancelled");
    dispose();
  });
});

const failing = [
  lines[0]!,
  lines[1]!,
  '{"type":"step:end","node":"F:1:1","kind":"agent","name":"A","ok":false,"duration_ms":5,"error":{"code":"E","message":"boom"},"seq":2,"t":6}',
  '{"type":"run:end","ok":false,"exit_code":4,"usage":null,"seq":3,"t":7}',
];

test.skipIf(isServer)("a finished run can be shown at an earlier moment and back at the end", async () => {
  await createRoot(async (dispose) => {
    const h = host(() => {}, async (emit) => failing.forEach(emit));
    const flow = createFlowSession(h);
    await flow.open();
    const run = createRunSession(h, flow);
    await run.start("", false);
    flush();
    expect(run.total()).toBe(4);
    expect(run.isLive()).toBe(true);
    expect(run.state().status).toBe("failed");
    run.scrubTo(2);
    flush();
    expect(run.isLive()).toBe(false);
    expect(run.state().status).toBe("running");
    expect(run.time()).toBe(1);
    run.jumpToFailure();
    flush();
    expect(run.count()).toBe(3);
    expect(run.state().steps["F:1:1"]?.status).toBe("failed");
    run.scrubTo(4);
    flush();
    expect(run.isLive()).toBe(true);
    run.scrubTo(1);
    run.goLive();
    flush();
    expect(run.state().status).toBe("failed");
    dispose();
  });
});

test.skipIf(isServer)("stopping a run is part of what is replayed", async () => {
  await createRoot(async (dispose) => {
    let finish = () => {};
    const h = host(() => {}, (emit) => new Promise<void>((resolve) => { emit(lines[0]!); emit(lines[1]!); finish = resolve; }));
    const flow = createFlowSession(h);
    await flow.open();
    const run = createRunSession(h, flow);
    void run.start("", false);
    await Promise.resolve();
    await run.cancel();
    flush();
    expect(run.total()).toBe(3);
    expect(run.state().status).toBe("cancelled");
    expect(run.failureAt()).toBe(3);
    finish();
    dispose();
  });
});
