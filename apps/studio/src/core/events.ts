// The lines `sam run --events-verbose` prints, as far as the editor needs them. Anything else is ignored.
import { standInOf } from "./limits";
import { bodyOf } from "./graph";
import { type Flow } from "./types";

/** Something a running agent did or wrote. */
export type Activity = { kind: "text" | "thinking" | "tool"; text: string };

export type RunEvent =
  | { type: "step:start"; name: string; prompt: string; worker?: number; node?: string }
  | { type: "step:retry"; name: string; worker?: number; node?: string; reason: string }
  | { type: "step:activity"; name: string; worker?: number; node?: string; activity: Activity }
  | { type: "notice"; kind: "near" | "reached" | "handover" | "over"; agent: string; to: string; used: number; limit: number }
  | { type: "step:end"; name: string; worker?: number; node?: string; ok: boolean; output: unknown; error: string; cost: number | null; tokens?: number }
  | { type: "run:end"; ok: boolean; result: unknown; error: string; cost: number | null; tokens?: number };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const why = (v: unknown): string => (isObj(v) ? str(v.message) || str(v.code) : "");
const costOf = (v: unknown): number | null => {
  const totals = isObj(v) && isObj(v.totals) ? v.totals : v;
  return isObj(totals) && typeof totals.costUsd === "number" ? totals.costUsd : null;
};

/** Every kind of token the report keeps apart, added up as `sam run --report` does. */
const tokensOf = (v: unknown): number => {
  const totals = isObj(v) && isObj(v.totals) ? v.totals : v;
  if (!isObj(totals)) return 0;
  return ["inputTokens", "outputTokens", "cacheReadTokens", "cacheWriteTokens", "reasoningTokens"].reduce((sum, key) => sum + (typeof totals[key] === "number" ? (totals[key] as number) : 0), 0);
};

/** Left out when nothing was spent. */
const spent = (v: unknown): { tokens?: number } => (tokensOf(v) ? { tokens: tokensOf(v) } : {});

export function readEvent(line: string): RunEvent | null {
  let e: unknown;
  try {
    e = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isObj(e)) return null;
  const name = str(e.name);
  // which of several going at once: without it their answers would be mixed up
  const worker = { ...(typeof e.worker === "number" ? { worker: e.worker } : {}), ...(typeof e.node === "string" ? { node: e.node } : {}) };
  if (e.type === "notice" && (e.kind === "near" || e.kind === "reached" || e.kind === "handover" || e.kind === "over")) {
    return { type: e.type, kind: e.kind, agent: str(e.agent), to: str(e.to), used: Number(e.used) || 0, limit: Number(e.limit) || 0 };
  }
  if (e.type === "step:start" && name) return { type: e.type, name, prompt: str(e.prompt), ...worker };
  if (e.type === "step:activity" && name) {
    const a = (e.activity ?? {}) as { kind?: unknown; text?: unknown };
    return { type: e.type, name, activity: { kind: a.kind === "tool" || a.kind === "thinking" ? a.kind : "text", text: str(a.text) }, ...worker };
  }
  if (e.type === "step:retry" && name) return { type: e.type, name, reason: str(e.reason), ...worker };
  if (e.type === "step:end" && name) return { type: e.type, name, ok: e.ok === true, output: e.output, error: why(e.error), cost: costOf(e.usage), ...spent(e.usage), ...worker };
  if (e.type === "run:end") {
    return { type: e.type, ok: e.ok === true, result: e.result, error: why(e.error), cost: costOf(e.usage), ...spent(e.usage) };
  }
  return null;
}

/** The most Claude agents may spend, as written in the file. `open` when something repeats an unknown number of times. */
export function spendingCap(flow: Flow): { usd: number; open: boolean } {
  let usd = 0;
  let open = false;
  for (const s of Object.values(flow.steps)) {
    const paid = [s, standInOf(s)].filter((x) => x?.kind === "agent" && x.provider === "claude").length;
    if (!paid) continue;
    let times = 1;
    for (const loop of Object.values(flow.steps)) {
      if ((loop.kind !== "repeat" && loop.kind !== "each") || !bodyOf(flow, loop.id).includes(s.id)) continue;
      if (loop.kind === "repeat") times *= loop.rounds;
      else open = true;
    }
    usd += s.budget * times * paid;
  }
  return { usd: Math.round(usd * 100) / 100, open };
}

/** `12755` as `12.8k`. */
export const shortTokens = (tokens: number): string => (tokens < 1000 ? String(tokens) : `${(tokens / 1000).toFixed(tokens < 100_000 ? 1 : 0).replace(/\.0$/, "")}k`);

/** The rows of `agy usage` (model, limit, left, when it resets), each as one line to read. */
export const quotaLines = (text: string): string[] =>
  text.split("\n").map((line) => line.split("\t").map((cell) => cell.trim())).filter((cells) => cells.length >= 3 && /%$/.test(cells[2]!)).map((cells) => `${cells[0]} · ${cells[2]} (${cells[1]})`);
