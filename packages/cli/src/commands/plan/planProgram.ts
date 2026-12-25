import type {
  AgentNode,
  ApiNode,
  CheckNode,
  ExpressionNode,
  FlowNode,
  ProgramNode,
  StatementNode,
} from "@sam-lang/compiler";
import { nodeId } from "@sam-lang/spec";
import { renderExpression, staticString } from "./renderExpression";

/** A planned agent call. */
export interface PlanAgentStep {
  /** Stable node id shared with `sam run --events`. */
  id?: string;
  kind: "agent";
  agent: string;
  /** `safe` validates a schema; `unsafe` trusts the runner output. */
  variant: "safe" | "unsafe";
  schema?: string;
  /** Exact prompt, or `null` when it depends on execution. */
  prompt: string | null;
  runner?: string;
  provider?: string;
  model?: string;
}

/** A planned check execution. */
export interface PlanCheckStep {
  /** Stable node id shared with `sam run --events`. */
  id?: string;
  kind: "check";
  name: string;
  /** Command declared by the check, if the declaration is present. */
  command?: string;
}

export interface PlanApproveStep {
  kind: "approve";
  id?: string;
  message: string;
}

export interface PlanApiStep {
  kind: "api";
  id?: string;
  name: string;
}

/** Where an `api` sends data, so it can be read before anything runs. */
export interface PlanApi {
  name: string;
  method: string;
  /** The URL, or `env(NAME)` when it is only known at run time. */
  destination: string;
  /** Variable holding the credential. A literal one is never printed. */
  credential?: string;
}

/** Both sides of a conditional, at least one of which contains a call. */
export interface PlanBranchStep {
  /** Stable node id shared with `sam run --events`. */
  id?: string;
  kind: "branch";
  condition: string;
  then: PlanStep[];
  else: PlanStep[];
}

/** A bounded loop, planned once and annotated with its round cap. */
export interface PlanLoopStep {
  /** Stable node id shared with `sam run --events`. */
  id?: string;
  kind: "loop";
  maxRounds: string;
  body: PlanStep[];
}

/** A `for` body, planned once. */
export interface PlanForStep {
  /** Stable node id shared with `sam run --events`. */
  id?: string;
  kind: "for";
  iterator: string;
  iterable: string;
  parallel: boolean;
  body: PlanStep[];
}

/** One node in the static plan. */
export type PlanStep =
  | PlanAgentStep
  | PlanCheckStep
  | PlanApiStep
  | PlanApproveStep
  | PlanBranchStep
  | PlanLoopStep
  | PlanForStep;

/** The static call graph of one flow. */
export interface PlanReport {
  flow: string;
  /** Number of agent call sites, not loop repetitions. */
  agents: number;
  /** Number of check call sites, not loop repetitions. */
  checks: number;
  /** Declared `api`s. Absent when the program has none. */
  apis?: PlanApi[];
  steps: PlanStep[];
}

interface PlanContext {
  flow: string;
  /** Keep `if`, `for` and `loop` even when they contain no calls. */
  full: boolean;
  agents: Map<string, AgentNode>;
  checks: Map<string, CheckNode>;
}

/**
 * Builds the static call graph of a flow.
 *
 * @remarks
 * Both sides of every conditional are walked. Loops and `for` bodies are
 * walked once, so the plan describes the cycle instead of repeating identical
 * calls `max_rounds` times. Statements without agent or check calls are
 * omitted, except for the conditions and bounds that explain the calls that
 * remain.
 *
 * @param program - Parsed program, used to resolve agent and check declarations.
 * @param flow - Entry flow selected by the caller.
 * @param options - `full` keeps control-flow nodes that contain no calls, so
 *   every node that `sam run --events` can mark has an id in the plan.
 * @returns A deterministic tree of planned calls.
 */
export function planFlow(
  program: ProgramNode,
  flow: FlowNode,
  options: { full?: boolean } = {},
): PlanReport {
  const context: PlanContext = {
    flow: flow.name,
    full: options.full === true,
    agents: new Map(),
    checks: new Map(),
  };

  for (const node of program.body) {
    if (node.type === "AgentDeclaration") context.agents.set(node.name, node);
    if (node.type === "CheckDeclaration") context.checks.set(node.name, node);
  }

  const steps = walkStatements(flow.body, context);
  const apis = program.body.filter((node) => node.type === "ApiDeclaration").map(describeApi);
  return {
    flow: flow.name,
    ...(apis.length > 0 ? { apis } : {}),
    agents: countKind(steps, "agent"),
    checks: countKind(steps, "check"),
    steps,
  };
}

/** `{ id }` for a node with a span, or nothing when the AST has none. */
function idOf(
  context: PlanContext,
  node: { span?: { start: { line: number; column: number } } },
): { id?: string } {
  return node.span ? { id: nodeId(context.flow, node.span.start) } : {};
}

function walkStatements(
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

function describeApi(api: ApiNode): PlanApi {
  const base = api.baseUrl.type === "EnvLiteral" ? `env(${api.baseUrl.value})` : api.baseUrl.value.replace(/\/$/, "");
  return {
    name: api.name,
    method: api.method,
    destination: `${base}${api.path}`,
    ...(api.token?.type === "EnvLiteral" ? { credential: api.token.value } : {}),
  };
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

function countKind(steps: readonly PlanStep[], kind: "agent" | "check"): number {
  let total = 0;
  for (const step of steps) {
    if (step.kind === kind) total++;
    if (step.kind === "branch") {
      total += countKind(step.then, kind) + countKind(step.else, kind);
    }
    if (step.kind === "loop" || step.kind === "for") {
      total += countKind(step.body, kind);
    }
  }
  return total;
}
