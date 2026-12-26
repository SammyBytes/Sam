import type { ChangedFile } from "./types";

/** Parses `git diff -U0 --no-renames` output. */
export function parseDiff(diff: string): ChangedFile[] {
  const files: ChangedFile[] = [];
  let file: ChangedFile | undefined;
  let inHunk = false;
  for (const line of diff.split("\n")) {
    const start = line.match(/^diff --git a\/(.+) b\/\1$/);
    if (start) {
      file = { path: start[1]!, status: "modified", ranges: [], added: [] };
      files.push(file);
      inHunk = false;
      continue;
    }
    if (!file) continue;
    const hunk = line.match(/^@@ \S+ \+(\d+)(?:,(\d+))? @@/);
    if (hunk) {
      inHunk = true;
      const from = Number(hunk[1]);
      const count = Number(hunk[2] ?? 1);
      if (count > 0) file.ranges.push([from, from + count - 1]);
    } else if (inHunk) {
      if (line.startsWith("+")) file.added.push(line.slice(1));
    } else if (line.startsWith("new file")) file.status = "added";
    else if (line.startsWith("deleted file")) file.status = "deleted";
  }
  return files;
}

export function linesOf(ranges: [number, number][]): number[] {
  return ranges.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => from + i));
}

/** Groups sorted line numbers back into ranges. */
export function rangesOf(lines: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const line of [...new Set(lines)].sort((a, b) => a - b)) {
    const last = out.at(-1);
    if (last && line === last[1] + 1) last[1] = line;
    else out.push([line, line]);
  }
  return out;
}
