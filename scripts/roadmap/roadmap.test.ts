import { describe, expect, test } from "bun:test";
import { problems, read, rejected, release, root, type Plan, type Update } from "./lib";

const plan: Plan = {
  revisions: [{ id: "first", date: "2026-01-01" }],
  features: [
    { id: "api", state: "ready", at: ["0.15.0"] },
    { id: "mcp", state: "planned", at: ["0.15.0"] },
    { id: "dream", state: "idea", at: ["ideas"] },
  ],
};

const draft: Update = {
  history_en: "APIs", history_es: "APIs",
  title_en: "Sam 0.15", title_es: "Sam 0.15",
  summary_en: "Call APIs.", summary_es: "Llama APIs.",
  body_en: "## APIs\nUse `call Name<Schema>`.", body_es: "## APIs\nDeclara una API.",
  shipped: ["api"], added: [],
};

describe("roadmap standard", () => {
  test("words and data agree for everything already on the site", async () => {
    const site = await read();
    // as a pre-release, so that a version being prepared is left to the release gate
    expect(problems(site, "0.0.0-dev").filter((p) => !p.startsWith("history.json"))).toEqual([]);
  });

  test("a version the website does not know is reported", async () => {
    const found = problems(await read(), "99.0.0");
    expect(found).toContain("history.json has no v99.0.0");
    expect(found).toContain("no en release post for 99.0.0");
    expect(found.some((p) => p.includes("not shipped"))).toBe(true);
  });

  test("releasing keeps the past: the shipped stays, the late moves on", () => {
    const after = release(plan, "0.15.0", "2026-02-01", ["api"], ["extra"]);
    expect(after.revisions.map((r) => r.id)).toEqual(["first", "v0.15.0"]);
    const at = Object.fromEntries(after.features.map((f) => [f.id, f.at]));
    expect(at).toEqual({ api: ["0.15.0", "0.15.0"], mcp: ["0.15.0", "0.16.0"], dream: ["ideas", "ideas"], extra: [null, "0.15.0"] });
    expect(after.features[0]!.state).toBe("shipped");
    expect(release(after, "0.15.0", "2026-02-02", [], [])).toEqual(after);
  });

  test("when nothing moves, no revision is added", () => {
    const after = release(plan, "0.14.1", "2026-02-01", [], []);
    expect(after).toEqual(plan);
  });

  test("a draft cannot smuggle HTML, extra header lines or unknown features", () => {
    expect(rejected(draft, plan)).toEqual([]);
    const bad = rejected({ ...draft, title_en: "x\nversion: 9", body_en: "<script>x</script>", body_es: "[a](javascript:alert(1))", shipped: ["nope"], added: [{ id: "api", title_en: "{ a }", title_es: "a", text_en: "a", text_es: "a" }] }, plan);
    for (const part of ["title_en", "body_en", "body_es", "nope", '"api"', "added api title_en"]) expect(bad.join("\n")).toContain(part);
  });
});
