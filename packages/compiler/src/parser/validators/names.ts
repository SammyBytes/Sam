/**
 * A flow names only what it declares, and calls only `file`, `chunk` and other flows.
 *
 * @remarks
 * A flow becomes JavaScript. Without this, `process`, `eval` or `x.constructor.constructor(...)` would reach the
 * host: its environment, its keys and any code at all.
 */
import { semanticError } from "@sam-lang/diagnostics";
import type { ExpressionNode, FlowNode, ProgramNode, StatementNode } from "../ast";

const BUILTINS: ReadonlySet<string> = new Set(["file", "chunk"]);
/** Names the generated code declares or uses: no flow or variable may take one. */
const INTERNAL: ReadonlySet<string> = new Set(["sam", "runCheck", "globalThis",
  // the JavaScript the generated code leans on: a flow or variable so named would stand in its place
  "Array", "Bun", "Error", "JSON", "Number", "Object", "String",
  // words of the generated language: `this` would read the module, the others would not load
  ..."arguments await break case catch class const continue debugger default delete do else enum eval export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof undefined var void while with yield".split(" "),
]);

/** Also what the module declares, which a variable may shadow but a flow cannot be named after. */
const MODULE: ReadonlySet<string> = new Set([...INTERNAL, "z", "createRuntime", "providers", "capabilities"]);

export function validateNames(program: ProgramNode): void {
  const flows = new Set(program.body.flatMap((node) => (node.type === "FlowDeclaration" ? [node.name] : [])));
  // a variable so named would replace the schema a `use` validates against
  const schemas = new Set(program.body.flatMap((node) => (node.type === "SchemaDeclaration" ? [`${node.name}Schema`] : [])));
  for (const node of program.body) {
    if (node.type !== "FlowDeclaration") continue;
    if (MODULE.has(node.name) || schemas.has(node.name)) throw semanticError(`SemanticError: '${node.name}' is used by Sam itself; name the flow otherwise.`);
    new Scope(node, flows, schemas).check();
  }
}

class Scope {
  constructor(
    private readonly flow: FlowNode,
    private readonly flows: ReadonlySet<string>,
    private readonly schemas: ReadonlySet<string>,
  ) {}

  check(): void {
    const names = new Set<string>();
    for (const param of this.flow.params) this.declare(names, param.name);
    this.block(this.flow.body, names);
  }

  private fail(reason: string, span?: Parameters<typeof semanticError>[1]): never {
    throw semanticError(`SemanticError: Flow '${this.flow.name}': ${reason}`, span);
  }

  private declare(names: Set<string>, name: string): void {
    if (INTERNAL.has(name) || this.schemas.has(name) || name.includes("$")) this.fail(`'${name}' is used by Sam itself; name it otherwise.`);
    names.add(name);
  }

  private block(statements: StatementNode[], outer: ReadonlySet<string>): void {
    const names = new Set(outer);
    for (const statement of statements) this.statement(statement, names);
  }

  private statement(statement: StatementNode, names: Set<string>): void {
    switch (statement.type) {
      case "LetStatement":
        this.value(statement.value, names);
        for (const name of [statement.name].flat()) this.declare(names, name);
        break;
      case "IfStatement":
        this.value(statement.condition, names);
        this.block(statement.thenBranch, names);
        if (statement.elseBranch) this.block(statement.elseBranch, names);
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
        this.value(statement.value, names);
        break;
      case "StopStatement":
        this.value(statement.reason, names);
        if (statement.value) this.value(statement.value, names);
        break;
    }
  }

  private value(expr: ExpressionNode, names: ReadonlySet<string>): void {
    const read = (part: ExpressionNode): void => this.value(part, names);

    switch (expr.type) {
      case "Identifier":
        if (!names.has(expr.name)) this.fail(`'${expr.name}' is not declared in this flow.`, expr.span);
        break;
      case "CallExpression": {
        const { callee } = expr;
        if (callee.type !== "Identifier" || names.has(callee.name) || !(BUILTINS.has(callee.name) || this.flows.has(callee.name))) {
          this.fail("only 'file', 'chunk' and other flows can be called.");
        }
        expr.arguments.forEach(read);
        break;
      }
      case "MemberExpression":
        read(expr.object);
        break;
      case "BinaryExpression":
        read(expr.left);
        read(expr.right);
        break;
      case "UnaryExpression":
        read(expr.argument);
        break;
      case "TemplateLiteral":
        expr.expressions.forEach(read);
        break;
      case "ArrayExpression":
        expr.elements.forEach(read);
        break;
      case "UseExpression":
        read(expr.inputPrompt);
        break;
      case "ApiCallExpression":
        expr.arguments.forEach(read);
        break;
      case "McpCallExpression":
        expr.arguments.forEach((argument) => read(argument.value));
        break;
      case "StoreCallExpression":
        if (expr.record) read(expr.record);
        expr.fields.forEach((field) => read(field.value));
        break;
      case "ApproveExpression":
        read(expr.value);
        break;
      case "PublishExpression":
        read(expr.title);
        read(expr.body);
        break;
      case "ForStatement": {
        read(expr.iterable);
        if (expr.parallel) read(expr.parallel);
        const inside = new Set(names);
        this.declare(inside, expr.iterator);
        this.block(expr.body, inside);
        break;
      }
      case "LoopExpression":
        read(expr.maxRounds);
        this.block(expr.body, names);
        break;
      case "Literal":
      case "CheckExpression":
        break;
    }
  }
}
