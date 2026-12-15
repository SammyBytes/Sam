; Sam syntax highlighting for Zed.
;
; Generic identifiers come first so the more specific declaration and property
; captures below win. Zed resolves captures right-to-left within one pattern,
; so fallbacks are written from the preferred capture to the common one.

(identifier) @variable
(string) @string
(template_literal) @string
(template_chunk) @string
(number) @number
(duration) @number
(boolean) @boolean
(escape_sequence) @string.escape
(comment) @comment
(directive) @attribute

[
  "edition"
  "schema"
  "agent"
  "provider"
  "flow"
  "check"
  "private"
  "let"
  "if"
  "else"
  "for"
  "in"
  "return"
  "yield"
  "break"
  "continue"
  "stop"
  "loop"
  "use"
  "unsafe"
] @keyword

"env" @function
"true" @boolean
"false" @boolean

; Declarations

(schema_declaration name: (identifier) @type)
(agent_declaration name: (identifier) @type)
(provider_declaration name: (identifier) @type)
(capability_declaration kind: (identifier) @keyword)
(capability_declaration name: (identifier) @type)
(flow_declaration name: (identifier) @function)
(check_declaration name: (identifier) @function)

; Types

(base_type (identifier) @type)
((base_type (identifier) @type.builtin)
 (#any-of? @type.builtin "string" "number" "boolean"))

; Fields and properties

(schema_field name: (identifier) @property)
(agent_property name: (identifier) @property)
(agent_property name: "provider" @property)
(provider_property name: (identifier) @property)
(capability_property name: (identifier) @property)
(capability_property name: "provider" @property)
(check_property name: (identifier) @property)
(permission name: (identifier) @property)
(with_option name: (identifier) @property)
(loop_option name: (identifier) @property)
(member_expression property: (identifier) @property)

; Flow structure

(parameter name: (identifier) @variable.parameter)
(let_statement name: (identifier) @variable)
(for_statement iterator: (identifier) @variable)
(use_expression agent: (identifier) @type)
(use_expression schema: (identifier) @type)
(check_expression check: (identifier) @function)
(call_expression function: (identifier) @function)

; Operators and punctuation

[
  "=="
  "!="
  "<"
  ">"
  "!"
  "="
  "|"
] @operator

["," ";" ":" "."] @punctuation.delimiter

["(" ")" "[" "]" "{" "}"] @punctuation.bracket

(template_interpolation "${" @punctuation.special)
(template_interpolation "}" @punctuation.special)
