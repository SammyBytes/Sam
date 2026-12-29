import { STORE_LIMITS } from "@sam-lang/spec";
import { err, ok, type Result } from "../result";
import { memoryBackend } from "./memory";
import { sqliteBackend } from "./sqlite";
import type { Backend, StoreDefinition, StoreError, StoreErrorCode, StoreOperation, StoreRequest } from "./types";

export interface StoreHost {
  workspace?: string;
  /** Keep every store in memory, as a dry run does. */
  inMemory?: boolean;
}

export interface Stores {
  run(definition: StoreDefinition, operation: StoreOperation, request?: StoreRequest): Result<unknown, StoreError>;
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

export function createStores(host: StoreHost): Stores {
  const open = new Map<string, Backend>();

  const backend = (definition: StoreDefinition): Backend => {
    let found = open.get(definition.name);
    if (found) return found;
    if (host.inMemory || definition.provider === "memory") found = memoryBackend();
    else if (!host.workspace) throw new Failure("STORE_CONFIG_ERROR", "sqlite needs a workspace.");
    else found = sqliteBackend(definition, host.workspace);
    open.set(definition.name, found);
    return found;
  };

  return {
    run(definition, operation, request = {}) {
      try {
        if (request.signal?.aborted) throw new Failure("STORE_ERROR", "the run was cancelled.");
        const records = backend(definition);
        if (operation === "append") return records.exclusive(() => append(definition, records, request.record));
        return ok(read(definition, records, operation, request));
      } catch (error) {
        const code = error instanceof Failure ? error.code : "STORE_ERROR";
        const reason = error instanceof Error ? error.message : String(error);
        return err({ code, storeName: definition.name, message: `Store '${definition.name}': ${reason}` });
      }
    },
    close() {
      for (const records of open.values()) records.close();
      open.clear();
    },
  };
}

function append(definition: StoreDefinition, records: Backend, value: unknown): Result<null, never> {
  const record = definition.schema.safeParse(value);
  if (!record.success) throw new Failure("STORE_RECORD_INVALID", "the record does not match its schema; nothing was saved.");
  const data = JSON.stringify(record.data);
  if (Buffer.byteLength(data) > STORE_LIMITS.recordBytes) throw new Failure("STORE_TOO_LARGE", "the record is over 64 KiB; nothing was saved.");

  const { unique } = definition;
  // the newest record shows whether the schema still fits what is kept; `unique` looks at all
  for (const kept of parsed(definition, records)) {
    if (unique === undefined) break;
    if (kept[unique] === (record.data as Record_)[unique]) throw new Failure("STORE_DUPLICATE", `a record with this '${unique}' is already kept.`);
  }
  records.append(data, definition.keep);
  return ok(null);
}

function read(definition: StoreDefinition, records: Backend, operation: Exclude<StoreOperation, "append">, { where = {}, limit }: StoreRequest): unknown {
  const wanted = Object.entries(where);
  const most = operation === "count" ? Infinity : operation === "latest" ? 1 : (limit ?? 1);
  const found: Record_[] = [];
  let count = 0;
  let bytes = 0;

  for (const record of parsed(definition, records)) {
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

/** Kept records as the program's schema sees them today. */
function* parsed(definition: StoreDefinition, records: Backend): Generator<Record_> {
  for (const data of records.newestFirst()) {
    const record = definition.schema.safeParse(JSON.parse(data));
    if (!record.success) throw new Failure("STORE_SCHEMA_MISMATCH", "a kept record does not match the schema; nothing was changed.");
    yield record.data as Record_;
  }
}
