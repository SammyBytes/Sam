// What keeps API keys where they belong, checked from the files that decide it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { PROVIDERS } from "../core/providers";
import { toSb } from "../core/sb";
import { insert } from "../core/compose";
import { emptyFlow } from "../core/presets";
import { setLanguage } from "../menu/i18n";

setLanguage("es");

const APP = join(import.meta.dir, "../..");
const read = (path: string) => readFileSync(join(APP, path), "utf8");

describe("the keychain takes what the editor asks for and nothing else", () => {
  test("its list of names is exactly the providers' variables", () => {
    const listed = read("src-tauri/src/keys.rs").match(/const BASES[^=]*= \[([^\]]+)\]/)![1]!.match(/[A-Z_]+/g)!;
    const used = PROVIDERS.flatMap((p) => p.env.map((v) => v.name));
    expect([...listed].sort()).toEqual([...new Set(used)].sort());
  });
  test("no command gives a key back", () => {
    const commands = [...read("src-tauri/src/keys.rs").matchAll(/#\[tauri::command\]\s*pub async fn (\w+)/g)].map((m) => m[1]);
    expect(commands).toEqual(["save_key", "remove_key", "saved_keys"]);
    expect(read("src-tauri/src/keys.rs")).not.toMatch(/Result<(Option<)?String>?, String>\s*\{\s*apart/);
  });
});

describe("a key never leaves the computer through the window", () => {
  const conf = JSON.parse(read("src-tauri/tauri.conf.json"));
  test("the window can only talk to the app itself", () => {
    const sources = (conf.app.security.csp as string).split(/[;\s]+/).filter((word) => word.includes("://") || word === "*");
    expect(sources).toEqual(["http://ipc.localhost"]);
  });
  test("it has no shell and no plugin of its own", () => {
    expect(JSON.parse(read("src-tauri/capabilities/default.json")).permissions).toEqual(["core:default"]);
  });
  test("the app never keeps a value in the browser's storage", () => {
    const files = [...new Bun.Glob("{menu,state,features}/**/*.{ts,tsx}").scanSync(join(APP, "prototype"))];
    const storing = files.flatMap((f) => read(`prototype/${f}`).split("\n").filter((line) => /(local|session)Storage\.setItem/.test(line) && /value|secret|key\b/i.test(line.split("setItem")[1]!.replace(/\bKEY\b|LAYOUT_KEY/g, ""))));
    expect(storing).toEqual([]);
  });
});

describe("a flow file names a key, never holds it", () => {
  test("each provider's key is read with env()", () => {
    for (const p of PROVIDERS.filter((x) => !x.local)) {
      const made = insert(emptyFlow(), "review", { x: 200, y: 0 }, { id: "start", out: "next" });
      const step = made.flow.steps[made.id]!;
      const flow = { ...made.flow, steps: { ...made.flow.steps, [made.id]: { ...step, provider: p.id, model: p.models[0]!.id } as typeof step } };
      const keys = [...toSb(flow).matchAll(/api_key: (.+?),?$/gm)].map((m) => m[1]);
      expect(keys.every((value) => /^env\("[A-Z_]+"\)$/.test(value!))).toBe(true);
      // Ollama needs no key; every other provider names its variable
      expect(keys.length).toBe(p.env.some((v) => v.name.endsWith("_API_KEY")) ? 1 : 0);
    }
  });
  test("a chosen profile gets its own block and variable, and only for its provider", () => {
    const made = insert(emptyFlow(), "review", { x: 200, y: 0 }, { id: "start", out: "next" });
    const step = made.flow.steps[made.id]!;
    const withStep = (extra: object) => toSb({ ...made.flow, steps: { ...made.flow.steps, [made.id]: { ...step, provider: "openai", model: "gpt-5", ...extra } as typeof step } });
    const chosen = withStep({ profile: { of: "openai", name: "Casa Ñoño" } });
    expect(chosen).toContain("provider OpenAI_CASA_NONO {");
    expect(chosen).toContain('api_key: env("OPENAI_API_KEY_CASA_NONO")');
    expect(chosen).toContain("provider: OpenAI_CASA_NONO,");
    expect(withStep({ profile: { of: "groq", name: "Work" } })).toContain('api_key: env("OPENAI_API_KEY")');
  });
});
