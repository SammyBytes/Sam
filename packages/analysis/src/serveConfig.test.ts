import { describe, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadServeConfig } from "./serveConfig";

const load = async (toml: string) => {
  const dir = await mkdtemp(join(tmpdir(), "sam-serve-"));
  await Bun.write(join(dir, "sam.toml"), toml);
  return loadServeConfig(dir);
};
const HOOK = '[[serve.webhook]]\npath = "/claims"\nfile = "claims.sb"\nsecret_env = "S"';

describe("[serve]", () => {
  test("has safe defaults", async () => {
    const config = await load(`[serve]\n${HOOK}`);

    expect(config).toMatchObject({ host: "127.0.0.1", port: 8787, concurrency: 1, queueLimit: 100, retentionMs: 604_800_000 });
    expect(config.webhooks[0]).toMatchObject({ auth: "bearer", allowWrites: false });
  });

  test.each([
    ["[serve]", "no webhook"],
    [`[serve]\nhots = "x"\n${HOOK}`, "unknown key"],
    [`[serve]\n${HOOK}\nallow_write = true`, "unknown key"],
    ['[serve]\n[[serve.webhook]]\npath = "/claims"\nfile = "a.sb"', "secret_env"],
    [`[serve]\n${HOOK.replace("/claims", "/runs/x")}`, "reserved"],
    [`[serve]\n${HOOK}\nauth = "hmac-sha256"`, "signature_header"],
    [`[serve]\nretention = "7 days"\n${HOOK}`, "retention"],
    [`[serve]\n${HOOK}\n${HOOK}`, "repeats"],
  ])("refuses %p", async (toml, reason) => {
    await expect(load(toml)).rejects.toThrow(reason);
  });
});
