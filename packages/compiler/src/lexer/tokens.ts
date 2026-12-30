export type TokenType =
  | "SCHEMA"
  | "AGENT"
  | "PROVIDER"
  | "EDITION"
  | "FLOW"
  | "PRIVATE"
  | "CHECK"
  | "LOOP"
  | "STOP"
  | "PARALLEL"
  | "USE"
  | "UNSAFE"
  | "LET"
  | "IF"
  | "ELSE"
  | "RETURN"
  | "ENV"
  | "IDENTIFIER"
  | "BOOLEAN"
  | "NUMBER"
  | "DURATION"
  | "STRING"
  | "LBRACE"
  | "RBRACE"
  | "LPAREN"
  | "RPAREN"
  | "LBRACKET"
  | "RBRACKET"
  | "COLON"
  | "SEMICOLON"
  | "DOT"
  | "STAR"
  | "COMMA"
  | "EQUALS"
  | "NOT"
  | "NOT_EQUALS"
  | "GREATER_THAN"
  | "LESS_THAN"
  | "EQUALS_EQUALS"
  | "COALESCE"
  | "PIPE"
  | "QUESTION"
  | "TEMPLATE_HEAD" // `Hi ${
  | "TEMPLATE_MIDDLE" // , had ${
  | "TEMPLATE_TAIL" //  alerts`
  | "FOR"
  | "BREAK"
  | "CONTINUE"
  | "IN"
  | "YIELD"
  | "EOF";

export interface Token {
  type: TokenType;
  value: string;
  line: number;
  column: number;
}

export const KEYWORDS: Record<string, TokenType> = {
  schema: "SCHEMA",
  agent: "AGENT",
  edition: "EDITION",
  provider: "PROVIDER",
  env: "ENV",
  true: "BOOLEAN",
  false: "BOOLEAN",
  flow: "FLOW",
  private: "PRIVATE",
  check: "CHECK",
  loop: "LOOP",
  stop: "STOP",
  parallel: "PARALLEL",
  use: "USE",
  unsafe: "UNSAFE",
  let: "LET",
  if: "IF",
  else: "ELSE",
  return: "RETURN",
  for: "FOR",
  break: "BREAK",
  continue: "CONTINUE",
  yield: "YIELD",
  in: "IN",
};

// Define a mapping of two-character tokens to their corresponding token types
// This allows for easy identification of two-character tokens during tokenization
// For example, if the lexer encounters the string "==", it will recognize it as an "EQUALS_EQUALS" token type
export const TWO_CHAR_TOKENS: Record<string, TokenType> = {
  "==": "EQUALS_EQUALS",
  "??": "COALESCE",
  "!=": "NOT_EQUALS",
};

// Define a mapping of single-character tokens to their corresponding token types
// This allows for easy identification of single-character tokens during tokenization
// For example, if the lexer encounters the string "{", it will recognize it as a "LBRACE" token type
export const SINGLE_CHAR_TOKENS: Record<string, TokenType> = {
  "{": "LBRACE",
  "}": "RBRACE",
  "(": "LPAREN",
  ")": "RPAREN",
  "[": "LBRACKET",
  "]": "RBRACKET",

  ":": "COLON",
  ";": "SEMICOLON",
  ".": "DOT",
  "*": "STAR",
  ",": "COMMA",
  "=": "EQUALS",
  "!": "NOT",
  ">": "GREATER_THAN",
  "<": "LESS_THAN",
  "|": "PIPE",
  "?": "QUESTION",
};
