import { describe, expect, test } from "bun:test";

const root = `${import.meta.dir}/../../../..`;

describe("guides", () => {
  test("every document the site publishes exists", async () => {
    const source = await Bun.file(`${import.meta.dir}/../data/guides.ts`).text();
    const files = [...source.matchAll(/: "((?:docs\/)?[\w-]+\.md)",/g)].map((m) => m[1]!);
    expect(files.length).toBe(10);
    for (const file of files) expect({ file, there: await Bun.file(`${root}/${file}`).exists() }).toEqual({ file, there: true });
  });
});
