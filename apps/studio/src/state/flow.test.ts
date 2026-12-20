import { expect, test } from "bun:test";
import { createEffect, createRoot, flush } from "solid-js";
import { isServer } from "@solidjs/web";
import type { Plan } from "../domain/plan";
import type { LoadResult, SamHost } from "../host";
import { createFlowSession } from "./flow";

const plan = (flow: string, agent: string): Plan => ({
  flow, agents: 1, checks: 0,
  steps: [{ kind: "agent", id: `${flow}:1:1`, agent, variant: "safe" }],
});
const ok = (path: string, p: Plan): LoadResult => ({ path, diagnostics: [], outcome: { ok: true, plan: p } });

function host(results: LoadResult[], paths: (string | null)[]): SamHost {
  return {
    samVersion: async () => "test",
    openFlow: async () => paths.shift() ?? null,
    onFileDrag: () => () => {},
    runFlow: () => ({ finished: Promise.resolve(), cancel: async () => {} }),
    loadFlow: async () => results.shift()!,
  };
}

// Needs Solid's browser build: run it with `bun run --cwd apps/studio test` (plain `bun test` loads the
// server build, where signals do not react, and skips it).
test.skipIf(isServer)("opening a second file gives a new graph object, which is what remounts the canvas", async () => {
  await createRoot(async (dispose) => {
    const session = createFlowSession(host([ok("a.sb", plan("A", "X")), ok("b.sb", plan("B", "Y"))], ["/a.sb", "/b.sb"]));
    const seen: NonNullable<ReturnType<typeof session.graph>>[] = [];
    // The screen observes the graph the same way: through a reactive read.
    createEffect(() => session.graph(), (graph) => { if (graph) seen.push(graph); });
    await session.open();
    flush();
    await session.open();
    flush();
    expect(seen).toHaveLength(2);
    expect(seen[0]!.nodes.map((n) => n.title)).toContain("X");
    expect(seen[1]!.nodes.map((n) => n.title)).toContain("Y");
    expect(seen[1]).not.toBe(seen[0]);
    dispose();
  });
});

test("cancelling the dialog keeps what is on screen", async () => {
  await createRoot(async (dispose) => {
    const session = createFlowSession(host([ok("a.sb", plan("A", "X"))], ["/a.sb", null]));
    await session.open();
    flush();
    const shown = session.graph();
    await session.open();
    flush();
    expect(session.graph()).toBe(shown);
    dispose();
  });
});

test("a failing host is reported as a failure, not a source error", async () => {
  await createRoot(async (dispose) => {
    const failing: SamHost = { samVersion: async () => "t", openFlow: async () => "/a.sb", onFileDrag: () => () => {}, runFlow: () => ({ finished: Promise.resolve(), cancel: async () => {} }), loadFlow: async () => { throw new Error("sidecar missing"); } };
    const session = createFlowSession(failing);
    await session.open();
    flush();
    expect(session.failure()).toBe("sidecar missing");
    expect(session.graph()).toBeNull();
    dispose();
  });
});
