# Keeping the website's roadmap true

The website tells what each release brought (`/blog/`) and where Sam is going (`/roadmap/`). Both are
part of a change, not a chore for later.

## Rules

1. **No release without its page.** For `vX.Y.Z` the website needs: the version in
   `apps/website/src/data/history.json` with its `hist-` words, a post in English and Spanish, and no
   feature planned for that version or an earlier one left unshipped.
2. **The past is not rewritten.** When a feature is added, moved or dropped from a version, add a
   revision to `apps/website/src/data/roadmap.json` and one place per revision to every feature.
3. **Only what is true.** `shipped` means released. Written but unreleased is `ready`. No dates.
4. **Both languages.** Every word goes to `en.ftl` and `es.ftl`.
5. **A person reads it.** A model may draft; merging publishes the site, so merging is a person's call.

## What enforces it

| When | What | Model |
| --- | --- | --- |
| Every pull request | `scripts/roadmap/roadmap.test.ts` and the website tests: words and data agree | none |
| Version or changelog changes on `main` | `roadmap.yml` drafts the update with `ci/sam/roadmap.sb` and opens a draft pull request | Groq |
| A `v*` tag | `release.yml` runs `scripts/roadmap/check.ts` before building anything | none |

## Releasing

1. Merge the version bump, with its `CHANGELOG.md` section.
2. Review and merge the draft pull request from the Roadmap workflow. To draft it yourself:
   `bun run roadmap:draft` (needs `GROQ_API_KEY`, `GROQ_BASE_URL`, `GROQ_MODEL`).
3. `bun run roadmap:check`, then tag.
4. Once the files are published, point `apps/website/src/data/releases.ts` at them.

## Changing the plan

Add `{ "id": "<short-name>", "date": "YYYY-MM-DD" }` to `revisions`, then append to every feature's
`at` where it is now: a version, `"later"`, `"ideas"`, or `null` if it did not exist. A new feature
gets `null` for the earlier revisions, and `road-<id>-title` and `road-<id>-text` in both languages.
