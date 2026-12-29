/** How a record is written down, and read back, at each level of protection. */

import type z from "zod";
import { createSeal, mapSensitive, newSalt, type Seal } from "./seal";

/** `clear`: as it is. `sensitive`: marked fields sealed. `all`: whole records sealed. */
export type Protection = "clear" | "sensitive" | "all";

/** What a file remembers about how it was protected. */
export interface ProtectionMeta {
  protection: Protection;
  salt?: string;
  /** A known text, sealed: it opens only with the same key. */
  check?: string;
}

export interface Codec {
  encode(record: unknown): string;
  /** The record as written. Throws when it was not protected as it must be, or was altered. */
  decode(data: string): unknown;
}

export class ProtectionError extends Error {}

const CHECK = "sam-store";
const SEALED = "s1:";

export const clearCodec: Codec = { encode: (record) => JSON.stringify(record), decode: (data) => JSON.parse(data) };

/**
 * Settles the protection of a file. One with records keeps the level it was
 * written with: asking for another fails, so neither a program nor an edited
 * `sam.toml` can lower it, and nothing is read as something it is not.
 *
 * @returns The codec to use, and what the file must remember from now on.
 */
export function protect(
  store: { name: string; schema: z.ZodTypeAny },
  wanted: Protection,
  secret: string | undefined,
  kept: ProtectionMeta | undefined,
  empty: boolean,
): { codec: Codec; meta: ProtectionMeta } {
  // an empty file keeps its salt while it can: another process may be about to write with it
  if (!empty && !kept) throw new ProtectionError("how its records were protected is missing.");
  const before = empty && !(kept && kept.protection === wanted && opens(store.name, secret, kept)) ? undefined : kept;
  if (before && before.protection !== wanted) {
    throw new ProtectionError(`its records were written with '${before.protection}' protection and '${wanted}' is asked now.`);
  }
  if (wanted === "clear") return { codec: clearCodec, meta: { protection: wanted } };

  if (!secret) throw new ProtectionError("it is encrypted and no key is set.");
  const salt = before?.salt ?? newSalt();
  const seal = createSeal(secret, salt, store.name);
  if (before?.check !== undefined && opened(seal, before.check, CHECK) !== CHECK) throw new ProtectionError("the key does not open it.");

  const codec = wanted === "all" ? wholeCodec(seal) : fieldCodec(seal, store.schema);
  return { codec, meta: { protection: wanted, salt, check: before?.check ?? seal.seal(CHECK, CHECK) } };
}

/** Whether the key kept in a file is the one given. */
function opens(store: string, secret: string | undefined, { protection, salt, check }: ProtectionMeta): boolean {
  if (protection === "clear") return true;
  return secret !== undefined && salt !== undefined && check !== undefined && opened(createSeal(secret, salt, store), check, CHECK) === CHECK;
}

function wholeCodec(seal: Seal): Codec {
  return {
    encode: (record) => SEALED + seal.seal(JSON.stringify(record), ""),
    decode(data) {
      // anything in clear was not written here
      if (!data.startsWith(SEALED)) throw new ProtectionError("a record is not encrypted; it was not written by this store.");
      return JSON.parse(required(seal, data.slice(SEALED.length), ""));
    },
  };
}

function fieldCodec(seal: Seal, schema: z.ZodTypeAny): Codec {
  return {
    encode: (record) => JSON.stringify(mapSensitive(schema, record, (text, at) => SEALED + seal.seal(String(text), at))),
    decode(data) {
      return mapSensitive(schema, JSON.parse(data), (text, at) => {
        if (typeof text !== "string" || !text.startsWith(SEALED)) throw new ProtectionError("a private value is not encrypted; it was not written by this store.");
        return required(seal, text.slice(SEALED.length), at);
      });
    },
  };
}

function opened(seal: Seal, sealed: string, at: string): string | undefined {
  try {
    return seal.open(sealed, at);
  } catch {
    return undefined;
  }
}

function required(seal: Seal, sealed: string, at: string): string {
  const text = opened(seal, sealed, at);
  if (text === undefined) throw new ProtectionError("a record was altered, or belongs to another field or store.");
  return text;
}
