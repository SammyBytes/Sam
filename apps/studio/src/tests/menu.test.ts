import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { SAMPLE, addProfile, agentState, matchKeys, profileVar, readProfiles, writeProfiles, ago, freeName, initials, matching, readStored, recent, short, toProject, toStored } from "../menu/projects";
import { demoBackend } from "../menu/backend";
import { editors } from "../menu/running";
import { setLanguage } from "../menu/i18n";

setLanguage("en");

const MENU = join(import.meta.dir, "../menu");

describe("a new project never lands on an existing one", () => {
  test("takes the next free number, whatever the case", () => {
    expect(freeName("demo", [])).toBe("demo");
    expect(freeName("demo", ["Demo"])).toBe("demo-2");
    expect(freeName("demo", ["demo", "demo-2", "demo-4"])).toBe("demo-3");
  });
});

describe("the list of projects", () => {
  test("recent ones are the latest, without the pinned ones", () => {
    const got = recent(SAMPLE, 3);
    expect(got.some((p) => p.pinned)).toBe(false);
    expect(got.map((p) => p.openedAt)).toEqual([...got.map((p) => p.openedAt)].sort((a, b) => b - a));
    expect(got).toHaveLength(3);
  });
  test("search looks at the name and the folder", () => {
    expect(matching(SAMPLE, "~/work").length).toBeGreaterThan(0);
    expect(matching(SAMPLE, "PR-REV").map((p) => p.name)).toEqual(["pr-review"]);
  });
  test("says when it was opened", () => {
    expect([0, 5, 130, 3000, 90000].map((m) => `${ago(m).count} ${ago(m).unit}`)).toEqual(["0 now", "5 minutes", "2 hours", "2 days", "2 months"]);
  });
});

describe("the tile of a project", () => {
  test("tells apart names that start alike", () => {
    expect(["invoice-reader", "incident-digest", "support-triage", "seo-audit", "changelog"].map(initials)).toEqual(["IR", "ID", "ST", "SA", "CH"]);
  });
});

describe("keys of a provider", () => {
  const env = "OPENAI_API_KEY";
  test("the first one needs no name and uses the provider's variable", () => {
    expect(addProfile([], undefined, env)).toEqual([{ name: "Personal", var: env }]);
  });
  test("a name that exists is refused, not overwritten", () => {
    const work = addProfile([], "Work", env)!;
    expect(addProfile(work, " work ", env)).toBeNull();
    expect(addProfile(work, "Casa Ñoño", env)!.at(-1)!.var).toBe("OPENAI_API_KEY_CASA_NONO");
  });
  test("two names never share a variable", () => {
    expect(profileVar(env, "a b", [{ name: "x", var: env }, { name: "a-b", var: `${env}_A_B` }])).toBe(`${env}_A_B_2`);
  });
  test("a very long name still gives a variable the keychain takes", () => {
    expect(profileVar(env, "x".repeat(300), [{ name: "a", var: env }]).length).toBeLessThanOrEqual(80);
  });
  test("only names and variables are remembered", () => {
    const all = readProfiles(JSON.stringify({ OpenAI: { main: "Work", profiles: [{ name: "Work", var: env, value: "secret" }, { name: "Bad", var: "PATH" }] } }));
    expect(writeProfiles(all)).not.toContain("secret");
    expect(all[0]).toMatchObject({ main: "Work", profiles: [{ name: "Work", var: env }] });
    expect(readProfiles("not json")[0]!.profiles).toEqual([]);
  });
  test("the keychain decides what there is", () => {
    const [openai] = matchKeys(readProfiles(JSON.stringify({ OpenAI: { profiles: [{ name: "Gone", var: `${env}_GONE` }] } })), [env]);
    expect(openai!.profiles).toEqual([{ name: "Personal", var: env }]);
  });
  test("the browser's stand-in gives no values back either", async () => {
    const disk = demoBackend();
    await disk.saveKey("GROQ_API_KEY", "value");
    expect(await disk.savedKeys(["GROQ_API_KEY", "OTHER_API_KEY"])).toEqual(["GROQ_API_KEY"]);
  });
});

describe("the two languages", () => {
  const ids = (file: string) => [...readFileSync(join(MENU, "i18n", file), "utf8").matchAll(/^([a-z-]+) =/gm)].map((m) => m[1]!);
  test("say the same things", () => {
    expect(ids("es.ftl")).toEqual(ids("en.ftl"));
  });
  test("have every message the menu asks for by name", () => {
    const used = [...new Bun.Glob("*.{ts,tsx}").scanSync(MENU)].flatMap((f) => [...readFileSync(join(MENU, f), "utf8").matchAll(/\bt\("([a-z-]+)"/g)].map((m) => m[1]!));
    const known = new Set(ids("en.ftl"));
    expect(used.filter((id) => !known.has(id))).toEqual([]);
  });
});

describe("projects on disk", () => {
  test("only the path, when it was opened and the pin are remembered", () => {
    const stored = { path: "/home/ana/Work/demo", at: 5, pinned: true };
    const project = toProject(stored, "/home/ana");
    expect(project).toMatchObject({ name: "demo", folder: "~/Work", id: stored.path });
    expect(toStored(project)).toEqual(stored);
  });
  test("Windows paths are read too", () => {
    expect(toProject({ path: "C:\\Users\\ana\\Documents\\demo", at: 1, pinned: false }, "C:\\Users\\ana")).toMatchObject({ name: "demo", folder: "~\\Documents" });
    expect(short("/home/anabel/x", "/home/ana")).toBe("/home/anabel/x");
  });
  test("anything else saved there is left out", () => {
    expect(readStored("not json")).toEqual([]);
    expect(readStored('[{"path":1},{"path":"/a","at":1,"pinned":false}]')).toHaveLength(1);
  });
  test("a taken name gets a number when the project is created", async () => {
    const disk = demoBackend();
    expect(await disk.createProject("/home/demo/Projects", "pr-review")).toBe("/home/demo/Projects/pr-review-2");
    expect(await disk.createProject("/home/demo/Projects", "pr-review")).toBe("/home/demo/Projects/pr-review-3");
  });
});

test("says whether an agent is ready, not started or missing", () => {
  expect([{ installed: true, running: null }, { installed: true, running: false }, { installed: false, running: false }].map(agentState)).toEqual(["agent-ready", "agent-stopped", "agent-missing"]);
});

describe("leaving a project with a run going", () => {
  test("its editor stays, and no editor ever changes place", () => {
    expect(editors([], "a", [])).toEqual(["a"]);
    expect(editors(["a"], null, ["a"])).toEqual(["a"]);
    expect(editors(["a"], "b", ["a"])).toEqual(["a", "b"]);
    expect(editors(["a", "b"], "c", ["b"])).toEqual(["b", "c"]);
    expect(editors(["b", "c"], null, [])).toEqual([]);
  });
});
