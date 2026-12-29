/** Encryption of what a store writes: AES-256-GCM, with a key derived from the operator's secret. */

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import type z from "zod";
import { isSensitive } from "../privacy/sensitive";

/** A shorter secret is too easy to guess from a copied file. */
export const MIN_KEY_LENGTH = 16;

const IV_BYTES = 12;
const TAG_BYTES = 16;

export interface Seal {
  seal(text: string): string;
  /** Throws when the text was changed, or sealed for another store or with another key. */
  open(sealed: string): string;
}

export const newSalt = (): string => randomBytes(16).toString("base64");

export function createSeal(secret: string, salt: string, store: string): Seal {
  const key = new Uint8Array(scryptSync(secret, salt, 32));
  const bound = new TextEncoder().encode(`sam-store:${store}`);

  return {
    seal(text) {
      const iv = new Uint8Array(randomBytes(IV_BYTES));
      const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(bound);
      const body = new Uint8Array([...cipher.update(text, "utf8"), ...cipher.final()]);
      return Buffer.from([...iv, ...cipher.getAuthTag(), ...body]).toString("base64");
    },
    open(sealed) {
      const bytes = new Uint8Array(Buffer.from(sealed, "base64"));
      const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES }).setAAD(bound);
      decipher.setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
      return decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES), undefined, "utf8") + decipher.final("utf8");
    },
  };
}

/** `value` with `change` applied to every string its schema marks as `sensitive`. */
export function mapSensitive(schema: z.ZodTypeAny, value: unknown, change: (text: unknown) => unknown, inside = false): unknown {
  const hidden = inside || isSensitive(schema);
  const { element, shape } = schema as { element?: z.ZodTypeAny; shape?: Record<string, z.ZodTypeAny> };

  if (element && Array.isArray(value)) return value.map((item) => mapSensitive(element, item, change, hidden));
  if (shape && value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([name, item]) => [name, shape[name] ? mapSensitive(shape[name], item, change, hidden) : item]),
    );
  }
  return hidden ? change(value) : value;
}

export function hasSensitive(schema: z.ZodTypeAny): boolean {
  const { element, shape } = schema as { element?: z.ZodTypeAny; shape?: Record<string, z.ZodTypeAny> };
  if (isSensitive(schema)) return true;
  if (element) return hasSensitive(element);
  return Object.values(shape ?? {}).some(hasSensitive);
}
