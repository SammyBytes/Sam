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
