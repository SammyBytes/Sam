/** TypeScript for one IR expression. */
import { mcpVariableName } from "../generateMcp";
import type { Expr, Traced } from "../../../ir";
import { apiVariableName } from "../generateApi";
import { storeVariableName } from "../generateStore";
import { checkVariableName } from "../generateCheck";

const OPERATORS = { "??": "??", "==": "===", "!=": "!==", "<": "<", ">": ">" } as const;

export function emitExpression(expression: Expr): string {
  switch (expression.op) {
    case "literal":
      return JSON.stringify(expression.value);
    case "name":
      return expression.name;
    case "template":
      return emitTemplate(expression.chunks, expression.values);
    case "member": {
      const object = emitExpression(expression.object);
      // `await x.ok` would read `ok` from the promise
      return object.startsWith("await ") ? `(${object}).${expression.property}` : `${object}.${expression.property}`;
    }
    case "binary":
      if (expression.operator === "??") return `(${emitChain(expression.left)} ?? ${emitExpression(expression.right)})`;
      return `${emitExpression(expression.left)} ${OPERATORS[expression.operator]} ${emitExpression(expression.right)}`;
    case "unary":
      return `${expression.operator}${emitExpression(expression.argument)}`;
    case "list":
      return `[${list(expression.items)}]`;
    case "agent": {
      const call = `${JSON.stringify(expression.agent)}, ${emitExpression(expression.input)}`;
      const trailing = options(expression, expression.reads);
      if (expression.schema === undefined) return `await sam.useUnsafe(${call}${trailing})`;
      return `await sam.use(${call}, ${expression.schema}Schema${trailing})`;
    }
    case "check":
      return `await runCheck(${checkVariableName(expression.check)}${options(expression)})`;
    case "api":
      return `await sam.call(${apiVariableName(expression.api)}, [${list(expression.args)}]${options(expression)})`;
    case "mcp":
      return emitMcp(expression);
    case "store":
      return emitStore(expression);
    case "approve":
      return `await sam.approve(${JSON.stringify(expression.message)}, ${emitExpression(expression.value)}${options(expression)})`;
    case "publish":
      return `await sam.publish(${JSON.stringify(expression.vcs)}, ${emitExpression(expression.title)}, ${emitExpression(expression.body)}${options(expression)})`;
    case "readFile":
      return `await sam.file(${emitExpression(expression.path)})`;
    case "callFlow":
      return `(await ${expression.flow}(${list(expression.args)}))`;
    case "call":
      // the runtime knows which values are private
      if (expression.callee.op === "name" && expression.callee.name === "chunk") return `sam.chunk(${list(expression.args)})`;
      return `${emitExpression(expression.callee)}(${list(expression.args)})`;
  }
}

/** The left of `??`: an absent record on the way ends the chain instead of throwing. */
function emitChain(expression: Expr): string {
  if (expression.op === "binary" && expression.operator === "??") return `(${emitChain(expression.left)} ?? ${emitChain(expression.right)})`;
  if (expression.op !== "member") return emitExpression(expression);
  const object = emitChain(expression.object);
  return `${object.startsWith("await ") ? `(${object})` : object}?.${expression.property}`;
}

function emitStore({ store, operation, record, fields, limit, cancel }: Extract<Expr, { op: "store" }>): string {
  const named = `{ ${fields.map(({ name, value }) => `${JSON.stringify(name)}: ${emitExpression(value)}`).join(", ")} }`;
  const given =
    operation === "append"
      ? [`record: ${record ? emitExpression(record) : named}`]
      : [...(limit === undefined ? [] : [`limit: ${limit}`]), ...(fields.length === 0 ? [] : [`where: ${named}`])];
  if (cancel) given.push(`signal: ${cancel}`);
  const last = given.length === 0 ? "" : `, { ${given.join(", ")} }`;
  return `await sam.store(${storeVariableName(store)}, ${JSON.stringify(operation)}${last})`;
}

function emitMcp({ server, tool, args, approve, schema, cancel }: Extract<Expr, { op: "mcp" }>): string {
  const given = args.map(({ name, value }) => `${JSON.stringify(name)}: ${emitExpression(value)}`);
  const extra = [...(approve ? ["approve: true"] : []), ...(schema ? [`schema: ${schema}Schema`] : []), ...(cancel ? [`signal: ${cancel}`] : [])];
  const last = extra.length === 0 ? "" : `, { ${extra.join(", ")} }`;
  return `await sam.mcp(${mcpVariableName(server)}, ${JSON.stringify(tool)}, { ${given.join(", ")} }${last})`;
}

const list = (items: Expr[]): string => items.map(emitExpression).join(", ");

/** The trailing options argument of a runtime call, or nothing. */
function options({ cancel, node }: Traced, reads?: string[]): string {
  const parts = [...(reads ? [`reads: ${JSON.stringify(reads)}`] : []), ...(cancel ? [`signal: ${cancel}`] : []), ...(node ? [`node: ${JSON.stringify(node)}`] : [])];
  return parts.length === 0 ? "" : `, { ${parts.join(", ")} }`;
}

/** Objects are interpolated as JSON, everything else as text. */
function emitTemplate(chunks: string[], values: Expr[]): string {
  const parts = chunks.map((chunk, index) => {
    const value = values[index];
    if (value === undefined) return escapeTemplateChunk(chunk);
    const code = emitExpression(value);
    // a name or a property path can be read twice; anything else is run once and handed over
    const text = /^[A-Za-z_]\w*(\.[A-Za-z_]\w*)*$/.test(code)
      ? `typeof (${code}) === "object" && (${code}) !== null ? JSON.stringify(${code}) : (${code})`
      : `((value: unknown) => typeof value === "object" && value !== null ? JSON.stringify(value) : value)(${code})`;
    return `${escapeTemplateChunk(chunk)}\${${text}}`;
  });
  return `\`${parts.join("")}\``;
}

/** Escapes text so it can be embedded in a template literal. */
function escapeTemplateChunk(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
}
