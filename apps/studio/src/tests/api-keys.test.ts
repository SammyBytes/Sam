import { beforeAll, describe, expect, test } from "bun:test";
import { emptyFlow } from "../core/presets";
import { keysNeeded, toSb, type Needed } from "../core/sb";
import { setLanguage } from "../menu/i18n";
import { addApi, one, problemsOf } from "./api-fixtures.test";

setLanguage("en");

describe("a key outside STUDIO_API_", () => {
  test.each(["OPENAI_API_KEY", "PATH", "STUDIO_TOKEN", "STUDIO_API_", "STUDIO_API_crm", 'STUDIO_API_A") + env("PATH'])("%p is reported and never used", (key) => {
    const made = one({ key });
    expect(problemsOf(made.flow, made.id).length).toBeGreaterThan(0);
    expect(toSb(made.flow)).not.toContain(key);
    expect(keysNeeded(made.flow)).toEqual([]);
  });
});

describe("the keys of api cards", () => {
  const flow = () => {
    const first = addApi(emptyFlow(), "Uno", { key: "STUDIO_API_CRM" });
    return addApi(first.flow, "Dos", { key: "STUDIO_API_MAIL" }, [], first.id).flow;
  };
  let lacking: (needed: Needed[]) => Promise<Needed[]>;
  let save: (name: string) => Promise<unknown>;

  // the menu reads the window as it loads; the stand-ins go away afterwards
  beforeAll(async () => {
    const scope = globalThis as unknown as Record<string, any>;
    const had = { window: "window" in scope, storage: "localStorage" in scope };
    if (!had.storage) scope.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    if (!had.window) scope.window = {};
    await import("../menu/runner");
    const { backend } = await import("../menu/backend");
    lacking = scope.window.studioRun.lacking;
    save = (name) => backend.saveKey(name, "x");
    if (!had.window) delete scope.window;
    if (!had.storage) delete scope.localStorage;
  });

  test("are each wanted under their own name", () => {
    expect(keysNeeded(flow()).map((n) => [n.variable, n.base])).toEqual([["STUDIO_API_CRM", "STUDIO_API_CRM"], ["STUDIO_API_MAIL", "STUDIO_API_MAIL"]]);
  });

  test("are reported before the run while unsaved", async () => {
    await save("STUDIO_API_CRM");
    expect((await lacking(keysNeeded(flow()))).map((n) => n.variable)).toEqual(["STUDIO_API_MAIL"]);
  });
});
