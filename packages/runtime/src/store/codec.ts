/** How a record is written down, and read back, at each level of protection. */

import type z from "zod";
import { createSeal, mapSensitive, newSalt, sensitivePaths, type Seal } from "./seal";

/** `clear`: as it is. `sensitive`: marked fields sealed. `all`: whole records sealed. */
export type Protection = "clear" | "sensitive" | "all";

/** What a file remembers about how it was protected. */
export interface ProtectionMeta {
  protection: Protection;
  /** The store the file belongs to. */
  store?: string;
  /** The private fields its records were written with. */
  fields?: string[];
  /** The `unique` fields the index was built for. */
  unique?: string[];
  salt?: string;
  /** A known text, sealed: it opens only with the same key. */
  check?: string;
}

export interface Codec {
  encode(record: unknown): string;
  /** The record as written. Throws when it was not protected as it must be, or was altered. */
  decode(data: string): unknown;
  /** What the index of a `unique` field holds: never the value itself when encrypted. */
  key(text: string): string;
}

export class ProtectionError extends Error {}

const CHECK = "sam-store";
const SEALED = "s1:";
const SIGNED = "m1:";

export const clearCodec: Codec = { encode: (record) => JSON.stringify(record), decode: (data) => JSON.parse(data), key: (text) => text };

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
  if (!empty && kept?.store !== undefined && kept.store !== store.name) {
    throw new ProtectionError(`its file holds the records of store '${kept.store}'.`);
  }
  const fields = sensitivePaths(store.schema);
  const unchanged = (meta: ProtectionMeta) => meta.store === store.name && meta.protection === wanted && same(meta.fields, fields) && opens(store.name, secret, meta);
  const before = empty && !(kept && unchanged(kept)) ? undefined : kept;
  if (before && before.protection !== wanted) {
    throw new ProtectionError(`its records were written with '${before.protection}' protection and '${wanted}' is asked now.`);
  }
  if (wanted === "clear") return { codec: clearCodec, meta: { protection: wanted, store: store.name, fields } };

  if (!secret) throw new ProtectionError("it is encrypted and no key is set.");
  const salt = before?.salt ?? newSalt();
  const seal = createSeal(secret, salt, store.name);
  if (before?.check !== undefined && opened(seal, before.check, checkOf(before.fields)) !== CHECK) throw new ProtectionError("the key does not open it.");
  // a program that no longer marks a field would read what it holds as any other value
  if (before && !same(before.fields, fields)) {
    throw new ProtectionError(`its records were written with ${listed(before.fields)} as sensitive, and ${listed(fields)} are now; they must be the same.`);
  }

  const codec = wanted === "all" ? wholeCodec(seal) : fieldCodec(seal, store.schema);
  return { codec, meta: { protection: wanted, store: store.name, fields, salt, check: before?.check ?? seal.seal(CHECK, checkOf(fields)) } };
}

/** Whether the key kept in a file is the one given. */
function opens(store: string, secret: string | undefined, { protection, salt, check, fields }: ProtectionMeta): boolean {
  if (protection === "clear") return true;
  return secret !== undefined && salt !== undefined && check !== undefined && opened(createSeal(secret, salt, store), check, checkOf(fields)) === CHECK;
}

/** The check is bound to the private fields, so the list cannot be edited without the key. */
const checkOf = (fields: string[] | undefined): string => JSON.stringify([CHECK, fields]);

const same = (left: string[] | undefined, right: string[]): boolean => JSON.stringify(left) === JSON.stringify(right);

const listed = (fields: string[] | undefined): string => (fields?.length ? fields.map((field) => `'${field}'`).join(", ") : "none");

function wholeCodec(seal: Seal): Codec {
  return {
    key: seal.tag,
    encode: (record) => SEALED + seal.seal(JSON.stringify(record), ""),
    decode(data) {
      // anything in clear was not written here
      if (!data.startsWith(SEALED)) throw new ProtectionError("a record is not encrypted; it was not written by this store.");
      return JSON.parse(required(seal, data.slice(SEALED.length), ""));
    },
  };
}

/**
 * Private values sealed, and the record signed whole: the other fields stay
 * readable in the file, and cannot be changed or joined with another record's.
 */
function fieldCodec(seal: Seal, schema: z.ZodTypeAny): Codec {
  const altered = (): never => {
    throw new ProtectionError("a record was altered; it is not as this store wrote it.");
  };
  return {
    key: seal.tag,
    encode(record) {
      const body = JSON.stringify(mapSensitive(schema, record, (text, at) => SEALED + seal.seal(String(text), at)));
      // nothing to encrypt: the tag over the body is the signature
      return `${SIGNED}${seal.seal("", signature(body))}:${body}`;
    },
    decode(data) {
      const end = data.indexOf(":", SIGNED.length);
      if (!data.startsWith(SIGNED) || end < 0) altered();
      const body = data.slice(end + 1);
      if (opened(seal, data.slice(SIGNED.length, end), signature(body)) !== "") altered();
      return mapSensitive(schema, JSON.parse(body), (text, at) =>
        typeof text === "string" && text.startsWith(SEALED) ? required(seal, text.slice(SEALED.length), at) : altered(),
      );
    },
  };
}

/** Where a record's signature is bound. No field can have this name. */
const signature = (body: string): string => `record:${body}`;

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
