import { afterAll, describe, expect, test } from "bun:test";
import { emptyFlow } from "../core/presets";
import { toSb } from "../core/sb";
import type { Flow } from "../core/types";
import { setLanguage } from "../menu/i18n";
import { addApi, calls, declarations, input, one, problemsOf, workshop, type Api } from "./api-fixtures.test";

setLanguage("en");

const shop = workshop();
afterAll(shop.remove);

async function written(flow: Flow, cards: number) {
  const sb = toSb(flow);
  expect(declarations(sb)).toBe(cards);
  expect(calls(sb)).toBe(cards);
  expect(await shop.check(sb)).toBeNull();
}

const twoCards = () => {
  const first = addApi(emptyFlow(), "Uno", {});
  return addApi(first.flow, "Dos", { url: "https://example.com/b" }, [], first.id).flow;
};

describe("the written .sb", () => {
  test("passes check for GET without a key", () => written(one({}).flow, 1));

  test("passes check for POST with a body and a key", () =>
    written(one({ method: "POST", url: `https://example.com/u/${input()}`, key: "STUDIO_API_CRM", body: { text: "hola" } }).flow, 1));

  test("passes check for two api cards", () => written(twoCards(), 2));
});

const HOSTILE = '"\n}\nlet pwned = 1\n`${env("PATH")}` \\ \r\u0000';

describe("hostile text", () => {
  test.each<[string, Partial<Api>]>([
    ["URL", { url: `https://example.com/a${HOSTILE}` }],
    ["query", { url: 'https://example.com/a?q="`$\\' }],
    ["header name", { key: "STUDIO_API_CRM", header: HOSTILE }],
    ["body", { method: "POST", body: { text: HOSTILE } }],
  ])("in the %s cannot become code", async (_, api) => {
    const sb = toSb(one(api).flow);
    expect(sb).not.toMatch(/^\s*let pwned/m);
    expect(sb).not.toContain("\r");
    expect(sb).not.toContain("\u0000");
    expect(await shop.check(sb)).toBeNull();
  });

  test("a card with a problem is left out and the file still passes check", async () => {
    const good = addApi(emptyFlow(), "Uno", {});
    const bad = addApi(good.flow, "Dos", { url: "http://example.com/unsafe" }, [], good.id);
    expect(problemsOf(bad.flow, bad.id).length).toBeGreaterThan(0);
    expect(toSb(bad.flow)).not.toContain("unsafe");
    await written(bad.flow, 1);
  });
});
