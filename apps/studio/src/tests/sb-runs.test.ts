// The promise of the editor: a flow with nothing left to fill in is a `.sb` that `sam` accepts and runs.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { insert, starter, STARTERS } from "../core/compose";
import { dataFor } from "../core/data";
import { remove } from "../core/edit";
import { migrate } from "../core/migrate";
import { fieldName } from "../core/names";
import { PROVIDERS } from "../core/providers";
import { choose, toggleAll } from "../core/receives";
import { outputs, patch, rename } from "../core/graph";
import { emptyFlow, presets } from "../core/presets";
import { problems } from "../core/rules";
import { toSb } from "../core/sb";
import { field } from "../core/schema";
import type { Flow } from "../core/types";
import { setLanguage } from "../menu/i18n";

setLanguage("es");

const CLI = join(import.meta.dir, "../../../../packages/cli/src/cli.ts");
const dir = mkdtempSync(join(tmpdir(), "sam-studio-sb-"));
afterAll(() => (process.env.KEEP ? console.log(`kept ${dir}`) : rmSync(dir, { recursive: true, force: true })));
let n = 0;

const sam = (...args: string[]) => samWith({}, ...args);

async function samWith(env: Record<string, string>, ...args: string[]): Promise<string | null> {
  const proc = Bun.spawn(["bun", CLI, ...args], { cwd: dir, stdout: "pipe", stderr: "pipe", env: { ...process.env, OPENAI_API_KEY: "x", GROQ_API_KEY: "x", OPENROUTER_API_KEY: "x", CUSTOM_OPENAI_API_KEY: "x", CUSTOM_OPENAI_BASE_URL: "http://localhost:1", ...env } });
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  return code === 0 ? null : `${out}${err}`;
}

/** Checks the file as it would be saved, and runs its no-cost version. Commands of checks become `true`. */
export async function accepted(flow: Flow): Promise<string | null> {
  const quiet: Flow = { ...flow, steps: Object.fromEntries(Object.entries(flow.steps).map(([k, s]) => [k, s.kind === "check" ? { ...s, command: "bun --version" } : s])) };
  const id = n++;
  const real = join(dir, `${id}.sb`);
  const mock = join(dir, `${id}-mock.sb`);
  writeFileSync(real, toSb(quiet));
  writeFileSync(mock, toSb(quiet, { mock: true }));
  const bad = await sam("check", real);
  if (bad) return `check: ${bad}\n${toSb(quiet)}`;
  const ran = await sam("run", mock, "hola");
  return ran ? `run: ${ran}\n${toSb(quiet, { mock: true })}` : null;
}

/** Fills in what a person would still have to type, so only the shape is under test. */
const filled = (flow: Flow): Flow => ({ ...flow, steps: Object.fromEntries(Object.entries(flow.steps).map(([k, s]) => [k, s.kind === "agent" && !s.prompt.trim() ? { ...s, prompt: "Haz esto: {Entrada.texto}" } : s])) });

const seeded = (seed: number) => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

/** A flow built the way the canvas builds them: presets added one after another, at random places. */
function random(seed: number): Flow {
  const rand = seeded(seed);
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)]!;
  let flow = emptyFlow();
  const size = 2 + Math.floor(rand() * 6);
  for (let i = 0; i < size; i++) {
    const free = Object.values(flow.steps).flatMap((s) => outputs(s.kind).map((o) => ({ id: s.id, out: o.id })));
    flow = insert(flow, pick(presets().map((p) => p.key)), { x: i * 200, y: 0 }, pick(free)).flow;
  }
  return filled(changed(filled(flow), pick));
}

const NAMES = ["if", "value", "Revisor", "revisor", "Año nuevo", "3", "Agente", "OpenAI", "Groq", "Entrada", "elemento", "texto", "mi flujo", "return", "a b", "ab"];

/** What a person does after placing the cards: rename, move to another provider, shape the answers, change a condition, delete. */
function changed(flow: Flow, pick: <T>(list: T[]) => T): Flow {
  for (let i = 0; i < 6; i++) {
    const steps = Object.values(flow.steps).filter((s) => s.id !== "start");
    if (!steps.length) break;
    const step = pick(steps);
    const what = pick(["rename", "provider", "fields", "condition", "delete", "none"]);
    if (what === "rename") {
      const name = pick(NAMES);
      // the editor refuses a name another card has
      if (!steps.some((s) => s.name === name) && name !== "Entrada") flow = rename(flow, step.id, name);
    }
    else if (what === "provider" && step.kind === "agent") flow = migrate(flow, [step.id], pick(PROVIDERS).id);
    else if (what === "fields" && step.kind === "agent") {
      const extra = field(pick(NAMES), pick(["string", "number", "boolean", "choice", "object"] as const), { list: pick([true, false]), options: ["sí", 'no "quiero"'], fields: [field("dentro", "string"), field("if", "number")] });
      if (!step.fields.some((f) => fieldName(f.name) === fieldName(extra.name))) flow = patch(flow, step.id, { fields: [...step.fields, extra] });
    } else if (what === "condition" && (step.kind === "if" || step.kind === "repeat")) {
      const data = dataFor(flow, step.id);
      if (data.length) {
        const datum = pick(data);
        flow = patch(flow, step.id, { cond: { ref: datum.ref, op: pick(datum.type === "boolean" ? (["true", "false"] as const) : datum.type === "number" ? ([">", "<", "==", "!="] as const) : (["==", "!="] as const)), value: datum.type === "number" ? "3" : 'algo "raro" ${x}' } });
      }
    } else if (what === "delete") flow = remove(flow, step.id);
  }
  return flow;
}

const check = async (flows: [string, Flow][]) => {
  const failures: string[] = [];
  let tried = 0;
  const queue = flows.filter(([, f]) => problems(f).length === 0);
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let item = queue.pop(); item; item = queue.pop()) {
      tried++;
      const error = await accepted(item[1]);
      if (error) failures.push(`## ${item[0]}\n${error}`);
    }
  }));
  console.log(`tried ${tried}`);
  if (failures.length) console.log(`${failures.length} of ${tried} failed\n${failures.slice(0, Number(process.env.SHOW ?? 3)).join("\n")}`);
  expect(failures.length).toBe(0);
  return tried;
};

describe("a flow with nothing left to fill in runs", () => {
  test("the three starting flows", async () => {
    expect(await check(STARTERS.map((s) => [s.key, starter(s.key)]))).toBe(3);
  }, 60_000);

  test("every kind of card, on its own and inside each container", async () => {
    const flows: [string, Flow][] = [];
    for (const { key } of presets()) {
      flows.push([key, filled(insert(emptyFlow(), key, { x: 200, y: 0 }, { id: "start", out: "next" }).flow)]);
      for (const outer of ["each", "repeat", "if"] as const) {
        let flow = emptyFlow();
        let from = { id: "start", out: "next" };
        if (outer !== "repeat") {
          const source = insert(flow, outer === "each" ? "plan" : "review", { x: 200, y: 0 }, from);
          flow = source.flow;
          from = { id: source.id, out: "next" };
        }
        const made = insert(flow, outer, { x: 400, y: 0 }, from);
        const inner = insert(made.flow, key, { x: 600, y: 0 }, { id: made.id, out: outer === "if" ? "yes" : "body" });
        flows.push([`${key} inside ${outer}`, filled(inner.flow)]);
      }
    }
    expect(await check(flows)).toBeGreaterThan(30);
  }, 180_000);

  test("names and texts a person may type", async () => {
    const odd = ["Revisión final", "flow", "if", "return", "check", "agent", "schema", "for", "loop", "Entrada", "2 pasos", "Ñandú", "a-b", "resultado", "input", "true", "Step", "Mock", "Worktree", "OpenAI"];
    const flows: [string, Flow][] = odd.map((name) => {
      const made = insert(emptyFlow(), "review", { x: 200, y: 0 }, { id: "start", out: "next" });
      const then = insert(made.flow, "summary", { x: 400, y: 0 }, { id: made.id, out: "next" });
      return [`named ${name}`, rename(then.flow, made.id, name)];
    });
    for (const prompt of ['Di "hola" y `adiós`', "Cuesta ${precio} \\ fin", "una línea\ny otra", "{no es un dato}", "emoji 🎉 {Entrada.texto}"]) {
      const made = insert(emptyFlow(), "ai-claude", { x: 200, y: 0 }, { id: "start", out: "next" });
      flows.push([`prompt ${prompt}`, patch(made.flow, made.id, { prompt })]);
    }
    for (const name of ["if", "return", "value", "ok", "class", "2 cosas", "for", "Año"]) {
      const made = insert(emptyFlow(), "ai-claude", { x: 200, y: 0 }, { id: "start", out: "next" });
      const read = insert(patch(made.flow, made.id, { prompt: "Haz: {Entrada.texto}", fields: [field(name, "string"), field("aprobado", "boolean")] }), "ai-claude", { x: 400, y: 0 }, { id: made.id, out: "next" });
      flows.push([`field ${name}`, patch(read.flow, read.id, { prompt: `Lee {${read.flow.steps[made.id]!.name}.${name}}` })]);
    }
    await check(flows);
  }, 120_000);

  test("flows put together at random", async () => {
    const flows: [string, Flow][] = Array.from({ length: Number(process.env.FLOWS ?? 150) }, (_, i) => [`seed ${i}`, random(i + 1)]);
    expect(await check(flows)).toBeGreaterThan(30);
  }, 300_000);
});

describe("a prompt edited by choosing what it receives", () => {
  test("writes the interpolation and runs", async () => {
    const first = insert(emptyFlow(), "ai-claude", { x: 200, y: 0 }, { id: "start", out: "next" });
    const shaped = patch(first.flow, first.id, { prompt: choose("", "Entrada.texto"), fields: [field("titulo", "string"), field("aprobado", "boolean")] });
    const then = insert(shaped, "ai-claude", { x: 400, y: 0 }, { id: first.id, out: "next" });
    const name = then.flow.steps[first.id]!.name;
    const flow = patch(then.flow, then.id, { prompt: toggleAll("Lee esto", [`${name}.titulo`, `${name}.aprobado`]) });
    expect(toSb(flow)).toMatch(/\$\{[^}]*titulo[^}]*\}/);
    expect(toSb(flow)).toMatch(/\$\{[^}]*aprobado[^}]*\}/);
    expect(await accepted(flow)).toBeNull();
  }, 30_000);
});

const SECRETS = { document: "001-7654321-9", phones: ["809-555-0142", "829-555-0177"] };

/** An OpenAI-compatible server that always answers with the secrets, and keeps what it was sent. */
function fakeModel(answer: object = SECRETS) {
  const sent: string[] = [];
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      sent.push(await request.text());
      return Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] });
    },
  });
  return { sent, url: `http://127.0.0.1:${server.port}/v1`, stop: () => server.stop(true) };
}

/** Two agents on one's own server: the first answers private data, the second reads it. */
function privateFlow(): Flow {
  const first = insert(emptyFlow(), "ai-claude", { x: 200, y: 0 }, { id: "start", out: "next" });
  const then = insert(first.flow, "ai-claude", { x: 400, y: 0 }, { id: first.id, out: "next" });
  const moved = migrate(then.flow, [first.id, then.id], "custom");
  const fields = [field("document", "string", { private: true }), field("phones", "string", { list: true, private: true })];
  const shaped = patch(moved, first.id, { prompt: "Extrae: {Entrada.texto}", fields });
  const name = shaped.steps[first.id]!.name;
  return patch(shaped, then.id, { prompt: `Lee {${name}.document} y {${name}.phones}` });
}

describe("a flow with private fields", () => {
  test("is accepted, and the later model gets placeholders instead of the values", async () => {
    const model = fakeModel();
    const file = join(dir, "private.sb");
    writeFileSync(file, toSb(privateFlow()));
    try {
      expect(await sam("check", file)).toBeNull();
      expect(await samWith({ CUSTOM_OPENAI_BASE_URL: model.url }, "run", file, "hola")).toBeNull();
    } finally {
      model.stop();
    }
    expect(model.sent).toHaveLength(2);
    for (const secret of [SECRETS.document, ...SECRETS.phones]) expect(model.sent[1]).not.toContain(secret);
    expect(new Set(model.sent[1]!.match(/<\w+_\d+>/g)).size).toBe(3);
  }, 30_000);

  test("hides a private text inside a list of objects, and still sends the public one", async () => {
    const model = fakeModel({ people: [{ name: "Ana Publica", document: SECRETS.document }] });
    const flow = privateFlow();
    const [first, then] = Object.values(flow.steps).filter((s) => s.kind === "agent");
    const inside = [field("name", "string"), field("document", "string", { private: true })];
    const shaped = patch(flow, first!.id, { fields: [field("people", "object", { list: true, fields: inside })] });
    const file = join(dir, "private-nested.sb");
    writeFileSync(file, toSb(patch(shaped, then!.id, { prompt: `Lee {${first!.name}.people}` })));
    try {
      expect(await sam("check", file)).toBeNull();
      expect(await samWith({ CUSTOM_OPENAI_BASE_URL: model.url }, "run", file, "hola")).toBeNull();
    } finally {
      model.stop();
    }
    expect(model.sent).toHaveLength(2);
    expect(model.sent[1]).toContain("Ana Publica");
    expect(model.sent[1]).not.toContain(SECRETS.document);
    expect(model.sent[1]).toMatch(/<\w+_\d+>/);
  }, 30_000);
});

describe("an agent with a chosen key profile", () => {
  test("is still a flow sam accepts, alone or next to one with the usual key", async () => {
    const first = filled(insert(emptyFlow(), "review", { x: 200, y: 0 }, { id: "start", out: "next" }).flow);
    const two = filled(insert(first, "summary", { x: 400, y: 0 }, { id: Object.keys(first.steps).at(-1)!, out: "next" }).flow);
    const [one, other] = Object.values(two.steps).filter((s) => s.kind === "agent");
    const on = (s: typeof one, extra: object) => ({ ...s!, provider: "openai" as const, model: "gpt-5", ...extra });
    const flow = { ...two, steps: { ...two.steps, [one!.id]: on(one, { profile: { of: "openai", name: "Work" } }), [other!.id]: on(other, {}) } };
    expect(await accepted(flow)).toBeNull();
  }, 30_000);
});
