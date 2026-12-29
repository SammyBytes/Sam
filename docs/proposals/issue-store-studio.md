## Problem

People who do not write code cannot give a flow memory: save results, read
history or decide which step may see private data.

## Depends on

The `store` capability in the compiler and runtime: #323. Studio writes `.sb`, so it
cannot offer anything the language does not support.

## Proposal

- Cards to **save a record**, **read the last N** and, once the compiler has
  them, **aggregates**.
- `sqlite` by default, with no path or settings required.
- A table view of stored records, with delete.
- `sensitive` fields are locked and masked in the view.
- **Access to private data is off by default.** A card can be granted a named
  field with a switch. Before turning it on, Studio says which model provider
  will receive the value and asks for confirmation.
- A card with a grant shows it while closed, as commands and web access do.
- A flow from someone else runs with its grants off until the user confirms them.

## Acceptance criteria

- [ ] A user can save and read records without writing code.
- [ ] The generated `.sb` compiles with `sam check`.
- [ ] No card gets a private field without an explicit confirmation.
- [ ] Imported flows do not keep grants silently.
- [ ] Interface text in English and Spanish.

## Out of scope

Charts and cloud storage providers.
