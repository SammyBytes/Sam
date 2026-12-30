import { syntaxError } from "@sam-lang/diagnostics";
import { STORE_LIMITS, STORE_OPERATIONS, type StoreOperation } from "@sam-lang/spec";
import type { Token } from "../../../lexer/tokens";
import type { ExpressionNode, StoreCallExpressionNode } from "../../ast";
import { spanFrom } from "../../span";
import type { IParserContext } from "../../types";

/** `Name.operation(`, when `Name` is a declared `store`. */
export function isStoreCall(context: IParserContext, object: ExpressionNode): boolean {
  return object.type === "Identifier" && context.stores.has(object.name) && context.peek().type === "LPAREN";
}

export function parseStoreCall(context: IParserContext, store: { name: string; span?: StoreCallExpressionNode["span"] }, word: Token, parseValue: () => ExpressionNode): StoreCallExpressionNode {
  const at = `'${store.name}.${word.value}' at line ${word.line}`;
  const operation = word.value as StoreOperation;
  if (!STORE_OPERATIONS.includes(operation)) syntaxError(`SyntaxError: Unknown store operation ${at}. Expected one of: ${STORE_OPERATIONS.join(", ")}.`);
  context.consume("LPAREN", `Expected '(' after '${store.name}.${word.value}'`);

  const call: StoreCallExpressionNode = { type: "StoreCallExpression", store: store.name, operation, fields: [], storeSpan: store.span, operationSpan: spanFrom(word) };
  const another = (): boolean => context.peek().type === "COMMA" && Boolean(context.advance());

  if (operation === "last") {
    const limit = context.advance();
    const value = Number(limit.value);
    if (limit.type !== "NUMBER" || !Number.isInteger(value) || value < 1 || value > STORE_LIMITS.last) {
      syntaxError(`SyntaxError: ${at} takes first a number written out, from 1 to ${STORE_LIMITS.last}.`);
    }
    call.limit = value;
    if (another()) parseFields(context, call, at, parseValue);
  } else if (operation === "append" && context.peekNext()?.type !== "COLON") {
    call.record = parseValue();
  } else if (context.peek().type !== "RPAREN") {
    parseFields(context, call, at, parseValue);
  }

  const end = context.consume("RPAREN", `Expected ')' after the arguments of ${at}`);
  return { ...call, span: spanFrom(word, end) };
}

/** `name: value, ...` */
function parseFields(context: IParserContext, call: StoreCallExpressionNode, at: string, parseValue: () => ExpressionNode): void {
  do {
    if (context.peek().type === "RPAREN") return;
    const name = context.advance();
    context.consume("COLON", `The arguments of ${at} are named, as 'field: value'`);
    if (call.fields.some((field) => field.name === name.value)) syntaxError(`SyntaxError: Duplicate field '${name.value}' in ${at}.`);
    call.fields.push({ name: name.value, value: parseValue() });
  } while (context.peek().type === "COMMA" && context.advance());
}
