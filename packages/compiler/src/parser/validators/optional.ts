/**
 * An `optional` field may be absent, so reading one takes a default: `member.note ?? "none"`.
 *
 * @remarks
 * Types are followed from where records come from: parameters, `use`, `call`, stores, `approve`, loops. Where one
 * cannot be told, a field that is optional in any schema needs the default all the same, so nothing slips through.
 */
import { semanticError } from "@sam-lang/diagnostics";
import type { ExpressionNode, ProgramNode, SchemaNode, StatementNode, TypeAnnotation } from "../ast";

type Type =
  | { kind: "schema"; name: string }
  | { kind: "list"; item: Type }
  | { kind: "result"; value: Type }
  | { kind: "plain" }
  | { kind: "unknown" };

const PLAIN: Type = { kind: "plain" };
const UNKNOWN: Type = { kind: "unknown" };

type Names = Map<string, Type>;
/** What the statements of one loop give back through `yield` and `stop`. */
type Given = { yielded: Type[]; stopped: Type[] };

export function validateOptionalReads(program: ProgramNode): void {
  const schemas = new Map(program.body.flatMap((node) => (node.type === "SchemaDeclaration" ? [[node.name, node] as const] : [])));
  const optional = new Set([...schemas.values()].flatMap((schema) => schema.fields.filter((field) => field.optional).map((field) => field.name)));
  if (optional.size === 0) return;

  const returns = new Map(program.body.flatMap((node) => (node.type === "ApiDeclaration" && node.returns ? [[node.name, node.returns] as const] : [])));
  const stores = new Map(program.body.flatMap((node) => (node.type === "StoreDeclaration" ? [[node.name, node.schema] as const] : [])));
  const flows = new Map(
    program.body.flatMap((node) => (node.type === "FlowDeclaration" ? [[node.name, node.params.map((param) => annotated(param.type, schemas))] as const] : [])),
  );
  for (const node of program.body) {
    if (node.type !== "FlowDeclaration") continue;
    const names: Names = new Map(node.params.map((param) => [param.name, annotated(param.type, schemas)]));
    new Reader(schemas, optional, returns, stores, flows).block(node.body, names, { yielded: [], stopped: [] });
  }
}

function annotated(type: TypeAnnotation, schemas: ReadonlyMap<string, SchemaNode>): Type {
  if (type.kind === "ArrayType") return { kind: "list", item: annotated(type.elementType, schemas) };
  return type.kind === "BaseType" && schemas.has(type.name) ? { kind: "schema", name: type.name } : PLAIN;
}

/** The one type of several values, or unknown. */
function same(types: Type[]): Type {
  const [first] = types;
  return first && types.every((type) => JSON.stringify(type) === JSON.stringify(first)) ? first : UNKNOWN;
}

class Reader {
  constructor(
    private readonly schemas: ReadonlyMap<string, SchemaNode>,
    private readonly optional: ReadonlySet<string>,
    private readonly returns: ReadonlyMap<string, string>,
    private readonly stores: ReadonlyMap<string, string>,
    private readonly flows: ReadonlyMap<string, Type[]>,
  ) {}

  block(statements: StatementNode[], outer: Names, given: Given): void {
    const names = new Map(outer);
    for (const statement of statements) this.statement(statement, names, given);
  }

  private statement(statement: StatementNode, names: Names, given: Given): void {
    switch (statement.type) {
      case "LetStatement": {
        let type = this.value(statement.value, names);
        if (statement.propagate && type.kind === "result") type = type.value;
        if (typeof statement.name === "string") names.set(statement.name, type);
        else for (const name of statement.name) names.set(name, UNKNOWN);
        break;
      }
      case "IfStatement":
        this.value(statement.condition, names);
        this.block(statement.thenBranch, names, given);
        if (statement.elseBranch) this.block(statement.elseBranch, names, given);
        break;
      case "ReturnStatement":
        if (statement.value) this.value(statement.value, names);
        break;
      case "ExpressionStatement":
        this.value(statement.expression, names);
        break;
      case "ForStatement":
        this.value(statement, names);
        break;
      case "YieldStatement":
        given.yielded.push(this.value(statement.value, names));
        break;
      case "StopStatement":
        this.value(statement.reason, names);
        if (statement.value) given.stopped.push(this.value(statement.value, names));
        break;
    }
  }

  /** Checks an expression and gives its type. `defaulted` is set on the left of `??`. */
  private value(expr: ExpressionNode, names: Names, defaulted = false): Type {
    const read = (part: ExpressionNode): Type => this.value(part, names);

    switch (expr.type) {
      case "Identifier":
        return names.get(expr.name) ?? UNKNOWN;
      case "MemberExpression":
        return this.member(expr, this.value(expr.object, names, defaulted), defaulted);
      case "BinaryExpression": {
        if (expr.operator !== "??") {
          read(expr.left);
          read(expr.right);
          return PLAIN;
        }
        const left = this.value(expr.left, names, true);
        const right = this.value(expr.right, names, defaulted);
        return left.kind === "unknown" ? UNKNOWN : same([left, right]);
      }
      case "UnaryExpression":
        read(expr.argument);
        return PLAIN;
      case "Literal":
        return PLAIN;
      case "TemplateLiteral":
        expr.expressions.forEach(read);
        return PLAIN;
      case "ArrayExpression":
        return { kind: "list", item: same(expr.elements.map(read)) };
      case "CallExpression": {
        const given = expr.arguments.map(read);
        const flow = expr.callee.type === "Identifier" ? this.flows.get(expr.callee.name) : undefined;
        flow?.forEach((wanted, index) => this.argument(expr.callee as { name: string }, wanted, given[index] ?? UNKNOWN));
        return UNKNOWN;
      }
      case "UseExpression":
        read(expr.inputPrompt);
        return { kind: "result", value: expr.schema ? { kind: "schema", name: expr.schema } : PLAIN };
      case "ApiCallExpression": {
        expr.arguments.forEach(read);
        const name = this.returns.get(expr.apiName);
        return { kind: "result", value: name ? { kind: "schema", name } : UNKNOWN };
      }
      case "StoreCallExpression": {
        if (expr.record) read(expr.record);
        expr.fields.forEach((field) => read(field.value));
        const record: Type = { kind: "schema", name: this.stores.get(expr.store) ?? "" };
        const value = expr.operation === "latest" ? record : expr.operation === "last" ? ({ kind: "list", item: record } as const) : PLAIN;
        return { kind: "result", value };
      }
      case "McpCallExpression":
        expr.arguments.forEach((argument) => read(argument.value));
        return { kind: "result", value: UNKNOWN };
      case "ApproveExpression":
        return { kind: "result", value: read(expr.value) };
      case "PublishExpression":
        read(expr.title);
        read(expr.body);
        return { kind: "result", value: UNKNOWN };
      case "ForStatement": {
        const source = read(expr.iterable);
        if (expr.parallel) read(expr.parallel);
        const inside: Given = { yielded: [], stopped: [] };
        this.block(expr.body, new Map(names).set(expr.iterator, source.kind === "list" ? source.item : UNKNOWN), inside);
        return { kind: "list", item: same(inside.yielded) };
      }
      case "LoopExpression": {
        read(expr.maxRounds);
        this.block(expr.body, names, { yielded: [], stopped: [] });
        return UNKNOWN;
      }
      default:
        return UNKNOWN;
    }
  }

  /** A flow reads its parameters as their schema says: what may lack a field it requires cannot be passed. */
  private argument(flow: { name: string }, wanted: Type, given: Type): void {
    if (JSON.stringify(wanted) === JSON.stringify(given) || !this.requiresAny(wanted)) return;
    throw semanticError(
      `SemanticError: '${flow.name}' takes a record whose fields are optional elsewhere, and what is passed is not surely that record. Pass a value of the parameter's schema.`,
    );
  }

  /** Whether a type requires a field whose name is optional somewhere, however deeply. */
  private requiresAny(type: Type, seen = new Set<string>()): boolean {
    if (type.kind === "list") return this.requiresAny(type.item, seen);
    if (type.kind !== "schema" || seen.has(type.name)) return false;
    seen.add(type.name);
    return (this.schemas.get(type.name)?.fields ?? []).some(
      (field) => !field.optional && (this.optional.has(field.name) || this.requiresAny(annotated(field.fieldType, this.schemas), seen)),
    );
  }

  private member(expr: Extract<ExpressionNode, { type: "MemberExpression" }>, object: Type, defaulted: boolean): Type {
    const { property } = expr;
    const refuse = (reason: string): never => {
      throw semanticError(`SemanticError: ${reason} Give it a default: \`... .${property} ?? value\`.`, expr.propertySpan);
    };

    if (object.kind === "schema") {
      const field = this.schemas.get(object.name)?.fields.find((item) => item.name === property);
      // not of this schema: the value may be of another one, which reached here under its name
      if (!field && this.optional.has(property) && !defaulted) refuse(`'${property}' is not in '${object.name}', and is optional in another schema.`);
      if (!field) return UNKNOWN;
      if (field.optional && !defaulted) refuse(`'${property}' is optional in '${object.name}', so it may be absent.`);
      return annotated(field.fieldType, this.schemas);
    }
    if (object.kind === "result") return property === "value" ? object.value : PLAIN;
    // a parameter says what is passed to it, not what arrives: a `string` may be handed a record
    if (this.optional.has(property) && !defaulted) {
      refuse(`'${property}' is optional in a schema, and the type here cannot be told.`);
    }
    return object.kind === "unknown" ? UNKNOWN : PLAIN;
  }
}
