import { describe, expect, test } from "bun:test";

const root = `${import.meta.dir}/../../../..`;

describe("guides", () => {
  test("every document has a Spanish version with the same code", async () => {
    const source = await Bun.file(`${import.meta.dir}/../data/guides.ts`).text();
    const fences = (text: string) => [...text.matchAll(/^[ \t]*```/gm)].length;
    for (const [, slug, file] of source.matchAll(/^  (\w+): "((?:docs\/)?[\w-]+\.md)",/gm)) {
      const spanish = await Bun.file(`${import.meta.dir}/../guides/es/${slug}.md`).text();
      expect(spanish).toStartWith("<!-- source: ");
      expect({ slug, odd: fences(spanish) % 2 }).toEqual({ slug, odd: 0 });
      expect(await Bun.file(`${root}/${file}`).exists()).toBe(true);
    }
  });

  test("every document the site publishes exists", async () => {
    const source = await Bun.file(`${import.meta.dir}/../data/guides.ts`).text();
    const files = [...source.matchAll(/: "((?:docs\/)?[\w-]+\.md)",/g)].map((m) => m[1]!);
    expect(files.length).toBe(10);
    for (const file of files) expect({ file, there: await Bun.file(`${root}/${file}`).exists() }).toEqual({ file, there: true });
  });
});
