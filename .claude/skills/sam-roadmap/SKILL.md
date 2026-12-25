---
name: sam-roadmap
description: Keep the website's roadmap, growing tree and release posts true. Use when releasing or bumping a version, when a feature is added, finished, moved to another version or dropped, when new ideas or proposals appear, or when editing apps/website roadmap or blog.
---

# Sam roadmap

The rules are in `docs/roadmap-standard.md`. Read it, then:

- **Finished, moved, added or dropped a feature?** Edit `apps/website/src/data/roadmap.json` in the
  same pull request: a new revision for a change of plan, or only `state` for progress. Say in your
  report what changed on the public roadmap.
- **Releasing?** `bun run roadmap:check` says what is missing. `bun run roadmap:draft` drafts it with
  `ci/sam/roadmap.sb` (Groq; a few cents at most). Compare every claim with `CHANGELOG.md`.
- **Never** delete or edit an earlier revision, mark unreleased work `shipped`, promise a date, or
  merge a website change without the user: merging publishes it.

Check with `bun test apps/website scripts/roadmap`.
