import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, readlinkSync, rmSync } from "node:fs";
import path from "node:path";

/** Content hash of each git-ignored file of interest, by repository-relative path. */
export type IgnoredSnapshot = ReadonlyMap<string, string>;

/** Installed dependencies: ignored by git, and too slow or impossible to install again for every run. */
export const INSTALLED = new Set(["node_modules", ".venv", "venv", "vendor"]);

// packages installed by `verify` ship their own `.env` or keys; no agent wrote those
const DEPENDENCY_PATHSPECS = [...INSTALLED].map((folder) => `:(exclude,glob)**/${folder}/**`);

function listIgnored(workspace: string): string[] {
  const done = Bun.spawnSync({
    cmd: ["git", "-C", workspace, "ls-files", "--others", "--ignored", "--exclude-standard", "-z", "--", ...DEPENDENCY_PATHSPECS],
    stdout: "pipe",
    stderr: "pipe",
  });
  if (done.exitCode !== 0) throw new Error(done.stderr.toString().trim());
  const listed = done.stdout.toString().split("\0").filter(Boolean);
  // git names a nested repository only as a folder, hiding what is in it
  return listed.flatMap((entry) => (entry.endsWith("/") ? filesUnder(workspace, entry) : [entry]));
}

function filesUnder(workspace: string, folder: string): string[] {
  return readdirSync(path.join(workspace, folder), { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory()) return [folder + entry.name];
    return entry.name === ".git" || INSTALLED.has(entry.name) ? [] : filesUnder(workspace, `${folder}${entry.name}/`);
  });
}

function fingerprint(file: string): string {
  const stats = lstatSync(file);
  if (stats.isSymbolicLink()) return `link:${readlinkSync(file)}`;
  // reading a pipe would never return
  if (!stats.isFile()) return "not-a-file";
  return createHash("sha256").update(new Uint8Array(readFileSync(file))).digest("hex");
}

/** Throws when git or a file cannot be read. */
export function snapshotIgnored(workspace: string, wanted: (file: string) => boolean): IgnoredSnapshot {
  return new Map(listIgnored(workspace).filter(wanted).map((file) => [file, fingerprint(path.join(workspace, file))]));
}

/** Files that are new or different in `current`. */
export function changedSince(before: IgnoredSnapshot, current: IgnoredSnapshot): string[] {
  return [...current].filter(([file, hash]) => before.get(file) !== hash).map(([file]) => file);
}

export function removeFiles(workspace: string, files: string[]): void {
  for (const file of files) rmSync(path.join(workspace, file), { recursive: true, force: true });
}
