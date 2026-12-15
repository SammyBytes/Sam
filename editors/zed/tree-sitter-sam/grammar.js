/**
 * Tree-sitter grammar for Sam (`.sb`).
 *
 * The grammar covers the syntax that `@sam-lang/compiler` accepts today:
 * edition headers, schemas, providers, agents, flows, checks, capabilities,
 * statements, expressions, template literals and `@ignore(...)` directives.
 * Semantic validation (types, required properties, references) stays in the
 * compiler and language server.
 */
module.exports = grammar({
  name: "sam",

  extras: ($) => [/\s/, $.comment, $.directive],

  word: ($) => $.identifier,

  rules: {
    source_file: ($) =>
      seq(optional($.edition_directive), repeat($._declaration)),

    edition_directive: ($) => seq("edition", field("edition", $.string)),

    comment: (_) => token(seq("//", /.*/)),

    directive: (_) => token(seq("@ignore", "(", /[^)\n]*/, ")")),

    _declaration: ($) =>
      choice(
        $.schema_declaration,
        $.agent_declaration,
        $.provider_declaration,
        $.flow_declaration,
        $.check_declaration,
        $.capability_declaration,
      ),

    // --- Schemas -----------------------------------------------------------

    schema_declaration: ($) =>
      seq(
        "schema",
        field("name", $.identifier),
        "{",
        repeat(seq($.schema_field, optional(","))),
        "}",
      ),

    schema_field: ($) =>
      seq(
        field("name", $.identifier),
        ":",
        field("type", $._type),
      ),

    _type: ($) =>
      choice($.base_type, $.enum_type, $.array_type),

    base_type: ($) => $.identifier,

    enum_type: ($) =>
      prec.right(seq($.string, repeat1(seq("|", $.string)))),

    array_type: ($) =>
      prec.left(seq(field("element", $._type), "[", "]")),

    // --- Agents ------------------------------------------------------------

    agent_declaration: ($) =>
      seq(
        "agent",
        field("name", $.identifier),
        "{",
        repeat(seq($._agent_member, optional(","))),
        "}",
      ),

    _agent_member: ($) => choice($.agent_property, $.permissions_block),

    agent_property: ($) =>
      seq(
        field("name", $._property_name),
        ":",
        field("value", $._agent_value),
      ),

    permissions_block: ($) =>
      seq(
        field("name", $.identifier),
        "{",
        repeat(seq($.permission, optional(","))),
        "}",
      ),

    permission: ($) =>
      seq(field("name", $.identifier), ":", field("value", $._agent_value)),

    _property_name: ($) => choice($.identifier, "provider"),

    _agent_value: ($) =>
      choice(
        $.string,
        $.number,
        $.duration,
        $.boolean,
        $.identifier,
        $.env_call,
        $.capability_list,
      ),

    capability_list: ($) =>
      seq("[", commaSep1($.identifier), optional(","), "]"),

    // --- Providers ---------------------------------------------------------

    provider_declaration: ($) =>
      seq(
        "provider",
        field("name", $.identifier),
        "{",
        repeat(seq($.provider_property, optional(","))),
        "}",
      ),

    provider_property: ($) =>
      seq(
        field("name", $._property_name),
        ":",
        field("value", $._agent_value),
      ),

    // --- Checks ------------------------------------------------------------

    check_declaration: ($) =>
      seq(
        "check",
        field("name", $.identifier),
        "{",
        repeat(seq($.check_property, optional(","))),
        "}",
      ),

    check_property: ($) =>
      seq(
        field("name", $.identifier),
        ":",
        field("value", choice($.string, $.duration, $.number)),
      ),

    // --- Capabilities ------------------------------------------------------

    capability_declaration: ($) =>
      seq(
        field("kind", $.identifier),
        field("name", $.identifier),
        "{",
        repeat(seq($.capability_property, optional(","))),
        "}",
      ),

    capability_property: ($) =>
      seq(
        field("name", $._property_name),
        ":",
        field("value", $._capability_value),
      ),

    _capability_value: ($) =>
      choice(
        $.string,
        $.number,
        $.boolean,
        $.identifier,
        $.env_call,
        $.string_list,
      ),

    string_list: ($) =>
      seq("[", commaSep1($.string), optional(","), "]"),

    // --- Flows -------------------------------------------------------------

    flow_declaration: ($) =>
      seq(
        optional("private"),
        "flow",
        field("name", $.identifier),
        field("parameters", $.parameter_list),
        field("body", $.block),
      ),

    parameter_list: ($) =>
      seq("(", optional(commaSep1($.parameter)), optional(","), ")"),

    parameter: ($) =>
      seq(field("name", $.identifier), ":", field("type", $._type)),

    block: ($) => seq("{", repeat($._statement), "}"),

    _statement: ($) =>
      choice(
        $.let_statement,
        $.if_statement,
        $.return_statement,
        $.for_statement,
        $.yield_statement,
        $.break_statement,
        $.continue_statement,
        $.stop_statement,
        $.loop_expression,
        $.expression_statement,
      ),

    let_statement: ($) =>
      seq(
        "let",
        field("name", $.identifier),
        "=",
        field(
          "value",
          choice($._expression, $.for_statement, $.loop_expression),
        ),
        optional(";"),
      ),

    if_statement: ($) =>
      seq(
        "if",
        "(",
        field("condition", $._expression),
        ")",
        field("then", $.block),
        optional(seq("else", field("else", $.block))),
      ),

    return_statement: ($) =>
      prec.right(seq("return", optional($._expression), optional(";"))),

    for_statement: ($) =>
      seq(
        "for",
        field("iterator", $.identifier),
        "in",
        field("iterable", $._expression),
        optional($.with_clause),
        field("body", $.block),
      ),

    with_clause: ($) =>
      seq(
        field("keyword", $.identifier),
        "{",
        repeat(seq($.with_option, optional(","))),
        "}",
      ),

    with_option: ($) =>
      seq(field("name", $.identifier), ":", field("value", $._expression)),

    yield_statement: ($) =>
      seq("yield", field("value", $._expression), optional(";")),

    break_statement: ($) => seq("break", optional(";")),

    continue_statement: ($) => seq("continue", optional(";")),

    stop_statement: ($) =>
      seq(
        "stop",
        field("reason", $._expression),
        optional(seq(",", field("value", $._expression))),
        optional(";"),
      ),

    loop_expression: ($) =>
      seq(
        "loop",
        field("keyword", $.identifier),
        "{",
        repeat(seq($.loop_option, optional(","))),
        "}",
        field("body", $.block),
      ),

    loop_option: ($) =>
      seq(field("name", $.identifier), ":", field("value", $._expression)),

    expression_statement: ($) => $._expression,

    // --- Expressions -------------------------------------------------------

    _expression: ($) =>
      choice(
        $.binary_expression,
        $.unary_expression,
        $.call_expression,
        $.member_expression,
        $.use_expression,
        $.check_expression,
        $.env_call,
        $.parenthesized_expression,
        $.array_expression,
        $.template_literal,
        $.string,
        $.number,
        $.duration,
        $.boolean,
        $.identifier,
      ),

    binary_expression: ($) =>
      prec.left(
        1,
        seq(
          field("left", $._expression),
          field("operator", choice("==", "!=", "<", ">")),
          field("right", $._expression),
        ),
      ),

    unary_expression: ($) =>
      prec(2, seq("!", field("argument", $._expression))),

    member_expression: ($) =>
      prec.left(
        3,
        seq(
          field("object", $._expression),
          ".",
          field("property", $.identifier),
        ),
      ),

    call_expression: ($) =>
      prec.left(
        4,
        seq(field("function", $._expression), field("arguments", $.arguments)),
      ),

    arguments: ($) => seq("(", optional(commaSep1($._expression)), ")"),

    use_expression: ($) =>
      prec.right(
        5,
        seq(
          "use",
          optional("unsafe"),
          field("agent", $.identifier),
          optional(seq("<", field("schema", $.identifier), ">")),
          "(",
          field("input", $._expression),
          ")",
        ),
      ),

    check_expression: ($) =>
      seq("check", field("check", $.identifier)),

    env_call: ($) =>
      seq("env", "(", field("name", $.string), ")"),

    parenthesized_expression: ($) =>
      seq("(", field("expression", $._expression), ")"),

    array_expression: ($) =>
      seq("[", optional(commaSep1($._expression)), optional(","), "]"),

    template_literal: ($) =>
      seq(
        "`",
        repeat(choice($.template_chunk, $.template_interpolation)),
        "`",
      ),

    template_chunk: (_) =>
      token.immediate(choice(/[^`\\$]+/, /\\./, /\$/)),

    template_interpolation: ($) =>
      seq("${", field("expression", $._expression), "}"),

    // --- Literals ----------------------------------------------------------

    string: ($) =>
      choice($.double_quoted_string, $.single_quoted_string),

    double_quoted_string: ($) =>
      seq(
        '"',
        repeat(choice($.escape_sequence, /[^"\\\n]/)),
        '"',
      ),

    single_quoted_string: ($) =>
      seq(
        "'",
        repeat(choice($.escape_sequence, /[^'\\\n]/)),
        "'",
      ),

    escape_sequence: (_) =>
      token.immediate(seq("\\", /./)),

    number: (_) => token(/\d+(\.\d+)?/),

    duration: (_) =>
      token(prec(2, seq(/\d+(\.\d+)?/, choice("ms", "s")))),

    boolean: (_) => choice("true", "false"),

    identifier: (_) => /[A-Za-z_][A-Za-z0-9_]*/,
  },
});

function commaSep1(rule) {
  return seq(rule, repeat(seq(",", rule)));
}
