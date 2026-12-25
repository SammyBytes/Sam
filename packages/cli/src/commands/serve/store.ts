import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export type RunState = "queued" | "running" | "done" | "failed" | "interrupted";

export interface RunRecord {
  id: string;
  /** Webhook path or schedule name. */
  trigger: string;
  state: RunState;
  createdAt: number;
  /** Arguments of `flow main`. */
  args: string[];
  idempotencyKey?: string;
  exitCode?: number;
  /** The `sam run --json` envelope, once finished. */
  result?: unknown;
}

/**
 * Keeps each run in one file under `.sam/serve/`, readable only by its owner:
 * arguments and results can hold private data.
 */
export async function openStore(directory: string) {
  const root = join(directory, ".sam", "serve");
  await mkdir(root, { recursive: true, mode: 0o700 });
  // events can hold private data: keep them out of the project's history
  await writeFile(join(root, ".gitignore"), "*\n");
  const records = new Map<string, RunRecord>();
  for (const record of await readAll(root)) records.set(record.id, record);

  const save = async (record: RunRecord): Promise<void> => {
    records.set(record.id, record);
    const file = join(root, `${record.id}.json`);
    // a crash while writing must not leave half a record
    await writeFile(`${file}.tmp`, JSON.stringify(record), { mode: 0o600 });
    await rename(`${file}.tmp`, file);
  };

  return {
    save,
    get: (id: string) => records.get(id),
    all: () => [...records.values()].sort((left, right) => left.createdAt - right.createdAt),
    /** Drops finished runs older than `retentionMs`. */
    async prune(retentionMs: number, now = Date.now()): Promise<void> {
      for (const record of records.values()) {
        if (record.state === "queued" || record.state === "running" || now - record.createdAt < retentionMs) continue;
        records.delete(record.id);
        await rm(join(root, `${record.id}.json`), { force: true });
      }
    },
  };
}

export type Store = Awaited<ReturnType<typeof openStore>>;

async function readAll(root: string): Promise<RunRecord[]> {
  const names = (await readdir(root)).filter((name) => name.endsWith(".json"));
  const records = await Promise.all(
    names.map(async (name) => {
      try {
        return JSON.parse(await readFile(join(root, name), "utf8")) as RunRecord;
      } catch {
        console.error(`sam serve: skipping unreadable record ${name}`);
        return undefined;
      }
    }),
  );
  return records.filter((record) => record !== undefined);
}
