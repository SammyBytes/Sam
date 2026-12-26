# Runtime audit record

What a run did, in a file that shows edits. Rules:
[`docs/proposals/security.md`](../../../../docs/proposals/security.md), S5.

## Contract

- `openAuditFile(directory, content)` starts one file per run.
- The runtime records each agent call, `api` call and approval; the host records
  the end. Entries hold names, outcome and hashes. With `content`, also what was
  sent and answered, after data protection.
- Each `check` a flow runs adds one entry: name, whether it passed and exit code.
  With `content`, also the output tail, protected whole and only then cut.
- A call made again adds a `retry` entry: agent or api, attempt and reason. An agent sent back by `verify` also adds one
  `attempt` entry for each of its model calls, the first one too.
- An approval's question goes through data protection, as it can quote the data.
- `verifyAudit(text)` reports the first broken link, or a run with no end.

## Guarantees and limits

- A failed write stops the run.
- The chain reveals edits and removed lines, not a whole file rewritten or
  deleted. Keep `head` elsewhere for that.
