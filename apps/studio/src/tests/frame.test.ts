// An editor the menu took off the page keeps running for a moment, with no parent window.
import { expect, test } from "bun:test";

test("a detached editor finds no runner, keys or disk, instead of failing", async () => {
  const before = (globalThis as { window?: unknown }).window;
  const { runner } = await import("../state/runner");
  const { keychain } = await import("../state/keys");
  const { disk } = await import("../state/disk");
  (globalThis as { window?: unknown }).window = { parent: null };
  try {
    for (const ask of [runner, keychain, disk]) expect(ask()).toBeUndefined();
  } finally {
    (globalThis as { window?: unknown }).window = before;
  }
});
