import { expect, test } from "bun:test";
import type { ChangedFile } from "../types";
import { place } from "./bug";

const changed: ChangedFile[] = [{ path: "a.ts", status: "modified", ranges: [[2, 3]], added: [] }];
const source = "const a = 1;\nconst b = a > 2;\nconst c = 3;\n";
const bug = (find: string, replace: string, file = "a.ts") => ({ file, find, replace, why: "" });

test("a bug goes on a line the change added", () => {
  expect(place(bug("a > 2", "a >= 2"), source, changed)).toEqual({ source: source.replace("a > 2", "a >= 2"), lines: [2] });
});

test("anything else is refused with the reason", () => {
  expect(place(bug("const", "let"), source, changed)).toContain("3 times");
  expect(place(bug("const a = 1", "const a = 2"), source, changed)).toContain("not in the lines");
  expect(place(bug("a > 2", "a > 2"), source, changed)).toContain("same");
  expect(place(bug("a > 2", "a < 2", "b.ts"), source, changed)).toContain("not a file");
});
