import type { TypeAnnotation } from "../../ast";
import type { IParserContext } from "../../types";
import { spanFrom } from "../../span";

/**
 * Parses a type annotation: a primitive/schema name, an enum of string
 * literals, or an array of either.
 *
 * @example
 * ```sb
 * verdict: "code_bug" | "test_wrong" | "spec_ambiguous"
 * paths: string[]
 * ```
 */
export function parseTypeAnnotation(context: IParserContext): TypeAnnotation {
  const startToken = context.peek();
  let current: TypeAnnotation;

  if (context.peek().type === "STRING") {
    const values: string[] = [];
    while (true) {
      const valueToken = context.consume(
        "STRING",
        "Expected a string literal in enum type",
      );
      values.push(valueToken.value);

      if (context.peek().type !== "PIPE") break;
      context.advance(); // consume '|'
    }
    current = {
      kind: "EnumType",
      values,
      span: spanFrom(startToken, context.previous()),
    };
  } else {
    const baseToken = context.consume(
      "IDENTIFIER",
      "Expected type annotation",
    );
    current = {
      kind: "BaseType",
      name: baseToken.value,
      span: spanFrom(baseToken),
    };
  }

  while (context.peek().type === "LBRACKET") {
    context.advance(); // consume '['
    context.consume("RBRACKET", "Expected ']' after '[' in type annotation");
    current = {
      kind: "ArrayType",
      elementType: current,
      span: spanFrom(startToken, context.previous()),
    };
  }

  return current;
}
