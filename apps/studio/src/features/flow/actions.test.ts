import { describe, expect, test } from "bun:test";
import { createRoot, flush } from "solid-js";
import { isServer } from "@solidjs/web";
import { samAccepts, samAst } from "../../domain/rewrite/testing";
import type { Inspected } from "../../host";
import { stubHost } from "../../host/testing";
import { createFlowSession } from "../../state/flow";
import { createCardActions } from "./actions";

const TEXT = `agent A { runner: mock, workspace: "." }

flow F(x: string) {
  let a = use unsafe A(x)
  let b = use unsafe A(a)
}
`;
const PLAN = { flow: "F", agents: 1, checks: 0, steps: [] };

describe.skipIf(isServer)("actions on a step's card", () => {
  test("duplicate writes a copy after it; copy then paste puts it after another card; Run is left alone", async () => {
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
      const said: (string | null)[] = [];
      const noop = () => {};
      const cards = createCardActions({ session, flow: () => "F", current: () => null, kindOf: () => "agent", open: noop, remove: noop, wrap: noop, tidy: noop, say: (m) => void said.push(m) });
      await cards.act("start", "duplicate");
      flush();
      expect(session.source()).toBe(TEXT);
      await cards.act("F:4:11", "duplicate");
      flush();
      expect(session.source()).toContain("let a2 = use unsafe A(x)\n  let b");
      await cards.act("F:4:11", "copy");
      expect(cards.canPaste()).toBe(true);
      await cards.act("F:6:11", "paste");
      flush();
      expect(session.source()).toContain("let b = use unsafe A(a)\n  let a3 = use unsafe A(x)");
      expect(said.filter(Boolean)).toEqual([]);
      dispose();
    });
  });
});
