// The `.sb` the drawing stands for (a preview: what the real editor would write).

import { after, isJudge, memoryOf, NOTES, dataFor, type Flow, next, outputs, type Step } from "./model";

const ascii = (text: string) => text.normalize("NFD").replace(/[^A-Za-z0-9 _]/g, "");
const Pascal = (name: string) => ascii(name).split(/[ _]+/).filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join("") || "Step";
const camel = (name: string) => { const p = Pascal(name); return p[0]!.toLowerCase() + p.slice(1); };

export function toSb(flow: Flow): string {
  const steps = Object.values(flow.steps);
  const input = camel(flow.steps.start!.fields[0]?.name ?? "input");
  // a repetition with memory gives its steps the instructions, and the permission, that carry the notes over
  const agents = steps.filter((s) => s.kind === "agent").map((s) => {
    const memory = memoryOf(flow, s.id);
    if (memory === "writes") return { ...s, writes: s.writes || NOTES, prompt: `${s.prompt}\nApunta en ${NOTES} lo que falte.` };
    return memory === "reads" ? { ...s, prompt: `Lee ${NOTES} si existe.\n${s.prompt}` } : s;
  });
  const checks = steps.filter((s) => s.kind === "check");
  const ref = (name: string): string => {
    const [step, field] = name.split(".") as [string, string];
    const s = steps.find((x) => x.name === step);
    if (!s) return "true";
    if (s.kind === "start") return input;
    if (s.kind === "each") return field === s.item ? camel(s.item) : camel(s.name);
    if (s.kind === "repeat") return `${camel(s.name)}.value`;
    if (s.kind === "check") return `${camel(s.name)}.ok`;
    return s.fields.length ? `${camel(s.name)}.value.${camel(field)}` : `${camel(s.name)}.value`;
  };
  const text = (prompt: string) => "`" + prompt.replace(/[`\\]/g, "").replace(/\{([^{}]+\.[^{}]+)\}/g, (_, r: string) => "${" + ref(r) + "}") + "`";
  const lines: string[] = [];
  for (const a of agents.filter((s) => s.fields.length)) lines.push(`schema ${Pascal(a.name)}Answer {`, a.fields.map((f) => `  ${camel(f.name)}: ${f.type === "array" ? "string[]" : f.type}`).join(",\n"), "}", "");
  for (const a of agents) {
    const who = a.runner === "online" ? [`  provider: Online,`, `  model: "${a.model}",`] : [`  runner: ${a.runner},`, `  model: "${a.model}",`, `  workspace: ".",`];
    const may = a.runner !== "claude" ? [] : a.writes ? [`  capabilities: [Worktree],`, `  permission_mode: "acceptEdits",`, `  permissions { allow_writes: true, allow_paths: "${a.writes}" },`] : [`  permission_mode: "plan",`];
    lines.push(`agent ${Pascal(a.name)} {`, ...who, ...may, ...(a.runner === "claude" ? [`  max_budget_usd: ${a.budget},`] : []), `  timeout: 300`, "}", "");
  }
  if (agents.some((a) => a.runner === "online")) lines.unshift("provider Online {", `  protocol: "openai-compatible",`, `  base_url: env("ONLINE_URL"),`, `  api_key: env("ONLINE_API_KEY")`, "}", "");
  for (const c of checks) lines.push(`check ${Pascal(c.name)} {`, `  run: "${c.command.replace(/"/g, "'")}",`, '  cwd: ".",', '  timeout: 120s', "}", "");
  // whoever writes does it in a throwaway copy of the repository
  if (agents.some((a) => a.writes && a.runner === "claude")) lines.unshift("vcs Worktree {", "  provider: git,", "  mode: worktree", "}", "");
  lines.push(`flow ${Pascal(flow.name)}(${input}: string) {`);

  // Where the two sides of a decision meet again: what follows is written once, after the `if`.
  const meet = (s: Step): string | undefined => {
    const reach = (out: string) => { const to = next(flow, s.id, out); return to ? [to, ...after(flow, to)] : []; };
    const no = new Set(reach("no"));
    return reach("yes").find((id) => no.has(id));
  };
  // what a loop hands on: the answer of the last agent in its line
  const made = (loop: Step, otherwise: string): string => {
    let found = otherwise;
    for (let id = next(flow, loop.id, "body"); id; id = next(flow, id, "next")) if (flow.steps[id]!.kind === "agent" && (found === otherwise || !isJudge(flow.steps[id]!))) found = `${camel(flow.steps[id]!.name)}.value`;
    return found;
  };
  const walk = (id: string | undefined, pad: string, stop?: string) => {
    if (!id || id === stop) return;
    let s = flow.steps[id]!;
    if (s.kind === "agent") {
      s = agents.find((a) => a.id === s.id)!;
      const data = dataFor(flow, s.id);
      const feed = s.prompt ? text(s.prompt) : data.length ? ref(data.at(-1)!.ref) : input;
      lines.push(`${pad}let ${camel(s.name)} = ${s.fields.length ? `use ${Pascal(s.name)}<${Pascal(s.name)}Answer>` : `use unsafe ${Pascal(s.name)}`}(${feed})`);
    } else if (s.kind === "check") lines.push(`${pad}let ${camel(s.name)} = check ${Pascal(s.name)}`);
    else if (s.kind === "end") lines.push(`${pad}return ${s.result ? ref(s.result) : input}`);
    else if (s.kind === "if") {
      const c = s.cond;
      const left = c.ref ? ref(c.ref) : "true";
      const value = /^-?\d+(\.\d+)?$/.test(c.value) ? c.value : JSON.stringify(c.value);
      const test = !c.ref || c.op === "true" ? left : c.op === "false" ? `!${left}` : `${left} ${c.op} ${value}`;
      const join = meet(s) ?? stop;
      lines.push(`${pad}if (${test}) {`);
      walk(next(flow, id, "yes"), pad + "  ", join);
      const no = next(flow, id, "no");
      if (no && no !== join) { lines.push(`${pad}} else {`); walk(no, pad + "  ", join); }
      lines.push(`${pad}}`);
      return walk(join, pad, stop);
    } else if (s.kind === "each") {
      lines.push(`${pad}let ${camel(s.name)} = for ${camel(s.item)} in ${s.list ? ref(s.list) : "[]"} {`);
      walk(next(flow, id, "body"), pad + "  ", stop);
      lines.push(`${pad}  yield ${made(s, camel(s.item))}`, `${pad}}`);
    } else if (s.kind === "repeat") {
      lines.push(`${pad}let ${camel(s.name)} = loop with { max_rounds: ${s.rounds} } {`);
      walk(next(flow, id, "body"), pad + "  ", stop);
      const until = s.cond.ref ? ref(s.cond.ref) : "true";
      lines.push(`${pad}  if (${until}) {`, `${pad}    stop "done", ${made(s, input)}`, `${pad}  }`, `${pad}}`);
    }
    const on = outputs(s.kind).find((o) => o.id === "next");
    if (on) walk(next(flow, id, "next"), pad, stop);
  };
  walk(next(flow, "start", "next"), "  ");
  // without a "Resultado" step the flow hands back the last thing made in its main line
  let tail = next(flow, "start", "next");
  while (tail && next(flow, tail, "next")) tail = next(flow, tail, "next");
  if (!tail || flow.steps[tail]!.kind !== "end") {
    let last = input;
    for (let id = next(flow, "start", "next"); id; id = next(flow, id, "next")) {
      const s = flow.steps[id]!;
      if (s.kind === "agent" && !isJudge(s)) last = `${camel(s.name)}.value`;
      else if (s.kind === "each") last = camel(s.name);
      else if (s.kind === "repeat") last = `${camel(s.name)}.value`;
    }
    lines.push(`  return ${last}`);
  }
  lines.push("}", "");
  return lines.join("\n");
}
