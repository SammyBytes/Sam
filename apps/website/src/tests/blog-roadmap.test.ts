import { describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { branches, change, features, revisions } from "../data/roadmap";

const src = `${import.meta.dir}/..`;
const names = (lang: string) => [...new Glob("*.md").scanSync(`${src}/posts/${lang}`)].sort();

describe("blog", () => {
  test("every post is written in both languages, for the same version and day", async () => {
    expect(names("es")).toEqual(names("en"));
    for (const name of names("en")) {
      const head = async (lang: string) => (await Bun.file(`${src}/posts/${lang}/${name}`).text()).match(/^(date|version): .+$/gm);
      expect(await head("es")).toEqual(await head("en"));
    }
  });
});

describe("roadmap", () => {
  test("every feature has a place in every revision, on a branch of the tree", () => {
    for (const f of features) {
      expect(f.at.length).toBe(revisions.length);
      for (const at of f.at) if (at) expect(branches).toContain(at);
      expect(f.at.at(-1)).toBeTruthy();
    }
  });

  test("every feature and branch has its words", async () => {
    const words = await Bun.file(`${src}/i18n/en.ftl`).text();
    for (const f of features) for (const part of ["title", "text"]) expect(words).toContain(`road-${f.id}-${part} = `);
    for (const branch of branches) expect(words).toContain(`road-stage-${branch.replaceAll(".", "-")} = `);
  });

  test("moves and additions are told apart", () => {
    const at = (first: (typeof features)[number]["at"][number]) => ({ id: "x", state: "planned" as const, at: [first, "0.15.0" as const] });
    expect(change(at(null), 1)).toEqual({ kind: "new" });
    expect(change(at("0.16.0"), 1)).toEqual({ kind: "moved", from: "0.16.0" });
    expect(change(at("0.15.0"), 1)).toBeNull();
    expect(change(at("0.16.0"), 0)).toBeNull();
  });
});
