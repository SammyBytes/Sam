# fmt

`sam fmt` command: formats `.sb` source in place, walks a directory, or maps
stdin to stdout. The formatting rules live in `@sam-lang/formatter`; this
command only owns I/O and exit codes.

## Usage

```bash
sam fmt review.sb
sam fmt .
sam fmt --check .
sam fmt --stdin < review.sb
sam fmt --stdin --check < review.sb
```

## API

- `index.ts` — `exitCodeForFormatError` and the command definition.
- `targets.ts` — `resolveFormatTargets`: file passthrough or deterministic
  recursive walk.

## What it guarantees

- A file argument is formatted in place only when the text changes.
- A directory is walked recursively, sorted by name at every level. Only files
  ending in `.sb` are considered; hidden directories and `node_modules`/`dist`
  are skipped; symlinks are not followed.
- `--check` never writes. It reports every unformatted file and exits `1`.
- `--stdin` reads all of stdin and writes the formatted source to stdout. It
  does not accept a path argument.
- `--stdin --check` writes nothing: exit `1` when stdin is not formatted, `0`
  when it already is.
- Invalid source exits `3`, an internal formatter failure exits `1`, and a
  missing path or bad flag combination exits `2`.
- The formatter re-parses its output and verifies AST equality; this command
  does not weaken that check.

## What it does not do

- It does not implement formatting rules or read `sam.toml`.
- It does not follow symlinks or format files with other extensions.

## Dependencies and errors

- `@sam-lang/formatter`, `@sam-lang/diagnostics`, `citty`.
- `DiagnosticError` -> exit `3`; `FormatterInvariantError` and I/O failures ->
  exit `1`; `MissingSourceFileError` and argument misuse -> exit `2`.

## Compatibility

- Changing the walk rules or the exit codes is breaking for scripts and CI.
