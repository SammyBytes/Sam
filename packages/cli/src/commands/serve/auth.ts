import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { WebhookConfig } from "@sam-lang/analysis";

/** How far a signed timestamp may be from now before it counts as a replay. */
export const TIMESTAMP_SKEW_MS = 5 * 60_000;

/** Compares without leaking, by timing, how much of a secret was right. */
function same(left: string, right: string): boolean {
  const digest = (value: string) => new Uint8Array(createHash("sha256").update(value).digest());
  return timingSafeEqual(digest(left), digest(right));
}

export function isBearer(headers: Headers, secret: string): boolean {
  return same(headers.get("authorization") ?? "", `Bearer ${secret}`);
}

/** Whether an event really comes from who holds the secret. `body` is the raw text. */
export function isAuthentic(webhook: WebhookConfig, headers: Headers, body: string, secret: string, now = Date.now()): boolean {
  if (webhook.auth === "bearer") return isBearer(headers, secret);

  let signed = body;
  if (webhook.timestampHeader) {
    const timestamp = headers.get(webhook.timestampHeader) ?? "";
    // senders use seconds
    if (!(Math.abs(now - Number(timestamp) * 1000) <= TIMESTAMP_SKEW_MS)) return false;
    signed = `${timestamp}.${body}`;
  }
  const given = (headers.get(webhook.signatureHeader!) ?? "").replace(/^sha256=/, "");
  return same(given, createHmac("sha256", secret).update(signed).digest("hex"));
}
