import { describe, expect, test } from "bun:test";
import { emptyFlow } from "../core/presets";
import { toSb } from "../core/sb";
import { field } from "../core/schema";
import { setLanguage } from "../menu/i18n";
import { addApi, input, one, problemsOf, type Api } from "./api-fixtures.test";

setLanguage("en");

test("references become numbered params in the path, keeping host, port and query", () => {
  const made = one({ url: `https://example.com:8443/users/${input()}/x?q=${input()}&lang=es` });
  const sb = toSb(made.flow);
  expect(problemsOf(made.flow, made.id)).toEqual([]);
  expect(sb).toContain("https://example.com:8443");
  expect(sb).toContain("/users/{p0}/x?q={p1}&lang=es");
  expect(sb).toMatch(/\bcall \w+\([^,()]+, [^,()]+\)/);
});

const problem = (api: Partial<Api>) => {
  const made = one(api);
  return problemsOf(made.flow, made.id);
};

describe("problems of an api card", () => {
  test.each(["https://example.com/a", "http://localhost:3000/a", "http://127.0.0.1/a", "https://example.com?x=1"])("accepts %s", (url) => {
    expect(problem({ url })).toEqual([]);
  });

  test.each([
    "", "example.com/a", "http://example.com/a", "http://localhost.evil.com/a", "ftp://example.com",
    "https://user@example.com/a", "https://exa mple.com/a", "https://example.com/a#part",
    "https://example.com/{", "https://example.com/}", "https://example.com/{}",
  ])("reports the URL %p", (url) => {
    expect(problem({ url }).length).toBeGreaterThan(0);
  });

  test("reports a reference in the host", () => {
    expect(problem({ url: `https://${input()}.example.com/a` }).length).toBeGreaterThan(0);
  });

  test("reports a body with GET", () => {
    expect(problem({ method: "GET", body: { text: "x" } }).length).toBeGreaterThan(0);
  });

  test.each(["X Token", "X:Token", 'X"', "X\r\nEvil"])("reports the header name %p", (header) => {
    expect(problem({ key: "STUDIO_API_CRM", header }).length).toBeGreaterThan(0);
  });

  test("reports a header name without a key", () => {
    expect(problem({ header: "X-Token" }).length).toBeGreaterThan(0);
  });

  test("reports path data that is neither text nor a number", () => {
    const first = addApi(emptyFlow(), "Uno", {}, [field("tags", "string", { list: true }), field("on", "boolean"), field("n", "number")]);
    const later = (ref: string) => {
      const made = addApi(first.flow, "Dos", { url: `https://example.com/{${ref}}` }, [], first.id);
      return problemsOf(made.flow, made.id);
    };
    expect(later("Uno.tags").length).toBeGreaterThan(0);
    expect(later("Uno.on").length).toBeGreaterThan(0);
    expect(later("Uno.missing").length).toBeGreaterThan(0);
    expect(later("Uno.n")).toEqual([]);
  });
});
