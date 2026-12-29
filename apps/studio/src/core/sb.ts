import { apiKey, apiProblem } from "./api/problems";
import { apiCall, apiDeclaration } from "./api/write";
import { dataFor, isJudge } from "./data";
import { grantsOf } from "./grants";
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
  const own = Object.values(flow.steps).filter((s) => s.kind === "agent" || s.kind === "check" || s.kind === "api").map((s) => [names.block(s.id), s.id]);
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
export type Needed = { variable: string; provider?: ProviderId; base: string; profile?: string };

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
  for (const s of Object.values(flow.steps)) {
    const key = s.kind === "api" ? apiKey(s) : undefined;
    if (key) found.set(key, { variable: key, base: key });
  }
  return [...found.values()];
}

/** The question as it goes between quotes in the file, and as `sam` will ask it. */
export const question = (text: string): string => text.replace(/["\\\s]+/g, " ").trim();

/** The `permissions` of an agent, if it has any; `paths` is empty for one that may not change files. */
function permissionLines(paths: string, commands: boolean, web: boolean): string[] {
  const granted = [
    ...(paths ? ["allow_writes: true", `allow_paths: "${paths}"`] : []),
    ...(commands ? ["allow_commands: true"] : []),
    ...(web ? ["allow_web: true"] : []),
  ];
  return granted.length ? [`  permissions { ${granted.join(", ")} },`] : [];
}

/** `mock` swaps every agent for the built-in stand-in: the same flow, no AI and no cost. */
export function toSb(flow: Flow, options: { mock?: boolean; git?: boolean } = {}): string {
  const steps = Object.values(flow.steps);
  // an agent still called like its provider would clash with the `provider` block of the same name
  const names = naming(flow);
  const input = names.input;
  // a repetition with memory gives its steps the instructions, and the permission, that carry the notes over
  const agents = steps.filter((s) => s.kind === "agent").map((s) => {
    const memory = memoryOf(flow, s.id);
    // the permission to write notes must not turn a commands switch on
    if (memory === "writes") return { ...s, writes: s.writes || NOTES, commands: Boolean(s.writes) && s.commands, prompt: `${s.prompt}\n${tr("note-write", { file: NOTES })}` };
    return memory === "reads" ? { ...s, prompt: `${tr("note-read", { file: NOTES })}\n${s.prompt}` } : s;
  });
  const checks = steps.filter((s) => s.kind === "check");
  // a card with a problem is left out, so the file stays valid; the no-cost version calls nobody
  const apis = options.mock ? [] : steps.filter((s) => s.kind === "api" && !apiProblem(flow, s));
  const called = (s: Step) => apis.includes(s) && s.fields.length > 0;
  const ref = (name: string): string => {
    const [step, field] = name.split(".") as [string, string];
    const s = steps.find((x) => x.name === step);
    if (!s) return "true";
    if (s.kind === "start") return input;
    if (s.kind === "each") return field === s.item ? names.item(s.id) : names.value(s.id);
    if (s.kind === "repeat") return `${names.value(s.id)}.value`;
    if (s.kind === "check") return `${names.value(s.id)}.ok`;
    if (s.kind === "api" && !called(s)) return input;
    return s.fields.length ? `${names.value(s.id)}.value.${fieldName(field)}` : `${names.value(s.id)}.value`;
  };
  // a `${` typed by the person is text, not a piece of data
  const text = (prompt: string) => "`" + prompt.replace(/[`\\]/g, "").replace(/\$\{/g, "$ {").replace(/\{([^{}]+\.[^{}]+)\}/g, (_, r: string) => "${" + ref(r) + "}") + "`";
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
    const granted = grantsOf(flow, of);
    const commands = granted.commands && Boolean(p.canWrite);
    const web = granted.web && p.local;
    const works = Boolean(p.canWrite && own.canWrite);
    const writes = works ? of.writes : "";
    const mode = writes ? "acceptEdits" : p.canWrite || web ? "plan" : "";
    const may = [...(works ? copy : []), ...(mode ? [`  permission_mode: "${mode}",`] : []), ...permissionLines(writes, commands, web)];
    // said up front: an agent that tries to run something is refused, and may then never approve
    // one that may not write, told nothing, answers that it saved a file that exists nowhere
    const told = [p.canWrite && !commands ? tr("no-commands") : "", writes || !flow.edition ? "" : tr("no-files")].filter(Boolean).join(" ");
    const limits = told ? [`  system_prompt: ${JSON.stringify(told)},`] : [];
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
  for (const a of apis) lines.push(...apiDeclaration(flow, a, names.block(a.id), names.block));
  if (flow.edition) lines.unshift('edition "2027"', "");
  lines.push(`flow ${names.flow}(${input}: string) {`);

  // what a loop hands on: the answer of the last agent in its line
  const made = (loop: Step, otherwise: string): string => {
    let found = otherwise;
    for (let id = next(flow, loop.id, "body"); id; id = next(flow, id, "next")) if ((flow.steps[id]!.kind === "agent" || called(flow.steps[id]!)) && (found === otherwise || !isJudge(flow.steps[id]!))) found = `${names.value(id)}.value`;
    return found;
  };
  const walk = (id: string | undefined, pad: string, stop?: string) => {
    if (!id || id === stop) return;
    let s = flow.steps[id]!;
    if (s.kind === "agent") {
      s = agents.find((a) => a.id === s.id)!;
      const data = dataFor(flow, s.id);
      // the shape only carries names: what goes in each one is told with the task
      const asks = s.fields.filter((f) => f.about?.trim()).map((f) => `- ${fieldName(f.name)}: ${f.about!.replace(/[{}]/g, "")}`);
      // the files the person pointed at, for every agent
      const look = flow.textOnly ? "Work only with what is written here: there are no project files to look for."
        : flow.focus?.length ? `Look at these first, with your tools: ${flow.focus.map((p) => p.replace(/[{}`$\\]/g, "")).join(", ")}` : "";
      const task = [s.prompt, ...(look ? [look] : []), ...(asks.length ? [`${tr("answer-fill")}\n${asks.join("\n")}`] : [])].join("\n\n");
      const feed = s.prompt ? text(task) : data.length ? ref(data.at(-1)!.ref) : input;
      lines.push(`${pad}let ${names.value(s.id)} = ${s.fields.length ? `use ${names.block(s.id)}<${names.block(s.id)}Answer>` : `use unsafe ${names.block(s.id)}`}(${feed})`);
      // an agent that fails ends the flow with its error, before anything reads an answer that is not there
      lines.push(`${pad}if (!${names.value(s.id)}.ok) {`, `${pad}  return ${names.value(s.id)}`, `${pad}}`);
    } else if (s.kind === "api") {
      if (apis.includes(s)) lines.push(...apiCall(s, names.block(s.id), names.value(s.id), ref, pad));
    } else if (s.kind === "check") lines.push(`${pad}let ${names.value(s.id)} = check ${names.block(s.id)}`);
    else if (s.kind === "approve") {
      const shown = s.result ? ref(s.result) : input;
      // a no ends the flow there, with its reason
      lines.push(`${pad}let ${names.value(s.id)} = approve "${question(s.prompt)}" (${shown})`, `${pad}if (!${names.value(s.id)}.ok) {`, `${pad}  return ${names.value(s.id)}`, `${pad}}`);
    } else if (s.kind === "end") lines.push(`${pad}return ${s.result ? ref(s.result) : input}`);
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
      if ((s.kind === "agent" || called(s)) && !isJudge(s)) last = `${names.value(id)}.value`;
      else if (s.kind === "each") last = names.value(id);
      else if (s.kind === "repeat") last = `${names.value(id)}.value`;
    }
    lines.push(`  return ${last}`);
  }
  lines.push("}", "");
  return lines.join("\n");
}
