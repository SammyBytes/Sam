# File access: what an agent may read, and folders outside the project

Status: proposal. Nothing here is implemented.

## The problem

People keep a flow in one folder (say `Documents/reviews`) and want it to look at another
(`D:\Dev\Projects\IDE`). They expect to say which folders and files an agent may see, and to be told before it runs.

Today Sam only limits where an agent **writes** (`permissions.allow_paths`). `workspace` is where the agent starts,
not a fence around it.

## What the tools do today (tried on Linux, 2026-12-25, in a new folder without git)

| Tool | Read inside | Read outside | What lets it in | What keeps it out |
|---|---|---|---|---|
| Claude Code 2.1.358, `-p --permission-mode plan` | yes | **yes**, also with `--setting-sources ""` | nothing needed (`--add-dir` for writing) | `--settings` with `permissions.deny: ["Read(//path/**)"]` |
| Antigravity (`agy`) | yes | no: refuses, and the answer is empty | `--add-dir <path>` | refused by default |
| OpenCode 2.4.5 | not tested | not tested | | |

No trust dialog appeared in any of these runs: `claude -p` skips it. OpenCode could not be tested because this
computer's default model did not answer; a local model did. Codex and Gemini CLI have no runner yet. Windows and
macOS were not tried.

## Proposal

```sam
agent Reviewer {
  runner: claude,
  workspace: ".",
  files {
    read: [env("IDE_DIR")],
    write: []
  }
}
```

- Without `files`, nothing changes.
- With `files`, the agent may read the workspace and the folders listed, and write only in those under `write`
  (in an isolated copy, as today).
- A path is written as `env("NAME")` or relative to the flow, so a `.sb` does not carry one person's disk.

### Each tool says how far it can hold that

As the approved adapter levels:

| Tool | Reading only what is listed | Adding a folder |
|---|---|---|
| Antigravity | enforced (to confirm with symlinks) | enforced |
| Claude Code | **not yet known**: deny rules cannot say "everything except"; `--permission-mode dontAsk` with allow rules has to be tried | enforced |
| OpenCode | not yet known (`external_directory` permission) | not yet known |

Where a tool cannot hold the limit, `sam check` warns and `sam run` says so before starting. It never claims
isolation it cannot give.

### Never granted

The home folder itself, a drive or filesystem root, `.ssh`, `.gnupg`, cloud credential folders, keychains, and
`.env` files. Symlinks are resolved before comparing. A folder outside the project is granted only if the person
running agrees to it on that computer; a `.sb` received from someone else cannot grant itself access.

## In Studio

On the Input step, a section "What the agents can see":

- the project folder, always;
- "Add folder…" and "Add file…", with the system's picker;
- each one "read" or "read and change";
- per agent, a badge: **limited** or **not limited by this tool**.

Before a real run, the same list is shown with full paths. The folders are kept on the computer, not in the
shared drawing.

## Errors

A refusal names the tool, the path and what to do: "Antigravity was not allowed to read `D:\…`. Add the folder on
the Input step." Today it fails with an empty answer.

## To settle before building

1. Claude Code: can reading be limited to a list? (try `dontAsk` + `Read()` allow rules)
2. OpenCode: the same, with a model that answers.
3. Windows paths and drive letters, on a real Windows machine.
4. Whether `files` replaces `permissions.allow_paths` or sits beside it.
