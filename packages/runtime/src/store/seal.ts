/** Encryption of what a store writes: AES-256-GCM, with a key derived from the operator's secret. */

import { unwrap } from "../privacy/unwrap";
import { createCipheriv, createDecipheriv, createHmac, randomBytes, scryptSync } from "node:crypto";
import type z from "zod";
import { isSensitive } from "../privacy/sensitive";

/** A shorter secret is too easy to guess from a copied file. */
export const MIN_KEY_LENGTH = 16;

const IV_BYTES = 12;
const TAG_BYTES = 16;

export interface Seal {
  /** `at` is the field the text sits in: it opens only there. */
  seal(text: string, at: string): string;
  /** Throws when the text was changed, moved to another field or store, or sealed with another key. */
  open(sealed: string, at: string): string;
  /** The same text always gives the same tag, and only the key can tell which. */
  tag(text: string): string;
}

export const newSalt = (): string => randomBytes(16).toString("base64");

export function createSeal(secret: string, salt: string, store: string): Seal {
  const key = new Uint8Array(scryptSync(secret, salt, 32));
  const bound = (at: string) => new TextEncoder().encode(JSON.stringify(["sam-store", store, at]));

  return {
    tag: (text) => createHmac("sha256", key).update(JSON.stringify(["sam-store-key", store, text])).digest("base64"),
    seal(text, at) {
      const iv = new Uint8Array(randomBytes(IV_BYTES));
      const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(bound(at));
      const body = new Uint8Array([...cipher.update(text, "utf8"), ...cipher.final()]);
      return Buffer.from([...iv, ...cipher.getAuthTag(), ...body]).toString("base64");
    },
    open(sealed, at) {
      const bytes = new Uint8Array(Buffer.from(sealed, "base64"));
      const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES }).setAAD(bound(at));
      decipher.setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
      return decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES), undefined, "utf8") + decipher.final("utf8");
    },
  };
}

/** `value` with `change` applied to every string its schema marks as `sensitive`. */
export function mapSensitive(schema: z.ZodTypeAny, value: unknown, change: (text: unknown, at: string) => unknown, inside = false, at = ""): unknown {
  const hidden = inside || isSensitive(schema);
  // an absent value has nothing to seal
  if (value === null || value === undefined) return value;
  const { element, shape } = unwrap(schema) as { element?: z.ZodTypeAny; shape?: Record<string, z.ZodTypeAny> };

  if (element && Array.isArray(value)) return value.map((item) => mapSensitive(element, item, change, hidden, at));
  if (shape && value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([name, item]) => [name, shape[name] ? mapSensitive(shape[name], item, change, hidden, at === "" ? name : `${at}.${name}`) : item]),
    );
  }
  return hidden ? change(value, at) : value;
}

export function hasSensitive(schema: z.ZodTypeAny): boolean {
  const { element, shape } = unwrap(schema) as { element?: z.ZodTypeAny; shape?: Record<string, z.ZodTypeAny> };
  if (isSensitive(schema)) return true;
  if (element) return hasSensitive(element);
  return Object.values(shape ?? {}).some(hasSensitive);
}

/** Where the `sensitive` values of a record sit, as sorted dotted names. */
export function sensitivePaths(schema: z.ZodTypeAny, at = ""): string[] {
  if (isSensitive(schema)) return [at];
  const { element, shape } = unwrap(schema) as { element?: z.ZodTypeAny; shape?: Record<string, z.ZodTypeAny> };
  if (element) return sensitivePaths(element, at);
  return Object.entries(shape ?? {})
    .flatMap(([name, child]) => sensitivePaths(child, at === "" ? name : `${at}.${name}`))
    .sort();
}
