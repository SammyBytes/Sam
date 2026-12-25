# Runtime approval

A person's yes before something happens. Rules:
[`docs/proposals/security.md`](../../../../docs/proposals/security.md), S3.

## Contract

- `createApprove(approver)` returns the `approve` of one run. It answers with a
  `Result`: the data when approved, `APPROVAL_DENIED` otherwise.
- With `requireApproval`, the runtime also asks before every `api` call that is
  not a `GET`, showing its destination and body. The program cannot opt out.

## Guarantees

- No approver, an approver that fails, or a cancelled run mean no.
- Control, bidirectional and invisible characters are shown as `\u{…}`.
- One question at a time.
