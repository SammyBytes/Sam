import { describe, expect, test } from "bun:test";
import { createRoot, flush } from "solid-js";
import { isServer } from "@solidjs/web";
import type { LoadResult } from "../host";
import { stubHost } from "../host/testing";
import { createWorkspace } from "./workspace";

const loaded = (path: string): LoadResult => ({ path, diagnostics: [], outcome: { ok: true, plan: { flow: "F", agents: 0, checks: 0, steps: [] } } });
const host = (missing: string[] = []) =>
  stubHost({
    loadFlow: async (path) => {
      if (missing.includes(path)) throw new Error(`${path} no longer exists.`);
      return loaded(path);
    },
  });

describe.skipIf(isServer)("workspace", () => {
  test("each file opens in its own tab, and the app reads whichever is being looked at", async () => {
    await createRoot(async (dispose) => {
      const ws = createWorkspace(host());
      expect(ws.active()).toBeNull();
      await ws.flow.openPath("/a.sb");
      await ws.flow.openPath("/b.sb");
      flush();
      expect(ws.tabs().length).toBe(2);
      expect(ws.flow.result()?.path).toBe("/b.sb");
      ws.select(ws.tabs()[0]!);
      flush();
      expect(ws.flow.result()?.path).toBe("/a.sb");
      dispose();
    });
  });

  test("opening a file that is already open shows its tab instead of making another", async () => {
    await createRoot(async (dispose) => {
      const ws = createWorkspace(host());
      await ws.flow.openPath("/a.sb");
      await ws.flow.openPath("/b.sb");
      await ws.flow.openPath("/a.sb");
      flush();
      expect(ws.tabs().length).toBe(2);
      expect(ws.flow.result()?.path).toBe("/a.sb");
      dispose();
    });
  });

  test("going home keeps the tabs; the start screen is not a tab", async () => {
    await createRoot(async (dispose) => {
      const ws = createWorkspace(host());
      await ws.flow.openPath("/a.sb");
      ws.flow.close();
      flush();
      expect(ws.active()).toBeNull();
      expect(ws.flow.result()).toBeNull();
      expect(ws.tabs().length).toBe(1);
      ws.select(ws.tabs()[0]!);
      flush();
      expect(ws.flow.result()?.path).toBe("/a.sb");
      dispose();
    });
  });

  test("closing the tab being looked at shows its neighbour, and the last one shows the start screen", async () => {
    await createRoot(async (dispose) => {
      const ws = createWorkspace(host());
      for (const p of ["/a.sb", "/b.sb", "/c.sb"]) await ws.flow.openPath(p);
      ws.select(ws.tabs()[1]!);
      flush();
      await ws.closeActive();
      flush();
      expect(ws.tabs().map((t) => t.flow.result()?.path)).toEqual(["/a.sb", "/c.sb"]);
      expect(ws.flow.result()?.path).toBe("/c.sb");
      await ws.closeActive();
      flush();
      await ws.closeActive();
      flush();
      expect(ws.tabs().length).toBe(0);
      expect(ws.active()).toBeNull();
      dispose();
    });
  });

  test("next and previous go round the ends", async () => {
    await createRoot(async (dispose) => {
      const ws = createWorkspace(host());
      for (const p of ["/a.sb", "/b.sb", "/c.sb"]) await ws.flow.openPath(p);
      ws.step(1);
      flush();
      expect(ws.flow.result()?.path).toBe("/a.sb");
      ws.step(-1);
      flush();
      expect(ws.flow.result()?.path).toBe("/c.sb");
      dispose();
    });
  });

  test("a file that cannot be read still gets a tab that says why, and openPath reports false", async () => {
    await createRoot(async (dispose) => {
      const ws = createWorkspace(host(["/gone.sb"]));
      expect(await ws.flow.openPath("/gone.sb")).toBe(false);
      flush();
      expect(ws.tabs().length).toBe(1);
      expect(ws.flow.failure()).toContain("no longer exists");
      dispose();
    });
  });
});

describe.skipIf(isServer)("several runs at once", () => {
  const withRuns = (limit: number) => {
    const started: string[] = [];
    const h = stubHost({
      loadFlow: async (path) => ({ path, diagnostics: [], outcome: { ok: true, plan: { flow: "F", agents: 0, checks: 0, steps: [] } } }),
      runFlow: (request) => {
        started.push(request.path);
        return { finished: new Promise<void>(() => {}), cancel: async () => {} };
      },
    });
    return { ws: createWorkspace(h, { maxRuns: () => limit }), started };
  };

  test("each tab runs on its own, up to the limit, and the next one is refused with the reason", async () => {
    await createRoot(async (dispose) => {
      const { ws, started } = withRuns(2);
      for (const p of ["/a.sb", "/b.sb", "/c.sb"]) await ws.flow.openPath(p);
      const [a, b, c] = ws.tabs();
      void a!.run.start("", false);
      void b!.run.start("", false);
      await Promise.resolve();
      flush();
      expect(started).toEqual(["/a.sb", "/b.sb"]);
      await c!.run.start("", false);
      flush();
      expect(started.length).toBe(2);
      expect(c!.run.failure()).toContain("2 runs are already in progress");
      dispose();
    });
  });

  test("a tab whose run finished frees its place", async () => {
    await createRoot(async (dispose) => {
      const { ws, started } = withRuns(1);
      for (const p of ["/a.sb", "/b.sb"]) await ws.flow.openPath(p);
      const [a, b] = ws.tabs();
      void a!.run.start("", false);
      await Promise.resolve();
      flush();
      await a!.run.cancel();
      flush();
      void b!.run.start("", false);
      await Promise.resolve();
      flush();
      expect(started).toEqual(["/a.sb", "/b.sb"]);
      dispose();
    });
  });
});

describe.skipIf(isServer)("quick key presses", () => {
  test("two steps in a row go two tabs, not one twice", async () => {
    await createRoot(async (dispose) => {
      const ws = createWorkspace(host());
      for (const p of ["/a.sb", "/b.sb", "/c.sb", "/d.sb"]) await ws.flow.openPath(p);
      ws.select(ws.tabs()[0]!);
      ws.step(1);
      ws.step(1);
      flush();
      expect(ws.flow.result()?.path).toBe("/c.sb");
      ws.step(-1);
      ws.step(-1);
      ws.step(-1);
      flush();
      expect(ws.flow.result()?.path).toBe("/d.sb");
      dispose();
    });
  });
});
