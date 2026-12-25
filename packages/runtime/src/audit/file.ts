import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createAuditLog, type AuditLog } from "./log";

/**
 * Opens the record of one run: its own file, so runs side by side never share a
 * chain, readable by its owner only.
 *
 * @throws When the folder cannot be written: nothing should run unrecorded.
 */
export async function openAuditFile(directory: string, content = false, run: string = crypto.randomUUID()): Promise<AuditLog & { path: string }> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  // never replace a file the project already has
  await writeFile(join(directory, ".gitignore"), "*\n", { flag: "wx" }).catch((error: { code?: string }) => {
    if (error.code !== "EEXIST") throw error;
  });
  const path = join(directory, `${new Date().toISOString().replace(/[:.]/g, "-")}-${run.slice(0, 8)}.jsonl`);
  const log = createAuditLog((line) => appendFile(path, line, { mode: 0o600 }), run, content);
  await log.record({ kind: "run" });
  return { ...log, path };
}
