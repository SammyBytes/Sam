import { describe, expect, test } from "bun:test";
import { createRoot, flush } from "solid-js";
import { isServer } from "@solidjs/web";
import type { Plan, Step } from "../domain/plan";
import { stubHost } from "../host/testing";
import { createFlowSession } from "./flow";

const agent = (id: string, name: string): Step => ({ kind: "agent", id, agent: name, variant: "safe" }) as Step;
const OLD: Plan = { flow: "F", agents: 2, checks: 0, steps: [agent("F:1:1", "A"), agent("F:2:1", "B")] };
const NEW: Plan = { flow: "F", agents: 3, checks: 0, steps: [agent("F:1:1", "A"), agent("F:2:1", "N"), agent("F:3:1", "B")] };
const cell = (col: number, row: number) => ({ x: row * 100, y: col * 100 });

describe.skipIf(isServer)("cards keep their place when a step is added through the editor", () => {
  test("the flow shows the new step and the others stay where they were", async () => {
    await createRoot(async (dispose) => {
      const writes: (string | null)[] = [];
      const session = createFlowSession(
        stubHost({
          loadFlow: async (path) => ({ path, diagnostics: [], outcome: { ok: true, plan: OLD } }),
          readFlow: async () => "old",
          inspectText: async (path, text) => ({ path, diagnostics: [], outcome: { ok: true, plan: text === "new" ? NEW : OLD }, ast: { body: [] } }),
          writeLayout: async (_path, text) => void writes.push(text),
        }),
        { cell },
      );
      await session.openPath("/f.sb");
      flush();
      expect(session.graph()?.nodes.map((n) => n.id)).toEqual(["start", "F:1:1", "F:2:1"]);
      await session.editing.edit(() => [{ from: 0, to: 3, text: "new" }]);
      flush();
      // The screen shows the new flow...
      expect(session.graph()?.nodes.map((n) => n.id)).toEqual(["start", "F:1:1", "F:2:1", "F:3:1"]);
      // ...A kept its cell, B kept the cell it had (not pushed along), and the new step is on free ground.
      const spots = session.arrange.spotsById(NEW, "down");
      expect(spots["F:1:1"]).toEqual({ x: 0, y: 100 });
      expect(spots["F:3:1"]).toEqual({ x: 0, y: 200 });
      expect(spots["F:2:1"]).toEqual({ x: 100, y: 200 });
      expect(writes.length).toBeGreaterThan(0);
      dispose();
    });
  });

  test("saving right after a change does not bring back the old positions", async () => {
    await createRoot(async (dispose) => {
      const session = createFlowSession(
        stubHost({
          loadFlow: async (path) => ({ path, diagnostics: [], outcome: { ok: true, plan: OLD } }),
          readFlow: async () => "old",
          inspectText: async (path, text) => ({ path, diagnostics: [], outcome: { ok: true, plan: text === "new" ? NEW : OLD }, ast: { body: [] } }),
        }),
        { cell },
      );
      await session.openPath("/f.sb");
      flush();
      const draft = session.arrange.addDraft("F", { kind: "check", check: "C" }, { x: 5, y: 5 });
      flush();
      // What connecting does: the file changes (positions are carried), then the draft is removed, with no flush between.
      await session.editing.edit(() => [{ from: 0, to: 3, text: "new" }]);
      session.arrange.removeDraft("F", draft);
      flush();
      expect(session.arrange.spotsById(NEW, "down")["F:3:1"]).toEqual({ x: 0, y: 200 });
      expect(session.arrange.drafts("F")).toEqual([]);
      // Two drafts added one right after the other are both kept.
      session.arrange.addDraft("F", { kind: "branch" }, { x: 1, y: 1 });
      session.arrange.addDraft("F", { kind: "loop" }, { x: 2, y: 2 });
      flush();
      expect(session.arrange.drafts("F")).toHaveLength(2);
      dispose();
    });
  });
});
