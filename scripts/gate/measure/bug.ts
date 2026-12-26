// Where an injected bug goes, and whether the change it breaks is still green.
import { join } from "node:path";
import { linesOf } from "../diff";
import { contained } from "../sandbox";
import type { ChangedFile } from "../types";

export interface Bug {
  file: string;
  find: string;
  replace: string;
  why: string;
}

/** Lines the bug ends up on, or why it cannot be used. */
export function place(bug: Bug, source: string, changed: ChangedFile[]): { source: string; lines: number[] } | string {
  const file = changed.find((f) => f.path === bug.file);
  if (!file) return `${bug.file} is not a file of the change`;
  const parts = source.split(bug.find);
  if (!bug.find || parts.length !== 2) return `find appears ${parts.length - 1} times, it must appear once`;
  if (bug.find === bug.replace) return "replace is the same as find";
  const first = parts[0]!.split("\n").length;
  const span = Math.max(bug.replace.split("\n").length, 1);
  const lines = Array.from({ length: span }, (_, i) => first + i);
  const added = new Set(linesOf(file.ranges));
  if (!lines.some((line) => added.has(line))) return "find is not in the lines the change added";
  return { source: parts.join(bug.replace), lines: lines.filter((line) => added.has(line)) };
}

/** Names of the failing tests of the repository, contained. */
export async function failing(dir: string): Promise<string[]> {
  const { output, code } = await contained(["bun", "test", "packages"], dir);
  const names = [...output.matchAll(/^\(fail\) (.*?)(?: \[[\d.]+m?s\])?$/gm)].map((m) => m[1]!);
  return names.length || code === 0 ? [...new Set(names)] : ["the suite did not run"];
}

export async function typechecks(dir: string, file: string): Promise<boolean> {
  const project = join(...file.split("/").slice(0, 2), "tsconfig.json");
  const { code } = await contained(["bun", "node_modules/typescript/bin/tsc", "--noEmit", "-p", project], dir);
  return code === 0;
}
