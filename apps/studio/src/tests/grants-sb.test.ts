// What a card may do, as written in the `.sb`: edition 2027 denies commands and the web unless the card grants them.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { example, insert, starter, STARTERS, upgrade } from "../core/compose";
import { patch } from "../core/graph";
import { migrate } from "../core/migrate";
import { emptyFlow } from "../core/presets";
import type { ProviderId } from "../core/providers";
import { cardsByBlock, toSb } from "../core/sb";
import type { Flow, Step } from "../core/types";
import { tr } from "../i18n";
import { setLanguage } from "../menu/i18n";

setLanguage("es");

const CLI = join(import.meta.dir, "../../../../packages/cli/src/cli.ts");
const dir = mkdtempSync(join(tmpdir(), "sam-studio-grants-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
let files = 0;

async function sam(...args: string[]): Promise<string | null> {
  const env = { ...process.env, OPENAI_API_KEY: "x" };
  const proc = Bun.spawn(["bun", CLI, ...args], { cwd: dir, stdout: "pipe", stderr: "pipe", env });
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  return code === 0 ? null : `${out}${err}`;
}

function save(source: string): string {
  const path = join(dir, `${files++}.sb`);
  writeFileSync(path, source);
  return path;
}

/** The saved file passes `sam check`, and its no-cost version runs. */
async function expectAccepted(flow: Flow) {
  expect(await sam("check", save(toSb(flow)))).toBeNull();
  expect(await sam("run", save(toSb(flow, { mock: true })), "hola")).toBeNull();
}

type Card = { flow: Flow; id: string };

/** A flow with one agent card after the start. */
function card(provider: ProviderId, extra: Partial<Step> = {}, base: Flow = emptyFlow()): Card {
  const made = insert(base, "ai-claude", { x: 200, y: 0 }, { id: "start", out: "next" });
  const model = provider === "claude" ? "sonnet" : provider === "openai" ? "gpt-5" : "default";
  return { flow: patch(made.flow, made.id, { provider, model, prompt: "Haz esto", ...extra }), id: made.id };
}

const blockName = ({ flow, id }: Card) => Object.entries(cardsByBlock(flow)).find(([name, of]) => of === id && !name.endsWith("_backup"))![0];

/** The lines inside one `agent` block. */
function agent(source: string, name: string): string {
  const found = new RegExp(`^agent ${name} \\{\\n([\\s\\S]*?)^\\}`, "m").exec(source);
  expect(found).not.toBeNull();
  return found![1]!;
}

const written = (c: Card) => agent(toSb(c.flow), blockName(c));
const count = (text: string, part: string) => text.split(part).length - 1;
const noCommands = () => JSON.stringify(tr("no-commands"));

/** A flow as an earlier Studio saved it. */
function oldFlow(): Flow {
  const { edition: _, ...old } = emptyFlow();
  return old as Flow;
}

describe("new flows declare edition 2027", () => {
  const expectEdition = (flow: Flow) => {
    expect(flow.edition).toBe("2027");
    expect(toSb(flow).startsWith('edition "2027"\n')).toBe(true);
    expect(toSb(flow, { mock: true }).startsWith('edition "2027"\n')).toBe(true);
  };

  test("the empty flow", () => expectEdition(emptyFlow()));

  test("every starter and every example, also migrated", () => {
    for (const { key } of STARTERS) {
      expectEdition(starter(key));
      for (const who of [null, "claude", "antigravity", "opencode"]) expectEdition(example(key, who));
    }
  });
});

describe("a flow saved without an edition", () => {
  test("stays without it after upgrade and edits", () => {
    expect(emptyFlow().edition).toBe("2027");
    const { flow, id } = card("claude", { writes: "**" }, oldFlow());
    const after = patch(migrate(upgrade(flow), [id], "antigravity"), id, { prompt: "Otra cosa" });
    expect(after.edition).toBeUndefined();
    expect(toSb(after)).not.toContain("edition");
  });

  test("writes its agent as before, even with commands and web set", () => {
    expect(emptyFlow().edition).toBe("2027");
    const c = card("claude", { writes: "**", commands: true, web: true }, oldFlow());
    expect(written({ ...c, flow: upgrade(c.flow) })).toBe(
      [
        "  runner: claude,",
        '  model: "sonnet",',
        '  workspace: ".",',
        `  system_prompt: ${noCommands()},`,
        "  capabilities: [Worktree],",
        '  permission_mode: "acceptEdits",',
        '  permissions { allow_writes: true, allow_paths: "**" },',
        `  max_budget_usd: ${c.flow.steps[c.id]!.budget},`,
        "  timeout: 300",
        "",
      ].join("\n"),
    );
    expect(toSb(c.flow)).toBe(toSb(patch(c.flow, c.id, { commands: false, web: false })));
  });

  test("an OpenCode card is written as before", () => {
    expect(emptyFlow().edition).toBe("2027");
    const c = card("opencode", { commands: true, web: true }, oldFlow());
    expect(written(c)).toBe('  runner: opencode,\n  workspace: ".",\n  timeout: 300\n');
  });
});

describe("grants in a 2027 flow", () => {
  test("none granted writes neither permission", () => {
    for (const who of ["claude", "antigravity", "opencode"] as const) {
      const source = toSb(card(who, { writes: who === "opencode" ? "" : "**" }).flow);
      expect(source.startsWith('edition "2027"\n')).toBe(true);
      expect(source).not.toContain("allow_commands");
      expect(source).not.toContain("allow_web");
    }
  });

  for (const who of ["claude", "antigravity"] as const) {
    test(`${who} changing files with commands on`, async () => {
      const c = card(who, { writes: "**", commands: true });
      const block = written(c);
      for (const part of ["allow_writes: true", 'allow_paths: "**"', "allow_commands: true"]) expect(block).toContain(part);
      expect(count(block, "permissions {")).toBe(1);
      expect(block).not.toContain(noCommands());
      await expectAccepted(c.flow);
    });

    test(`${who} without the commands grant is still told it has none`, () => {
      const c = card(who, { writes: "**" });
      expect(c.flow.edition).toBe("2027");
      expect(written(c)).toContain(noCommands());
    });
  }

  // OpenCode cannot change files in Studio, so it can never be granted commands
  test("opencode writes no writing or commands permission", async () => {
    const c = card("opencode", { writes: "**", commands: true });
    expect(c.flow.edition).toBe("2027");
    expect(written(c)).not.toContain("allow_writes");
    expect(written(c)).not.toContain("allow_commands");
    await expectAccepted(c.flow);
  });

  for (const who of ["claude", "antigravity", "opencode"] as const) {
    test(`web on a read-only ${who} card`, async () => {
      const c = card(who, { web: true });
      expect(written(c)).toContain("allow_web: true");
      expect(written(c)).toContain('permission_mode: "plan"');
      expect(written(c)).not.toContain("allow_writes");
      await expectAccepted(c.flow);
    });
  }

  for (const who of ["claude", "antigravity"] as const) {
    test(`web on a file-changing ${who} card`, async () => {
      const c = card(who, { writes: "**", web: true });
      expect(written(c)).toContain("allow_web: true");
      expect(written(c)).toContain("allow_writes: true");
      expect(written(c)).not.toContain("allow_commands");
      expect(count(written(c), "permissions {")).toBe(1);
      await expectAccepted(c.flow);
    });
  }

  test("commands on a card that may not change files are not written", async () => {
    const c = card("claude", { commands: true });
    expect(c.flow.edition).toBe("2027");
    expect(toSb(c.flow)).not.toContain("allow_commands");
    await expectAccepted(c.flow);
  });

  test("the permission to write loop notes does not enable commands", async () => {
    const loop = starter("loop");
    const repeat = Object.values(loop.steps).find((s) => s.kind === "repeat")!;
    let flow = patch(loop, repeat.id, { memory: true });
    for (const s of Object.values(loop.steps).filter((x) => x.kind === "agent")) flow = patch(flow, s.id, { writes: "", commands: true, prompt: "Haz esto" });
    expect(flow.edition).toBe("2027");
    expect(toSb(flow)).toContain("PENDIENTE.md");
    expect(toSb(flow)).toContain("allow_writes: true");
    expect(toSb(flow)).not.toContain("allow_commands");
    await expectAccepted(flow);
  });
});

describe("stand-ins and agents online", () => {
  const standIn = (provider: ProviderId, model: string) => ({ tokenLimit: 1000, standIn: { provider, model, limit: 1000 } });

  test("a local stand-in gets the grants of its step", async () => {
    const c = card("claude", { writes: "**", commands: true, web: true, ...standIn("antigravity", "default") });
    const backup = agent(toSb(c.flow), `${blockName(c)}_backup`);
    expect(backup).toContain("allow_commands: true");
    expect(backup).toContain("allow_web: true");
    await expectAccepted(c.flow);
  });

  test("an HTTP stand-in gets none", async () => {
    const c = card("claude", { web: true, ...standIn("openai", "gpt-5") });
    expect(written(c)).toContain("allow_web: true");
    expect(agent(toSb(c.flow), `${blockName(c)}_backup`)).not.toContain("allow_");
    await expectAccepted(c.flow);
  });

  test("an HTTP agent gets none", async () => {
    const c = card("openai", { writes: "**", commands: true, web: true });
    expect(c.flow.edition).toBe("2027");
    expect(written(c)).not.toContain("allow_");
    await expectAccepted(c.flow);
  });
});

/** Both switches on, on every agent card, whether or not it can use them. */
function grantAll(flow: Flow): Flow {
  const agents = Object.values(flow.steps).filter((s) => s.kind === "agent");
  return agents.reduce((made, s) => patch(made, s.id, { commands: true, web: true }), flow);
}

describe("grants that must not leak or break the file", () => {
  test("every starter and example stays accepted with every switch on", async () => {
    const flows = STARTERS.flatMap(({ key }) => [starter(key), example(key, "antigravity"), example(key, "opencode")]);
    const refused = await Promise.all(flows.map((flow) => sam("check", save(toSb(grantAll(flow))))));
    expect(refused.filter(Boolean)).toEqual([]);
  }, 60_000);

  test("a stand-in that cannot change files gets no commands", async () => {
    const standIn = { provider: "opencode" as const, model: "default", limit: 1000 };
    const c = card("claude", { writes: "**", commands: true, tokenLimit: 1000, standIn });
    const backup = agent(toSb(c.flow), `${blockName(c)}_backup`);
    expect(backup).not.toContain("allow_commands");
    expect(backup).not.toContain("allow_writes");
    await expectAccepted(c.flow);
  });

  test("a card moved to a provider that cannot change files loses its commands", async () => {
    const c = card("claude", { writes: "**", commands: true });
    const moved = migrate(c.flow, [c.id], "opencode");
    expect(toSb(moved)).not.toContain("allow_commands");
    await expectAccepted(moved);
  });

  test("the stand-in of a read-only card that keeps loop notes gets no commands", async () => {
    const loop = starter("loop");
    const repeat = Object.values(loop.steps).find((s) => s.kind === "repeat")!;
    const standIn = { provider: "antigravity" as const, model: "default", limit: 1000 };
    let flow = patch(loop, repeat.id, { memory: true });
    for (const s of Object.values(loop.steps).filter((x) => x.kind === "agent")) flow = patch(flow, s.id, { writes: "", commands: true, tokenLimit: 1000, standIn });
    expect(toSb(flow)).toContain("_backup");
    expect(toSb(flow)).not.toContain("allow_commands");
    await expectAccepted(flow);
  });
});
