/** Scopes, bindings and references inside flows. */

import type { SourceSpan } from "@sam-lang/diagnostics";
import type { ExpressionNode, FlowNode, LoopExpressionNode, StatementNode } from "../../parser/ast";
import type { BindingSymbol, DeclarationSymbol, Reference, Scope } from "../model";
import type { SymbolTable } from "./declarations";
import { typeFromAnnotation, inferType, unknown } from "./types";
import { addReference, addTypeReference } from "./references";

export function buildFlow(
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

export interface WalkContext {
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
    case "McpCallExpression":
      for (const argument of expression.arguments) walkExpression(argument.value, context);
      break;
    case "StoreCallExpression":
      if (expression.record) walkExpression(expression.record, context);
      for (const field of expression.fields) walkExpression(field.value, context);
      break;
    case "ApproveExpression":
      walkExpression(expression.value, context);
      break;
    case "PublishExpression":
      walkExpression(expression.title, context);
      walkExpression(expression.body, context);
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
