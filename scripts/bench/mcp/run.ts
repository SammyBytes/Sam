/**
 * Measures the same task done four ways with an MCP tool, through the real `sam` CLI and the real model.
 * It spends money: `bun scripts/bench/mcp/run.ts [repetitions] [limit in USD]`.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { codeWord } from "./server";

const REPETITIONS = Number(process.argv[2] ?? 5);
const LIMIT_USD = Number(process.argv[3] ?? 3);
const SIZES = [1, 5];
const MODEL = "sonnet";

const root = path.resolve(import.meta.dir, "../../..");
const cli = path.join(root, "packages/cli/src/cli.ts");
const server = path.join(import.meta.dir, "server.ts").replaceAll("\\", "/");

const ASK = "For each issue, answer one line: its number, its code word, and what fails in a few words.";

const HEAD = `edition "2026"

mcp tracker { command: "bun", args: ["${server}"], tools: [read_issue] }

schema Issue { number: number, title: string, body: string }
`;

const agent = (tools: boolean) => `
agent A {
  runner: claude,
  model: "${MODEL}",
  workspace: ".",${tools ? "\n  capabilities: [tracker.read_issue]," : ""}
  max_budget_usd: 0.5,
  timeout: 250
}
`;

const numbers = (count: number) => Array.from({ length: count }, (_, index) => index + 1);
const reads = (count: number, schema: string) =>
  numbers(count).map((n) => `  let i${n} = tracker.read_issue${schema}(number: ${n})?`).join("\n");
const joined = (count: number) => numbers(count).map((n) => `\${i${n}}`).join("\n");

const VARIANTS: Record<string, (count: number) => string> = {
  "agent uses the tool": (count) =>
    `${HEAD}${agent(true)}\nflow main() {\n  return use unsafe A("Read issues ${numbers(count).join(", ")} with your tool. ${ASK}")\n}\n`,
  "flow reads, sends everything": (count) =>
    `${HEAD}${agent(false)}\nflow main() {\n${reads(count, "")}\n  return use unsafe A(\`${ASK}\n${joined(count)}\`)\n}\n`,
  "flow reads, sends what the schema keeps": (count) =>
    `${HEAD}${agent(false)}\nflow main() {\n${reads(count, "<Issue>")}\n  return use unsafe A(\`${ASK}\n${joined(count)}\`)\n}\n`,
  "flow only, no model": (count) => `${HEAD}\nflow main() {\n${reads(count, "<Issue>")}\n  return i1.title\n}\n`,
};

async function sam(folder: string, ...args: string[]): Promise<string> {
  const child = Bun.spawn([process.execPath, cli, ...args], { cwd: folder, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const [out, errors, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  if (code !== 0) throw new Error(`sam ${args.join(" ")} failed: ${out}${errors}`);
  return out;
}

interface Sample {
  variant: string;
  issues: number;
  tokens: number;
  usd: number;
  seconds: number;
  correct: boolean;
}

async function measure(folder: string, variant: string, issues: number): Promise<Sample> {
  const file = `v${Object.keys(VARIANTS).indexOf(variant)}-${issues}.sb`;
  const metrics = path.join(folder, ".sam/metrics/runs.jsonl");
  rmSync(metrics, { force: true });
  const output = await sam(folder, "run", file);
  const record = JSON.parse(readFileSync(metrics, "utf8").trim()) as { duration_ms: number; steps: { usage: Record<string, number> | null }[] };
  const sum = (key: string) => record.steps.reduce((total, step) => total + (step.usage?.[key] ?? 0), 0);
  const asked = variant === "flow only, no model" ? [] : numbers(issues);
  return {
    variant,
    issues,
    tokens: sum("inputTokens") + sum("outputTokens") + sum("cacheReadTokens") + sum("cacheWriteTokens"),
    usd: sum("costUsd"),
    seconds: record.duration_ms / 1000,
    correct: asked.every((n) => output.toLowerCase().includes(codeWord(n))),
  };
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

function table(samples: Sample[], issues: number): string {
  const rows = Object.keys(VARIANTS).map((variant) => {
    const own = samples.filter((sample) => sample.variant === variant && sample.issues === issues);
    const of = (pick: (sample: Sample) => number) => median(own.map(pick));
    const range = (pick: (sample: Sample) => number, digits: number) => `${Math.min(...own.map(pick)).toFixed(digits)}–${Math.max(...own.map(pick)).toFixed(digits)}`;
    return `| ${variant} | ${Math.round(of((s) => s.tokens)).toLocaleString("en-US")} | ${of((s) => s.usd).toFixed(4)} | ${range((s) => s.usd, 4)} | ${of((s) => s.seconds).toFixed(1)} | ${own.filter((s) => s.correct).length}/${own.length} |`;
  });
  return ["| Way | Tokens (median) | USD (median) | USD (range) | Seconds (median) | Correct |", "|---|---|---|---|---|---|", ...rows].join("\n");
}

const folder = mkdtempSync(path.join(os.tmpdir(), "sam-bench-"));
writeFileSync(path.join(folder, "sam.toml"), "[metrics]\n");
for (const [index, build] of Object.values(VARIANTS).entries()) {
  for (const issues of SIZES) {
    writeFileSync(path.join(folder, `v${index}-${issues}.sb`), build(issues));
    await sam(folder, "mcp", "sync", `v${index}-${issues}.sb`);
  }
}

const samples: Sample[] = [];
let spent = 0;
// one of each per round, so a warm cache helps every way alike
for (let round = 1; round <= REPETITIONS && spent < LIMIT_USD; round++) {
  for (const issues of SIZES) {
    for (const variant of Object.keys(VARIANTS)) {
      const sample = await measure(folder, variant, issues);
      samples.push(sample);
      spent += sample.usd;
      console.log(`round ${round}, ${issues} issue(s), ${variant}: ${sample.tokens} tokens, $${sample.usd.toFixed(4)}, ${sample.correct ? "correct" : "WRONG"}`);
    }
  }
}
rmSync(folder, { recursive: true, force: true });

mkdirSync(path.join(root, "docs/benchmarks"), { recursive: true });
writeFileSync(path.join(root, "docs/benchmarks/mcp-tokens.json"), `${JSON.stringify({ model: MODEL, samples }, null, 1)}\n`);
for (const issues of SIZES) console.log(`\n${issues} issue(s)\n${table(samples, issues)}`);
console.log(`\nspent $${spent.toFixed(2)}`);
