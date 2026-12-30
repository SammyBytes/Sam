import { expect, test } from "bun:test";
import { chunk } from "../builtins/chunk";
import { createVault } from "./vault";

test("chunks never cut a private value", () => {
  const vault = createVault();
  vault.add("email", "alice.secret@example.com");
  vault.add("note", "very private note");
  const text = "to alice.secret@example.com about very private note today";
  for (let size = 1; size <= text.length; size++) {
    const parts = chunk(text, size, vault.spans(text));
    for (const part of parts) expect(vault.hide(part)).not.toMatch(/alice|secret|private|example/);
    expect(parts.join("").replaceAll(" ", "")).toBe(text.replaceAll(" ", ""));
  }
});

test("a value escaped several times is still hidden", () => {
  const vault = createVault();
  vault.add("note", 'diagnosis "HIV" positive\nconfirmed');
  let text: string = 'diagnosis "HIV" positive\nconfirmed';
  for (let depth = 0; depth < 3; depth++) {
    text = JSON.stringify({ text });
    expect(vault.hide(text)).not.toContain("HIV");
  }
});
