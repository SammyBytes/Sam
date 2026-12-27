import { describe, expect, test } from "bun:test";
import { flush } from "solid-js";
import { presets } from "../core/presets";
import { setLanguage } from "../menu/i18n";
import { one, problemsOf, type Api } from "./api-fixtures.test";

function inBoth<T>(say: () => T): [T, T] {
  setLanguage("en");
  flush();
  const en = say();
  setLanguage("es");
  flush();
  return [en, say()];
}

const BROKEN: [string, Partial<Api>][] = [
  ["no URL", { url: "" }],
  ["plain http", { url: "http://example.com" }],
  ["body with GET", { body: { text: "x" } }],
  ["foreign key", { key: "PATH" }],
  ["bad header", { key: "STUDIO_API_A", header: "a b" }],
];

describe("the api card speaks both languages", () => {
  test.each(BROKEN)("for the problem: %s", (_, api) => {
    const made = one(api);
    const [en, es] = inBoth(() => problemsOf(made.flow, made.id));
    expect(en.length).toBeGreaterThan(0);
    expect(es.length).toBe(en.length);
    expect(es).not.toEqual(en);
  });

  test("in its hint", () => {
    const [en, es] = inBoth(() => presets().find((p) => p.key === "api")!.hint);
    expect(es).not.toBe(en);
  });
});
