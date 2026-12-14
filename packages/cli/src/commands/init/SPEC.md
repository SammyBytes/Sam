# init

`sam init` creates a minimal `.sb` project that runs without credentials.

## Usage

```bash
sam init
sam init my-project
```

## API

- `index.ts` — command definition: target checks, directory creation, writes.
- `template.ts` — `SOURCE_TEMPLATE` and `ENV_TEMPLATE`.

## What it guarantees

- Creates `main.sb` and `.env.example` in the target directory, creating the
  directory (and parents) when needed.
- `main.sb` uses the `mock` runner, so `sam run main.sb "hello"` works
  immediately; it passes `sam check --strict` and `sam fmt --check` as written.
- Never overwrites: if either target file already exists, nothing is written
  and the command exits `2` with the conflicting paths.
- A target path that exists as a file exits `2`.
- Write failures exit `1` with the host error.
- Output is deterministic: one line per created file and a next-step hint.

## What it does not do

- It does not read or write `sam.toml`, install dependencies, run `git init` or
  fetch credentials.
- It does not provide a `--force` mode; a template refresh is a deliberate
  manual edit.

## Dependencies and errors

- Node `fs/promises` and `path`; `citty`. No runtime or compiler dependency.
- Existing files and invalid targets -> exit `2`; I/O failures -> exit `1`.

## Compatibility

- Adding files to the template is additive. Renaming `main.sb` or changing the
  printed contract is breaking for scripts.
