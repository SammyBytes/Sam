# copies

Implements `sam copies`: the review side of `vcs { provider: directory }`. It never calls a model or the network.

## Usage

```bash
sam copies list --project .
sam copies diff --project . --copy <path> --file src/a.ts
sam copies apply --project . --copy <path>
sam copies discard --project . --copy <path>
```

## Contract

- `list` writes a JSON array to `stdout`: each copy's `path`, `branch`, `files` (with `status` and line counts),
  `steps` (what each agent changed) and `pending` (changed in the copy and recorded by no agent; never applied).
- `apply` writes into the project all of the copy's files or none, then removes the copy. It refuses when a file it
  would replace changed since the run started, is sensitive, or is reached through a link.
- `--leave-out <name>` hides that file and does not apply it, unless the project already had it.
- A missing argument or unknown action exits `2`; anything that fails exits `1`, with the reason on `stderr`.
