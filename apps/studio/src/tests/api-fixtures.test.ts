// Builders shared by the api card tests; it holds no tests of its own.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { insert } from "../core/compose";
import { patch, rename } from "../core/graph";
import { emptyFlow, inputRef } from "../core/presets";
import { problems } from "../core/rules";
import type { Field } from "../core/schema";
import type { Flow, Step } from "../core/types";

export type Api = NonNullable<Step["api"]>;

const CLI = join(import.meta.dir, "../../../../packages/cli/src/cli.ts");

export const input = () => `{${inputRef()}}`;

/** Adds an api card after `from`, under a name of its own. */
export function addApi(flow: Flow, name: string, api: Partial<Api>, fields: Field[] = [], from = "start"): { flow: Flow; id: string } {
  const made = insert(flow, "api", { x: 200, y: 0 }, { id: from, out: "next" });
  const set = patch(made.flow, made.id, { api: { method: "GET", url: "https://example.com/a", ...api }, fields });
  return { flow: rename(set, made.id, name), id: made.id };
}

export const one = (api: Partial<Api>, fields: Field[] = []) => addApi(emptyFlow(), "Uno", api, fields);

export const problemsOf = (flow: Flow, id: string) => problems(flow).filter((p) => p.id === id).map((p) => p.text);

export const declarations = (sb: string) => [...sb.matchAll(/^api \w+/gm)].length;

export const calls = (sb: string) => [...sb.matchAll(/\bcall \w+\(/g)].length;

/** A temporary folder where `.sb` files are written and given to the real `sam`. */
export function workshop() {
  const dir = mkdtempSync(join(tmpdir(), "sam-studio-api-"));
  let files = 0;
  const sam = async (source: string, args: (path: string) => string[], env: Record<string, string> = {}) => {
    const path = join(dir, `${files++}.sb`);
    writeFileSync(path, source);
    const proc = Bun.spawn(["bun", CLI, ...args(path)], { cwd: dir, stdout: "pipe", stderr: "pipe", env: { ...process.env, NO_PROXY: "127.0.0.1,localhost", ...env } });
    const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
    return { out: `${out}\n${err}`, code };
  };
  const check = async (source: string): Promise<string | null> => {
    const done = await sam(source, (path) => ["check", path]);
    return done.code === 0 ? null : done.out;
  };
  return { sam, check, remove: () => rmSync(dir, { recursive: true, force: true }) };
}
