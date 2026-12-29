/** Finds the calls of a flow body. */

import type { AgentNode, CheckNode, ExpressionNode, StatementNode } from "@sam-lang/compiler";
import { nodeId } from "@sam-lang/spec";
import { renderExpression, staticString } from "../renderExpression";
import type { PlanAgentStep, PlanStep } from "./steps";

export interface PlanContext {
  flow: string;
  /** Keep `if`, `for` and `loop` even when they contain no calls. */
  full: boolean;
  agents: Map<string, AgentNode>;
  checks: Map<string, CheckNode>;
}

/** `{ id }` for a node with a span, or nothing when the AST has none. */
function idOf(
  context: PlanContext,
  node: { span?: { start: { line: number; column: number } } },
): { id?: string } {
  return node.span ? { id: nodeId(context.flow, node.span.start) } : {};
}

export function walkStatements(
  statements: readonly StatementNode[],
  context: PlanContext,
): PlanStep[] {
  return statements.flatMap((statement) => walkStatement(statement, context));
}

function walkStatement(
  statement: StatementNode,
  context: PlanContext,
): PlanStep[] {
  switch (statement.type) {
    case "LetStatement":
      return walkExpression(statement.value, context);
    case "ReturnStatement":
      return statement.value ? walkExpression(statement.value, context) : [];
    case "ExpressionStatement":
      return walkExpression(statement.expression, context);
    case "YieldStatement":
      return walkExpression(statement.value, context);
    case "IfStatement": {
      const conditionSteps = walkExpression(statement.condition, context);
      const thenSteps = walkStatements(statement.thenBranch, context);
      const elseSteps = walkStatements(statement.elseBranch ?? [], context);
      if (!context.full && thenSteps.length === 0 && elseSteps.length === 0) {
        return conditionSteps;
      }
      return [
        ...conditionSteps,
        {
          kind: "branch",
          ...idOf(context, statement),
          condition: renderExpression(statement.condition),
          then: thenSteps,
          else: elseSteps,
        },
      ];
    }
    case "ForStatement":
      return walkFor(statement, context);
    case "StopStatement": {
      const steps = walkExpression(statement.reason, context);
      return statement.value
        ? [...steps, ...walkExpression(statement.value, context)]
        : steps;
    }
    case "BreakStatement":
    case "ContinueStatement":
      return [];
  }
}

function walkExpression(
  expression: ExpressionNode,
  context: PlanContext,
): PlanStep[] {
  switch (expression.type) {
    case "UseExpression": {
      const promptSteps = walkExpression(expression.inputPrompt, context);
      const declared = context.agents.get(expression.agentName);
      return [agentStep(expression, declared, context), ...promptSteps];
    }
    case "CheckExpression": {
      const declared = context.checks.get(expression.checkName);
      return [
        {
          kind: "check",
          ...idOf(context, expression),
          name: expression.checkName,
          ...(declared === undefined ? {} : { command: declared.command }),
        },
      ];
    }
    case "ApproveExpression":
      return [
        ...walkExpression(expression.value, context),
        { kind: "approve", ...idOf(context, expression), message: expression.message },
      ];
    case "PublishExpression":
      return [
        ...walkExpression(expression.title, context),
        ...walkExpression(expression.body, context),
        { kind: "publish", ...idOf(context, expression), name: expression.vcsName },
      ];
    case "McpCallExpression":
      return [
        ...expression.arguments.flatMap((item) => walkExpression(item.value, context)),
        { kind: "mcp", ...idOf(context, expression), name: `${expression.server}.${expression.tool}` },
      ];
    case "StoreCallExpression":
      return [
        ...(expression.record ? walkExpression(expression.record, context) : []),
        ...expression.fields.flatMap((item) => walkExpression(item.value, context)),
        { kind: "store", ...idOf(context, expression), name: `${expression.store}.${expression.operation}` },
      ];
    case "ApiCallExpression":
      return [
        ...expression.arguments.flatMap((item) => walkExpression(item, context)),
        { kind: "api", ...idOf(context, expression), name: expression.apiName },
      ];
    case "TemplateLiteral":
      return expression.expressions.flatMap((item) =>
        walkExpression(item, context),
      );
    case "BinaryExpression":
      return [
        ...walkExpression(expression.left, context),
        ...walkExpression(expression.right, context),
      ];
    case "UnaryExpression":
      return walkExpression(expression.argument, context);
    case "MemberExpression":
      return walkExpression(expression.object, context);
    case "CallExpression":
      return [
        ...walkExpression(expression.callee, context),
        ...expression.arguments.flatMap((item) =>
          walkExpression(item, context),
        ),
      ];
    case "ArrayExpression":
      return expression.elements.flatMap((item) =>
        walkExpression(item, context),
      );
    case "LoopExpression": {
      const body = walkStatements(expression.body, context);
      if (body.length === 0 && !context.full) return [];
      return [
        {
          kind: "loop",
          ...idOf(context, expression),
          maxRounds: renderExpression(expression.maxRounds),
          body,
        },
      ];
    }
    case "ForStatement":
      return walkFor(expression, context);
    case "Identifier":
    case "Literal":
      return [];
  }
}

function walkFor(
  statement: Extract<StatementNode, { type: "ForStatement" }>,
  context: PlanContext,
): PlanStep[] {
  const body = walkStatements(statement.body, context);
  if (body.length === 0 && !context.full) return [];

  return [
    {
      kind: "for",
      ...idOf(context, statement),
      iterator: statement.iterator,
      iterable: renderExpression(statement.iterable),
      parallel: statement.parallel !== undefined,
      body,
    },
  ];
}

function agentStep(
  expression: Extract<ExpressionNode, { type: "UseExpression" }>,
  declared: AgentNode | undefined,
  context: PlanContext,
): PlanAgentStep {
  const step: PlanAgentStep = {
    kind: "agent",
    ...idOf(context, expression),
    agent: expression.agentName,
    variant: expression.variant,
    prompt: staticString(expression.inputPrompt),
  };

  if (expression.schema !== undefined) step.schema = expression.schema;
  if (expression.reads) step.reads = expression.reads.map(({ store, field }) => `${store}.${field}`);
  if (declared === undefined) return step;

  const runner = property(declared, "runner");
  const provider = property(declared, "provider");
  const model = property(declared, "model");
  if (typeof runner === "string") step.runner = runner;
  if (typeof provider === "string") step.provider = provider;
  if (typeof model === "string") step.model = model;
  return step;
}

function property(agent: AgentNode, name: string): unknown {
  return agent.properties.find((propertyNode) => propertyNode.name === name)
    ?.value.value;
}
