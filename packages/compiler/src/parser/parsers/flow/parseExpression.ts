import { syntaxError } from "@sam-lang/diagnostics";
import type { SourceSpan } from "@sam-lang/diagnostics";
import type { ExpressionNode } from "../../ast";
import type { IParserContext } from "../../types";
import { spanFrom } from "../../span";
import { isApiCall, parseApiCall } from "./parseApiCall";
import { isStoreCall, parseStoreCall } from "./parseStoreCall";
import { isMcpCall, parseMcpCall } from "./parseMcpCall";
import { isApprove, parseApprove } from "./parseApprove";
import { isPublish, parsePublish } from "./parsePublish";

/**
 * Parses an expression from the given parser context. This function serves as the entry point for parsing expressions and delegates to more specific parsing functions based on the structure of the expression.
 * @param context  The parser context containing the tokens to be parsed.
 * @returns  An ExpressionNode representing the parsed expression.
 */
export function parseExpression(context: IParserContext): ExpressionNode {
  return parseComparison(context);
}

/**
 * Parses comparison expressions, which can include operators like '==', '!=', '<', and '>'.
 * @param context The parser context.
 * @returns An ExpressionNode representing the comparison expression.
 */
function parseComparison(context: IParserContext): ExpressionNode {
  const left = parseDefault(context);

  const token = context.peek();
  if (
    token.type === "EQUALS_EQUALS" ||
    token.type === "NOT_EQUALS" ||
    token.type === "LESS_THAN" ||
    token.type === "GREATER_THAN"
  ) {
    context.advance();
    const right = parseDefault(context);
    return {
      type: "BinaryExpression",
      operator: token.value as "==" | "!=" | "<" | ">",
      left,
      right,
    };
  }

  return left;
}

/** `a ?? b`: `b` when `a` is absent. Binds tighter than a comparison. */
function parseDefault(context: IParserContext): ExpressionNode {
  let left = parseUnary(context);
  while (context.peek().type === "COALESCE") {
    context.advance();
    left = { type: "BinaryExpression", operator: "??", left, right: parseUnary(context) };
  }
  return left;
}

/**
 * Parses unary expressions, which can include negation using the '!' operator.
 * For example, it can parse expressions like `!a`.
 * @param context The parser context.
 * @returns An ExpressionNode representing the unary expression.
 */
function parseUnary(context: IParserContext): ExpressionNode {
  if (context.peek().type === "NOT") {
    context.advance();
    const argument = parseUnary(context);
    return {
      type: "UnaryExpression",
      operator: "!",
      argument,
    };
  }

  return parseMember(context);
}

/**
 * Parses member expressions, which can include property access using the dot operator.
 * For example, it can parse expressions like `object.property`.
 * @param context  The parser context.
 * @returns An ExpressionNode representing the member expression.
 */
function parseMember(context: IParserContext): ExpressionNode {
  let expr = parsePrimary(context);

  while (context.peek().type === "DOT" || context.peek().type === "LPAREN") {
    if (context.peek().type === "DOT") {
      context.advance(); // consume '.'
      const propToken = context.consume(
        "IDENTIFIER",
        "Expected property name after '.'",
      );
      if (isMcpCall(context, expr)) {
        expr = parseMcpCall(context, expr as { name: string }, propToken, () => parseExpression(context));
        continue;
      }
      if (isStoreCall(context, expr)) {
        expr = parseStoreCall(context, expr as { name: string }, propToken, () => parseExpression(context));
        continue;
      }
      expr = {
        type: "MemberExpression",
        object: expr,
        property: propToken.value,
        propertySpan: spanFrom(propToken),
      };
    } else if (context.peek().type === "LPAREN") {
      expr = parseCall(context, expr);
    }
  }

  return expr;
}

/** `reads [Store.field, ...]` after a `use`. The word is contextual: a `[` must follow it on the same line. */
function parseReads(context: IParserContext): { store: string; field: string }[] | undefined {
  const word = context.peek();
  const next = context.peekNext();
  if (word.value !== "reads" || next?.type !== "LBRACKET" || next.line !== word.line || context.previous().line !== word.line) return undefined;
  context.advance();
  context.advance();
  const reads: { store: string; field: string }[] = [];
  do {
    const store = context.consume("IDENTIFIER", "Expected 'Store.field' inside 'reads'");
    context.consume("DOT", "Expected 'Store.field' inside 'reads'");
    const field = context.advance();
    reads.push({ store: store.value, field: field.value });
  } while (context.peek().type === "COMMA" && context.advance());
  context.consume("RBRACKET", "Expected ']' after 'reads'");
  return reads;
}

function parseCall(
  context: IParserContext,
  callee: ExpressionNode,
): ExpressionNode {
  context.consume("LPAREN", "Expected '(' after function name");
  const args: ExpressionNode[] = [];

  if (context.peek().type !== "RPAREN") {
    do {
      args.push(parseExpression(context));
    } while (context.peek().type === "COMMA" && context.advance());
  }

  context.consume("RPAREN", "Expected ')' after arguments");

  return {
    type: "CallExpression",
    callee,
    arguments: args,
  };
}

/**
 * Parses primary expressions: literals, identifiers, and parenthesized expressions.
 * @param context The parser context.
 * @returns An ExpressionNode representing the primary expression.
 */
function parseTemplateLiteral(context: IParserContext): ExpressionNode {
  const head = context.consume(
    "TEMPLATE_HEAD",
    "Expected template literal head",
  );

  const quasis: Array<{ type: "TemplateElement"; value: string }> = [
    { type: "TemplateElement", value: head.value },
  ];
  const expressions: ExpressionNode[] = [];

  while (true) {
    expressions.push(parseExpression(context));

    const next = context.peek();
    if (next.type === "TEMPLATE_MIDDLE") {
      context.advance();
      quasis.push({ type: "TemplateElement", value: next.value });
      continue;
    }

    if (next.type === "TEMPLATE_TAIL") {
      context.advance();
      quasis.push({ type: "TemplateElement", value: next.value });
      break;
    }

    syntaxError(
      `SyntaxError: Expected template literal continuation at line ${next.line}, column ${next.column}, got '${next.value}' (${next.type}).`,
    );
  }

  return {
    type: "TemplateLiteral",
    quasis,
    expressions,
  };
}


/**
 * Parses primary expressions, which can be literals, identifiers, or template literals.
 * This function serves as the base case for parsing expressions and is called by higher-level parsing functions.
 * @param context The parser context containing the tokens to be parsed.
 * @returns An ExpressionNode representing the parsed primary expression.
 */
function parsePrimary(context: IParserContext): ExpressionNode {
  const token = context.peek();

  switch (token.type) {
    case "STRING": {
      context.advance();
      return {
        type: "Literal",
        value: token.value,
      };
    }

    case "LBRACKET": {
      context.advance(); // consume '['
      const elements: ExpressionNode[] = [];

      if (context.peek().type !== "RBRACKET") {
        do {
          elements.push(parseExpression(context));
        } while (context.peek().type === "COMMA" && context.advance());
      }

      context.consume("RBRACKET", "Expected ']' after array elements");

      return {
        type: "ArrayExpression",
        elements,
      };
    }

    case "NUMBER": {
      context.advance();
      return {
        type: "Literal",
        value: Number(token.value),
      };
    }

    case "BOOLEAN": {
      context.advance();
      return {
        type: "Literal",
        value: token.value === "true",
      };
    }

    case "TEMPLATE_HEAD": {
      return parseTemplateLiteral(context);
    }

    case "USE": {
      const useToken = context.peek();
      context.advance(); // consume 'use'

      let unsafe = false;
      if (context.peek().type === "UNSAFE") {
        context.advance(); // consume 'unsafe'
        unsafe = true;
      }

      const agentNameToken = context.consume(
        "IDENTIFIER",
        "Expected agent name after 'use'",
      );
      const agentName = agentNameToken.value;

      let schema: string | undefined = undefined;
      let schemaSpan: SourceSpan | undefined = undefined;
      if (!unsafe) {
        context.consume(
          "LESS_THAN",
          `Expected '<Schema>' after agent name '${agentName}'`,
        );
        const schemaToken = context.consume(
          "IDENTIFIER",
          "Expected schema name after '<'",
        );
        schema = schemaToken.value;
        schemaSpan = spanFrom(schemaToken);
        context.consume("GREATER_THAN", "Expected '>' after schema name");
      } else if (context.peek().type === "LESS_THAN") {
        const ltToken = context.peek();
        syntaxError(
          `SyntaxError: Cannot specify a schema '<...>' when using 'unsafe' on agent '${agentName}' at line ${ltToken.line}, column ${ltToken.column}.`,
        );
      }

      context.consume("LPAREN", "Expected '(' before input prompt");
      const inputPrompt = parseExpression(context);
      context.consume("RPAREN", "Expected ')' after input prompt");
      const reads = parseReads(context);

      return {
        type: "UseExpression",
        variant: unsafe ? "unsafe" : "safe",
        agentName,
        inputPrompt,
        schema,
        span: spanFrom(useToken, context.previous()),
        agentSpan: spanFrom(agentNameToken),
        ...(schemaSpan ? { schemaSpan } : {}),
        ...(reads ? { reads } : {}),
      };
    }
    case "CHECK": {
      const checkToken = context.peek();
      context.advance(); // consume 'check'
      const checkNameToken = context.consume(
        "IDENTIFIER",
        "Expected check name after 'check'",
      );
      return {
        type: "CheckExpression",
        checkName: checkNameToken.value,
        span: spanFrom(checkToken, checkNameToken),
        checkNameSpan: spanFrom(checkNameToken),
      };
    }

    case "IDENTIFIER": {
      context.advance();
      if (isApiCall(context, token)) return parseApiCall(context, token, () => parseExpression(context));
      if (isApprove(context, token)) return parseApprove(context, token, () => parseExpression(context));
      if (isPublish(context, token)) return parsePublish(context, token, () => parseExpression(context));
      return {
        type: "Identifier",
        name: token.value,
        span: spanFrom(token),
      };
    }

    default:
      syntaxError(
        `SyntaxError: Unexpected token '${token.value}' (${token.type}) at line ${token.line}, column ${token.column}. Expected an expression.`,
      );
  }
}
