# Design: a C backend

Status: design. Nothing here is implemented.

## Goal

Run a flow's **logic** on a device that cannot run Bun, such as a
microcontroller. The models stay somewhere else; the device asks them through
code its owner provides.

## Bun does not do this

`bun build --compile` puts the JavaScript engine inside the executable (about
80 MB, see [bun-1.5](../roadmap/bun-1.5.md)). It does not turn TypeScript into
C. Sam needs its own C generator, beside the TypeScript one.

## Where it plugs in

```
.sb -> parser -> validator -> IR (lowerFlow) -+-> TypeScript (today)
                                              +-> C (this design)
```

The IR already settles names, loop forms and where each `return` goes, so both
backends behave alike. Two things are missing before C can be written:

1. **Types in the IR.** TypeScript infers them; C needs each variable's type,
   size and field. A typing pass has to run on the IR and reject what it cannot
   type.
2. **Declarations in the IR.** Schemas are read from the AST today.

## What compiles

| Construct | v1 | Note |
| --- | --- | --- |
| `flow`, `let`, `if`, `return`, comparisons, templates | yes | templates write into fixed buffers |
| sequential `for`, `loop with { max_rounds }` | yes | `max_rounds` must be a literal |
| `use Agent<Schema>`, `approve` | yes | through the host |
| `api` / `call` | later | the host would own TLS and the token |
| [`store`](../proposals/store.md) (proposed) | later | a `flash` provider; no `sensitive` fields, maybe no `keep_for` |
| `parallel` | refused | no threads assumed |
| `check`, `capabilities`, local runners | refused | they need a shell and processes |
| `use unsafe`, `file()` | refused | unbounded text |

A refused construct is a compile error that names the line. Nothing is dropped
or imitated.

## Host interface

The generated code calls only what [`sam_host.h`](c-backend/sam_host.h) offers.
The owner of the device implements it: network, TLS, credentials and who
answers `approve`. [`triage.c`](c-backend/triage.c) is a hand-written example of
what the generator should write, and [`main.c`](c-backend/main.c) drives it
with a fake host:

```sh
cd docs/design/c-backend
cc -std=c11 -Wall -Wextra -Werror -pedantic triage.c main.c -o triage && ./triage
```

It builds cleanly with gcc and clang. The flow's object is 580 bytes of code at
`-Os` on x86-64; a microcontroller target has to be measured separately, and
this leaves out the host, the JSON reader and TLS.

## Memory

- No `malloc`. Every buffer is on the stack or static.
- Every string has a maximum, so arrays and strings in a schema need one. The
  language has no syntax for that yet; this has to be decided (an annotation on
  the field, or a default in `sam.toml`).
- The compiler reports the largest stack a flow needs.
- Text that does not fit is `SAM_ERR_TOO_LARGE`. It is never cut.

## Safety defaults

- No pointer outlives its call: results are copied into buffers the caller owns,
  and the generated code keeps no pointer given by the host or the caller.
- Every output is set before anything can fail, and what the host writes is
  terminated by the generated code, not trusted to be.
- Generated code is built and tested with AddressSanitizer and UBSan.
- `approve` without a host answer is denied, as in the runtime today.
- An answer that does not match its schema is never used.
- No credential is written into generated code.
- `sensitive` fields and the protector need the host's help. Until that is
  designed, a program with `sensitive` fields is refused.

## JSON

Schemas generate their own readers over a small tokenizer (`jsmn`, MIT, one
header, is the candidate). They accept the exact shape and nothing else. The
`strcmp` in the example only stands in for this.

## Steps

1. Typed IR, with declarations.
2. C generator for flows without agents; tests compile the output with gcc and
   clang, with sanitizers, and compare results with the TypeScript backend.
3. `use` and `approve` through the host, with generated JSON readers.
4. A real board, to measure memory and choose the limits.

Steps 1 and 2 need no hardware and no paid model calls.

## Open questions

- Which board first? It decides the toolchain and the memory budget.
- Is a blocking `use` acceptable, or must a flow yield while it waits?
