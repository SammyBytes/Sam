import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { adapterContract } from "../contract";
import { codeLines, exportedNames, manifestAlerts, testMarkers } from "./code";
import { typescript } from "./index";
import { parseJunit } from "./junit";
import { declarationsAt, statements } from "./statements";

const header = 'import { expect, test } from "bun:test";\n';

adapterContract(typescript, {
  source: { path: "src/add.ts", code: "export const add = (a: number, b: number) => a + b;\n" },
  noisy: {
    code: `import { x } from "./x";
/**
 * Docs.
 */
export interface Options {
  labels?: string[];
}
type Kind =
  | "a"
  | "b";

// note
export const run = (n: number) => {
  return n > 1; /* why */
};
`,
    codeLines: [13, 14],
  },
  tests: {
    path: "src/add.test.ts",
    code: `${header}import { add } from "./add";\ntest("P1: adds", () => expect(add(1, 1)).toBe(2));\ntest("P2: wrong", () => expect(add(1, 1)).toBe(3));\n`,
  },
  broken: { path: "src/broken.test.ts", code: `${header}import { gone } from "./gone";\ntest("P3", () => expect(gone).toBe(1));\n` },
  unrelated: { path: "src/other.test.ts", code: `${header}test("other", () => expect(1).toBe(1));\n` },
});

describe("typescript adapter", () => {
  test("reads names with XML entities and skipped tests", () => {
    const xml = `<testcase name="P1: a &quot;b&quot; &amp; c" classname="d" file="a.test.ts" line="1" />
      <testcase name="P2" classname="" file="a.test.ts"><skipped /></testcase>
      <testcase name="P3" classname="d" file="a.test.ts"><failure type="TypeError" message="x">x</failure></testcase>`;
    const { results } = parseJunit(xml, ["a.test.ts"]);
    expect(results.map((r) => [r.fullName, r.outcome])).toEqual([['d P1: a "b" & c', "pass"], ["P2", "skipped"], ["d P3", "error"]]);
  });

  test("follows imports of the repository's own packages", async () => {
    const dir = await mkdtemp(join(tmpdir(), "sam-gate-ws-"));
    try {
      await Bun.write(join(dir, "packages/lib/package.json"), '{"name":"@x/lib","exports":"./src/index.ts"}');
      await Bun.write(join(dir, "packages/lib/src/index.ts"), 'export * from "./deep";');
      await Bun.write(join(dir, "packages/lib/src/deep.ts"), "export const a = 1;");
      await Bun.write(join(dir, "packages/lib/src/a.test.ts"), 'import { a } from "@x/lib";');
      expect(await typescript.relatedTests(dir, ["packages/lib/src/deep.ts"])).toEqual(["packages/lib/src/a.test.ts"]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("groups a statement over lines, and keeps a block body apart", () => {
    const source = [
      "export async function run(a: number) {",
      "  const x = await call({",
      "    labels: a,",
      "  });",
      "  if (a > 1 &&",
      "    x) {",
      "    return fail(\"(\");",
      "  }",
      "  return x",
      "    .value;",
      "}",
    ].join("\n");
    const starts = statements(source);
    expect([1, 2, 3, 4, 5, 6, 7, 9, 10].map((n) => starts.get(n))).toEqual([1, 2, 2, 2, 5, 5, 7, 9, 9]);
    expect(declarationsAt(source, [3, 9])).toEqual(["run"]);
    expect(declarationsAt("function hidden() {\n  return 1;\n}", [2])).toEqual([]);
  });

  test("counts tests, assertions and skips", () => {
    expect(testMarkers('test("a", () => expect(1).toBe(1));\n  test.skip("b", () => {});')).toEqual({ tests: 2, assertions: 1, skips: 1 });
  });

  test("lists exported names and new dependencies", () => {
    expect(exportedNames("export async function a() {}\nexport const b = 1;\nconst c = 2;")).toEqual(["a", "b"]);
    expect(manifestAlerts("package.json", '{"dependencies":{"zod":"1"}}', '{"dependencies":{"zod":"2","left-pad":"1"},"scripts":{"x":"y"}}'))
      .toEqual(["New dependency in package.json: left-pad", "Scripts changed in package.json"]);
    expect(manifestAlerts("src/a.ts", "", "")).toEqual([]);
  });

  test("a block comment does not swallow the code after it", () => {
    expect([...codeLines("/*\n x\n*/ const a = 1;\nconst b = 2;")]).toEqual([3, 4]);
  });
});
