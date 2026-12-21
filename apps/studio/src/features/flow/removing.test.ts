import { describe, expect, test } from "bun:test";
import { createRoot, flush } from "solid-js";
import { isServer } from "@solidjs/web";
import { samAccepts, samAst } from "../../domain/rewrite/testing";
import type { Inspected } from "../../host";
import { stubHost } from "../../host/testing";
import { createFlowSession } from "../../state/flow";
import { createRemoving } from "./removing";

const TEXT = `agent A { runner: mock, workspace: "." }

flow F(x: string) {
  let a = use unsafe A(x)
  let b = use unsafe A(a)
}
`;
const PLAN = { flow: "F", agents: 1, checks: 0, steps: [] };

describe.skipIf(isServer)("removing what is selected on the canvas", () => {
  test("asks first for several steps, removes them from the file in one undo, and never touches Run", async () => {
    await createRoot(async (dispose) => {
      const session = createFlowSession(
        stubHost({
          loadFlow: async (path) => ({ path, diagnostics: [], outcome: { ok: true, plan: PLAN } }),
          readFlow: async () => TEXT,
          inspectText: async (path, text): Promise<Inspected> => {
            expect(samAccepts(text)).toBe(true);
            return { path, diagnostics: [], outcome: { ok: true, plan: PLAN }, ast: samAst(text) };
          },
        }),
      );
      await session.openPath("/f.sb");
      session.arrange.toggleEditing();
      flush();
      const dropped: string[] = [];
      const removing = createRemoving(session, () => "F", (id) => void dropped.push(id), () => {});
      await removing.remove(["start", "draft:1", "F:4:11", "F:5:11"]);
      flush();
      expect(dropped).toEqual(["draft:1"]);
      expect(removing.asking()?.steps).toBe(2);
      expect(session.source()).toBe(TEXT);
      removing.confirm();
      await session.editing.ensureAst();
      flush();
      expect(session.source()).not.toContain("use unsafe");
      await session.editing.undo();
      flush();
      expect(session.source()).toBe(TEXT);
      dispose();
    });
  });
});
