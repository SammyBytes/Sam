/** One `@ignore(...)` directive found in the source. */
export interface IgnoreDirective {
  /** 1-based line that contains the directive. */
  line: number;
  /** Code patterns listed inside the parentheses. */
  codes: string[];
  /**
   * `true` when the directive is alone on its line.
   *
   * @remarks
   * A standalone directive applies to the next line. A trailing directive
   * applies to the line it shares with code.
   */
  standalone: boolean;
}

/** Result of scanning directives before tokenization. */
export interface DirectiveScan {
  directives: IgnoreDirective[];
  /** Source with every directive replaced by spaces, preserving positions. */
  stripped: string;
}

/**
 * Finds `@ignore(...)` directives and masks them out of the source.
 *
 * @remarks
 * Directives are real language syntax, but they are not part of the grammar.
 * The lexer masks them before tokenizing, so columns and line numbers are
 * unchanged and the parser never sees them. Markers inside strings, templates
 * and `//` comments are ignored.
 *
 * The accepted form is:
 *
 * ```sb
 * api_key: "literal" @ignore(lint/literal-secret)
 * @ignore(lint/hardcoded-model)
 * model: "gpt-test"
 * ```
 *
 * @param source - Original `.sb` source.
 * @returns Directives and the masked source.
 */
export function scanDirectives(source: string): DirectiveScan {
  const directives: IgnoreDirective[] = [];
  const chars = source.split("");
  let line = 1;
  let lineStart = 0;
  let quote: '"' | "'" | "`" | null = null;
  let escaped = false;

  for (let index = 0; index < source.length; index++) {
    const char = source[index]!;

    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        quote = null;
      } else if (char === "\n" && quote !== "`") {
        quote = null;
      }

      if (char === "\n") {
        line += 1;
        lineStart = index + 1;
      }
      continue;
    }

    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      continue;
    }

    if (char === "/" && source[index + 1] === "/") {
      const newline = source.indexOf("\n", index + 2);
      index = newline === -1 ? source.length - 1 : newline - 1;
      continue;
    }

    if (char === "@") {
      const directive = parseDirective(source, index);
      if (directive) {
        directives.push({
          line,
          codes: directive.codes,
          standalone: source.slice(lineStart, index).trim().length === 0,
        });

        for (let cursor = index; cursor < directive.end; cursor++) {
          chars[cursor] = " ";
        }

        index = directive.end - 1;
        continue;
      }
    }

    if (char === "\n") {
      line += 1;
      lineStart = index + 1;
    }
  }

  return { directives, stripped: chars.join("") };
}

/**
 * Masks every `@ignore(...)` directive out of the source.
 *
 * @param source - Original `.sb` source.
 * @returns Source with directives replaced by spaces.
 */
export function stripDirectives(source: string): string {
  return scanDirectives(source).stripped;
}

/** Parses `@ignore(codes)` starting at `start`, if present and valid. */
function parseDirective(
  source: string,
  start: number,
): { codes: string[]; end: number } | undefined {
  const opener = "@ignore(";
  if (!source.startsWith(opener, start)) return undefined;

  const close = source.indexOf(")", start + opener.length);
  if (close === -1) return undefined;

  const raw = source.slice(start + opener.length, close);
  if (raw.includes("\n")) return undefined;

  const codes = raw
    .split(",")
    .map((code) => code.trim())
    .filter((code) => code.length > 0);

  return { codes, end: close + 1 };
}
