import type { Database as SqliteDatabase } from "bun:sqlite";
import { chmodSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, readSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { ProtectionMeta } from "./codec";
import type { Backend, StoreDefinition } from "./types";

const load = createRequire(import.meta.url);

/** Loaded when first needed: the published package must still import in Node, which has no `bun:`. */
function openDatabase(file: string): SqliteDatabase {
  const { Database } = load("bun:sqlite") as typeof import("bun:sqlite");
  return new Database(file);
}

/** SQLite would write its database over a short file it does not understand. */
function refuseOtherFile(file: string): void {
  if (statSync(file).size === 0) return;
  const head = new Uint8Array(16);
  const handle = openSync(file, "r");
  try {
    readSync(handle, head, 0, head.length, 0);
  } finally {
    closeSync(handle);
  }
  if (new TextDecoder().decode(head) !== "SQLite format 3\0") throw new Error("the file is not a database");
}

/** "Sam1", so another program's database is not taken for a store. */
const APPLICATION = 0x53616d31;

/** Refuses a database Sam did not write, before anything in it, or its permissions, is changed. */
function refuseForeign(db: SqliteDatabase): void {
  const { application_id: application } = db.query("PRAGMA application_id").get() as { application_id: number };
  if (application === APPLICATION) return;
  const tables = db.query<{ name: string }, []>("SELECT name FROM sqlite_master WHERE type IN ('table', 'view', 'trigger')").all();
  // a database with nothing in it is a store not yet written
  if (application !== 0 || tables.length > 0) {
    throw new Error("the file is another program's database");
  }
}

const BUSY_TRIES = 20;

/**
 * SQLite answers "locked" at once, without waiting, to some steps of several processes starting together.
 * Nothing was written when it does, so the step is run again.
 */
function patiently<T>(work: () => T): T {
  for (let attempt = 1; ; attempt++) {
    try {
      return work();
    } catch (error) {
      const busy = String((error as { code?: unknown }).code).startsWith("SQLITE_BUSY") || /database is locked/.test(String(error));
      if (!busy || attempt >= BUSY_TRIES) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.min(10 * attempt, 100) * (0.5 + Math.random()));
    }
  }
}

/** Layout of the file. Raise it, and convert, when the tables change. */
const FORMAT = 1;

/** The file of a store, which must stay inside the workspace, links included. */
/** Writes a new file only: never over what is there, nor through a link. */
function createIfMissing(path: string, content: string): void {
  try {
    writeFileSync(path, content, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
}

/** SQLite opens its journals by name, so a link planted under one would be written through. */
function refuseLinks(file: string): void {
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    const found = lstatSync(file + suffix, { throwIfNoEntry: false });
    // a second name for the same file is a link too, though it does not look like one
    if (found && (found.isSymbolicLink() || found.nlink > 1)) throw new Error("its file is a link");
  }
}

/** Where the records of a `sqlite` store are. Creates nothing. */
export function storeLocation(definition: Pick<StoreDefinition, "name" | "path">, workspace: string, directory?: string): string {
  return directory === undefined ? resolve(workspace, definition.path ?? join(".sam", "store", `${definition.name}.db`)) : join(directory, `${definition.name}.db`);
}

function storeFile(definition: StoreDefinition, workspace: string, directory: string | undefined): string {
  // the operator's folder: theirs to choose, outside the project too
  if (directory !== undefined) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const file = storeLocation(definition, workspace, directory);
    refuseLinks(file);
    return file;
  }

  const base = realpathSync(resolve(workspace));
  const inside = (path: string): boolean => {
    const from = relative(base, path);
    return from !== ".." && !from.startsWith(`..${sep}`) && !isAbsolute(from);
  };
  const file = storeLocation(definition, base);
  if (!inside(file)) throw new Error("its path leaves the project");

  // checked before creating: a link on the way must not lead the new folders outside
  let existing = dirname(file);
  while (!existsSync(existing)) existing = dirname(existing);
  if (!inside(realpathSync(existing))) throw new Error("its folder leads outside the project");
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  // a program must not turn another file of the project into its database
  if (!file.endsWith(".db")) throw new Error("its path must end in '.db'");
  refuseLinks(file);

  // records can hold private data: keep them out of the project's history
  if (definition.path === undefined) createIfMissing(join(dirname(file), ".gitignore"), "*\n");
  return file;
}

export function sqliteBackend(definition: StoreDefinition, workspace: string, directory?: string): Backend {
  return patiently(() => openBackend(definition, workspace, directory));
}

function openBackend(definition: StoreDefinition, workspace: string, directory?: string): Backend {
  const file = storeFile(definition, workspace, directory);
  // created empty and private first: SQLite gives its journals the same permissions
  if (!existsSync(file)) writeFileSync(file, "", { mode: 0o600, flag: "a" });
  refuseOtherFile(file);
  const db = openDatabase(file);
  try {
    return prepare(db, file);
  } catch (error) {
    db.close();
    throw error;
  }
}

function prepare(db: SqliteDatabase, file: string): Backend {
  db.exec("PRAGMA busy_timeout = 5000");
  refuseForeign(db);
  chmodSync(file, 0o600);
  // the order matters: waiting first, and vacuum is set before the first table
  db.exec("PRAGMA auto_vacuum = INCREMENTAL");
  // marked before the first table, so a process opening it meanwhile takes it for a store
  db.exec(`PRAGMA application_id = ${APPLICATION}`);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA secure_delete = ON");
  // a file someone else made may carry triggers or views: they get no more than plain SQL
  db.exec("PRAGMA trusted_schema = OFF");

  const { user_version: format } = db.query("PRAGMA user_version").get() as { user_version: number };
  if (format > FORMAT) throw new Error("a newer Sam wrote it");
  db.exec(`CREATE TABLE IF NOT EXISTS records (seq INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL); PRAGMA user_version = ${FORMAT}`);
  db.exec("CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY CHECK (id = 1), value TEXT NOT NULL)");

  // one row for each value of a `unique` field, so appending does not read every record
  db.exec("CREATE TABLE IF NOT EXISTS keys (key TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (key, seq)); CREATE INDEX IF NOT EXISTS keys_seq ON keys (seq)");

  const index = db.query("INSERT OR IGNORE INTO keys (key, seq) VALUES (?, ?)");
  const found = db.query("SELECT 1 FROM keys WHERE key = ?");
  const oldest = db.query<{ seq: number }, [number]>("SELECT seq FROM records ORDER BY seq DESC LIMIT 1 OFFSET ?");
  const insert = db.query("INSERT INTO records (data) VALUES (?)");
  const trim = db.query("DELETE FROM records WHERE seq <= ?");
  const unindex = db.query("DELETE FROM keys WHERE seq <= ?");

  return {
    *newestFirst() {
      // one statement per read: a cached one left half read would go on from there
      const select = db.prepare<{ data: string }, []>("SELECT data FROM records ORDER BY seq DESC");
      try {
        for (const row of select.iterate()) yield row.data;
      } finally {
        select.finalize();
      }
    },
    append(data, keep, keys = []) {
      const { lastInsertRowid } = insert.run(data);
      for (const key of keys) index.run(key, lastInsertRowid);
      const over = keep === undefined ? undefined : oldest.get(keep);
      if (!over) return;
      trim.run(over.seq);
      unindex.run(over.seq);
      db.exec("PRAGMA incremental_vacuum");
    },
    has: (key) => found.get(key) !== null,
    reindex(keys) {
      db.exec("DELETE FROM keys");
      const select = db.prepare<{ seq: number; data: string }, []>("SELECT seq, data FROM records");
      try {
        for (const row of select.all()) for (const key of keys(row.data)) index.run(key, row.seq);
      } finally {
        select.finalize();
      }
    },
    remove(matches) {
      const select = db.prepare<{ seq: number; data: string }, []>("SELECT seq, data FROM records");
      const drop = db.query("DELETE FROM records WHERE seq = ?");
      let removed = 0;
      try {
        for (const row of select.all()) {
          if (!matches(row.data)) continue;
          removed += drop.run(row.seq).changes;
          db.query("DELETE FROM keys WHERE seq = ?").run(row.seq);
        }
      } finally {
        select.finalize();
      }
      return removed;
    },
    protection: {
      read() {
        const row = db.query<{ value: string }, []>("SELECT value FROM meta WHERE id = 1").get();
        return row ? (JSON.parse(row.value) as ProtectionMeta) : undefined;
      },
      write(meta) {
        db.query("INSERT OR REPLACE INTO meta (id, value) VALUES (1, ?)").run(JSON.stringify(meta));
      },
    },
    exclusive: <T>(work: () => T): T => patiently(() => db.transaction(work).immediate()),
    close() {
      // the journal may still hold what was deleted or written
      db.exec("PRAGMA incremental_vacuum; PRAGMA wal_checkpoint(TRUNCATE)");
      db.close();
    },
  };
}
