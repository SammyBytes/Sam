import { expect, test } from "bun:test";
import { createVault } from "./vault";

test("values that overlap are hidden whole, and come back as they were", () => {
  const vault = createVault();
  vault.add("name", "John Smith");
  vault.add("addr", "Smith, 42 Elm Street");
  const text = "Dear John Smith, 42 Elm Street, John Smith";
  const hidden = vault.hide(text);
  expect(hidden).not.toContain("Elm");
  expect(hidden).not.toContain("John");
  expect(vault.restore(hidden)).toBe(text);
  expect(vault.spans(text)).toEqual([[5, 30], [32, 42]]);
});
