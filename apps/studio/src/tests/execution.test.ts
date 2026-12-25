// A real run, told with the lines sam prints: what the person sees and what is asked of the keychain.
import { describe, expect, test } from "bun:test";
import { insert } from "../core/compose";
import { quotaLines, readEvent, shortTokens, spendingCap } from "../core/events";
import { emptyFlow } from "../core/presets";
import { standInOf, standInsFor } from "../core/limits";
import { filesBy, merge, readBranch } from "../state/branches";
import { starter } from "../core/compose";
import { sharing } from "../core/sb";
import { cardsByBlock, keysNeeded, toSb } from "../core/sb";
import { follow } from "../state/execution";
import { providerOf, runnable, useInstalled, atLevel, levelsOf, oneEach, parts, repeated } from "../core/providers";
import { type Flow, type Step } from "../core/types";
import { setLanguage } from "../menu/i18n";

setLanguage("es");

const one = (extra: Partial<Step> = {}): { flow: Flow; id: string } => {
  const made = insert(emptyFlow(), "review", { x: 200, y: 0 }, { id: "start", out: "next" });
  return { id: made.id, flow: { ...made.flow, steps: { ...made.flow.steps, [made.id]: { ...made.flow.steps[made.id]!, ...extra } } } };
};

describe("what sam prints", () => {
  test("a step's answer, its error and the cost are read; other lines are ignored", () => {
    expect(readEvent('{"type":"step:end","name":"A","ok":false,"error":{"code":"X","message":"no"},"usage":{"costUsd":0.01}}')).toEqual({ type: "step:end", name: "A", ok: false, output: undefined, error: "no", cost: 0.01 });
    expect(readEvent('{"type":"mark","node":"n","phase":"then"}')).toBeNull();
    expect(readEvent("not json")).toBeNull();
  });
  test("its names lead back to the cards", () => {
    const { flow, id } = one();
    expect(Object.values(cardsByBlock(flow))).toContain(id);
  });
});

describe("the keys of a run", () => {
  test("only the providers the flow uses, with the chosen profile in its own variable", () => {
    expect(keysNeeded(one({ provider: "ollama" }).flow)).toEqual([]);
    expect(keysNeeded(one({ provider: "openai", profile: { of: "openai", name: "Work" } }).flow)).toEqual([{ variable: "OPENAI_API_KEY_WORK", provider: "openai", base: "OPENAI_API_KEY", profile: "Work" }]);
  });
});

describe("the cap shown before spending", () => {
  test("adds Claude's budgets and counts repetitions", () => {
    expect(spendingCap(one({ provider: "claude", budget: 0.25 }).flow)).toEqual({ usd: 0.25, open: false });
    expect(spendingCap(one({ provider: "openai" }).flow).usd).toBe(0);
    const loop = insert(emptyFlow(), "repeat", { x: 200, y: 0 }, { id: "start", out: "next" });
    const inside = insert(loop.flow, "review", { x: 400, y: 0 }, { id: loop.id, out: "body" });
    const agents = Object.values(inside.flow.steps).filter((s) => s.kind === "agent");
    expect(spendingCap(inside.flow).usd).toBe(Math.round(agents.reduce((sum, a) => sum + a.budget, 0) * (inside.flow.steps[loop.id]!.rounds) * 100) / 100);
  });
});

test("a failed run shows why, not the failed step as if it were the result", () => {
  const { flow } = one();
  const got = follow(flow)({ type: "run:end", ok: false, result: { ok: false, error: { message: "failed schema validation" } }, error: "", cost: null }, { entries: [], wires: [], cost: 0 });
  expect(got).toMatchObject({ done: true, result: "", error: "failed schema validation" });
});

test("local tools offer what they really have, and say what they cannot run", () => {
  useInstalled({ ollama: ["someone/commit-writer:mini", "llama3.2:1b"], opencode: ["opencode-go/kimi-k3"] });
  expect(providerOf("ollama").models.map((m) => m.id)).toEqual(["llama3.2:1b", "someone/commit-writer:mini"]);
  expect(providerOf("opencode").models.map((m) => m.id)).toEqual(["default", "opencode-go/kimi-k3"]);
  const have = { ollama: ["llama3.2:1b", "qwen3:latest"], opencode: ["opencode-go/kimi-k3"] };
  expect([runnable("ollama", "llama3.2", have), runnable("ollama", "qwen3", have), runnable("opencode", "default", have), runnable("opencode", "x/y", have)]).toEqual([false, true, true, false]);
  // Claude Code lists nothing, and a tool that could not be asked blocks nothing
  expect(runnable("claude", "sonnet", have) && runnable("ollama", "anything", {})).toBe(true);
});

test("OpenCode's usual model is not written as if it were a model's name", () => {
  const sb = toSb(one({ provider: "opencode", model: "default" }).flow);
  expect(sb).toContain("runner: opencode");
  expect(sb).not.toContain("default");
});

describe("the branches of a run", () => {
  const change = (branch: string, files = 0) => ({ path: `/tmp/${branch}`, branch, base: "abc1234", commits: [], steps: [], pending: [], files: Array.from({ length: files }, () => ({ path: "a", status: "M", added: 1, removed: 0 })) });
  test("say whose they are", () => {
    expect(readBranch("sam/agent-Agente_Claude-1700000000000-ab12cd")).toEqual({ agent: "Agente_Claude", at: 1700000000000, run: false });
  });
  test("an old copy shows only if it holds something, a new one from the start", () => {
    const got = merge([], [change("sam/agent-A-50-x"), change("sam/agent-B-60-x", 1), change("sam/agent-C-200-x")], 100);
    expect(got.map((b) => [b.agent, b.fresh])).toEqual([["B", false], ["C", true]]);
  });
  test("what was applied stays drawn after git has forgotten it", () => {
    const [drawn] = merge([], [change("sam/agent-A-200-x", 1)], 100);
    expect(merge([{ ...drawn!, fate: "applied" }], [], 100)).toHaveLength(1);
  });
});

test("on the run's one branch, each agent is shown what it committed, and the one working also what is loose", () => {
  const file = (path: string) => ({ path, status: "M", added: 1, removed: 0 });
  const change = { path: "/tmp/x", branch: "sam/run-5-ab", base: "a", commits: [], files: [file("a"), file("b"), file("c")], steps: [{ agent: "Writer", files: ["a"] }, { agent: "Fixer", files: ["b"] }], pending: ["c"] };
  expect(readBranch(change.branch)).toEqual({ agent: "", at: 5, run: true });
  expect(filesBy(change, "Writer", false).map((f) => f.path)).toEqual(["a"]);
  expect(filesBy(change, "Fixer", true).map((f) => f.path)).toEqual(["b", "c"]);
  expect(merge([], [change], 0)[0]!.agent).toBe("Writer y Fixer");
});

test("once one agent writes, every Claude Code agent and check works together", () => {
  const flow = starter("fix");
  expect(sharing(flow).map((s) => s.name)).toEqual(["Revisor", "Corrector"]);
  const reads = { ...flow, steps: Object.fromEntries(Object.entries(flow.steps).map(([id, s]) => [id, { ...s, writes: "" }])) };
  expect(sharing(reads)).toEqual([]);
});

test("tokens are every kind added up, and the quota is read row by row", () => {
  const usage = '{"inputTokens":10,"outputTokens":2,"cacheReadTokens":5,"cacheWriteTokens":1,"reasoningTokens":3}';
  expect(readEvent(`{"type":"step:end","name":"A","ok":true,"usage":${usage}}`)).toMatchObject({ tokens: 21 });
  expect(readEvent(`{"type":"run:end","ok":true,"usage":{"totals":${usage}}}`)).toMatchObject({ tokens: 21 });
  expect([shortTokens(900), shortTokens(12755), shortTokens(250_000)]).toEqual(["900", "12.8k", "250k"]);
  expect(quotaLines("Gemini Models\tWeekly Limit Remaining\t84%\t2026-12-30T18:42:10Z\nsomething else")).toEqual(["Gemini Models · 84% (Weekly Limit Remaining)"]);
});

test("Antigravity offers the models agy lists, after the person's own", () => {
  useInstalled({ antigravity: ["gemini-4-hydrogen-low"] });
  expect(providerOf("antigravity").models.map((x) => [x.id, x.short, x.label])).toEqual([["default", expect.any(String), expect.any(String)], ["gemini-4-hydrogen-low", "4-hydrogen", "low"]]);
  expect(runnable("antigravity", "default", { antigravity: ["a"] })).toBe(true);
  expect(runnable("antigravity", "gone", { antigravity: ["a"] })).toBe(false);
});

test("each Antigravity model is offered once, and its levels apart", () => {
  useInstalled({ antigravity: ["gemini-helium-high", "gemini-helium-low", "gemini-helium-medium", "gemini-4-hydrogen-xhigh"] });
  const all = providerOf("antigravity").models;
  expect(oneEach(all).map((x) => x.id)).toEqual(["default", "gemini-4-hydrogen-xhigh", "gemini-helium-medium"]);
  expect(levelsOf(all, "helium").map((x) => x.level)).toEqual(["low", "medium", "high"]);
  expect(atLevel(all, "helium", "xhigh").id).toBe("gemini-helium-medium");
});

test("models that share a name are told apart by their tag", () => {
  useInstalled({ ollama: ["llama3.2:1b", "llama3.2:3b"], antigravity: ["gemini-helium-high", "gemini-helium-low"] });
  expect(providerOf("antigravity").models.slice(1).map(parts)).toEqual([{ name: "helium", tag: "low" }, { name: "helium", tag: "high" }]);
  expect(providerOf("ollama").models.map((x) => parts(x).tag)).toEqual(["1b", "3b"]);
  expect(repeated(providerOf("ollama").models)).toBe(true);
});

test("a stand-in is written with the same permissions and its own limit, and only where allowed", () => {
  const { flow, id } = one({ provider: "claude", writes: "src/**", tokenLimit: 40000, standIn: { provider: "antigravity", model: "default", limit: 20000, atLimit: "warn" } });
  const sb = toSb(flow);
  expect(sb).toContain("token_limit: 40000,");
  expect(sb).toMatch(/fallback: \w+_backup,/);
  expect(sb).toContain('on_token_limit: "warn",');
  expect(sb.match(/allow_paths: "src\/\*\*"/g)).toHaveLength(2);
  expect(standInsFor(flow.steps[id]!)).not.toContain("opencode");
  expect(standInsFor(flow.steps[id]!)).not.toContain("openai");
  expect(standInOf({ ...flow.steps[id]!, provider: "openai", writes: "" })).toBeUndefined();
});

test("what an agent does is read from its event", () => {
  expect(readEvent('{"type":"step:activity","name":"A","activity":{"kind":"tool","text":"Read a.txt"}}')).toEqual({ type: "step:activity", name: "A", activity: { kind: "tool", text: "Read a.txt" } });
});
