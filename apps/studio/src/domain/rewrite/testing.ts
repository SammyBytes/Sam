// Test helper: the real sam, run on a text, so the rewriter is checked against what sam itself reads.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CLI = join(import.meta.dir, "../../../../../packages/cli/src/cli.ts");

function sam(args: string[], text: string): { code: number; out: string } {
  const dir = mkdtempSync(join(tmpdir(), "sam-rewrite-"));
  try {
    const file = join(dir, "flow.sb");
    writeFileSync(file, text);
    const run = Bun.spawnSync(["bun", CLI, ...args, file]);
    return { code: run.exitCode ?? 1, out: run.stdout.toString() + run.stderr.toString() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** sam's AST of `text`. Throws when sam cannot read it. */
export function samAst(text: string): unknown {
  const { code, out } = sam(["ast"], text);
  if (code !== 0) throw new Error(`sam could not read the text:\n${out}`);
  return JSON.parse(out);
}

/** Whether sam accepts `text` (`sam check`). */
export const samAccepts = (text: string): boolean => sam(["check"], text).code === 0;
