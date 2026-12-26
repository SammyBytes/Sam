import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { RunMetrics } from "./types";

export const METRICS_FILE = "runs.jsonl";

/** One append per run, so runs side by side do not mix their lines. */
export async function appendMetrics(directory: string, record: RunMetrics): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(join(directory, ".gitignore"), "*\n", { flag: "wx" }).catch((error: { code?: string }) => {
    if (error.code !== "EEXIST") throw error;
  });
  await appendFile(join(directory, METRICS_FILE), `${JSON.stringify(record)}\n`, { mode: 0o600 });
}

/** Lines that are not a record, such as one cut short, are counted and skipped. */
export function parseMetrics(text: string): { records: RunMetrics[]; skipped: number } {
  const records: RunMetrics[] = [];
  let skipped = 0;
  for (const line of text.split("\n")) {
    if (line === "") continue;
    try {
      const value = JSON.parse(line) as RunMetrics;
      if (value?.v === 1 && Array.isArray(value.steps)) records.push(value);
      else skipped++;
    } catch {
      skipped++;
    }
  }
  return { records, skipped };
}
