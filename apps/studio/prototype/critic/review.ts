// `bun apps/studio/prototype/critic/review.ts` (with the prototype served on :1430): takes the journey's screenshots
// and asks the Sam flow next to this file what is wrong with them. One paid Claude call, capped in critic.sb.

import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const HERE = import.meta.dir;
const ROOT = resolve(HERE, "../../../..");
const note = process.argv[2] ?? "First look.";
const workspace = mkdtempSync(join(tmpdir(), "sam-critic-"));
try {
  const shots = Bun.spawnSync(["bun", join(HERE, "drive.ts"), join(HERE, "journey.json"), join(workspace, "screen"), "1280", "800"], { env: { ...process.env, PROFILE_DIR: join(workspace, "profile") } });
  console.log(shots.stdout.toString().trim());
  for (const dir of readdirSync(workspace)) if (dir.startsWith("profile")) rmSync(join(workspace, dir), { recursive: true, force: true });
  mkdirSync(join(workspace, "source"));
  for (const file of ["app.tsx", "cards.tsx", "actions.ts", "inspector.tsx", "editor.tsx", "model.ts", "providers.ts", "schema.ts", "schema-editor.tsx", "schema-text.ts", "palette.tsx", "agent-parts.tsx", "logos.ts", "migrate.ts", "move.tsx", "connections.tsx", "env.ts", "sb.ts", "run.ts", "run-panel.tsx", "state.ts", "style.css"]) cpSync(join(HERE, "..", file), join(workspace, "source", file));
  if (process.argv.includes("--shots-only")) {
    cpSync(workspace, "/tmp/sam-critic-shots", { recursive: true });
  } else {
    const run = Bun.spawnSync(["bun", "run", "packages/cli/src/cli.ts", "run", join(HERE, "critic.sb"), "--no-stdin", "--", note], { cwd: ROOT, env: { ...process.env, CRITIC_WORKSPACE: workspace, SAM_CRITIC_MODEL: process.env.SAM_CRITIC_MODEL ?? "sonnet" } });
    console.log(run.stdout.toString().trim());
    if (run.exitCode !== 0) console.error(run.stderr.toString().trim().slice(-2000));
  }
} finally {
  rmSync(workspace, { recursive: true, force: true });
}
