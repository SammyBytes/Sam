import { describe, expect, test } from "bun:test";
import { createEffect, createRoot, flush } from "solid-js";
import { isServer } from "@solidjs/web";
import type { Plan } from "../domain/plan";
import type { LoadResult, SamHost } from "../host";
import { stubHost } from "../host/testing";
import { createFlowSession } from "./flow";

const plan = (flow: string, agent: string): Plan => ({
  flow, agents: 1, checks: 0,
  steps: [{ kind: "agent", id: `${flow}:1:1`, agent, variant: "safe" }],
});
const ok = (path: string, p: Plan): LoadResult => ({ path, diagnostics: [], outcome: { ok: true, plan: p } });

function host(results: LoadResult[], paths: (string | null)[]): SamHost {
  return stubHost({ openFlow: async () => paths.shift() ?? null, loadFlow: async () => results.shift()! });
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
    const failing = stubHost({ openFlow: async () => "/a.sb", loadFlow: async () => { throw new Error("sidecar missing"); } });
    const session = createFlowSession(failing);
    await session.open();
    flush();
    expect(session.failure()).toBe("sidecar missing");
    expect(session.graph()).toBeNull();
    dispose();
  });
});

test.skipIf(isServer)("openPath says whether the host could load the file", async () => {
  await createRoot(async (dispose) => {
    const h = stubHost({ loadFlow: async (path) => { if (path === "/gone.sb") throw new Error("/gone.sb no longer exists."); return ok(path, plan("F", "A")); } });
    const session = createFlowSession(h);
    expect(await session.openPath("/here.sb")).toBe(true);
    expect(await session.openPath("/gone.sb")).toBe(false);
    flush();
    expect(session.failure()).toBe("/gone.sb no longer exists.");
    dispose();
  });
});

describe("variables the flow reads", () => {
  const withProvider: LoadResult = {
    path: "/a.sb",
    diagnostics: [],
    outcome: { ok: true, plan: { flow: "F", agents: 1, checks: 0, steps: [{ kind: "agent", id: "F:1:1", agent: "A", variant: "safe", provider: "P" }] } },
  };
  const source = 'provider P { base_url: env("P_URL"), api_key: env("P_KEY") }\nagent A { provider: P, model: "m" }';

  test("the ones that are not set are listed, and only those are asked about", async () => {
    let asked: string[] = [];
    const session = createFlowSession(stubHost({ loadFlow: async () => withProvider, readFlow: async () => source, unsetEnv: async (names) => ((asked = names), ["P_KEY"]) }));
    await session.openPath("/a.sb");
    flush();
    expect(asked).toEqual(["P_URL", "P_KEY"]);
    expect(session.unset()).toEqual(["P_KEY"]);
    session.close();
    flush();
    expect(session.unset()).toEqual([]);
  });
  test("a host that cannot read the file or the environment just gives no warning", async () => {
    const session = createFlowSession(stubHost({ loadFlow: async () => withProvider, readFlow: async () => { throw new Error("gone"); } }));
    expect(await session.openPath("/a.sb")).toBe(true);
    expect(session.unset()).toEqual([]);
  });
});

test("a line of the file is traced to its card, and nothing when the file could not be read", async () => {
  const loaded: LoadResult = {
    path: "/a.sb",
    diagnostics: [],
    outcome: { ok: true, plan: { flow: "F", agents: 1, checks: 0, steps: [{ kind: "agent", id: "F:5:3", agent: "A", variant: "safe" }] } },
  };
  const source = "agent A {\n  runner: mock\n}\nflow F() {\n  use A(1)\n}";
  const session = createFlowSession(stubHost({ loadFlow: async () => loaded, readFlow: async () => source }));
  await session.openPath("/a.sb");
  flush();
  expect(session.cardAtLine(2)).toBe("F:5:3");
  expect(session.cardAtLine(5)).toBe("F:5:3");
  const blind = createFlowSession(stubHost({ loadFlow: async () => loaded }));
  await blind.openPath("/a.sb");
  flush();
  expect(blind.cardAtLine(2)).toBeNull();
});
