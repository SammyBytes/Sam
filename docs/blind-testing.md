# Blind testing from specifications

Tests written by the person who wrote the code inherit their assumptions. Blind
testing removes that: agents receive **only a `SPEC.md`** and an empty
workspace, so every case comes from what the specification promises, not from
what the implementation happens to do.

## How it works

1. `scripts/blind/blind-tests.sb` runs several `BlindTester` agents in
   parallel, each with a different focus (ordering, failures, control flow,
   privacy, flags). The agents have no file or shell tools and an empty
   workspace; the spec text is their only input.
2. Each agent returns cases: a small Sam program, CLI flags, the expected exit
   code and assertions from a closed vocabulary (`scripts/blind/blind-tester.md`).
3. `scripts/blind/run.ts` validates the cases, runs each one against the real
   CLI and reports which assertions failed.

```bash
# generate new blind cases from a spec (calls a model, costs money)
bun scripts/blind/run.ts packages/cli/src/commands/run/SPEC.md

# replay the curated regression cases (no model, no cost)
bun run test:blind
```

Generation needs `claude` available. Set `BLIND_MODEL` to change the model
(default `sonnet`). Generated cases are saved under `scripts/blind/.out/`.

## Reading a failure

A failing case means the **implementation or the specification is wrong**; the
driver cannot tell which. Read each one:

- The spec is clear and the code disagrees: fix the code.
- The spec is ambiguous and the agent read it differently: fix the spec, then
  generate again, because an agent read it that way and a user may too.
- The agent made a mistake the spec rules out: correct the case and record why
  in its `note` field.

Curated cases live in `scripts/blind/cases/`. Keep corrections explicit so the
set stays honest about what was blind and what was edited.

## Limits

- Cases are only as good as the spec; silence in the spec produces no cases.
- Generation is non-deterministic and costs tokens; replay is free and
  deterministic. Regenerate when a spec changes, not on every CI run.
