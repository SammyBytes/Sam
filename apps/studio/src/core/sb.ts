import { resultsOf } from "./results";
import { dataFor, isJudge, pretty } from "./data";
import { meet, next, outputs } from "./graph";
import { everyAgent, standInOf } from "./limits";
import { type ProviderId, providerOf } from "./providers";
import { fieldName, namesOf } from "./names";
import { profileSlug } from "./profiles";
import { NOTES, memoryOf } from "./rules";
import { schemaBlocks } from "./schema";
import { type Flow, type Step } from "./types";
import { tr } from "../i18n";

// a chosen profile is its own `provider` block, with its own variable
const chosen = (s: Step) => (s.profile && s.profile.of === s.provider && !providerOf(s.provider).local ? profileSlug(s.profile.name) : "");
const blockOf = (s: Step) => [providerOf(s.provider).block, chosen(s)].filter(Boolean).join("_");
// an agent still called like its provider would clash with the `provider` block of the same name
const naming = (flow: Flow) => namesOf(flow, everyAgent(flow).flatMap((x) => blockOf(x) || []));
const backup = (block: string) => `${block}_backup`;

/** The card behind each name in the file: what `sam`'s events call the steps. */
export function cardsByBlock(flow: Flow): Record<string, string> {
  const names = naming(flow);
  const own = Object.values(flow.steps).filter((s) => s.kind === "agent" || s.kind === "check").map((s) => [names.block(s.id), s.id]);
  return Object.fromEntries([...own, ...Object.values(flow.steps).filter(standInOf).map((s) => [backup(names.block(s.id)), s.id])]);
}

/**
 * The steps that work on one copy of the project: once any agent changes files, every agent that could
 * change them, and every check, runs there.
 */
export function sharing(flow: Flow): Step[] {
  const steps = Object.values(flow.steps);
  const writers = steps.filter((s) => s.kind === "agent" && providerOf(s.provider).canWrite);
  return writers.some((s) => s.writes) ? [...writers, ...steps.filter((s) => s.kind === "check")] : [];
}

/** A variable the file reads for an HTTP provider, and whose key fills it. Without `profile`, the person's usual one. */
export type Needed = { variable: string; provider: ProviderId; base: string; profile?: string };

export function keysNeeded(flow: Flow): Needed[] {
  const found = new Map<string, Needed>();
  for (const s of everyAgent(flow)) {
    const p = providerOf(s.provider);
    const slug = chosen(s);
    for (const v of p.env) {
      const own = slug && v.name.endsWith("_API_KEY");
      const variable = own ? `${v.name}_${slug}` : v.name;
      found.set(variable, { variable, provider: p.id, base: v.name, ...(own ? { profile: s.profile!.name } : {}) });
    }
  }
  return [...found.values()];
}

/** The question as it goes between quotes in the file, and as `sam` will ask it. */
export const question = (text: string): string => text.replace(/["\\\s]+/g, " ").trim();

/** `mock` swaps every agent for the built-in stand-in: the same flow, no AI and no cost. */
export function toSb(flow: Flow, options: { mock?: boolean; git?: boolean } = {}): string {
  const steps = Object.values(flow.steps);
  // an agent still called like its provider would clash with the `provider` block of the same name
  const names = naming(flow);
  const input = names.input;
  // a repetition with memory gives its steps the instructions, and the permission, that carry the notes over
  const agents = steps.filter((s) => s.kind === "agent").map((s) => {
    const memory = memoryOf(flow, s.id);
    if (memory === "writes") return { ...s, writes: s.writes || NOTES, prompt: `${s.prompt}\n${tr("note-write", { file: NOTES })}` };
    return memory === "reads" ? { ...s, prompt: `${tr("note-read", { file: NOTES })}\n${s.prompt}` } : s;
  });
  const checks = steps.filter((s) => s.kind === "check");
  const ref = (name: string): string => {
    const [step, field] = name.split(".") as [string, string];
    const s = steps.find((x) => x.name === step);
    if (!s) return "true";
    if (s.kind === "start") return input;
    if (s.kind === "each") return field === s.item ? names.item(s.id) : names.value(s.id);
    if (s.kind === "repeat") return `${names.value(s.id)}.value`;
    if (s.kind === "check") return `${names.value(s.id)}.ok`;
    return s.fields.length ? `${names.value(s.id)}.value.${fieldName(field)}` : `${names.value(s.id)}.value`;
  };
  // a `${` typed by the person is text, not a piece of data
  const text = (prompt: string) => "`" + prompt.replace(/[`\\]/g, "").replace(/\$\{/g, "$ {").replace(/\{([^{}]+\.[^{}]+)\}/g, (_, r: string) => "${" + ref(r) + "}") + "`";
  // several pieces of data are handed over as one text, each under its own title
  const handed = (result: string): string => {
    const all = resultsOf(result);
    if (all.length < 2) return all[0] ? ref(all[0]) : input;
    const title = (r: string) => pretty(r).replace(/[`\\]/g, "").replace(/\$\{/g, "$ {");
    return "`" + all.map((r) => `## ${title(r)}\n\${${ref(r)}}`).join("\n\n") + "`";
  };
  const lines: string[] = [];
  for (const a of agents.filter((s) => s.fields.length)) lines.push(...schemaBlocks(`${names.block(a.id)}Answer`, a.fields));
  // once anyone writes, every agent that could works in the run's copy, so each sees what came before
  const copy = agents.some((a) => a.writes && providerOf(a.provider).canWrite) ? ["  capabilities: [Worktree],"] : [];
  /** One `agent` block. `of` is the step it belongs to: a stand-in gets that one's permissions. */
  const declare = (a: Step, block: string, of: Step, extra: string[]) => {
    const p = providerOf(a.provider);
    const own = providerOf(of.provider);
    const model = JSON.stringify(a.model);
    const who = p.local ? [`  runner: ${p.id},`, ...(a.model === "default" ? [] : [`  model: ${model},`]), `  workspace: ".",`] : [`  provider: ${blockOf(a)},`, `  model: ${model},`];
    // Claude Code in `plan` reads any file on the computer; in `dontAsk` it is held to the project's folder
    const reading = a.provider === "claude" ? "dontAsk" : "plan";
    const may = !p.canWrite ? [] : !own.canWrite ? [`  permission_mode: "${reading}",`] : of.writes ? [...copy, `  permission_mode: "acceptEdits",`, `  permissions { allow_writes: true, allow_paths: "${of.writes}" },`] : [...copy, `  permission_mode: "${reading}",`];
    // said up front: an agent that tries to run something is refused, and may then never approve
    const limits = p.canWrite ? [`  system_prompt: ${JSON.stringify(tr("no-commands"))},`] : [];
    lines.push(`agent ${block} {`, ...who, ...limits, ...may, ...(a.provider === "claude" ? [`  max_budget_usd: ${of.budget},`] : []), ...extra, `  timeout: 300`, "}", "");
  };
  const limitOf = (a: Step) => (a.tokenLimit ? [`  token_limit: ${a.tokenLimit},`, ...(a.atLimit === "warn" ? [`  on_token_limit: "warn",`] : [])] : []);
  for (const a of agents) {
    if (options.mock) {
      lines.push(`agent ${names.block(a.id)} {`, "  runner: mock,", '  workspace: "."', "}", "");
      continue;
    }
    const next = standInOf(a);
    if (next) declare(next, backup(names.block(a.id)), a, limitOf(next));
    declare(a, names.block(a.id), a, next ? [`  token_limit: ${a.tokenLimit},`, `  fallback: ${backup(names.block(a.id))},`] : limitOf(a));
  }
  const online = options.mock ? [] : [...new Map(agents.flatMap((a) => [a, ...(standInOf(a) ? [standInOf(a)!] : [])]).filter((a) => !providerOf(a.provider).local).map((a) => [blockOf(a), { p: providerOf(a.provider), block: blockOf(a), slug: chosen(a) }])).values()];
  lines.unshift(...online.flatMap(({ p, block, slug }) => [
    `provider ${block} {`,
    ['  protocol: "openai-compatible"', ...(p.url ? [`  base_url: "${p.url}"`] : []), ...p.env.filter((v) => /_(BASE_URL|API_KEY)$/.test(v.name)).map((v) => `  ${v.name.endsWith("_URL") ? "base_url" : "api_key"}: env("${slug && v.name.endsWith("_API_KEY") ? `${v.name}_${slug}` : v.name}")`), ...(p.strict ? ["  strict_schema: true"] : [])].join(",\n"),
    "}", "",
  ]));
  for (const c of checks) lines.push(`check ${names.block(c.id)} {`, `  run: "${c.command.replace(/"/g, "'")}",`, '  cwd: ".",', '  timeout: 120s', "}", "");
  // a throwaway copy of the repository, one for the whole run
  if (!options.mock && copy.length) lines.unshift("vcs Worktree {", `  provider: ${options.git === false ? "directory" : "git"},`, "  mode: worktree,", "  share: run", "}", "");
  lines.push(`flow ${names.flow}(${input}: string) {`);

  // what a loop hands on: the answer of the last agent in its line
  const made = (loop: Step, otherwise: string): string => {
    let found = otherwise;
    for (let id = next(flow, loop.id, "body"); id; id = next(flow, id, "next")) if (flow.steps[id]!.kind === "agent" && (found === otherwise || !isJudge(flow.steps[id]!))) found = `${names.value(id)}.value`;
    return found;
  };
  const walk = (id: string | undefined, pad: string, stop?: string) => {
    if (!id || id === stop) return;
    let s = flow.steps[id]!;
    if (s.kind === "agent") {
      s = agents.find((a) => a.id === s.id)!;
      const data = dataFor(flow, s.id);
      const feed = s.prompt ? text(s.prompt) : data.length ? ref(data.at(-1)!.ref) : input;
      lines.push(`${pad}let ${names.value(s.id)} = ${s.fields.length ? `use ${names.block(s.id)}<${names.block(s.id)}Answer>` : `use unsafe ${names.block(s.id)}`}(${feed})`);
      // an agent that fails ends the flow with its error, before anything reads an answer that is not there
      lines.push(`${pad}if (!${names.value(s.id)}.ok) {`, `${pad}  return ${names.value(s.id)}`, `${pad}}`);
    } else if (s.kind === "check") lines.push(`${pad}let ${names.value(s.id)} = check ${names.block(s.id)}`);
    else if (s.kind === "approve") {
      const shown = s.result ? ref(s.result) : input;
      // a no ends the flow there, with its reason
      lines.push(`${pad}let ${names.value(s.id)} = approve "${question(s.prompt)}" (${shown})`, `${pad}if (!${names.value(s.id)}.ok) {`, `${pad}  return ${names.value(s.id)}`, `${pad}}`);
    } else if (s.kind === "end") lines.push(`${pad}return ${handed(s.result)}`);
    else if (s.kind === "if") {
      const c = s.cond;
      const left = c.ref ? ref(c.ref) : "true";
      const value = /^-?\d+(\.\d+)?$/.test(c.value) ? c.value : JSON.stringify(c.value);
      const test = !c.ref || c.op === "true" ? left : c.op === "false" ? `!${left}` : `${left} ${c.op} ${value}`;
      const join = meet(flow, s.id) ?? stop;
      lines.push(`${pad}if (${test}) {`);
      walk(next(flow, id, "yes"), pad + "  ", join);
      const no = next(flow, id, "no");
      if (no && no !== join) { lines.push(`${pad}} else {`); walk(no, pad + "  ", join); }
      lines.push(`${pad}}`);
      return walk(join, pad, stop);
    } else if (s.kind === "each") {
      lines.push(`${pad}let ${names.value(s.id)} = for ${names.item(s.id)} in ${s.list ? ref(s.list) : "[]"} {`);
      walk(next(flow, id, "body"), pad + "  ", stop);
      lines.push(`${pad}  yield ${made(s, names.item(s.id))}`, `${pad}}`);
    } else if (s.kind === "repeat") {
      lines.push(`${pad}let ${names.value(s.id)} = loop with { max_rounds: ${s.rounds} } {`);
      walk(next(flow, id, "body"), pad + "  ", stop);
      const until = s.cond.ref ? ref(s.cond.ref) : "true";
      lines.push(`${pad}  if (${until}) {`, `${pad}    stop "done", ${made(s, input)}`, `${pad}  }`, `${pad}}`);
    }
    const on = outputs(s.kind).find((o) => o.id === "next");
    if (on) walk(next(flow, id, "next"), pad, stop);
  };
  walk(next(flow, "start", "next"), "  ");
  // without a tr("kind-end") step the flow hands back the last thing made in its main line
  let tail = next(flow, "start", "next");
  while (tail && next(flow, tail, "next")) tail = next(flow, tail, "next");
  if (!tail || flow.steps[tail]!.kind !== "end") {
    let last = input;
    for (let id = next(flow, "start", "next"); id; id = next(flow, id, "next")) {
      const s = flow.steps[id]!;
      if (s.kind === "agent" && !isJudge(s)) last = `${names.value(id)}.value`;
      else if (s.kind === "each") last = names.value(id);
      else if (s.kind === "repeat") last = `${names.value(id)}.value`;
    }
    lines.push(`  return ${last}`);
  }
  lines.push("}", "");
  return lines.join("\n");
}
