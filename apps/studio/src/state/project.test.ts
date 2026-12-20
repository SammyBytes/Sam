import { expect, test } from "bun:test";
import { createRoot, flush } from "solid-js";
import { isServer } from "@solidjs/web";
import type { LoadResult } from "../host";
import { stubHost } from "../host/testing";
import { createFlowSession } from "./flow";
import { createProjectCreator } from "./project";

const loaded = (path: string): LoadResult => ({ path, diagnostics: [], outcome: { ok: true, plan: { flow: "main", agents: 0, checks: 0, steps: [] } } });

test.skipIf(isServer)("a refused name never reaches the host", async () => {
  await createRoot(async (dispose) => {
    let asked = 0;
    const host = stubHost({ createProject: async () => (asked++, "/p/main.sb") });
    const creator = createProjectCreator(host, createFlowSession(host));
    expect(await creator.create("my project")).toBe(false);
    flush();
    expect(asked).toBe(0);
    expect(creator.error()).toContain("letters, numbers");
    dispose();
  });
});

test.skipIf(isServer)("a created project is opened", async () => {
  await createRoot(async (dispose) => {
    const host = stubHost({ createProject: async (name) => `/p/${name}/main.sb`, loadFlow: async (path) => loaded(path) });
    const flow = createFlowSession(host);
    const creator = createProjectCreator(host, flow);
    expect(await creator.create("  demo ")).toBe(true);
    flush();
    expect(flow.result()?.path).toBe("/p/demo/main.sb");
    expect(creator.error()).toBeNull();
    dispose();
  });
});

test.skipIf(isServer)("cancelling the folder dialog changes nothing and is not an error", async () => {
  await createRoot(async (dispose) => {
    const host = stubHost({ createProject: async () => null });
    const flow = createFlowSession(host);
    const creator = createProjectCreator(host, flow);
    expect(await creator.create("demo")).toBe(false);
    flush();
    expect(flow.result()).toBeNull();
    expect(creator.error()).toBeNull();
    dispose();
  });
});

test.skipIf(isServer)("a failure from the host is shown with its message", async () => {
  await createRoot(async (dispose) => {
    const host = stubHost({ createProject: async () => { throw new Error("main.sb already exists"); } });
    const creator = createProjectCreator(host, createFlowSession(host));
    expect(await creator.create("demo")).toBe(false);
    flush();
    expect(creator.error()).toBe("main.sb already exists");
    expect(creator.busy()).toBe(false);
    dispose();
  });
});

test.skipIf(isServer)("closing the flow goes back to the start screen", async () => {
  await createRoot(async (dispose) => {
    const host = stubHost({ openFlow: async () => "/a.sb", loadFlow: async (p) => loaded(p) });
    const flow = createFlowSession(host);
    await flow.open();
    flush();
    expect(flow.result()).not.toBeNull();
    flow.close();
    flush();
    expect(flow.result()).toBeNull();
    dispose();
  });
});
