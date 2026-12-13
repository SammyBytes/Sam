import {
  advance,
  isAtEnd,
  peek,
  prepare,
  rawOf,
  type FormatContext,
} from "./core";

/** Formats a template literal and its interpolations. */
export function formatTemplateLiteral(
  context: FormatContext,
  formatExpression: (context: FormatContext) => void,
): void {
  const head = peek(context);
  prepare(context, head);
  context.writer.write(`\`${rawOf(context, head)}${"${"}`);
  advance(context);
  formatExpression(context);

  while (!isAtEnd(context)) {
    const token = peek(context);

    if (token.type === "TEMPLATE_MIDDLE") {
      const trailing = prepare(context, token);
      if (trailing) context.writer.newline();
      context.writer.write(`}${rawOf(context, token)}${"${"}`);
      advance(context);
      formatExpression(context);
      continue;
    }

    if (token.type === "TEMPLATE_TAIL") {
      const trailing = prepare(context, token);
      if (trailing) context.writer.newline();
      context.writer.write(`}${rawOf(context, token)}\``);
      advance(context);
      return;
    }

    throw new Error(
      `Formatter expected template continuation at line ${token.line}, column ${token.column}`,
    );
  }
}
