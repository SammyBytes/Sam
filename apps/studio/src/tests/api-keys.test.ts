import { describe, expect, test } from "bun:test";
import { emptyFlow } from "../core/presets";
import { keysNeeded, toSb } from "../core/sb";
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
  test("are each wanted under their own name", () => {
    expect(keysNeeded(flow()).map((n) => [n.variable, n.base])).toEqual([["STUDIO_API_CRM", "STUDIO_API_CRM"], ["STUDIO_API_MAIL", "STUDIO_API_MAIL"]]);
  });

});
