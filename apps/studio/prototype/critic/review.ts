// `bun apps/studio/prototype/critic/review.ts` (with the prototype served on :1430): takes the journey's screenshots
// and asks the Sam flow next to this file what is wrong with them. One paid Claude call, capped in critic.sb.

import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const HERE = import.meta.dir;
const ROOT = resolve(HERE, "../../../..");
const note = process.argv[2] ?? "First look.";
// --menu reviews the menu prototype with the panel of reviewers (five paid calls) instead of the editor with one
const menu = process.argv.includes("--menu");
const workspace = mkdtempSync(join(tmpdir(), "sam-critic-"));
try {
  const shots = Bun.spawnSync(["bun", join(HERE, "drive.ts"), join(HERE, menu ? "../journeys/menu.json" : "../journeys/tour.json"), join(workspace, "screen"), "1280", "800"], { env: { ...process.env, ...(menu ? { URL: "http://localhost:1430/menu" } : {}), PROFILE_DIR: join(workspace, "profile") } });
  console.log(shots.stdout.toString().trim());
  for (const dir of readdirSync(workspace)) if (dir.startsWith("profile")) rmSync(join(workspace, dir), { recursive: true, force: true });
  mkdirSync(join(workspace, "source"));
  // code and styles only: nothing else of this folder (the keys in .env above all) may reach the model
  const code = new Bun.Glob(menu ? "menu/**/*.{ts,tsx,css}" : "**/*.{ts,tsx,css}").scanSync(join(HERE, ".."));
  if (menu) cpSync(join(HERE, "../menu/BRIEF.md"), join(workspace, "BRIEF.md"));
  for (const file of code) if (!file.startsWith("critic/")) cpSync(join(HERE, "..", file), join(workspace, "source", file), { recursive: true });
  if (process.argv.includes("--shots-only")) {
    cpSync(workspace, "/tmp/sam-critic-shots", { recursive: true });
  } else {
    const run = Bun.spawnSync(["bun", "run", "packages/cli/src/cli.ts", "run", join(HERE, menu ? "panel.sb" : "critic.sb"), "--no-stdin", "--", note], { cwd: ROOT, env: { ...process.env, CRITIC_WORKSPACE: workspace, SAM_CRITIC_MODEL: process.env.SAM_CRITIC_MODEL ?? "sonnet" } });
    console.log(run.stdout.toString().trim());
    if (run.exitCode !== 0) console.error(run.stderr.toString().trim().slice(-2000));
  }
} finally {
  rmSync(workspace, { recursive: true, force: true });
}
