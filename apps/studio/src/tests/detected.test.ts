// Opening a project must not wait for the agents' programs to answer again.
import { expect, test } from "bun:test";
import { detected } from "../menu/detected";

const memory = () => { const kept = new Map<string, string>(); return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }; };

test("the last answer serves at once, and the agents are asked again only after a while", async () => {
  let asked = 0, time = 0;
  const found = detected(async () => { asked++; return [{ id: "ollama", models: [`model-${asked}`] }]; }, memory(), () => time);
  // the first time there is nothing to serve but the answer itself; two editors share it
  const [one, two] = await Promise.all([found.models(), found.models()]);
  expect([one.ollama, two.ollama, asked]).toEqual([["model-1"], ["model-1"], 1]);
  time = 30_000;
  expect((await found.models()).ollama).toEqual(["model-1"]);
  expect(asked).toBe(1);
  time = 90_000;
  // the kept one now, the new one for the next project
  expect((await found.models()).ollama).toEqual(["model-1"]);
  await found.look();
  expect((await found.models()).ollama).toEqual(["model-2"]);
});

test("a detector that fails leaves nothing known, and can be asked again", async () => {
  let fail = true;
  const found = detected(async () => { if (fail) throw new Error("no"); return [{ id: "opencode", models: ["a/b"] }]; }, memory());
  expect(await found.models()).toEqual({});
  fail = false;
  expect((await found.models()).opencode).toEqual(["a/b"]);
});
