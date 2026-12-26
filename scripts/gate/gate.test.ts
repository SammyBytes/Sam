// The whole path on a real repository, with a writer and a saboteur that are fakes.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { typescript } from "./adapters/typescript";
import type { Adapter, MutationRequest } from "./adapters/adapter";
import { check, writePromises } from "./gate";
import type { Models } from "./models";
import { git } from "./repo";
import { uncontained } from "./sandbox";
import type { Receipt } from "./types";

const HEAD_SOURCE = "export const clamp = (n: number) =>\n  Math.min(n, 10);\nexport const name = () =>\n  \"clamp\";\n";

let root: string;
let receipt: Receipt;
const asked: MutationRequest[] = [];
const inputs: string[] = [];

const models: Models = {
  promises: async () => ({ value: ["caps at ten", "has a name"], costUsd: 0.1 }),
  test: async (input) => {
    inputs.push(input);
    return {
      value: `import { expect, test } from "bun:test";
import { clamp } from "./clamp";
test("control: keeps small numbers", () => expect(clamp(1)).toBe(1));
test("P1: caps at ten", () => expect(clamp(50)).toBe(10));
test("P2: has a name", () => expect(1).toBe(2));
`,
      costUsd: 0.2,
    };
  },
};

/** Says line 2 is caught by the blind test and line 4 by nobody. */
const adapter: Adapter = {
  ...typescript,
  prepare: async () => {},
  mutate: async (_dir, request) => {
    asked.push(request);
    return request.ranges.flatMap((range) =>
      [2, 4].filter((line) => line >= range.from && line <= range.to).map((line) => ({
        file: range.file, line, column: 1, mutator: "X", replacement: "y", status: line === 2 ? "killed" as const : "survived" as const,
      })));
  },
};

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "sam-gate-test-"));
  const repo = join(root, "repo");
  const write = (path: string, text: string) => Bun.write(join(repo, path), text);
  const commit = (message: string) => {
    git(repo, ["add", "-A"]);
    git(repo, ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-qm", message]);
  };
  await write("src/clamp.ts", "export const clamp = (n: number) =>\n  n;\n");
  await write("src/clamp.test.ts", 'import { expect, test } from "bun:test";\nimport { clamp } from "./clamp";\ntest("small", () => expect(clamp(1)).toBe(1));\ntest("zero", () => expect(clamp(0)).toBe(0));\n');
  git(root, ["init", "-q", "-b", "main", "repo"]);
  commit("base");
  git(repo, ["checkout", "-qb", "change"]);
  await write("src/clamp.ts", HEAD_SOURCE);
  await write("src/clamp.test.ts", 'import { expect, test } from "bun:test";\nimport { clamp } from "./clamp";\ntest("small", () => expect(clamp(1)).toBe(1));\n');
  await write("notes.md", "a\nb\n");
  commit("feat: clamp");

  const out = join(root, "out");
  await writePromises("cap numbers", out, models);
  receipt = await check({ repo, out, adapter, models, base: "main", head: "change", box: uncontained });
  // a second run reuses the blind test
  await check({ repo, out, adapter, models, base: "main", head: "change", box: uncontained });
}, 120_000);

afterAll(() => rm(root, { recursive: true, force: true }));

describe("gate", () => {
  test("judges each promise from what ran on both sides", () => {
    expect(receipt.promises.map((p) => p.state)).toEqual(["held", "broken"]);
  });

  test("says which lines to read", () => {
    expect(receipt.lines.map((l) => [l.line, l.state])).toEqual([[2, "new-tests"], [3, "survived"], [4, "survived"]]);
    expect(receipt.notChecked).toEqual([{ file: "notes.md", lines: 2 }]);
  });

  test("warns that the change weakened a test file", () => {
    expect(receipt.alerts).toContain("Fewer tests in src/clamp.test.ts: 2 → 1");
  });

  test("keeps failing tests out of the sabotage, and asks the repository only about survivors", () => {
    expect(asked[0]!.skip).toEqual(["P2: has a name"]);
    expect(asked[1]).toMatchObject({ ranges: [{ file: "src/clamp.ts", from: 4, to: 4 }], tests: ["src/clamp.test.ts"], skip: [] });
  });

  test("the blind writer sees the old test and never the new code", () => {
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toContain('test("zero"');
    expect(inputs[0]).not.toContain("Math.min");
  });

  test("rewrites once, then drops a writer that cannot use the code", async () => {
    let calls = 0;
    const lost: Models = { ...models, test: async () => (calls++, { value: 'import { test } from "bun:test";\ntest("control: x", () => { throw new TypeError("no such api"); });\n', costUsd: 0 }) };
    const out = join(root, "lost");
    await writePromises("cap numbers", out, lost);
    const result = await check({ repo: join(root, "repo"), out, adapter, models: lost, base: "main", head: "change", box: uncontained });
    expect(calls).toBe(2);
    expect(result.promises.map((p) => p.state)).toEqual(["untested", "untested"]);
    expect(result.alerts.join()).toContain("was discarded");
  }, 60_000);

  test("says what the clock did not let it reach", async () => {
    const out = join(root, "late");
    await writePromises("cap numbers", out, models);
    const result = await check({ repo: join(root, "repo"), out, adapter, models, base: "main", head: "change", box: uncontained, minutes: -1 });
    expect(result.alerts).toContain("Out of time, sabotage did not reach: src/clamp.ts");
    expect(new Set(result.lines.map((l) => l.state))).toEqual(new Set(["unchecked"]));
  }, 60_000);

  test("adds up what the models cost", () => {
    expect(receipt.costUsd).toBeCloseTo(0.3);
  });
});
