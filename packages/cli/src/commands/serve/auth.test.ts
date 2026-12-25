import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import type { WebhookConfig } from "@sam-lang/analysis";
import { isAuthentic } from "./auth";

const SECRET = "a-secret-long-enough";
const base: WebhookConfig = { file: "a.sb", path: "/a", secretEnv: "S", auth: "bearer", allowWrites: false };
const signed: WebhookConfig = { ...base, auth: "hmac-sha256", signatureHeader: "x-signature", timestampHeader: "x-time" };
const sign = (text: string, secret = SECRET) => createHmac("sha256", secret).update(text).digest("hex");

describe("webhook authentication", () => {
  test("takes only the exact bearer secret", () => {
    const check = (value: string) => isAuthentic(base, new Headers({ authorization: value }), "", SECRET);

    expect(check(`Bearer ${SECRET}`)).toBe(true);
    for (const wrong of ["", SECRET, "Bearer ", `Bearer ${SECRET}x`, `Bearer ${SECRET.slice(0, -1)}`]) expect(check(wrong)).toBe(false);
  });

  test("verifies the signature over the raw body and its time", () => {
    const now = 1_800_000_000_000;
    const time = String(now / 1000);
    const headers = (signature: string, at = time) => new Headers({ "x-signature": signature, "x-time": at });

    expect(isAuthentic(signed, headers(`sha256=${sign(`${time}.{"a":1}`)}`), '{"a":1}', SECRET, now)).toBe(true);
    expect(isAuthentic(signed, headers(sign(`${time}.{"a":1}`)), '{"a":2}', SECRET, now)).toBe(false);
    expect(isAuthentic(signed, headers(sign(`${time}.x`, "another-secret-value")), "x", SECRET, now)).toBe(false);
    // replayed an hour later
    expect(isAuthentic(signed, headers(sign(`${time}.x`)), "x", SECRET, now + 3_600_000)).toBe(false);
    expect(isAuthentic(signed, headers(sign("abc.x"), "abc"), "x", SECRET, now)).toBe(false);
  });
});
