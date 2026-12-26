// Sam Gate: which changed lines have no evidence behind them. See SPEC.md.
import { resolve } from "node:path";
import { ADAPTERS } from "./adapters/registry";
import { check, writePromises } from "./gate";
import { samModels } from "./models";
import { renderReceipt } from "./receipt";
import { change, git } from "./repo";
import { contained, uncontained } from "./sandbox";

const USAGE = `Usage: bun run gate --task <file> [--base origin/main] [--head HEAD] [--repo .] [--out <folder>]
                    [--minutes 10] [--refactor] [--yes] [--unsafe-no-sandbox]

The first run writes the promises and stops: edit them and run the same command again.`;

const DEFAULTS: Record<string, string> = { base: "origin/main", head: "HEAD", repo: "." };
const VALUES = new Set(["task", "base", "head", "repo", "out", "minutes"]);
const FLAGS = new Set(["refactor", "yes", "unsafe-no-sandbox", "help"]);

export function parseOptions(argv: string[]) {
  const values = new Map(Object.entries(DEFAULTS));
  const flags = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i]!.replace(/^--/, "");
    if (FLAGS.has(name)) flags.add(name);
    else if (VALUES.has(name) && argv[i + 1] !== undefined) values.set(name, argv[++i]!);
    else throw new Error(`Unknown or incomplete option: ${argv[i]}\n\n${USAGE}`);
  }
  return { values, flags };
}

export async function main(argv: string[]): Promise<number> {
  const { values, flags } = parseOptions(argv);
  const task = values.get("task");
  if (flags.has("help") || !task) {
    console.log(USAGE);
    return flags.has("help") ? 0 : 2;
  }
  const unsafe = flags.has("unsafe-no-sandbox");
  if (!unsafe && !Bun.which("bwrap")) {
    console.error("Gate runs the branch's code and needs bwrap (Linux) to contain it. See --unsafe-no-sandbox.");
    return 2;
  }
  const repo = resolve(values.get("repo")!);
  const { head, files } = change(repo, values.get("base")!, values.get("head")!);
  const root = git(repo, ["rev-parse", "--show-toplevel"]).trim();
  const out = resolve(values.get("out") ?? `${root}/.sam/gate/${head.slice(0, 7)}`);
  const adapter = ADAPTERS.find((a) => files.some((f) => a.handles(f.path))) ?? ADAPTERS[0]!;
  const fresh = !(await Bun.file(`${out}/promises.md`).exists());
  const promises = await writePromises(await Bun.file(task).text(), out, samModels);
  if (fresh && !flags.has("yes")) {
    console.log(`Promises written to ${promises}\nRead and edit them, then run the same command again.`);
    return 0;
  }
  const receipt = await check({
    repo, out, adapter, base: values.get("base")!, head, refactor: flags.has("refactor"), minutes: Number(values.get("minutes")) || undefined,
    models: samModels, box: unsafe ? uncontained : contained, log: (line) => console.error(`gate: ${line}`),
  });
  const text = renderReceipt(receipt);
  await Bun.write(`${out}/receipt.md`, text);
  console.log(text);
  console.log(`Saved in ${out}`);
  return 0;
}

if (import.meta.main) {
  process.exit(await main(process.argv.slice(2)).catch((error: Error) => {
    console.error(error.message);
    return 1;
  }));
}
