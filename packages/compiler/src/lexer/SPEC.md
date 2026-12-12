# lexer

Turns `.sb` text into a list of tokens with line and column.

## Usage

```ts
const tokens = tokenize('agent A { runner: mock }');
```

## API

- `tokenize(source: string): Token[]`
- `Token`, `TokenKind` — types shared with the parser.
- `Scanner` — internal character cursor.

## What it guarantees

- `//` comments, strings and templates are never confused.
- Every token carries its source line for errors.

## What it does not do

- It does not validate grammar or build an AST. That is the parser's job.

## Dependencies and errors

- No dependencies. Emits `SyntaxError` with line and unexpected character.

## Compatibility

- Adding a token is compatible; renaming it or changing its shape is breaking.
