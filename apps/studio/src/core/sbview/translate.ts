// The tree `sam ast` prints for a hand-written `.sb`, read into the steps to draw. Nothing here writes the file.
// What has no drawing of its own is kept as text: in a "code" step, or in the file's other lines.

/** Nothing after these runs: they end in a result, or every side of their last branch does. */
export function leaves(items: Item[]): boolean {
  const last = items.at(-1);
  if (!last || last.when) return false;
  return last.type === "step" ? last.kind === "end" : last.type === "branch" && leaves(last.yes) && leaves(last.no);
}

/** A node of the compiler's tree. Only the fields read here are trusted to be there. */
type Ast = { type: string; [key: string]: any };

export type StepKind = "start" | "agent" | "check" | "api" | "approve" | "mcp" | "publish" | "store" | "flow" | "code" | "end";

export type Detail = { label: string; value: string };

export type Step = {
  type: "step"; id: string; kind: StepKind; name: string;
  /** Its name and which of that name it is: what a person's choices are kept under, as the file is edited. */
  key: string;
  /** Where the call is written, `line:column`: what `sam` says a step by when it runs. */
  spot?: string;
  /** The shape an agent's answer is checked against. */
  schema?: string;
  /** The runner or provider of an agent, to draw its logo. */
  by?: string;
  /** It only runs when this is true. */
  when?: string;
  details: Detail[];
};

export type Item =
  | Step
  | { type: "loop"; id: string; loop: "each" | "parallel" | "repeat"; over: string; at?: string; when?: string; body: Item[] }
  | { type: "branch"; id: string; on: string; when?: string; yes: Item[]; no: Item[] };

/** What a flow is asked for when it runs, as `sam run` will read it. */
export type Input = { name: string; kind: "string" | "number" | "boolean" | "list" | "choice"; choices?: string[] };

export type FlowView = { name: string; params: string[]; inputs: Input[]; items: Item[]; /** Lines that call nothing: they only shape data. */ other: string[] };

export type SbView = { edition: string; /** The variables the file reads with `env("…")`. */ env: string[]; flows: FlowView[] };

const text = (value: unknown): string => (typeof value === "string" ? value : JSON.stringify(value));

/** An expression or a property value, written back as code. */
export function written(e: Ast | undefined): string {
  if (!e) return "";
  switch (e.type) {
    case "Identifier": return e.name ?? e.value;
    case "Literal": return JSON.stringify(e.value);
    case "MemberExpression": return `${written(e.object)}.${e.property}`;
    case "UnaryExpression": return `${e.operator}${written(e.argument)}`;
    case "BinaryExpression": return `${written(e.left)} ${e.operator} ${written(e.right)}`;
    case "CallExpression": return `${written(e.callee)}(${e.arguments.map(written).join(", ")})`;
    case "ArrayExpression": return `[${e.elements.map(written).join(", ")}]`;
    case "TemplateLiteral": return `\`${e.quasis.map((q: Ast, i: number) => q.value + (i < e.expressions.length ? `\${${written(e.expressions[i])}}` : "")).join("")}\``;
    case "StringLiteral": return JSON.stringify(e.value);
    case "NumberLiteral": case "BooleanLiteral": return String(e.value);
    case "DurationLiteral": return `${e.value / 1000}s`;
    case "EnvLiteral": return `env(${JSON.stringify(e.value)})`;
    case "CapabilityList": case "StringList": return `[${e.value.join(", ")}]`;
    case "PermissionsBlock": return Object.entries(e.value).map(([k, v]) => `${k}: ${text(v)}`).join(", ");
    case "UseExpression": return `use ${e.agentName}${e.schema ? `<${e.schema}>` : ""}(${written(e.inputPrompt)})`;
    case "CheckExpression": return `check ${e.checkName}`;
    case "ApiCallExpression": return `call ${e.apiName}(${e.arguments.map(written).join(", ")})`;
    case "ForStatement": return `for ${e.iterator} in ${written(e.iterable)}`;
    case "LoopExpression": return `loop with { max_rounds: ${written(e.maxRounds)} }`;
    default: return e.type;
  }
}

/** One line of a statement, for what is only shown as text. */
function line(s: Ast): string {
  switch (s.type) {
    case "LetStatement": return `let ${[s.name].flat().join(", ")} = ${written(s.value)}${s.propagate ? "?" : ""}`;
    case "ExpressionStatement": return written(s.expression);
    case "ReturnStatement": return `return ${written(s.value)}`;
    case "YieldStatement": return `yield ${written(s.value)}`;
    case "StopStatement": return `stop ${written(s.reason)}${s.value ? `, ${written(s.value)}` : ""}`;
    case "BreakStatement": return "break";
    case "ContinueStatement": return "continue";
    case "IfStatement": return `if (${written(s.condition)}) { … }`;
    case "ForStatement": return `${written(s)} { … }`;
    default: return s.type;
  }
}

const CALLS = new Set(["UseExpression", "CheckExpression", "ApiCallExpression", "McpCallExpression", "ApproveExpression", "PublishExpression", "StoreCallExpression"]);

export function toView(program: Ast): SbView {
  const declared = new Map<string, Ast>();
  const flows: Ast[] = [];
  for (const d of program.body as Ast[]) d.type === "FlowDeclaration" ? flows.push(d) : declared.set(`${d.type}:${d.name}`, d);
  const names = new Set(flows.map((f) => f.name as string));
  const env = new Set<string>();
  const find = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const { type, value } = node as Ast;
    if (type === "EnvLiteral" && typeof value === "string") env.add(value);
    Object.values(node).forEach(find);
  };
  find(program.body);
  return { edition: program.edition, env: [...env].sort(), flows: flows.map((f) => flowView(f, declared, names)) };
}

function flowView(flow: Ast, declared: Map<string, Ast>, flows: Set<string>): FlowView {
  let serial = 0;
  const id = () => `v${serial++}`;
  const other: string[] = [];

  const properties = (declaration: Ast | undefined): Detail[] =>
    (declaration?.properties ?? []).map((p: Ast) => ({ label: p.name, value: p.value.type === "Identifier" || p.value.type === "StringLiteral" ? p.value.value : written(p.value) }));

  const step = (kind: StepKind, name: string, details: Detail[], by?: string): Step => ({ type: "step", id: id(), key: "", kind, name, details, ...(by ? { by } : {}) });

  /** The step a call makes. */
  function called(e: Ast): Step {
    const made = stepFor(e);
    const at = e.span?.start;
    return at ? { ...made, spot: `${at.line}:${at.column}` } : made;
  }

  function stepFor(e: Ast): Step {
    switch (e.type) {
      case "UseExpression": {
        const own = properties(declared.get(`AgentDeclaration:${e.agentName}`));
        const by = own.find((p) => p.label === "runner" || p.label === "provider")?.value;
        const answers = declared.get(`SchemaDeclaration:${e.schema}`)?.fields.map((f: Ast) => f.name).join(", ");
        const made = step("agent", e.agentName, [{ label: "input", value: written(e.inputPrompt) }, ...(answers ? [{ label: "answers", value: answers }] : []), ...own], by);
        return e.schema ? { ...made, schema: e.schema } : made;
      }
      case "CheckExpression": {
        const check = declared.get(`CheckDeclaration:${e.checkName}`);
        return step("check", e.checkName, check ? [{ label: "run", value: check.command }, { label: "cwd", value: check.cwd }] : []);
      }
      case "ApiCallExpression": {
        const api = declared.get(`ApiDeclaration:${e.apiName}`);
        return step("api", e.apiName, [{ label: "arguments", value: e.arguments.map(written).join(", ") }, ...(api ? [{ label: "method", value: api.method }, { label: "url", value: `${written(api.baseUrl).replace(/^"|"$/g, "")}${api.path}` }, ...(api.token ? [{ label: "token", value: written(api.token) }] : [])] : [])]);
      }
      case "ApproveExpression": return step("approve", e.message, [{ label: "value", value: written(e.value) }]);
      case "McpCallExpression": return step("mcp", `${e.server}.${e.tool}`, e.arguments.map((a: Ast) => ({ label: a.name, value: written(a.value) })));
      case "PublishExpression": return step("publish", e.vcsName, [{ label: "title", value: written(e.title) }, { label: "body", value: written(e.body) }]);
      case "StoreCallExpression": return step("store", `${e.store}.${e.operation}`, [...(e.record ? [{ label: "record", value: written(e.record) }] : []), ...e.fields.map((f: Ast) => ({ label: f.name, value: written(f.value) }))]);
      default: return step("flow", written(e.callee), [{ label: "arguments", value: e.arguments.map(written).join(", ") }]);
    }
  }

  const isCall = (e: Ast) => CALLS.has(e.type) || (e.type === "CallExpression" && e.callee.type === "Identifier" && flows.has(e.callee.name));

  /** The calls written anywhere inside an expression, in order. */
  function callsIn(e: unknown, found: Ast[] = []): Ast[] {
    if (Array.isArray(e)) for (const x of e) callsIn(x, found);
    else if (e && typeof e === "object") {
      for (const [key, x] of Object.entries(e)) if (!key.endsWith("Span") && key !== "span") callsIn(x, found);
      if (typeof (e as Ast).type === "string" && isCall(e as Ast)) found.push(e as Ast);
    }
    return found;
  }

  const hasSteps = (items: Item[]) => items.length > 0;

  /** `if (!r.ok) { return r }`: said on the step it guards, not drawn as a branch. */
  const guards = (s: Ast, name: string) =>
    s.type === "IfStatement" && !s.elseBranch && written(s.condition) === `!${name}.ok` && s.thenBranch.length === 1 && s.thenBranch[0].type === "ReturnStatement";

  /**
   * `for once in chunk(path, 4000) { if (flag) { … } }`: the way to say "only if" where an `if` cannot give a value.
   * With a one-line text it runs once, and the loop's name is never read.
   */
  function onlyIf(e: Ast): Ast | null {
    if (e.type !== "ForStatement" || e.parallel || e.body.length !== 1 || e.body[0].type !== "IfStatement" || e.body[0].elseBranch) return null;
    const over = e.iterable;
    if (over.type !== "CallExpression" || over.callee.name !== "chunk" || !(over.arguments[1]?.value >= 1000)) return null;
    return JSON.stringify(e.body[0]).includes(`"name":"${e.iterator}"`) ? null : e.body[0];
  }

  const conditional = (items: Item[], when: string): Item[] =>
    items.map((i) => ({ ...i, when: i.when ? `${when} && ${i.when}` : when }));

  function block(statements: Ast[], last: boolean): Item[] {
    const items: Item[] = [];
    for (let at = 0; at < statements.length; at++) {
      const s = statements[at]!;
      const e: Ast | undefined = s.type === "LetStatement" ? s.value : s.type === "ExpressionStatement" ? s.expression : s.type === "ReturnStatement" ? s.value : s.type === "YieldStatement" || s.type === "StopStatement" ? s.value : undefined;
      const names = s.type === "LetStatement" ? [s.name].flat() : [];

      if (s.type === "ForStatement" || e?.type === "ForStatement") {
        const loop = s.type === "ForStatement" ? s : e!;
        // what is called to get the list runs first
        items.push(...callsIn(loop.iterable).map(called));
        const wrapped = onlyIf(loop);
        if (wrapped) {
          const inside = block(wrapped.thenBranch, false);
          if (hasSteps(inside)) items.push(...conditional(inside, written(wrapped.condition)));
          else other.push(line(s));
          continue;
        }
        const body = block(loop.body, false);
        if (hasSteps(body)) items.push({ type: "loop", id: id(), loop: loop.parallel ? "parallel" : "each", over: `${loop.iterator} in ${written(loop.iterable)}`, ...(loop.parallel ? { at: written(loop.parallel) } : {}), body });
        else other.push(line(s));
        continue;
      }
      if (e?.type === "LoopExpression") {
        const body = block(e.body, false);
        items.push({ type: "loop", id: id(), loop: "repeat", over: written(e.maxRounds), body });
        continue;
      }
      if (s.type === "IfStatement") {
        const yes = block(s.thenBranch, last);
        const no = block(s.elseBranch ?? [], last);
        const asked = callsIn(s.condition).map(called);
        items.push(...asked);
        if (!hasSteps(yes) && !hasSteps(no)) other.push(line(s));
        // a side that returns does not go on: said as a condition on its steps, it would look as if it did
        else if (!hasSteps(no) && !leaves(yes)) items.push(...conditional(yes, written(s.condition)));
        else items.push({ type: "branch", id: id(), on: written(s.condition), yes, no });
        continue;
      }

      const calls = e ? callsIn(e) : [];
      for (const call of calls) {
        const made = called(call);
        const next = statements[at + 1];
        if (next && names[0] && guards(next, names[0])) made.details.push({ label: "on error", value: "stops the flow" });
        else if (s.propagate) made.details.push({ label: "on error", value: "stops the flow" });
        items.push(made);
      }
      if (calls.length && statements[at + 1] && names[0] && guards(statements[at + 1]!, names[0])) at++;
      if (s.type === "ReturnStatement") items.push(step("end", "return", s.value ? [{ label: "value", value: written(s.value) }] : []));
      else if (!calls.length) other.push(line(s));
    }
    return items;
  }

  const params = (flow.params as { name: string }[]).map((p) => p.name);
  const start = step("start", "start", [{ label: "parameters", value: params.join(", ") }]);
  const items = [start, ...block(flow.body, true)];
  const seen = new Map<string, number>();
  const name = (all: Item[]): void => {
    for (const i of all) {
      if (i.type === "loop") name(i.body);
      else if (i.type === "branch") { name(i.yes); name(i.no); }
      else { seen.set(i.name, (seen.get(i.name) ?? 0) + 1); i.key = `${i.name}#${seen.get(i.name)}`; }
    }
  };
  name(items);
  const inputs = (flow.params as Ast[]).map((p): Input => {
    const type = p.type as unknown as Ast | undefined;
    if (type?.kind === "EnumType") return { name: p.name, kind: "choice", choices: type.values };
    if (type?.kind === "ArrayType") return { name: p.name, kind: "list" };
    return { name: p.name, kind: type?.name === "number" || type?.name === "boolean" ? type.name : "string" };
  });
  return { name: flow.name, params, inputs, items, other };
}
