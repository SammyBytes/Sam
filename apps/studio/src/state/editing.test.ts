import { describe, expect, test } from "bun:test";
import { createRoot, flush } from "solid-js";
import { isServer } from "@solidjs/web";
import { findBlock, setProperty } from "../domain/rewrite/properties";
import { samAccepts, samAst } from "../domain/rewrite/testing";
import type { Inspected } from "../host";
import { stubHost } from "../host/testing";
import { type Ast } from "./editing";
import { createFlowSession } from "./flow";

const TEXT = `provider P {
  protocol: "openai-compatible",
  base_url: env("X")
}
agent A {
  provider: P,
  model: "a",
  timeout: 30
}
flow F(x: string) {
  return x
}
`;
const PLAN = { flow: "F", agents: 1, checks: 0, steps: [] };

function setup(autosave = false) {
  const writes: string[] = [];
  const host = stubHost({
    loadFlow: async (path) => ({ path, diagnostics: [], outcome: { ok: true, plan: PLAN } }),
    readFlow: async () => TEXT,
    // The real sam decides what is valid, as in the app.
    inspectText: async (path, text): Promise<Inspected> =>
      samAccepts(text)
        ? { path, diagnostics: [], outcome: { ok: true, plan: PLAN }, ast: samAst(text) }
        : { path, diagnostics: [{ code: "x", severity: "error", message: "sam says no", line: 3, column: 1 }], outcome: { ok: false, message: "no", flows: [] }, ast: null },
    writeFlow: async (_path, text) => void writes.push(text),
  });
  return { host, writes, session: createFlowSession(host, { autosave: () => autosave }) };
}

const setModel = (value: string) => (text: string, ast: Ast) => setProperty(text, findBlock(ast, "agent", "A"), "model", value);

describe.skipIf(isServer)("editing the open flow", () => {
  test("a change goes into the text, marks it unsaved, and saving writes exactly that", async () => {
    await createRoot(async (dispose) => {
      const { session, writes } = setup();
      await session.openPath("/f.sb");
      expect(await session.editing.edit(setModel('"b"'))).toBeNull();
      flush();
      expect(session.source()).toBe(TEXT.replace('model: "a"', 'model: "b"'));
      expect(session.unsaved()).toBe(true);
      await session.editing.save();
      flush();
      expect(writes).toEqual([TEXT.replace('model: "a"', 'model: "b"')]);
      expect(session.unsaved()).toBe(false);
      dispose();
    });
  });

  test("a change sam refuses changes nothing and says why", async () => {
    await createRoot(async (dispose) => {
      const { session } = setup();
      await session.openPath("/f.sb");
      const why = await session.editing.edit(setModel("@@@"));
      flush();
      expect(why).toContain("sam says no");
      expect(session.source()).toBe(TEXT);
      expect(session.unsaved()).toBe(false);
      expect(session.editing.problem()).toContain("sam says no");
      dispose();
    });
  });

  test("undo and redo walk back and forth, and a new change forgets the redo", async () => {
    await createRoot(async (dispose) => {
      const { session } = setup();
      await session.openPath("/f.sb");
      await session.editing.edit(setModel('"b"'));
      await session.editing.edit(setModel('"c"'));
      await session.editing.undo();
      flush();
      expect(session.source()).toContain('model: "b"');
      expect(session.editing.canRedo()).toBe(true);
      await session.editing.undo();
      flush();
      expect(session.source()).toBe(TEXT);
      expect(session.unsaved()).toBe(false);
      await session.editing.redo();
      flush();
      expect(session.source()).toContain('model: "b"');
      await session.editing.edit(setModel('"z"'));
      flush();
      expect(session.editing.canRedo()).toBe(false);
      dispose();
    });
  });

  test("a change that puts the text back as it was is not unsaved", async () => {
    await createRoot(async (dispose) => {
      const { session } = setup();
      await session.openPath("/f.sb");
      await session.editing.edit(setModel('"b"'));
      await session.editing.edit(setModel('"a"'));
      flush();
      expect(session.unsaved()).toBe(false);
      dispose();
    });
  });

  test("with auto-save on, the change reaches the file by itself", async () => {
    await createRoot(async (dispose) => {
      const { session, writes } = setup(true);
      await session.openPath("/f.sb");
      await session.editing.edit(setModel('"b"'));
      await new Promise((resolve) => setTimeout(resolve, 1000));
      flush();
      expect(writes.length).toBe(1);
      expect(session.unsaved()).toBe(false);
      dispose();
    });
  });

  test("closing the flow forgets its history", async () => {
    await createRoot(async (dispose) => {
      const { session } = setup();
      await session.openPath("/f.sb");
      await session.editing.edit(setModel('"b"'));
      session.close();
      flush();
      expect(session.unsaved()).toBe(false);
      expect(session.editing.canUndo()).toBe(false);
      dispose();
    });
  });
});
