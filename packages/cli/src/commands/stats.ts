import { loadMetricsDirectory } from "@sam-lang/analysis";
import { lastRuns, METRICS_FILE, parseMetrics, summarize, type StepSummary } from "@sam-lang/runtime";
import { defineCommand } from "citty";
import { join, resolve } from "node:path";
import { ExitCode } from "../exitCodes";

function fail(message: string): never {
  console.error(message);
  process.exit(ExitCode.Usage);
}

function parseLast(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (/^\d+$/.test(String(value)) && Number(value) > 0) return Number(value);
  fail("--last needs a whole number above 0: sam stats --last <n>");
}

const percent = (part: number, whole: number) => `${Math.round((part * 100) / whole)}%`;

/** `?` marks a cost nobody reported; `+` a total that is short by some calls. */
function cost(row: StepSummary): string {
  if (row.cost_usd === null) return row.unpriced > 0 ? "?" : "-";
  return `$${row.cost_usd.toFixed(4)}${row.unpriced > 0 ? "+" : ""}`;
}

export function formatStats(rows: readonly StepSummary[]): string {
  const versions = rows.some((row) => row.version !== undefined);
  const table = [
    ["flow", "step", "model", ...(versions ? ["version"] : []), "calls", "ok", "first try", "retries", "avg", "tokens", "cost"],
    ...rows.map((row) => [
      row.flow,
      row.step,
      row.model ?? "-",
      ...(versions ? [row.version ?? "-"] : []),
      String(row.calls),
      percent(row.ok, row.calls),
      percent(row.first_try, row.calls),
      String(row.retries),
      `${(row.avg_ms / 1000).toFixed(1)}s`,
      String(row.tokens),
      cost(row),
    ]),
  ];
  const widths = table[0]!.map((_, column) => Math.max(...table.map((line) => line[column]!.length)));
  return table.map((line) => line.map((cell, column) => cell.padEnd(widths[column]!)).join("  ").trimEnd()).join("\n");
}

export default defineCommand({
  meta: { name: "stats", description: "How the runs of this project went: success, retries, time and cost" },
  args: {
    dir: { type: "positional", required: false, description: "Project folder (default: the current one)" },
    flow: { type: "string", alias: "f", description: "Only this flow" },
    byVersion: { type: "boolean", description: "Separate each Sam version and change of the source file" },
    last: { type: "string", description: "Only the n newest runs of each flow" },
    json: { type: "boolean", description: "Print the summary as JSON" },
  },
  async run({ args }) {
    const last = parseLast(args.last);
    const directory = await loadMetricsDirectory(resolve(args.dir ?? ".")).catch((error: Error) => fail(error.message));
    if (!directory) fail("This project keeps no metrics: add [metrics] to its sam.toml.");

    const file = Bun.file(join(directory, METRICS_FILE));
    const { records, skipped } = parseMetrics((await file.exists()) ? await file.text() : "");
    if (skipped > 0) console.error(`sam: skipped ${skipped} unreadable lines`);

    const matching = args.flow ? records.filter((record) => record.flow === args.flow) : records;
    const selected = last === undefined ? matching : lastRuns(matching, last);
    const rows = summarize(selected, { byVersion: args.byVersion });
    const runs = last === undefined ? records.length : selected.length;
    if (args.json) console.log(JSON.stringify({ runs, steps: rows }));
    else console.log(rows.length === 0 ? "No runs recorded yet." : formatStats(rows));
  },
});
