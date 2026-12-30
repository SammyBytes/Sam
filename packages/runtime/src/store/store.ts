import { uniqueFields } from "./unique";
import { STORE_LIMITS } from "@sam-lang/spec";
import { err, ok, type Result } from "../result";
import { protectSecrets } from "../engine/secrets";
import { clearCodec, protect, ProtectionError, type Codec } from "./codec";
import { memoryBackend } from "./memory";
import { hasSensitive, MIN_KEY_LENGTH } from "./seal";
import { sqliteBackend } from "./sqlite";
import type { Backend, StoreDefinition, StoreError, StoreErrorCode, StoreOperation, StorePolicy, StoreRequest } from "./types";

export interface StoreHost {
  workspace?: string;
  policy?: StorePolicy;
  /** Where keys are read from. */
  env?: Record<string, string | undefined>;
  /** Keep every store in memory, as a dry run does. */
  inMemory?: boolean;
}

export interface Stores {
  run(definition: StoreDefinition, operation: StoreOperation, request?: StoreRequest): Result<unknown, StoreError>;
  /** How many records are kept, without reading any. */
  count(definition: StoreDefinition): Result<number, StoreError>;
  /** For a person, not a flow: every record, newest first, private values included. */
  all(definition: StoreDefinition): Result<Record<string, unknown>[], StoreError>;
  /** For a person, not a flow. Without `where` nothing is decoded, so it works without the key. */
  remove(definition: StoreDefinition, where?: Record<string, unknown>): Result<number, StoreError>;
  close(): void;
}

class Failure extends Error {
  constructor(
    readonly code: StoreErrorCode,
    message: string,
  ) {
    super(message);
  }
}

type Record_ = Record<string, unknown>;

/** A backend with the codec its protection calls for. */
interface Opened {
  records: Backend;
  codec: Codec;
  /** The protection the codec was made for, as the file had it. */
  meta: string | undefined;
}

export function createStores(host: StoreHost): Stores {
  const open = new Map<string, Opened>();
  const env = host.env ?? process.env;
  // before anything starts, so no agent or check inherits it
  if (host.policy?.keyEnv) protectSecrets([env[host.policy.keyEnv]]);

  const protection = (definition: StoreDefinition, records: Backend): Pick<Opened, "codec" | "meta"> => {
    // the operator's key wins: a program must not choose a weak one in its place
    const keyEnv = host.policy?.keyEnv ?? definition.keyEnv;
    const secret = keyEnv === undefined ? undefined : env[keyEnv] || undefined;
    const wanted = host.policy?.encrypt === "all" ? "all" : hasSensitive(definition.schema) ? "sensitive" : "clear";
    // memory never reaches a disk
    if (!records.protection) return { codec: clearCodec, meta: undefined };
    if (secret !== undefined && secret.length < MIN_KEY_LENGTH) {
      throw new Failure("STORE_CONFIG_ERROR", `the key in ${keyEnv} is shorter than ${MIN_KEY_LENGTH} characters.`);
    }
    const file = records.protection;
    return records.exclusive(() => {
      const [newest] = records.newestFirst();
      const kept = file.read();
      const settled = protect(definition, wanted, secret, kept, newest === undefined);
      const unique = uniqueFields(definition.schema);
      if (unique.length > 0 && JSON.stringify(kept?.unique) !== JSON.stringify(unique)) {
        records.reindex((data) => keysOf(definition, settled.codec, parse(definition, settled.codec, data)));
      }
      file.write({ ...settled.meta, unique });
      // read here: after the transaction another process may already have written its own
      return { codec: settled.codec, meta: JSON.stringify(file.read()) };
    });
  };

  const backend = (definition: StoreDefinition): Backend => {
    if (host.inMemory || definition.provider === "memory") return memoryBackend();
    if (!host.workspace) throw new Failure("STORE_CONFIG_ERROR", "sqlite needs a workspace.");
    return sqliteBackend(definition, host.workspace, host.policy?.directory);
  };

  const opened = (definition: StoreDefinition): Opened => {
    const found = open.get(definition.name);
    if (found) return found;
    const records = backend(definition);
    try {
      const result = { records, ...protection(definition, records) };
      open.set(definition.name, result);
      return result;
    } catch (error) {
      records.close();
      throw error;
    }
  };

  const attempt = <T>(definition: StoreDefinition, work: () => T): Result<T, StoreError> => {
    try {
      return ok(work());
    } catch (error) {
      const code = error instanceof Failure ? error.code : error instanceof ProtectionError ? "STORE_PROTECTION_ERROR" : "STORE_ERROR";
      const reason = error instanceof Error ? error.message : String(error);
      return err({ code, storeName: definition.name, message: `Store '${definition.name}': ${reason}` });
    }
  };

  return {
    run(definition, operation, request = {}) {
      return attempt(definition, () => {
        if (request.signal?.aborted) throw new Failure("STORE_ERROR", "the run was cancelled.");
        const store = opened(definition);
        if (operation !== "append") return read(definition, store, operation, request);
        return store.records.exclusive(() => append(definition, store, request.record));
      });
    },
    count(definition) {
      return attempt(definition, () => {
        const records = backend(definition);
        try {
          return [...records.newestFirst()].length;
        } finally {
          records.close();
        }
      });
    },
    all(definition) {
      return attempt(definition, () => [...parsed(definition, opened(definition))]);
    },
    remove(definition, where) {
      return attempt(definition, () => {
        if (!where) {
          const records = open.get(definition.name)?.records ?? backend(definition);
          try {
            return records.exclusive(() => records.remove(() => true));
          } finally {
            if (!open.has(definition.name)) records.close();
          }
        }
        const { records, codec } = opened(definition);
        const matches = (data: string): boolean => {
          const record = codec.decode(data) as Record_;
          return Object.entries(where).every(([field, value]) => record[field] === value);
        };
        return records.exclusive(() => records.remove(matches));
      });
    },
    close() {
      for (const { records } of open.values()) records.close();
      open.clear();
    },
  };
}

function append(definition: StoreDefinition, store: Opened, value: unknown): null {
  // another process may have set up the file anew while it was empty
  if (JSON.stringify(store.records.protection?.read()) !== store.meta) throw new ProtectionError("its protection changed while it was open; run again.");
  const record = definition.schema.safeParse(value);
  if (!record.success) throw new Failure("STORE_RECORD_INVALID", "the record does not match its schema; nothing was saved.");
  if (Buffer.byteLength(JSON.stringify(record.data)) > STORE_LIMITS.recordBytes) throw new Failure("STORE_TOO_LARGE", "the record is over 64 KiB; nothing was saved.");

  // the newest record shows whether the schema still fits what is kept
  for (const _ of parsed(definition, store)) break;
  const keys = keysOf(definition, store.codec, record.data as Record_);
  const repeated = keys.findIndex((key) => store.records.has(key));
  if (repeated >= 0) {
    const field = uniqueFields(definition.schema).filter((name) => (record.data as Record_)[name] != null)[repeated];
    throw new Failure("STORE_DUPLICATE", `a record with this '${field}' is already kept.`);
  }
  store.records.append(store.codec.encode(record.data), definition.keep, keys);
  return null;
}

/** One entry for each `unique` field a record has a value in; absent values repeat nothing. */
function keysOf(definition: StoreDefinition, codec: Codec, record: Record_): string[] {
  return uniqueFields(definition.schema)
    .filter((field) => record[field] != null)
    .map((field) => codec.key(JSON.stringify([field, record[field]])));
}

function read(definition: StoreDefinition, store: Opened, operation: Exclude<StoreOperation, "append">, { where = {}, limit }: StoreRequest): unknown {
  const wanted = Object.entries(where);
  const most = operation === "count" ? Infinity : operation === "latest" ? 1 : (limit ?? 1);
  const found: Record_[] = [];
  let count = 0;
  let bytes = 0;

  for (const record of parsed(definition, store)) {
    if (!wanted.every(([field, value]) => record[field] === value)) continue;
    count++;
    if (operation === "count") continue;
    bytes += Buffer.byteLength(JSON.stringify(record));
    if (bytes > STORE_LIMITS.readBytes) throw new Failure("STORE_TOO_LARGE", "the matching records are over 1 MiB; ask for fewer.");
    found.push(record);
    if (count >= most) break;
  }

  if (operation === "count") return count;
  if (operation === "last") return found;
  if (found.length === 0) throw new Failure("STORE_NOT_FOUND", "no record matches.");
  return found[0];
}

/** A kept record as the program's schema sees it today. */
function parse(definition: StoreDefinition, codec: Codec, data: string): Record_ {
  const record = definition.schema.safeParse(codec.decode(data));
  if (!record.success) throw new Failure("STORE_SCHEMA_MISMATCH", "a kept record does not match the schema; nothing was changed.");
  return record.data as Record_;
}

function* parsed(definition: StoreDefinition, { records, codec }: Opened): Generator<Record_> {
  for (const data of records.newestFirst()) yield parse(definition, codec, data);
}
