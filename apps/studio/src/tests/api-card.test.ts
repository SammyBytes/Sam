import { describe, expect, test } from "bun:test";
import { insert } from "../core/compose";
import { dataFor } from "../core/data";
import { connect, rename } from "../core/graph";
import { migrate } from "../core/migrate";
import { emptyFlow, presets } from "../core/presets";
import { field, type Field } from "../core/schema";
import { setLanguage } from "../menu/i18n";
import { addApi, problemsOf } from "./api-fixtures.test";

setLanguage("en");

describe("the api card", () => {
  test("is offered with the other cards", () => {
    expect(presets().map((p) => p.key)).toContain("api");
  });

  test("is added connected, and can be joined to a later card", () => {
    const api = addApi(emptyFlow(), "Uno", {});
    const end = insert(api.flow, "end", { x: 400, y: 0 });
    const joined = connect(end.flow, api.id, "next", end.id);
    expect(joined.links).toContainEqual({ from: "start", out: "next", to: api.id });
    expect(joined.links).toContainEqual({ from: api.id, out: "next", to: end.id });
    expect(problemsOf(joined, api.id)).toEqual([]);
  });

  test("keeps its settings through a JSON save and reopen", () => {
    const settings = { method: "POST" as const, url: "https://example.com/u", key: "STUDIO_API_CRM", header: "X-Token", body: { text: "hi" } };
    const made = addApi(emptyFlow(), "Uno", settings, [field("city", "string")]);
    const reopened = migrate(JSON.parse(JSON.stringify(made.flow)));
    expect(reopened.steps[made.id]!.api).toEqual(settings);
    expect(reopened.steps[made.id]!.fields.map((f) => f.name)).toEqual(["city"]);
  });

  test("follows the new name of an earlier card in its URL and body", () => {
    const first = addApi(emptyFlow(), "Uno", {}, [field("id", "string")]);
    const second = addApi(first.flow, "Dos", { method: "POST", url: "https://example.com/u/{Uno.id}", body: { ref: "Uno.id" } }, [], first.id);
    const renamed = rename(second.flow, first.id, "Cliente");
    expect(renamed.steps[second.id]!.api!.url).toBe("https://example.com/u/{Cliente.id}");
    expect(renamed.steps[second.id]!.api!.body).toEqual({ ref: "Cliente.id" });
  });

  test("offers each answer field to later cards, and nothing without fields", () => {
    const offered = (fields: Field[]) => {
      const api = addApi(emptyFlow(), "Uno", {}, fields);
      const end = insert(api.flow, "end", { x: 400, y: 0 }, { id: api.id, out: "next" });
      return dataFor(end.flow, end.id).filter((d) => d.step.id === api.id).map((d) => d.ref);
    };
    expect(offered([field("city", "string"), field("count", "number")])).toEqual(["Uno.city", "Uno.count"]);
    expect(offered([])).toEqual([]);
  });
});
