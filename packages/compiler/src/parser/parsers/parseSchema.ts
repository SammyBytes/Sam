import { semanticError } from "@sam-lang/diagnostics";
import type { FieldNode, SchemaNode, TypeAnnotation } from "../ast";
import type { IParserContext } from "../types";
import { spanFrom } from "../span";
import { isComparable } from "../validators/store";
import { parseTypeAnnotation } from "./flow/parseTypeAnnotation";

export function parseSchema(context: IParserContext): SchemaNode {
  const schemaStart = context.consume("SCHEMA", "Expected 'schema' keyword");

  const nameToken = context.consume("IDENTIFIER", "Expected schema name");

  context.consume("LBRACE", "Expected '{' after schema name");

  const fields: FieldNode[] = [];

  while (!context.isAtEnd() && context.peek().type !== "RBRACE") {
    const fieldNameToken = context.consume("IDENTIFIER", "Expected field name");
    context.consume("COLON", "Expected ':' after field name");
    const fieldType = parseTypeAnnotation(context);

    const marks = parseMarks(context, fieldType);

    fields.push({
      type: "FieldDefinition",
      name: fieldNameToken.value,
      fieldType,
      ...(marks.has("sensitive") ? { sensitive: true } : {}),
      ...(marks.has("unique") ? { unique: true } : {}),
      ...(marks.has("optional") ? { optional: true } : {}),
      span: spanFrom(fieldNameToken, context.previous()),
    });

    if (context.peek().type === "COMMA") {
      context.advance(); // Consume the comma
    }
  }

  const closingBrace = context.consume(
    "RBRACE",
    "Expected '}' after schema fields",
  );

  return {
    type: "SchemaDeclaration",
    name: nameToken.value,
    fields,
    span: spanFrom(schemaStart, closingBrace),
    nameSpan: spanFrom(nameToken),
  };
}

const MARKS = new Set(["sensitive", "unique", "optional"]);

/** The words after a type. A field may still be called one: a name is followed by `:`. */
function parseMarks(context: IParserContext, type: TypeAnnotation): Set<string> {
  const marks = new Set<string>();

  while (MARKS.has(context.peek().value) && context.peek().type === "IDENTIFIER" && context.peekNext()?.type !== "COLON") {
    const mark = context.advance();
    const fail = (reason: string): never => {
      throw semanticError(reason, spanFrom(mark));
    };
    if (marks.has(mark.value)) fail(`'${mark.value}' is written twice.`);
    marks.add(mark.value);

    if (mark.value === "sensitive") {
      const base = type.kind === "ArrayType" ? type.elementType : type;
      if (base.kind !== "BaseType" || base.name !== "string") fail("Only 'string' and 'string[]' fields can be sensitive.");
    } else if (mark.value === "unique" && !isComparable(type)) {
      fail("Only string, number, boolean and enum fields can be unique.");
    }
  }
  return marks;
}
