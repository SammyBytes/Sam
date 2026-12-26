// The baseline for Gate: a model that only reads picks a quarter of the changed lines.
// Uses the bugs and the changed lines of an earlier measurement.
//
//   bun scripts/gate/measure/review.ts --from <folder of a run> [<commit>...]
import { readFileSync, readdirSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { flow } from "../models";
import { change, git } from "../repo";
import type { LineVerdict } from "../types";
import { place, type Bug } from "./bug";

const SHARE = 0.25;
const MAX_USD = 1;
const ROOT = resolve(import.meta.dir, "../../..");

async function review(commit: string, from: string, bug: Bug) {
  const { lines } = JSON.parse(readFileSync(join(from, commit, "receipt.json"), "utf8")) as { lines: LineVerdict[] };
  const scratch = await mkdtemp(join(tmpdir(), "sam-gate-review-"));
  try {
    const repo = join(scratch, "repo");
    git(ROOT, ["clone", "-q", "--no-checkout", git(ROOT, ["rev-parse", "--show-toplevel"]).trim(), repo]);
    git(repo, ["checkout", "-qf", commit]);
    const file = join(repo, bug.file);
    const placed = place(bug, readFileSync(file, "utf8"), change(repo, `${commit}~1`, commit).files);
    if (typeof placed === "string") throw new Error(placed);
    await Bun.write(file, placed.source);
    const files = [...new Set(lines.map((l) => l.file))];
    const diff = git(repo, ["diff", "-U5", `${commit}~1`, "--", ...files]).slice(0, 60_000);
    const wanted = Math.ceil(lines.length * SHARE);
    const list = lines.map((l, id) => `${id} | ${l.file}:${l.line} | ${l.text.slice(0, 160)}`).join("\n");
    const task = git(repo, ["log", "-1", "--format=%B", commit]).slice(0, 4000);
    const { value, costUsd } = await flow<{ ids: number[] }>("scripts/gate/measure/review.sb", `TASK:\n${task}\nDIFF:\n${diff}\n\nCHANGED LINES:\n${list}\n\nReturn ${wanted} ids.`);
    const picked = [...new Set(value.ids)].filter((id) => lines[id]).slice(0, wanted);
    const rank = picked.findIndex((id) => lines[id]!.file === bug.file && placed.lines.includes(lines[id]!.line));
    return { commit, lines: lines.length, read: picked.length, rank: rank < 0 ? null : rank + 1, costUsd };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

const [flag, folder, ...only] = process.argv.slice(2);
if (flag !== "--from" || !folder) {
  console.error("Usage: bun scripts/gate/measure/review.ts --from <folder of a run> [<commit>...]");
  process.exit(2);
}
const from = resolve(folder);
let spent = 0;
for (const name of readdirSync(from).filter((f) => f.endsWith(".json")).sort()) {
  const commit = name.replace(/\.json$/, "");
  const { bug } = JSON.parse(readFileSync(join(from, name), "utf8")) as { bug?: Bug };
  if (!bug || (only.length && !only.includes(commit))) continue;
  if (spent > MAX_USD - 0.15) {
    console.error(`Stopping at ${spent.toFixed(2)} USD.`);
    break;
  }
  const result = await review(commit, from, bug);
  spent += result.costUsd;
  console.log(JSON.stringify({ ...result, spent: Number(spent.toFixed(2)) }));
}
