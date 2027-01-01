# Changelog

All notable changes to Sam are documented in this file. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Studio

- The panel of an agent has its sections in tabs down its side, each with an icon and a name, with the model in a tab of its own
  and model, permissions and limit always in sight. A focus mode gives the whole window to the step being set up.
- In a `.sb`, a step's message is written in one box, with data as chips: suggested as its name is typed or with `@`,
  dragged from a tray below, changed or removed with a press. No made-up examples; private fields never. "See changes" says each change by step, before and after; the code is there only if asked.
- The answer tab is a list of rows, one for each value, opened to set its name and kind, dragged into order, with the shape
  of the answer beside it. In a `.sb` it now changes the `schema`; a value the file reads elsewhere keeps its name and kind.
- The permissions tab is three levels of trust (only read, change files, run commands), the web apart, and in short what the
  agent can and cannot do. In a `.sb` of edition 2027 they can now be changed, adding the worktree writing needs.
- The model tab lists the providers, shows their models as small squares and says what the chosen one means. One field
  searches every provider and takes a name none of them lists.
- In a `.sb`, choosing a model over HTTP asks there only for its key (a server of one's own also
  for its address), brings the models the service lists, and the model is picked from them. The variables belong to the project (the
  folder of the file) and their values stay in the system keychain. A local agent can be turned to HTTP, and the panel
  says what it loses. Before a saved value goes somewhere new, the run asks.
- A permission `sam check` would refuse (a tool the file names needs it, or a stand-in would get more than the agent it
  replaces) is switched off, with the reason.

### Changed

- On Linux, agents and checks can no longer read Sam's environment or memory, where its keys are.
- A run fails with `POLICY_CHANGED` when a `sam.toml` is written while an agent or a `check` runs; `sam serve` refuses runs after one
  until it is restarted.
- `--events-verbose` shows private values as a model sees them; `--reveal` keeps them.

### Added

- `sam plan` lists under `needs` every variable a flow depends on, what reads it and whether it is required. It names them;
  it never reads their values.
- Studio can edit a `.sb`: instructions, model, limits, commands and approval questions in the project editor's
  own panel, and a step added after another. Only what changed is rewritten, after `sam check` accepts it; what the
  panel cannot change is read only.
- Sam Studio opens a hand-written `.sb` to look at it: the whole flow drawn without changing the file, followed as it changes.
  Steps are compact squares or detailed cards, and the arrows' sides and the groups' names can be chosen.
  A question has a lane for each answer (an `else if` chain on one value is one question), with no box inside a
  box. It reads in columns, or in rows that come back to fit the screen; a press shuts or opens a question. Groups fold into one step, a repetition is drawn as a
  circle, and steps can be moved by hand.
  A picked step lights the whole way through it; arrows follow the flow, `Ctrl+K` finds a step, and there is a minimap.
  The file can be rehearsed or run from there, with its inputs, its approvals and each step marked as it goes.
- `store`: a flow can keep records between runs with `append`, `latest`, `last` and `count`, in `memory` or `sqlite`,
  with `keep` and `unique`. Fields marked `sensitive` are encrypted, and `[store]` in `sam.toml` can demand full
  encryption and a folder of its own. `use ... reads [Store.field]` gives one step the real value.
  `sam store list|show|export|delete` lets a person see and remove what is kept.
- Sam Studio: duplicate a flow from its tab, the cost of the last run next to the history, and menus with icons.
- Sam Studio on Linux installs with one command, without root, and is also built as an `.rpm`.
- Sam Studio: a "What's new" page, and after an update a dialog with pictures of what is new and a button that
  builds an example to try it.
- Sam Studio: copy, read large or save any answer, the result or the whole run (Ctrl+S) as an HTML page or
  Markdown. The system's dialog chooses where, and the full path is shown with a button to open the folder.
- Sam Studio: the text of the next run is kept, earlier ones can be picked again, and the box grows with it.
- Sam Studio: a warning when an agent that may not change files is asked for one; such an agent is also told not
  to say it saved anything.
- Sam Studio: says when there is a newer version and installs it with one button, after checking its signature.
  It asks `sammybytes.github.io` when it opens. Versions up to 0.1.0-alpha.5 need one last install by hand.
- Sam Studio: write to the agents like in a chat: attach files with a button or drag files, photos and folders onto the window, also from the run sheet.
- Sam Studio: choose in the Input card the folder the agents work in and the files to look at first; a run over an empty folder is warned about.
- Studio: a text or list of texts in an agent's answer can be locked as private (`sensitive`), so later models get a
  placeholder instead of the value.
- Studio: a "Call an API" card (method, URL, body, a saved key in one header, and answer fields for later cards),
  written as `api` and `call`.
- Studio: an agent's panel has "What it receives", to choose which data of earlier steps goes into its instructions
  and see an example of it.
- Studio: a card marks the received values its summary cuts off, and the line between two agents turns amber when
  no data passes along it.

### Changed

- Sam Studio: one header, with the project and its flows as tabs (rename one from its tab), and every action of
  the board in a dock at the bottom, with zoom buttons.
- Sam Studio: an "Add a step" button in that dock, and "things missing" now lists each one with a button to
  solve it, keys included.
- Studio writes new flows in edition `2027`: a local agent runs no commands and reaches no web unless its card's
  switch grants it. Flows saved before are written as they were.

### Fixed

- Studio drew an `if` that returns as if the flow went on from it, and hid a repetition's long title.
- Names such as `constructor` or `toString` can be used for fields, flows and variables; they failed to parse.
  `__proto__` is now refused by name.
- `sam fmt` no longer fails on an MCP tool call, whose arguments are named.
- An empty `labels` list, or a blank label, is reported as a problem with `labels`, not with `verify`.
- The README documents the features of 0.15.0, lists every CLI command and lint rule, and no longer says a failed
  `file()` read exits `1` (it exits `10`) or that there is only one edition.

## [0.15.0] - 2026-12-26

### Security

- `sam serve` counts `publish` as writing. A webhook or schedule whose flow published needed no `allow_writes`, so an
  event could push or open a pull request. Such a trigger now needs `allow_writes = true`.
- The audit record no longer stores an approval's question unprotected: it can quote the data it asks about.
- `sam audit` notices a line edited by repeating a key, which before still verified.
- A writer could change `opencode.json`, `.claude/` and other agent configuration in its worktree, which a later
  call there would load, with its MCP servers and hooks. Those paths are now refused, whatever `allow_paths` says.
  **May break** a task whose job is to edit them.
- `opencode` agents without `allow_writes: true` could write files and run commands. They can now only read and
  search, whatever the project's OpenCode configuration says. Writers can also edit their worktree, but get no
  shell and no MCP tools.
- Agents and `check` commands no longer receive the keys your program gives to its providers, nor the
  `SAM_GITHUB_APP_*` credentials. Neither do the git hooks run while publishing. Claude keeps `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN`.
- `claude` agents run with `--strict-mcp-config`: they no longer load the MCP servers configured on the machine.

### Changed

- **Edition `2027`** (`edition "2027"`): an agent runs no shell commands and reaches no web unless it says so,
  `permissions { allow_commands: true, allow_web: true }`. `allow_commands` needs `allow_writes`, and a command can
  write outside the agent's copy, where `allow_paths` does not reach. `allowed_tools` naming `Bash`, `WebFetch` or
  `WebSearch` needs the permission. `sam init` writes `2027`.
- A program with `edition "2026"`, or none, keeps commands and the web as before, and can deny them with `false`. An
  `opencode` agent that cannot write still gets no shell.
- A `claude` agent never gets the tools that reach beyond its run, such as `RemoteTrigger`, `CronCreate` or
  `SendMessage`.
- **May break:** an `opencode` agent without write permission can no longer run commands; one that edits files needs `permission_mode:
  "acceptEdits"`, `permissions { allow_writes: true, allow_paths: "..." }` and a worktree.
- **May break:** a `check` that used a provider's key, an `opencode` agent that signed in with a key your program also
  declares for a provider (use `opencode auth login`), and a Claude agent that relied on an MCP server from the
  machine through `allowed_tools`.

### Added

- Each retry is recorded: an HTTP provider or an `api` asked again, and every model call of an agent sent back by
  `verify`.
- `sam mcp sync <file.sb>` asks each declared `mcp` server for its tools and writes their schemas to
  `<file>.mcp.lock.json`. It starts local servers and uses their tokens. `[mcp] allowed_hosts` in `sam.toml` limits
  where a remote one may be.
- A flow calls an MCP tool with `server.tool(name: value)`, checked against the lock file when the program is
  compiled. A tool that changed since it was synced stops the call, `approve: true` asks a person first, `?` and
  `<Schema>` work, and each call is in the audit record. `sam plan` and `--dry-run` show it without starting a
  server. `sam check` reports the same mistakes, and warns when the program has not been synced.
- A `claude` agent can be given tools in `capabilities`. It talks to a server Sam runs on `127.0.0.1` for that call,
  which publishes only those tools, as reviewed; each call is checked, recorded and passed through the data protector.
  Other runners and HTTP providers are a compile error.
- Measured: a tool called from the flow, with a model only to answer, used 65–66% fewer tokens and cost 19–34% less
  than letting a `claude` agent call it, in a small task with `sonnet`
  ([method, data and limits](./docs/benchmarks/mcp-tokens.md)).
- A writing agent is told its `allow_paths`: Sam adds them to its input, so it does not have to guess. What is
  refused is unchanged.
- `?` after `use`, `call`, `check` or `publish` ends the flow with that result when it failed, and otherwise gives its
  value. Not allowed inside a parallel `for`.
- `mcp` syntax: checked, formatted and listed by `sam plan`.

- The audit record has one entry for each run of a `verify` command (command, attempt and exit code, plus the protected
  output tail when it keeps content) and one for each refused write (agent, and each path with its reason).
- `examples/api`: a local server and a flow that reads from it and writes to it with a person's approval, using `api`,
  `sensitive` and `[api] allowed_hosts`, with no model.
- The audit record has one entry for each `check` a flow runs: name, outcome and exit code, plus the protected output
  tail when it keeps content.
- `sam stats --last <n>` summarizes only the n newest recorded runs of each flow;
  the `runs` of `--json` then counts those.
- `publish Name(title, body)` in a flow: Sam, not a model, hands the text to the destination `Name` declares. A `vcs`
  with `share: run` (now allowed with `publish`) verifies and publishes only the agents' commits, never merging; a
  `document` writes a Markdown file in the project. `approve: true` on either asks a person first, and
  `[approval] required` asks for all of them.
- `labels` on a `vcs` capability with `publish: pr`, for the pull request it opens.
- `[metrics]` in `sam.toml` keeps each run's numbers in `.sam/metrics` (outcome, retries, time, tokens and reported
  cost per step, never content), and `sam stats` compares them, also by version with `--by-version`.
- `verify_retries` on a `vcs` capability: a failed `verify` is handed back to the agent, in the same worktree, up to
  5 times before the run fails. Nothing is published until it passes.
- Editor completion for `api`, `call` and `approve`, and highlighting for `api`, `call`, `approve` and `sensitive`.
- `[audit]` in `sam.toml` records every `sam run` in its own file under `.sam/audit`: agent calls, `api` calls and
  approvals with their hashes, chained so that an edit shows. `content = true` also keeps what was sent and answered,
  after data protection. `sam audit <file>` verifies a record. A flow cannot opt out, and `sam compile` refuses such a
  project.
- `sam serve`: flows that wait for events, configured in `sam.toml` with webhooks and schedules. Every webhook needs a
  secret (bearer or HMAC signature), it listens on `127.0.0.1` by default, each event runs as its own `sam run`, and a
  flow that can write starts only with `allow_writes = true`. `sam serve --check` validates everything and exits.
- `lint/rule-of-two` warns when untrusted text and `sensitive` data reach a step that can also write or send, with no
  `approve`. `sam check --strict` makes it an error.
- `approve "question" (value)`: asks the person at the terminal, showing the exact data, with control and invisible
  characters written out. Without a terminal it denies. `[approval] required = true` in `sam.toml` also asks before
  every `api` call that is not a `GET`, and a program cannot opt out. `--dry-run-approve` picks the answer in a dry run.
- `sensitive` on a `string` schema field: its values are replaced by placeholders such as `<nationalId_1>` before
  anything reaches a model, and restored in `api` calls and results. `[data] protector` in `sam.toml` plugs in your
  own tool for free text; if it fails, the model is not called. Both apply under `sam run`.
- `api` declarations and `call Name(...)`: HTTP requests made by Sam, not by a model. Redirects are not followed,
  responses are capped at 1 MiB and cut down to their schema, writes are retried only with an idempotency key, and
  agents and checks never inherit the token. `sam plan` lists where each one sends data, `--dry-run` sends nothing
  (`--dry-run-api` picks the outcome), `--json` records each call without its data, and `[api] allowed_hosts` in
  `sam.toml` limits destinations. `lint/model-chosen-target` warns when a model picks which record is used.

### Fixed

- A writing agent that creates or changes a sensitive file git ignores, such as `.env`, is now refused. A shared copy
  deletes such files when it discards a turn; if it cannot, the call keeps its own result and the copy takes no more
  turns. Files inside a nested repository in an ignored folder are checked too.
- A `claude` answer that only mentioned `error_max_budget_usd` was thrown away as an exhausted budget, and a call that did run out was not counted in usage or metrics.
- A condition such as `if (check Tests.ok)` was always false: the compiled code read `ok` before awaiting the result.
- The values of `--dry-run-api` and `--dry-run-approve` are no longer passed to the flow as arguments.

## [0.14.0] - 2026-12-24

### Removed

- Studio: the earlier interface (and its native commands); the new design is the whole app.

### Added

- Agents can have a `token_limit`, hand over to a `fallback` agent, or `warn` and go on (`on_token_limit`). Runs take
  `--on-token-limit stop|warn`. Every limit reached is announced.
- `sam run --token-limit <n>`: no further agent starts once the run has used that many tokens.
- Studio: tokens per step and per run, a token limit for a run, and the Antigravity quota left.
- Studio: Antigravity agents, which can propose or change files.
- `runner: antigravity`: agents run by the Antigravity CLI (`agy` 1.6 or later). They never run commands, and only
  write with `permissions { allow_writes: true }`, in an isolated copy.
- Studio says before a run whether agents will work on a git branch or on a copy of the folder.
- `vcs { provider: directory }`: agents can change files in a copy of the folder, without git. Studio uses it when
  git is not installed or the project is not a repository.
- Studio: several flows per project, as tabs, and a history of their past runs.
- Studio: leaving a project with a real run going keeps it running where it can be watched and stopped; "Rehearse" is now "Dry run"; leftover Spanish texts are translated.
- Studio: Escape closes what is on top and only that; menus close on a press outside; panels and dialogs have a close button; a dialog takes the keys from the board behind it.
- Studio: installers for Windows and Linux (AppImage, deb), built by CI with `sam` inside.
- Studio: three examples that open as ready projects, built with the agent found on the computer; a guide over the first one; a Help page.
- Studio: the flow editor speaks English and Spanish, following the language chosen in Settings; examples are written in that language.
- `vcs { share: run }`: the agents and checks of a run work in one git worktree, so each sees what the earlier ones did, with one commit per writing agent. Installed dependencies are linked into it, and Studio frames the steps that work together on the board.
- Studio: before a run that changes files, the project gets a git history if it has none. Each agent's branch is drawn on the board and in the panel as it works, with its files and their diffs, to apply, open or discard.
- Studio: a searchable model menu in the app's own style, grouped by where each model comes from, replaces the long row of buttons.
- Studio: Ollama and OpenCode agents offer the models actually there and say before running if one is missing; Claude Code offers its self-updating names; Ollama answers in the exact format asked.
- Studio: **Ejecutar** runs a project's flow with real agents, showing each step as it happens, with a confirmation of what it can cost and a stop button. Saved keys reach `sam` without passing through the window.
- Studio: an agent can use one of your key profiles; the flow remembers only the profile's name.
- Studio: the keychain only accepts the providers' own variables and values shaped like a key; security tests cover it.
- Studio: agents and providers are shown with their own logos and colours, in the menu and on the keys page.
- Studio: API keys are kept in the system keychain, with one or more named profiles per provider. The window can save and remove them, never read them back.
- Studio: it looks for Claude Code, OpenCode and Ollama on the computer and shows which are ready, without reading keys or sending anything.
- Studio: a project keeps its flow in its folder (`flow.json`, and `main.sb` once the flow is complete). A `main.sb` written by hand is copied to `.bak` before it is replaced.
- Studio: projects are real folders. New project creates one (adding `-2`, `-3`… if the name is taken), Open folder adds an existing one, and the menu can show it in the file manager. The made-up projects are gone from the app.
- Fixed: the `mock` runner and `sam run --dry-run` now fill nested objects, so their example answers satisfy the schema.
- Studio: the `.sb` written for a flow is accepted and run by `sam` for any card arrangement the editor allows: names that are reserved words, repeated loops and `${` typed in an instruction no longer break it, and a failed agent ends the flow with its error.
- Studio: the app is now the new design (project menu and flow editor). The new editor rehearses flows; it does not run them with `sam` or save `.sb` files yet.
- `apps/studio` (`@sam-lang/studio`): scaffold of Sam Studio, a Tauri + SolidJS
  desktop app for Linux and macOS. It bundles `sam` as a sidecar, renders a
  sample graph with `@dschz/solid-flow` and compiles Solid 2.0 with Bun (no
  Vite). Dependencies are pinned to exact versions with committed lockfiles;
  `.github/workflows/studio.yml` builds it with `--frozen-lockfile` and
  `cargo --locked`.
- Sam Studio design system: design tokens (`tokens.json` to generated
  `tokens.css`, dark default and light theme, motion tokens that respect
  reduced motion), UI components (Button, Badge, Panel, Field, Icon), bundled
  Geist fonts, a development-only `/gallery`, and CI checks for folder
  boundaries and for literal colors, lengths and durations in component CSS.
- Sam Studio opens `.sb` files: a native file dialog (or Ctrl/Cmd+O), a read-only
  graph of the flow where each step is a card (Claude and OpenAI agents show
  their provider's logo), a chooser when a file has several public flows,
  and a problems panel from `sam check`. The webview still has no shell access;
  two new Rust commands (`open_flow`, `load_flow`) call the bundled `sam`.
- Sam Studio: the left menu lists your pinned and recent projects (remembered on this computer only); new project and open flow moved to a "+" at the top.
- Sam Studio: agent cards show the logo and color of their provider (Anthropic, OpenCode, OpenAI, OpenRouter, Groq, Ollama).
- Sam Studio: connections are smooth curves, and a decision has its `true` and `false` outputs; drag from one to a new step to put it on that side.
- Sam Studio: hover a step to open, duplicate or delete it, or open its menu (also with right click). Duplicate, copy and paste are new, with keyboard shortcuts.
- Sam Studio: editing a flow no longer redraws the whole canvas: the view stays where it is and only what changed updates, with new cards fading in.
- Sam Studio: removing a step also fixes the `return` that used its result (it gives back the earlier result instead, or goes), and the question says which.
- Sam Studio: Delete or Backspace with cards selected now removes those steps from the file (asking first, undo in one click); before, they only vanished from the screen and came back on the next change.
- Sam Studio has a free canvas: steps dropped from the Add panel stay where you leave them, loose, and you tie them to the flow by dragging from the end of a card to the end of the loose step (or the other way round); the file is written when you tie them.
- Sam Studio no longer re-arranges the cards when a step is added, removed or wrapped: every card stays where it is, and a new card appears next to the one before it, on free ground. "Reset layout" puts everything back on the automatic grid.
- Sam Studio can remove a step (button in its panel, or Delete): an empty one goes at once; one with steps inside or used later asks first, and a decision or loop can be removed keeping its steps.
- Sam Studio shows a dashed "Add a step" card in every empty branch or loop while editing (also making the frame of an empty loop visible); an `if` without an else gets one when you add a step to it. New agents start with a time, turn and money limit, and a loop cannot be set above 20 rounds.
- Sam Studio shows a "+" on every arrow while editing: it opens a search to add an agent, a check, a decision, a for-each or a loop right there, or to create a new agent by typing its name.
- Sam Studio can pick several cards (shift-click) and, with a right click, put them inside a for-each, a loop or a decision, which draws its border. New agents get a name when created and any agent can be renamed.
- Sam Studio has an "Add a step" panel while editing: drag an agent, a check, a decision, a for-each or a loop onto the canvas to add it to the flow (onto a card to put it after that card).
- Sam Studio has a "What it uses" panel listing the flow's providers (and which keys are missing), agents and answer shapes.
- Sam Studio can change how an agent runs: on this computer (Claude Code, OpenCode, or a practice runner with no AI) or online through a provider (OpenAI, Groq, OpenRouter or the file's own). The file is kept valid: the provider is declared, or removed when nothing uses it, and the settings the new way does not accept are dropped.
- Sam Studio can edit decisions, loops and for-each cards (condition, most rounds, how many at once) and tells you when an agent is used by several cards.
- Sam Studio has a Guide in the menu and a one-minute guided tour (Driver.js) for people who have never used Sam: it opens an example, shows how to run it, change a helper and save. The start screen invites new people to it.
- Sam Studio can edit agents: with "Edit the flow" on, an agent card's panel has its settings (model, instructions, time limit, ...) as fields. Changes edit only that text of the `.sb` file, are checked by sam before they are taken, can be undone, and are saved with Ctrl/Cmd+S or automatically (a Preferences choice). Tabs show a dot while a flow has unsaved changes.
- `bun run review:design` asks Claude for a design second opinion on the interface changes of a branch.
- Sam Studio can run several flows at once, one per tab (up to a limit in Preferences, 3 by default); Ctrl/Cmd+1 to 9 and 0 jump to a tab, Control+Tab and Control+Shift+Tab go to the next and previous one, and changing tab cross-fades where the system supports it.
- Sam Studio opens each flow in its own tab, so several can be open at once (Ctrl/Cmd+W closes one).
- Sam Studio can arrange the cards: drag them (pencil button), and Studio remembers where, in a `.sb.layout.json` file next to the flow. "Reset layout" puts them back.
- `sam run --no-stdin` never reads the flow input from stdin, and `--events`/`--events-verbose` are no longer taken as flow arguments when `--` is not used. Sam Studio uses it, so a run with no input fails at once with a clear message instead of hanging.
- In Sam Studio, "Dry run" is a button that runs the flow at once without calling any agent (before, it was a switch to turn on and then press Run). The command palette has "Run the flow" and "Dry run the flow".
- In Sam Studio, a problem in the list takes you to its card.
- Sam Studio warns before a run when the flow reads environment variables that are not set.
- Sam Studio can replay the last run: drag a timeline to any moment, play it back at 1×/2×/4× or jump to the failure.
- Sam Studio has a command palette (Ctrl/Cmd+K): it suggests the five commands you use most, and typing finds any action or jumps to a card by name.
- Sam Studio has a left menu (collapsible, Ctrl/Cmd+B) with Home, New project, Open flow and the examples; New project creates a folder with `sam init` and opens its flow.
- Sam Studio's start screen offers bundled examples and reopening your last flow; a new Preferences panel chooses whether it starts empty or reopens it.
- Sam Studio opens a flow when you drop a `.sb` file on its window.
- Sam Studio runs flows live: cards light up as agents run, the camera follows, a meter shows tokens and cost, Stop cancels, and a details panel shows what each call was asked and answered.
- `examples/studio_live.sb`: a cheap flow with two Groq models and Claude Code (haiku). Hovering a card in Sam Studio previews what the agent was asked and answered.
- Sam Studio draws flows top to bottom by default (cards read like a flowchart)
  and has a button to read them left to right instead; the choice is remembered.
- `examples/studio_tour.sb`: a flow with cloud providers (OpenAI, Groq,
  OpenRouter), code agents (`claude`, `opencode`), checks, branches, a parallel
  `for` and a `loop` with a nested `for`, to look at in Sam Studio.
- `sam run --events`: streams what a run does as NDJSON on stdout (`run:start`,
  `step:start`, `step:end`, `mark`, `run:end`), with a gap-free `seq`, per-step
  usage and worker indexes for parallel `for`. Events never include prompts,
  outputs or return values. Works with `--dry-run`. Contract: `sam run` SPEC.
- `step:retry` events when an HTTP-provider call retries a failed attempt, and
  `--events-verbose` (implies `--events`) to add prompts, outputs, error
  messages and the flow result. Verbose output can hold secrets.
- `sam plan --full`: keeps `if`, `for` and `loop` nodes that contain no calls,
  each with an `id`, so every node a run can mark exists in the plan.
- `sam plan --json` now includes a stable `id` (`Flow:line:column`) on every
  step, shared with the `node` field of run events. `nodeId` lives in
  `@sam-lang/spec`.
- `generateCode({ instrument: true })` and `Runtime.mark`: opt-in
  instrumentation; default output and compiled binaries are unchanged.
- `scripts/blind`: blind test generation. Agents read only a `SPEC.md`,
  generate cases, and a driver replays them against the real CLI. 135 curated
  cases replay with `bun run test:blind` and call no model.
  See `docs/blind-testing.md`.

## [0.13.0] - 2026-12-20

**In plain terms:** this release does not change the language. It hardens the
formatter, the editor server and the shared contracts, documents how Sam will
handle compatibility and upgrades once it reaches 1.0, and makes releases
verifiable: every release now carries a signature you can check. Sam is still
`0.x`: the compatibility policy describes the contract it is working towards and
is not yet a guarantee, and `docs/COMPATIBILITY.md` lists what has to be true
before `1.0.0`.

### Added

- Release signing: the release workflow signs `SHA256SUMS` with Sigstore
  keyless signing (cosign), verifies the signature against the workflow
  identity before publishing, and attaches `SHA256SUMS.sigstore.json` to the
  GitHub Release. README and `docs/ci-deployment.md` document verification.
- A `workflow_dispatch` rehearsal mode for the release workflow that builds,
  signs and verifies without creating a release or publishing the extension.
- `docs/COMPATIBILITY.md`: the SemVer, deprecation and migration policy that
  becomes binding at `1.0.0`, what applies while Sam is `0.x`, and the criteria
  for cutting `1.0.0`.
- The model compatibility matrix in `docs/model-compatibility.md` and the CI and
  cost guide in `docs/ci-deployment.md`.
- The VS Code extension `.vsix` is packaged and attached to each release, with
  optional Marketplace publishing for stable tags.
- A Groq quick-start example, `examples/groq_review.sb`.

### Changed

- Release jobs now have explicit timeouts and the macOS arm64 build uses the
  fixed `macos-15` runner label instead of `macos-latest`.
- The release job fails if `SHA256SUMS`, its signature bundle or the SBOM is
  missing or empty.
- GitHub App credentials are only read when a run publishes a pull request.
- Architecture, security, diagnostics, capability and usage docs were refreshed
  against the code.
- The formatter, LSP and `@sam-lang/spec` gained hardening tests (UTF-16
  positions, CRLF, protocol and document lifecycle edge cases, idempotence).
- Version bumped to `0.13.0` across the workspace, published packages and the
  VS Code extension. `.github/SECURITY.md` lists `0.13.x` as supported.

## [0.12.0] - 2026-12-17

**In plain terms:** the editor now understands what names in a Sam file refer
to. You can go to the definition of an agent, schema, check, flow parameter or
local variable, find every place it is used, rename it safely within the file,
and hover a reference to see what it points to. Completion also suggests schema
names inside `use Agent<...>` and local variables that are already in scope.

### Added

- A shared semantic model in `packages/compiler/src/semantics`. It indexes
  declarations, members, flow scopes and local bindings, attaches best-effort
  types (schemas, primitives, arrays, enums and check results), and resolves
  agent, check, schema and variable references. `buildSemanticModel(program)`
  is deterministic, additive and never throws for a parsed program.
- Source spans on statements, expressions, type annotations, flow parameters,
  identifiers and `use`/`check` references, using the 1-based end-exclusive
  convention of `@sam-lang/diagnostics`.
- LSP navigation and rename: `textDocument/definition`,
  `textDocument/references`, `textDocument/rename` and
  `textDocument/prepareRename`, with `definitionProvider`, `referencesProvider`
  and `renameProvider` (with prepare support) advertised in `initialize`.
- Reference hover: hovering a reference shows the target declaration or the
  local binding with its inferred type. Hovering a declaration or binding name
  keeps showing its own summary.

### Changed

- Completion now consumes the semantic model: it suggests schema names inside
  `use Agent<...>` (with `<` as a trigger character), visible local bindings
  and flow parameters, and only bindings declared before the cursor.
- Flow parameter names and check references resolve through the model, so
  rename and navigation edit only the identifier, never the `check` keyword.
- Version bumped to `0.12.0` across the workspace, published packages and the
  VS Code extension.
- The formatter's AST verification now ignores every `*Span` field, not only
  `span` and `nameSpan`, so the new source ranges do not affect the invariant.
- `formatSource`, `sam fmt` and LSP formatting now parse with `parseOnly()`, so
  semantic errors such as undeclared types or unresolved references no longer
  block formatting. Syntax errors are still rejected before any text is emitted.

### Tests

- New semantic model tests cover declaration and member indexing, scope
  construction, binding visibility, type inference and agent, check, schema and
  variable resolution.
- New LSP tests cover definition, references, rename, prepareRename, reference
  hover, local binding hover, check rename and `use Agent<Schema>` completion.
- Repository validation: `bun test` (708 pass, 1 skip), `bun run typecheck` and
  `bun run check:specs`.

## [0.11.0] - 2026-12-16

**In plain terms:** when you write a Sam file in your editor, the editor now
suggests what you can type next. It offers the blocks you can create, the
options inside each block, the values those options accept, and the names you
already defined in the file. You no longer have to memorize the syntax or copy
names by hand, and everything the editor suggests is exactly what Sam accepts.

### Added

- `textDocument/completion` in `sam lsp`, with `:` `[` and `"` as trigger
  characters. It suggests top-level declarations, properties for the enclosing
  declaration, closed enum values, capability names inside `capabilities: [...]`,
  agent and check references inside flows, and primitive or declared schema
  types. Each item carries a `textEdit` range, so accepting a suggestion
  replaces the typed prefix instead of duplicating it.
- A shared parser catalog in `packages/compiler/src/parser/catalog.ts`. It
  re-exports the property sets and `@sam-lang/spec` enum values that validation
  already uses, so completion and validation cannot drift apart.
- Completion keeps working while the source is invalid: structural suggestions
  still appear, and declared names fall back to a lexical scan.
- The `sam-vscode` `0.11.0` extension advertises completion through the same
  language client. Zed and other editors receive it through standard LSP, with
  no client-side changes.

### Changed

- Version bumped to `0.11.0` across the root workspace, published packages and
  the VS Code extension. The extension requires a matching CLI for completion.
- The VS Code extension README documents completion and its limits.

### Tests

- New completion unit tests cover top-level filtering, agent and capability
  properties, enum values, capability references, `use`/`check` references,
  schema types and the lexical fallback for invalid source.
- New server tests drive `textDocument/completion` over stdio and assert the
  advertised `completionProvider` and the returned replacement range.
- Manually verified over stdio with the compiled binary: `initialize`,
  `didOpen` and `textDocument/completion` return the expected items and ranges.
- Repository validation: `bun test` (686 pass, 1 skip), `bun run typecheck` and
  `bun run check:specs`.

## [0.10.0] - 2026-12-15

**In plain terms:** Sam now works inside your editor. Visual Studio Code
highlights `.sb` files, underlines mistakes while you type, lists the agents,
flows and checks in a file, explains declarations when you hover them, and can
reformat the file with Sam's own formatter. All of this talks to one language
server inside the Sam binary, so the editor and the command line always report
the same problems.

### Added

- `sam lsp`, a zero-dependency language server over stdio. It implements a
  hand-written JSON-RPC transport, full-document synchronization, diagnostics,
  document symbols for schemas, providers, agents, flows, checks and
  capabilities, hover on declaration names, and `textDocument/formatting`
  through `@sam-lang/formatter`. The package is private (`@sam-lang/lsp`) and is
  exposed only through the published CLI binary.
- `@sam-lang/analysis`, the host-facing offline analysis layer. It owns project
  configuration, lint rules, severity mapping and `@ignore(...)` suppressions,
  so `sam check` and `sam lsp` produce the same diagnostics. `sam check`
  delegates to it instead of duplicating configuration and rule logic.
- Compiler `parseOnly` and an exported `validateProgram`, plus declaration
  spans and `nameSpan` on schemas, providers, agents, flows, checks and
  capabilities. They give the LSP precise ranges without re-parsing.
- A TextMate grammar for `source.sam` in `editors/vscode/syntaxes`, covering
  editions, declarations, types, properties, keywords, expressions, templates
  and comments. Grammar tests keep the scopes stable.
- The `sam-vscode` `0.10.0` extension in `editors/vscode`: a thin
  `vscode-languageclient` host that contributes the `sam` language, the `.sb`
  extension, language configuration and the TextMate grammar, and starts
  `sam lsp`. It adds the `sam.serverPath` setting and packages locally as a
  `.vsix` without a Marketplace publication.

### Changed

- Editor and CLI diagnostics now share the analysis package, including
  `sam.toml` rule severities and inline suppressions.
- Version bumped to `0.10.0` across the root workspace and published packages.
  The VS Code extension uses the same `0.10.0` line and requires a matching CLI.

### Tests

- New LSP tests drive `initialize`, `didOpen`, diagnostics, document symbols,
  hover and formatting over stdio, and assert the advertised sync mode and
  capabilities.
- New grammar tests validate the TextMate scopes and declaration coverage. The
  VS Code extension tests cover manifest contributions, server-path
  normalization and the bundled CommonJS build contract.
- Manually verified in a clean VS Code profile with a local Sam binary:
  `onLanguage:sam` activation, `sam lsp` startup, one error for an undeclared
  identifier, syntax highlighting and **Format Document** through `sam fmt`.
- Repository validation: `bun test` (667 pass, 1 skip), `bun run typecheck`,
  `check:specs`, `test:coverage` (86.78% lines, 91.68% functions), and
  `sam check --strict` / `sam fmt --check` over every tracked `.sb` source.

## [0.9.0] - 2026-12-14

**In plain terms:** this release makes Sam usable without running it. The CLI
can now check a program for problems, format it, preview a whole run, list every
agent and check it can reach, and create a new project — all offline. Errors
also carry stable codes and exact source positions, so tools can report them
the same way the compiler does.

### Added

- `@sam-lang/diagnostics`: a dependency-free contract for structured
  diagnostics, with 1-based UTF-16 positions, exclusive spans, stable `code`
  identifiers, human formatting, and the versioned `sam check --json` report
  envelope. The design is documented in `docs/diagnostic.md`.
- A shared diagnostics bridge in `@sam-lang/diagnostics`:
  `createDiagnosticError`, `syntaxError`, `semanticError` and
  `spanFromMessage`. The compiler's lexer, parser, and validator now throw
  `DiagnosticError` with a `syntax` or `semantic` code and, when available, a
  source span. Their human-readable messages are unchanged, so existing callers
  keep working during the migration.
- `sam check`, an offline analyzer that never calls a model. It prints human
  diagnostics to `stderr`, supports `--json` with the versioned
  `DiagnosticReport` envelope, and `--strict` promotes warnings to errors.
  Initial rules: `lint/literal-secret`, `lint/hardcoded-model` and
  `lint/absurd-timeout`.
- `sam check` project configuration and inline suppressions: the nearest
  `sam.toml` maps codes or `lint/*` prefixes to `off`, `error`, `warning`,
  `info` or `hint` in its `[check.rules]` table; `@ignore(...)` removes a
  diagnostic on one line, or on the next line when the directive is standalone.
  A directive without codes is ignored.
- `sam check` lint rules for tuning and structured output:
  `lint/absurd-max-tokens`, `lint/reasoning-budget`, `lint/retries-clamped`
  and `lint/unenforced-schema`. `RETRY_LIMIT` now lives in `@sam-lang/spec`,
  so the analyzer and the runtime share one retry cap.
- Source spans on agent and provider declarations and properties, so analyzer
  diagnostics can point at the exact property.
- `@sam-lang/formatter` and `sam fmt`, with `--check` for CI, deterministic
  directory walking (`sam fmt .`) and `--stdin` for editors. The formatter
  preserves comments, source spans and template literals, verifies that its
  output re-parses to the same AST, and the repository's `.sb` sources are
  formatted with it.
- `sam run --dry-run` compiles and evaluates the flow without starting a
  runner, provider request, check or worktree. It reports planned agent and
  check calls, estimates input tokens (`source: "estimated"`), and leaves cost
  as unknown.
- `--dry-run-check` and `--dry-run-agent` select synthetic outcomes globally or
  per declared name (`fail,Smoke:pass`), so dry runs can exercise failure
  branches and repair loops deterministically.
- The complete `sam run --json` envelope: `{ result, usage, error?,
  stop_reason?, dry_run? }`. It includes per-agent and total usage, the loop
  stop reason, and the dry-run request plan without changing the flow result.
- `sam plan`, a static call graph that walks both sides of every conditional
  and plans a `loop`/`for` body once with its bound. It resolves literal
  prompts, marks execution-dependent prompts as dynamic, never executes a
  runner or check, and emits `{ flow, agents, checks, steps }` with `--json`.
- `sam init`, a minimal project template (`main.sb` + `.env.example`) that runs
  with the mock runner and already passes `sam check --strict` and
  `sam fmt --check`. It refuses to overwrite existing files.

### Changed

- CI enforces `sam check --strict` and `sam fmt --check` over every tracked
  `.sb` source, and compiles the examples as part of the main workflow.
- `sam check` exposes tuning and schema rules and the analyzer shares the
  runtime retry cap from `@sam-lang/spec`.

## [0.8.0] - 2026-12-12

**In plain terms:** this release makes a Sam run explainable from its source.
Agents must now declare when they may write files, and those writes happen in a
disposable git worktree selected by a `vcs` capability. Flows can run their own
tests and build commands through `check`, read workspace files, and repeat a
repair step a fixed number of rounds with `loop`/`stop`. Every local agent
process is tracked and cleaned up, token and cost usage is reported per run, and
failures exit with a stable code instead of always `1`. The old `isolate`
property is gone because the `vcs` capability replaces it.

### Added

- Stable CLI exit codes and `errorCategory(code)` in `@sam-lang/runtime`.
  Failures now map to documented categories (`usage`, `agent`, `timeout`,
  `provider`, `permission`, `capability`, `budget`, `file`, `internal`) instead
  of always exiting `1`. `sam run` also treats a `check` result as data, not as a
  failed `Result`.
- `RunnerSupervisor` in `@sam-lang/runtime`: tracks every local runner process
  and kills the whole process group on timeout, abort or exit. Concurrency is
  unbounded by default; `maxConcurrentPerRunner` opts into a per-runner/model
  limit. `createRuntime` owns one supervisor and exposes `runtime.dispose()`;
  `sam run` disposes it after the flow.
- Run-scoped usage accounting in `@sam-lang/runtime`: `RunnerUsage`,
  `FlowUsageReport` and `createUsageCollector` aggregate tokens and cost per
  agent and per run without changing the `Runtime.use` signature. Claude,
  opencode and OpenAI-compatible runners report the usage they already emit.
- `sam run --report` prints a token and cost summary to stderr, and
  `sam run --json` includes `{ result, usage }` in one JSON object. Usage stays
  out of the flow result, and a missing cost prints as unknown instead of `$0`.
- `check Name { run, cwd, timeout }` declarations and the `check Name`
  expression. The runtime spawns the command, enforces the timeout and returns
  `{ ok, exit_code, output_tail }`; the agent never runs it.
- `loop with { max_rounds: N } { ... }` bounded loops and the `stop "<reason>",
  <value>` statement. The loop evaluates to `{ value, rounds, stop_reason }`,
  and reaching the cap reports `stop_reason: "max_rounds"`.
- `file("relative/path")` builtin. It reads a UTF-8 text file from the `.sb`
  workspace, rejects paths that escape it, and reports `FileReadError` with a
  clean CLI message.
- Enum schema fields and parameters (`verdict: "code_bug" | "test_wrong"`).
  They generate `z.enum([...])` plus a TypeScript union, validate flow
  arguments before execution, and let the `mock` runner answer with a declared
  value.
- `vcs` and `forge` capability declarations, referenced from agents with
  `capabilities: [...]`. `vcs { provider: git, mode: worktree, root, base }`
  creates the worktree under a declared folder and returns the runtime-owned
  `res.vcs.path` and `res.vcs.branch`. `verify: [...]` runs each command in the
  worktree after the agent; a failure keeps the worktree and returns a
  `CAPABILITY_ERROR` with `outcome: "rejected"`, the failing command, exit code
  and output tail. `publish: commit | push | pr` commits, pushes and (with a
  `forge`) opens a pull request; `res.forge.pr_url` comes from the forge, never
  from the agent.

- `permissions { allowed_models, allow_writes, allow_paths, auth }` block for
  `runner: claude`, validated at compile time and re-checked at runtime after
  `env()` resolution.
- Post-run write-scope validation against `allow_paths`, including a permanent
  deny-list for CI workflows, `.env` files, keys, signing material and secrets.
- `BUDGET_EXHAUSTED` error contract: the raw Claude telemetry is replaced by a
  clean message and the worktree is discarded.
- Explicit duration units for `timeout` (`60s`, `500ms`); bare numbers remain
  seconds and are rejected above 3600.

### Changed

- `sam run` now exits with a category-specific code instead of `1` for every
  failure. A failed agent run is `4`, a timeout `5`, a provider error `6`, and
  so on; the full table is in the README.
- Local runner processes are spawned in their own process group and their whole
  tree is killed on timeout, abort and normal exit. Background grandchildren no
  longer survive a flow. Concurrency stays unbounded by default; set
  `runnerSupervisorOptions.maxConcurrentPerRunner` to a positive integer to bound
  processes per runner and model.
- `runner: opencode` now runs with `--format json` so usage can be captured.
  Sam reads the reply from the stream's `text` events and keeps the older
  last-JSON-object fallback for versions that ignore the flag.
- Claude agents run in `plan` mode when the source omits `permission_mode`. A
  write-capable mode requires `permissions { allow_writes: true, allow_paths:
  "..." }` and an explicit `permission_mode`.
- Write-capable Claude agents must reference a `vcs` capability with
  `mode: worktree`; the allow-list is checked against that disposable worktree.
- `bare: true` requires `permissions { auth: "api_key" }`.
- Claude-only properties on provider agents and other runners are now a compile
  error instead of being silently ignored.
- `check` is a reserved word in edition 2026. It is new syntax added before
  1.0, so no edition bump is introduced; programs that used `check` as an
  identifier must rename it.

### Removed

- The `isolate` agent property, `IsolateAgentRunner`, `IsolateAgentRunnerKind`
  and the matching runtime config field. `isolate: isolate` is replaced by a
  `vcs` capability with `mode: worktree`; the workflows in `examples/` were
  migrated. `isolate` never shipped in a release, so edition `2026` is
  unaffected.

## [0.7.0] - 2026-11-28

**In plain terms:** until now a Sam program had to work through a long job one
piece at a time. This release lets it handle several pieces at once, with a cap
on how many run together, and it can keep the answers in their original order
or collect them as they finish. Stopping a job early now also stops the work
already in progress instead of leaving requests running in the background.

### Added

- Immutable `for` expressions with `yield` (`let results = for item in items
  { yield ... }`) in flows.
- Bounded concurrency for both `for` statements and for-expressions with
  `with { parallel: N, ordered: boolean }`. `ordered` defaults to `true`;
  `ordered: false` collects values as workers finish.
- `sam.mapParallel` in `@sam-lang/runtime`: a worker pool that owns scheduling,
  ordering, iterator closing, early-return cancellation, and straggler
  handling.
- Abort-signal propagation from the pool to `sam.use`, `sam.useUnsafe`, HTTP
  provider requests, local runner processes, and nested parallel pools.
- Compile-time validation for literal `parallel` limits and `ordered`, plus
  runtime `RangeError` for invalid dynamic `parallel` values.
- Semantic validation: `break` is rejected when its nearest loop is parallel,
  `ordered` requires `parallel` and must be a boolean literal, and a
  for-expression may contain at most one `yield` statement.
- Parallel examples for release-note extraction, batch triage, and pre-upload
  file checks.

### Changed

- Bumped the root package, `@sam-lang/cli`, `@sam-lang/compiler`,
  `@sam-lang/runtime`, and the CLI/runtime version constants to `0.7.0`.
- `executeAgent` and `executeRunner` are exported from the runtime so signal
  plumbing is exercised directly.
- Provider requests combine the pool signal with the per-agent timeout instead
  of choosing one over the other.
- Updated the v0.7.0 design document and roadmap to reflect the shipped
  `with { parallel, ordered }` syntax. The heterogeneous `parallel { ... }`
  block (M2.2) is marked as pending review.

### Fixed

- Generated helper variables now use deterministic, collision-free names
  (`_res`, `_res_2`, `_loop_x`, `_acc`, `signal`, `signal_2`, ...), so sibling
  parallel loops no longer redeclare `_res`.
- Control flow inside workers is routed to the correct target: `continue` and
  `yield` bind to the nearest loop or for-expression, while `return` still
  leaves the flow through the right worker or `__samReturn` envelope.
- Nested parallel pools no longer shadow the parent worker signal, so aborting
  an outer pool cancels inner pools as well.
- HTTP provider requests are aborted by the pool signal immediately and are not
  retried after cancellation.

### Tests

- `bun run typecheck` and `bun run build` pass.
- `bun test` passes with 243 tests passing and 1 skipped across 19 files.
- New regression tests cover sibling parallel loops, nested sequential
  `continue`/`yield`, nested pool signal propagation, `buildRequest` signal
  forwarding, pre-aborted provider requests, and aborting an in-flight
  `executeAgent` request.
- Manually verified the previously failing flows end to end with `sam run`:
  two sibling parallel loops, a nested sequential `continue`, a nested
  for-expression `yield`, and an early `return` from inside a nested
  for-expression.

## [0.6.0] - 2026-11-25

**In plain terms:** long documents are often too big to send to an AI agent in
one go, so this release lets a Sam program cut a document into smaller pieces
and process them one at a time. Loops can stop early, skip a piece, or return a
result immediately, and a new safety limit stops oversized prompts before they
are sent.

### Added

- `chunk(text, maxChars)` synchronous builtin in `@sam-lang/runtime`, exported
  and auto-imported by generated code, that splits text preferring whitespace
  boundaries and only hard-cutting tokens that exceed the limit.
- Sequential `for <item> in <iterable>` loops in flows, with `break` and
  `continue`.
- Loop-scope validation: `break` and `continue` outside a `for` loop are
  rejected by the semantic validator.
- `max_input_chars` agent property for HTTP provider and local runner agents.
  Prompts over the limit fail with `INPUT_TOO_LARGE` before any request or
  process is started; the system prompt is not counted.
- Codegen support for iterating over variables and directly over `chunk(...)`,
  emitting `for (const item of iterable)`.
- README examples for chunking, loops, early returns, and `max_input_chars`.

### Changed

- Bumped all packages and the CLI version to `0.6.0`.
- Roadmap reorganized: `v0.6.0` is Chunking & Sequential Iteration (Done), with
  immutable collection and bounded concurrency moved to `v0.7.0`.

### Tests

- Codegen tests cover iteration over a variable, direct `chunk()` iteration
  with the runtime import, and `break` / `continue` / early `return` plus
  awaited `sam.use(...)` calls inside a loop at the expected indentation.
- Lexer, parser, and validator tests cover the new keywords, loop parsing, and
  out-of-loop rejection.
- `bun test packages/compiler` passes (127 tests, 1 skip) and `bun run
  typecheck` is clean.

## [0.5.0]

Earlier releases are summarized in the [Roadmap](./README.md#roadmap).
