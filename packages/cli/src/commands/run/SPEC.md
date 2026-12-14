# run

`sam run` command: reads the `.sb` file, prepares the flow and executes it in a
temporary module.

## Usage

```bash
sam run review.sb "diff"
git diff | sam run review.sb
sam run review.sb --dry-run
sam run review.sb --json
```

## API

- `args.ts` — `extractFlowArgs`.
- `dryRun.ts` — `DryRunCollector`, `createDryRunRuntime`, `createDryRunCheck`
  and `formatDryRunReport`.
- `input.ts` — `readSource`, `readPipedStdin`, `MissingSourceFileError`.
- `program.ts` — `prepareProgram` (parse, entry flow, coercion);
  `InvalidFlowArgsError` separates invalid arguments from source errors.
- `execute.ts` — `executeProgram` (codegen, temporary module, global runtime,
  usage and `runtime.dispose()`).
- `output.ts` — `reportResult` (string, JSON or error with the exit code of its
  category).
- `run.ts` — orchestration only; it contains none of the logic above.

## What it guarantees

- The temporary file is always deleted, even if the flow fails.
- The runtime is always disposed, so no runner processes are left alive.
- A failed `Result` writes its error to stderr and exits with the stable code of
  its category (`2` usage, `3` compilation, `4` agent, `5` timeout, `6`
  provider, `7` permission, `8` capability, `9` budget, `10` file).
- A `check` with `ok: false` is data, not a failed `Result`: it is printed as
  JSON and the command exits `0` if the flow returns it.
- Reading stdin only happens when there are no positional arguments and stdin is
  not a TTY.
- `--dry-run` never starts a runner process, provider request, check, worktree
  or publish operation. Agents return schema-shaped mocks and checks return
  `{ ok: true, exit_code: 0 }`.
- `--json` emits `{ result, usage, error?, stop_reason?, dry_run? }`.

## What it does not do

- It does not implement the parser or the runtime; it uses them through their
  packages.
- `--dry-run` is not a static call graph: branches follow the synthetic agent
  and check results.

## Dependencies and errors

- `@sam-lang/compiler`, `@sam-lang/runtime`, `citty`, `zod`.
- `MissingSourceFileError` and `InvalidFlowArgsError` -> exit `2`;
  parse/codegen errors -> exit `3`; agent errors -> `errorCategory`. The full
  table is in the README.

## Compatibility

- Changing the shape of `reportResult`, the JSON envelope or the exit codes is
  breaking for scripts.
