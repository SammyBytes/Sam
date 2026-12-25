import type { SourceSpan } from "@sam-lang/diagnostics";
import type {
  ASTNode,
  ExpressionNode,
  FlowNode,
  LoopExpressionNode,
  ProgramNode,
  StatementNode,
  TypeAnnotation,
} from "../parser/ast";
import type {
  BindingSymbol,
  DeclarationKind,
  DeclarationSymbol,
  MemberSymbol,
  Reference,
  ReferenceKind,
  Scope,
  SemanticModel,
  TypeRef,
} from "./model";

const PRIMITIVE_TYPES = new Set(["string", "number", "boolean"]);

/**
 * Builds the shared semantic model for a parsed program.
 *
 * @remarks
 * The model is best-effort and never throws. It tracks top-level declarations,
 * flow-local bindings, lexical scopes, schema and primitive types, and the
 * references it can resolve without full type inference. Member access and
 * expression types beyond `use`, `check`, literals, arrays and identifiers are
 * reported as `unknown`.
 *
 * @param program - Parsed program, normally from `Parser.parse()` or
 * `Parser.parseOnly()`.
 * @returns Declarations, scopes and resolved references.
 */
export function buildSemanticModel(program: ProgramNode): SemanticModel {
  const declarations: DeclarationSymbol[] = [];
  const references: Reference[] = [];
  const schemas = new Map<string, DeclarationSymbol>();
  const agents = new Map<string, DeclarationSymbol>();
  const checks = new Map<string, DeclarationSymbol>();
  const providers = new Map<string, DeclarationSymbol>();
  const apis = new Map<string, DeclarationSymbol>();
  const capabilities = new Map<string, DeclarationSymbol>();

  for (const node of program.body) {
    const declaration = declarationFrom(node);
    declarations.push(declaration);
    if (node.type === "SchemaDeclaration") schemas.set(node.name, declaration);
    if (node.type === "AgentDeclaration") agents.set(node.name, declaration);
    if (node.type === "CheckDeclaration") checks.set(node.name, declaration);
    if (node.type === "ProviderDeclaration") providers.set(node.name, declaration);
    if (node.type === "ApiDeclaration") apis.set(node.name, declaration);
    if (node.type === "CapabilityDeclaration") {
      capabilities.set(node.name, declaration);
    }
  }

  for (const [index, node] of program.body.entries()) {
    declarations[index]!.members = membersOf(node, schemas);
  }

  const symbols: SymbolTable = { agents, apis, checks, providers, capabilities };
  const moduleScope: Scope = {
    id: "scope:module",
    kind: "module",
    bindings: [],
  };
  const scopes: Scope[] = [moduleScope];

  for (const node of program.body) {
    if (node.type === "FlowDeclaration") {
      buildFlow(node, node.name, scopes, references, schemas, symbols);
    }
    if (node.type === "SchemaDeclaration") {
      for (const field of node.fields) {
        addTypeReference(field.fieldType, schemas, references);
      }
    }
  }

  return { declarations, scopes, references };
}

interface SymbolTable {
  agents: Map<string, DeclarationSymbol>;
  apis: Map<string, DeclarationSymbol>;
  checks: Map<string, DeclarationSymbol>;
  providers: Map<string, DeclarationSymbol>;
  capabilities: Map<string, DeclarationSymbol>;
}

function declarationFrom(node: ASTNode): DeclarationSymbol {
  const kind = declarationKind(node);
  return {
    id: `${kind}:${node.name}`,
    kind,
    name: node.name,
    ...(node.span ? { span: node.span } : {}),
    ...(node.nameSpan ? { nameSpan: node.nameSpan } : {}),
    members: [],
  };
}

function declarationKind(node: ASTNode): DeclarationKind {
  switch (node.type) {
    case "SchemaDeclaration":
      return "schema";
    case "ProviderDeclaration":
      return "provider";
    case "AgentDeclaration":
      return "agent";
    case "FlowDeclaration":
      return "flow";
    case "CheckDeclaration":
      return "check";
    case "CapabilityDeclaration":
      return "capability";
    case "ApiDeclaration":
      return "api";
  }
}

function membersOf(
  node: ASTNode,
  schemas: Map<string, DeclarationSymbol>,
): MemberSymbol[] {
  switch (node.type) {
    case "SchemaDeclaration":
      return node.fields.map((field) => ({
        name: field.name,
        kind: "field" as const,
        type: typeFromAnnotation(field.fieldType, schemas),
        ...(field.span ? { span: field.span } : {}),
      }));
    case "AgentDeclaration":
      return node.properties.map((property) => ({
        name: property.name,
        kind: "property" as const,
        ...(property.span ? { span: property.span } : {}),
      }));
    case "ProviderDeclaration":
      return node.properties.map((property) => ({
        name: property.name,
        kind: "property" as const,
        ...(property.span ? { span: property.span } : {}),
      }));
    case "CapabilityDeclaration":
      return node.properties.map((property) => ({
        name: property.name,
        kind: "property" as const,
        ...(property.span ? { span: property.span } : {}),
      }));
    case "CheckDeclaration":
      return [
        { name: "run", kind: "property", type: primitive("string") },
        { name: "cwd", kind: "property", type: primitive("string") },
        { name: "timeout", kind: "property", type: primitive("number") },
      ];
    case "ApiDeclaration":
    case "FlowDeclaration":
      return node.params.map((param) => ({
        name: param.name,
        kind: "parameter" as const,
        type: typeFromAnnotation(param.type, schemas),
        ...(param.nameSpan ?? param.type.span
          ? { span: param.nameSpan ?? param.type.span }
          : {}),
      }));
  }
}

function buildFlow(
  flow: FlowNode,
  flowName: string,
  scopes: Scope[],
  references: Reference[],
  schemas: Map<string, DeclarationSymbol>,
  symbols: SymbolTable,
): void {
  const scope: Scope = {
    id: `scope:flow:${flowName}`,
    kind: "flow",
    ...(flow.span ? { range: flow.span } : {}),
    parentId: scopes[0]!.id,
    bindings: [],
  };
  scopes.push(scope);

  const visible = new Map<string, BindingSymbol>();
  for (const param of flow.params) {
    const binding: BindingSymbol = {
      id: `binding:${scope.id}:${param.name}`,
      name: param.name,
      kind: "parameter",
      ...(param.nameSpan ? { nameSpan: param.nameSpan } : {}),
      type: typeFromAnnotation(param.type, schemas),
    };
    scope.bindings.push(binding);
    visible.set(binding.name, binding);
    addTypeReference(param.type, schemas, references);
  }

  walkStatements(flow.body, {
    scope,
    scopes,
    references,
    schemas,
    symbols,
    visible,
  });
}

interface WalkContext {
  scope: Scope;
  scopes: Scope[];
  references: Reference[];
  schemas: Map<string, DeclarationSymbol>;
  symbols: SymbolTable;
  visible: Map<string, BindingSymbol>;
}

function walkStatements(
  statements: StatementNode[],
  context: WalkContext,
): void {
  for (const statement of statements) {
    switch (statement.type) {
      case "LetStatement": {
        walkExpression(statement.value, context);
        if (typeof statement.name !== "string") break;
        const binding: BindingSymbol = {
          id: `binding:${context.scope.id}:${statement.name}`,
          name: statement.name,
          kind: "let",
          ...(statement.nameSpan ? { nameSpan: statement.nameSpan } : {}),
          type: inferType(statement.value, context),
        };
        context.scope.bindings.push(binding);
        context.visible.set(binding.name, binding);
        break;
      }
      case "ExpressionStatement":
        walkExpression(statement.expression, context);
        break;
      case "ReturnStatement":
        if (statement.value) walkExpression(statement.value, context);
        break;
      case "YieldStatement":
        walkExpression(statement.value, context);
        break;
      case "StopStatement":
        walkExpression(statement.reason, context);
        if (statement.value) walkExpression(statement.value, context);
        break;
      case "IfStatement":
        walkExpression(statement.condition, context);
        walkStatements(statement.thenBranch, context);
        if (statement.elseBranch) {
          walkStatements(statement.elseBranch, context);
        }
        break;
      case "ForStatement": {
        walkForStatement(statement, context);
        break;
      }
      case "BreakStatement":
      case "ContinueStatement":
        break;
    }
  }
}

function childScope(
  parent: WalkContext,
  kind: "for" | "loop",
  range: SourceSpan | undefined,
): WalkContext {
  const scope: Scope = {
    id: `scope:${kind}:${parent.scope.id}:${parent.scopes.length}`,
    kind,
    ...(range ? { range } : {}),
    parentId: parent.scope.id,
    bindings: [],
  };
  parent.scopes.push(scope);
  return {
    ...parent,
    scope,
    visible: new Map(parent.visible),
  };
}

function walkExpression(expression: ExpressionNode, context: WalkContext): void {
  switch (expression.type) {
    case "Identifier": {
      const binding = context.visible.get(expression.name);
      if (expression.span) {
        addReference(
          context.references,
          expression.name,
          "variable",
          expression.span,
          binding?.id,
        );
      }
      break;
    }
    case "UseExpression": {
      const agent = context.symbols.agents.get(expression.agentName)?.id;
      if (expression.agentSpan) {
        addReference(
          context.references,
          expression.agentName,
          "agent",
          expression.agentSpan,
          agent,
        );
      }
      if (expression.schema && expression.schemaSpan) {
        addReference(
          context.references,
          expression.schema,
          "schema",
          expression.schemaSpan,
          context.schemas.get(expression.schema)?.id,
        );
      }
      walkExpression(expression.inputPrompt, context);
      break;
    }
    case "CheckExpression": {
      if (expression.checkNameSpan) {
        addReference(
          context.references,
          expression.checkName,
          "check",
          expression.checkNameSpan,
          context.symbols.checks.get(expression.checkName)?.id,
        );
      }
      break;
    }
    case "ApiCallExpression": {
      if (expression.apiSpan) {
        addReference(context.references, expression.apiName, "api", expression.apiSpan, context.symbols.apis.get(expression.apiName)?.id);
      }
      for (const argument of expression.arguments) walkExpression(argument, context);
      break;
    }
    case "ApproveExpression":
      walkExpression(expression.value, context);
      break;
    case "BinaryExpression":
      walkExpression(expression.left, context);
      walkExpression(expression.right, context);
      break;
    case "UnaryExpression":
      walkExpression(expression.argument, context);
      break;
    case "TemplateLiteral":
      for (const item of expression.expressions) {
        walkExpression(item, context);
      }
      break;
    case "MemberExpression":
      walkExpression(expression.object, context);
      break;
    case "CallExpression":
      walkExpression(expression.callee, context);
      for (const argument of expression.arguments) {
        walkExpression(argument, context);
      }
      break;
    case "ArrayExpression":
      for (const element of expression.elements) {
        walkExpression(element, context);
      }
      break;
    case "ForStatement":
      walkForStatement(expression, context);
      break;
    case "LoopExpression":
      walkLoopExpression(expression, context);
      break;
    case "Literal":
      break;
  }
}

function walkForStatement(
  statement: Extract<StatementNode, { type: "ForStatement" }>,
  context: WalkContext,
): void {
  walkExpression(statement.iterable, context);
  const child = childScope(context, "for", statement.span);
  const elementType = inferType(statement.iterable, context);
  const binding: BindingSymbol = {
    id: `binding:${child.scope.id}:${statement.iterator}`,
    name: statement.iterator,
    kind: "iterator",
    ...(statement.iteratorSpan ? { nameSpan: statement.iteratorSpan } : {}),
    type:
      elementType.kind === "array"
        ? (elementType.elementType ?? unknown())
        : unknown(),
  };
  child.scope.bindings.push(binding);
  child.visible.set(binding.name, binding);
  walkStatements(statement.body, child);
}

function walkLoopExpression(
  expression: LoopExpressionNode,
  context: WalkContext,
): void {
  walkExpression(expression.maxRounds, context);
  const child = childScope(context, "loop", expression.span);
  walkStatements(expression.body, child);
}

function addReference(
  references: Reference[],
  name: string,
  kind: ReferenceKind,
  span: SourceSpan,
  targetId: string | undefined,
): void {
  references.push({
    name,
    kind,
    span,
    ...(targetId ? { targetId } : {}),
  });
}

function addTypeReference(
  annotation: TypeAnnotation,
  schemas: Map<string, DeclarationSymbol>,
  references: Reference[],
): void {
  if (annotation.kind === "ArrayType") {
    addTypeReference(annotation.elementType, schemas, references);
    return;
  }
  if (annotation.kind !== "BaseType" || !annotation.span) return;
  const declaration = schemas.get(annotation.name);
  if (!declaration) return;
  addReference(references, annotation.name, "schema", annotation.span, declaration.id);
}

function typeFromAnnotation(
  annotation: TypeAnnotation,
  schemas: Map<string, DeclarationSymbol>,
): TypeRef {
  if (annotation.kind === "ArrayType") {
    return {
      kind: "array",
      elementType: typeFromAnnotation(annotation.elementType, schemas),
    };
  }
  if (annotation.kind === "EnumType") {
    return { kind: "enum", values: annotation.values };
  }
  if (PRIMITIVE_TYPES.has(annotation.name)) {
    return primitive(annotation.name);
  }
  const schema = schemas.get(annotation.name);
  if (schema) {
    return { kind: "schema", name: annotation.name, declarationId: schema.id };
  }
  return { kind: "unknown", name: annotation.name };
}

function inferType(expression: ExpressionNode, context: WalkContext): TypeRef {
  switch (expression.type) {
    case "Literal":
      return primitive(typeof expression.value);
    case "TemplateLiteral":
      return primitive("string");
    case "UseExpression":
      return expression.schema
        ? {
            kind: "schema",
            name: expression.schema,
            declarationId: context.schemas.get(expression.schema)?.id,
          }
        : unknown();
    case "CheckExpression":
      return { kind: "check-result" };
    case "Identifier":
      return context.visible.get(expression.name)?.type ?? unknown();
    case "ArrayExpression": {
      const first = expression.elements[0];
      return {
        kind: "array",
        elementType: first ? inferType(first, context) : unknown(),
      };
    }
    case "BinaryExpression":
    case "UnaryExpression":
      return primitive("boolean");
    case "CallExpression":
      return expression.callee.type === "Identifier" &&
        expression.callee.name === "file"
        ? primitive("string")
        : unknown();
    default:
      return unknown();
  }
}

function primitive(name: string): TypeRef {
  return { kind: "primitive", name };
}

function unknown(): TypeRef {
  return { kind: "unknown" };
}
