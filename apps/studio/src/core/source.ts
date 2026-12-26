// A `.sb` written by anyone, shown as a flow. The text is what counts: the drawing is read from it, and a change
// is written over just the piece it came from, so comments and whatever Studio cannot draw stay as they were.
import { tokenize } from "@sam-lang/compiler/lexer";
import { Parser } from "@sam-lang/compiler/parser";
import { add } from "./edit";
import { placeAfter } from "./geometry";
import { emptyFlow, makeStep, presets } from "./presets";
import { type ProviderId, PROVIDERS } from "./providers";
import { type Field, field } from "./schema";
import { type Flow, type Step } from "./types";
import { tr } from "../i18n";

type Span = { start: { line: number; column: number }; end: { line: number; column: number } };
type Range = [from: number, to: number];
// the compiler's tree, read loosely: only what is drawn
type Node = { type: string; span?: Span; [key: string]: any };

/** Where each thing that can be edited sits in the text. */
export type Refs = {
  /** The argument of a step's `use`, and what each `{name}` shown in it stands for. */
  prompt?: Range; values: Record<string, string>;
  model?: Range; budget?: Range;
  /** `line:column` of the call, as the run's events name it. */
  node?: string; agent?: string;
};

export type Source = { flow: Flow; refs: Record<string, Refs>; agents: Record<string, string>; env: string[] };

const offsets = (text: string): ((at: { line: number; column: number }) => number) => {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") starts.push(i + 1);
  return (at) => starts[at.line - 1]! + at.column - 1;
};

/** Throws the compiler's own error when the text does not parse. */
export function readSource(text: string, title = ""): Source {
  const program = new Parser(tokenize(text)).parse() as unknown as { body: Node[] };
  const at = offsets(text);
  const range = (span?: Span): Range | undefined => (span ? [at(span.start), at(span.end)] : undefined);
  const slice = (span?: Span) => (span ? text.slice(at(span.start), at(span.end)) : "");
  const named = (type: string) => new Map(program.body.filter((n) => n.type === type).map((n) => [n.name as string, n]));
  const agents = named("AgentDeclaration"), schemas = named("SchemaDeclaration"), checks = named("CheckDeclaration");
  const flows = program.body.filter((n) => n.type === "FlowDeclaration");
  const main = flows.find((f) => !f.isPrivate) ?? flows[0];

  const start = { ...emptyFlow().steps.start! };
  if (main?.params.length) start.fields = main.params.map((p: Node) => field(p.name, "string"));
  let flow: Flow = { name: main?.name ?? title, links: [], steps: { start } };
  const refs: Record<string, Refs> = {};
  const startName = flow.steps.start!.name;

  /** What a variable of the flow is called on screen. */
  const vars = new Map<string, { step: string; fields: boolean }>((main?.params ?? []).map((p: Node) => [p.name, { step: startName, fields: false }]));
  const used = new Set<string>([startName]);
  const free = (wanted: string) => {
    let name = wanted;
    for (let n = 2; used.has(name); n++) name = `${wanted} ${n}`;
    used.add(name);
    return name;
  };

  /** The `.sb` expression as the editor writes it, `{Step.field}`; nothing when it is more than a piece of data. */
  const label = (e: Node): string | undefined => {
    if (e.type === "Identifier") {
      const v = vars.get(e.name);
      return v ? (v.step === startName ? `${startName}.${e.name}` : `${v.step}.${tr("field-results")}`) : undefined;
    }
    if (e.type !== "MemberExpression") return undefined;
    const path: string[] = [];
    let root: Node = e;
    for (; root.type === "MemberExpression"; root = root.object) path.unshift(root.property);
    const v = root.type === "Identifier" ? vars.get(root.name) : undefined;
    if (!v) return undefined;
    const rest = path[0] === "value" ? path.slice(1) : path;
    return `${v.step}.${rest.join(" ") || tr("field-results")}`;
  };
  const source = (e: Node): string => {
    if (e.type === "Identifier") return e.name;
    if (e.type === "MemberExpression") return `${source(e.object)}.${e.property}`;
    return "";
  };

  const fieldsOf = (schema?: string): Field[] => (schemas.get(schema ?? "")?.fields ?? []).map((f: Node) => {
    const type = f.fieldType;
    const base = type.kind === "ArrayType" ? type.elementType : type;
    return field(f.name, base.kind === "EnumType" ? "choice" : base.name === "number" || base.name === "boolean" ? base.name : "string", { list: type.kind === "ArrayType", options: base.values ?? [] });
  });

  let serial = 0;
  type From = { id: string; out: string };
  /** Adds a card after each of `froms`, further right than all of them. */
  const put = (froms: From[], step: Partial<Step> & { id: string; kind: Step["kind"]; name: string }): string => {
    const spots = froms.map((f) => placeAfter(flow, f.id, f.out));
    const x = Math.max(...spots.map((s) => s.x)), y = froms.length > 1 ? Math.round(spots.reduce((a, s) => a + s.y, 0) / spots.length) : spots[0]!.y;
    const preset = presets().find((p) => p.kind === step.kind) ?? presets()[0]!;
    const made: Step = { ...makeStep(flow, { ...preset, kind: step.kind, fill: undefined }, x, y), ...step };
    flow = add(flow, made, froms[0]);
    for (const other of froms.slice(1)) flow = { ...flow, links: [...flow.links, { from: other.id, out: other.out, to: made.id }] };
    return made.id;
  };
  const id = (wanted: string) => (flow.steps[wanted] ? `${wanted}-${++serial}` : wanted);

  const agentStep = (name: string | undefined, use: Node, froms: From[]): From[] => {
    const decl = agents.get(use.agentName);
    const prop = (key: string): Node | undefined => decl?.properties.find((p: Node) => p.name === key);
    const value = (key: string) => prop(key)?.value;
    const runner = value("runner")?.value ?? String(value("provider")?.value ?? "").toLowerCase();
    const provider = (PROVIDERS.find((p) => p.id === runner)?.id ?? "custom") as ProviderId;
    const info: Refs = { values: {}, node: use.span ? `${main!.name}:${use.span.start.line}:${use.span.start.column}` : undefined, agent: use.agentName };
    const argument: Node = use.inputPrompt;
    let prompt = "";
    let editable = true;
    const one = (e: Node) => {
      const shown = label(e), code = source(e);
      if (!shown || !code) return (editable = false, "");
      info.values[shown] = code;
      return `{${shown}}`;
    };
    if (argument.type === "Literal") prompt = String(argument.value);
    else if (argument.type === "TemplateLiteral") prompt = argument.quasis.map((q: Node, i: number) => q.value + (argument.expressions[i] ? one(argument.expressions[i]) : "")).join("");
    else prompt = one(argument);
    // the text between the parentheses of `use Agent<Schema>(…)`
    const whole = range(use.span);
    if (whole) {
      const open = text.indexOf("(", whole[0]), close = text.lastIndexOf(")", whole[1] - 1);
      if (editable && open > 0 && close > open) info.prompt = [open + 1, close];
      if (!editable) prompt = text.slice(open + 1, close);
    }
    const model = value("model");
    const budget = value("max_budget_usd");
    const valueRange = (p: Node | undefined): Range | undefined => {
      const r = range(p?.span);
      if (!r) return undefined;
      const colon = text.indexOf(":", r[0]);
      return [colon + 1 + (text.slice(colon + 1).match(/^\s*/)![0].length), r[1]];
    };
    if (model?.type === "StringLiteral") info.model = valueRange(prop("model"));
    if (budget?.type === "NumberLiteral") info.budget = valueRange(prop("max_budget_usd"));
    const made = put(froms, {
      id: id(name ?? use.agentName), kind: "agent", name: free(use.agentName), provider, prompt,
      model: model?.type === "EnvLiteral" ? `env(${model.value})` : (model?.value ?? "default"),
      budget: budget?.value ?? 0, fields: fieldsOf(use.schema),
      writes: value("permissions")?.allowPaths ?? "", web: /WebSearch|WebFetch/.test(value("allowed_tools")?.value ?? ""),
    });
    refs[made] = info;
    if (name) vars.set(name, { step: flow.steps[made]!.name, fields: true });
    return [{ id: made, out: "next" }];
  };

  /** A step for what the editor has no card for: it is shown as written. */
  const code = (statement: Node, froms: From[]): From[] => {
    const written = slice(statement.span) || statement.type;
    return [{ id: put(froms, { id: id(`code-${++serial}`), kind: "code", name: free(tr("kind-code")), prompt: written }), out: "next" }];
  };

  const condition = (e: Node): Step["cond"] => {
    if (e.type === "UnaryExpression") return { ...condition(e.argument), op: "false" };
    if (e.type === "BinaryExpression") return { ref: label(e.left) ?? source(e.left), op: e.operator, value: String(e.right.value ?? source(e.right)) };
    return { ref: label(e) ?? source(e), op: "true", value: "" };
  };
  /** `if (!x.ok) { return x }` and its kin: what Studio writes after every agent, and shows as nothing. */
  const onlyErrors = (s: Node) => s.type === "IfStatement" && !s.elseBranch && s.condition.type === "UnaryExpression" && s.condition.argument.type === "MemberExpression" && s.condition.argument.property === "ok"
    && s.thenBranch.length === 1 && ["ReturnStatement", "ContinueStatement", "BreakStatement"].includes(s.thenBranch[0].type);

  const walk = (statements: Node[], froms: From[]): From[] => {
    for (const s of statements) {
      // nothing can follow once every path has returned
      if (!froms.length) break;
      const value: Node | undefined = s.type === "LetStatement" ? s.value : s.type === "ExpressionStatement" ? s.expression : undefined;
      const name = typeof s.name === "string" ? s.name : undefined;
      if (onlyErrors(s) || s.type === "YieldStatement" || s.type === "ContinueStatement" || s.type === "BreakStatement") continue;
      if (value?.type === "UseExpression") froms = agentStep(name, value, froms);
      else if (value?.type === "CheckExpression") {
        const made = put(froms, { id: id(name ?? value.checkName), kind: "check", name: free(value.checkName), command: checks.get(value.checkName)?.command ?? "" });
        if (name) vars.set(name, { step: flow.steps[made]!.name, fields: true });
        froms = [{ id: made, out: "next" }];
      } else if (value?.type === "ForStatement" || value?.type === "LoopExpression") {
        const loop = value.type === "ForStatement";
        const made = put(froms, {
          id: id(name ?? (loop ? "each" : "repeat")), kind: loop ? "each" : "repeat", name: free(name ?? tr(loop ? "kind-each" : "kind-repeat")),
          ...(loop ? { item: value.iterator, list: label(value.iterable) ?? source(value.iterable), parallel: Number(value.parallel?.value) || undefined } : { rounds: Number(value.maxRounds?.value) || 1 }),
        });
        if (loop) vars.set(value.iterator, { step: flow.steps[made]!.name, fields: false });
        if (name) vars.set(name, { step: flow.steps[made]!.name, fields: false });
        // the `if … { stop }` that closes a round is the rule of the card, not a step of its own
        const body: Node[] = value.body;
        const last = body.at(-1);
        const until = !loop && last?.type === "IfStatement" && !last.elseBranch && last.thenBranch.every((t: Node) => t.type === "StopStatement") ? last : undefined;
        walk(until ? body.slice(0, -1) : body, [{ id: made, out: "body" }]);
        if (until) flow.steps[made] = { ...flow.steps[made]!, cond: condition(until.condition) };
        froms = [{ id: made, out: "next" }];
      } else if (s.type === "IfStatement") {
        const made = put(froms, { id: id(`if-${++serial}`), kind: "if", name: free(tr("kind-if")), cond: condition(s.condition) });
        const yes = walk(s.thenBranch, [{ id: made, out: "yes" }]);
        const no = s.elseBranch ? walk(s.elseBranch, [{ id: made, out: "no" }]) : [{ id: made, out: "no" }];
        froms = [...yes, ...no];
      } else if (s.type === "ReturnStatement") {
        put(froms, { id: id(`end-${++serial}`), kind: "end", name: free(tr("kind-end")), result: s.value ? (label(s.value) ?? "") : "" });
        froms = [];
      } else froms = code(s, froms);
    }
    return froms;
  };
  if (main) walk(main.body, [{ id: "start", out: "next" }]);
  const env = [...new Set([...text.matchAll(/env\(\s*"([A-Z][A-Z0-9_]*)"\s*\)/g)].map((m) => m[1]!))];
  return { flow, refs, agents: Object.fromEntries([...agents.keys()].map((k) => [k, k])), env };
}

/** What of a step can be written back to the text. */
const EDITABLE = ["prompt", "model", "budget"] as const;

/** The flow without what only the drawing knows. */
const meaning = (flow: Flow, ignore: (id: string, key: string) => boolean = () => false): string =>
  JSON.stringify([
    Object.values(flow.steps).map(({ x: _x, y: _y, fields, ...s }) => [
      Object.entries(s).filter(([k, v]) => v !== undefined && !ignore(s.id, k)).sort(([a], [b]) => a.localeCompare(b)),
      fields.map(({ id: _id, ...f }) => f),
    ]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    flow.links.map((l) => `${l.from}:${l.out}>${l.to}`).sort(),
  ]);

export type Edit = { text: string } | { error: "unsupported" | "broken" };

/** `text` with what differs between `before` and `after` written into it, and nothing else touched. */
export function editSource(text: string, before: Flow, after: Flow): Edit {
  const { refs } = readSource(text);
  const writes = new Map<number, { to: number; value: string }>();
  const changed = new Set<string>();
  for (const step of Object.values(after.steps)) {
    const old = before.steps[step.id];
    if (!old) return { error: "unsupported" };
    for (const key of EDITABLE) {
      if (step[key] === old[key]) continue;
      const info = refs[step.id];
      const at = info?.[key];
      if (!info || !at) return { error: "unsupported" };
      let value: string;
      if (key === "budget") value = String(step.budget);
      else if (key === "model") value = JSON.stringify(step.model);
      else {
        // a backtick or a `${` of the person's own would change what the text means
        if (step.prompt.includes("`") || step.prompt.includes("${")) return { error: "unsupported" };
        let unknown = false;
        const body = step.prompt.replace(/\{([^{}]+\.[^{}]+)\}/g, (_, name: string) => info.values[name] ? "${" + info.values[name] + "}" : ((unknown = true), ""));
        if (unknown) return { error: "unsupported" };
        value = "`" + body + "`";
      }
      writes.set(at[0], { to: at[1], value });
      changed.add(`${step.id}.${key}`);
      // the model and the budget are the agent's: every step that uses it changes with it
      if (key !== "prompt") for (const [other, o] of Object.entries(refs)) if (o.agent === info.agent) changed.add(`${other}.${key}`);
    }
  }
  if (meaning(after, (id, k) => changed.has(`${id}.${k}`)) !== meaning(before, (id, k) => changed.has(`${id}.${k}`))) return { error: "unsupported" };
  let out = text;
  for (const [from, { to, value }] of [...writes].sort((a, b) => b[0] - a[0])) out = out.slice(0, from) + value + out.slice(to);
  // read back: the edit is only good if it says what was asked and nothing else
  try {
    const read = readSource(out).flow;
    const ok = meaning(read, (id, k) => changed.has(`${id}.${k}`)) === meaning(before, (id, k) => changed.has(`${id}.${k}`))
      && [...changed].every((c) => { const [id, key] = [c.slice(0, c.lastIndexOf(".")), c.slice(c.lastIndexOf(".") + 1) as (typeof EDITABLE)[number]]; return after.steps[id]![key] === before.steps[id]![key] || read.steps[id]?.[key] === after.steps[id]![key]; });
    return ok ? { text: out } : { error: "broken" };
  } catch {
    return { error: "broken" };
  }
}

/** `flow` with the positions of a saved drawing, for the cards that are still there. */
export function placed(flow: Flow, at: Record<string, { x: number; y: number }>): Flow {
  return { ...flow, steps: Object.fromEntries(Object.entries(flow.steps).map(([key, s]) => [key, at[key] ? { ...s, x: at[key]!.x, y: at[key]!.y } : s])) };
}
