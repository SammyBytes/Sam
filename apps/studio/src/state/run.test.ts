import { expect, test } from "bun:test";
import { createRoot, flush } from "solid-js";
import { isServer } from "@solidjs/web";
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
  return {
    samVersion: async () => "t",
    openFlow: async () => "/a.sb",
    loadFlow: async () => loaded,
    onFileDrag: () => () => {},
    runFlow: (request, onLine) => {
      onRun(request);
      return { finished: behave(onLine), cancel: async () => {} };
    },
  };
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

test.skipIf(isServer)("a run that cannot start reports sam's message and leaves the flow at rest", async () => {
  await createRoot(async (dispose) => {
    const h = host(() => {}, async () => { throw new Error("Flow 'F' expects 1 argument(s), got 0."); });
    const flow = createFlowSession(h);
    await flow.open();
    const run = createRunSession(h, flow);
    await run.start("", false);
    flush();
    expect(run.failure()).toBe("Flow 'F' expects 1 argument(s), got 0.");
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
