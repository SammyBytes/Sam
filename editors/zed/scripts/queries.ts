/**
 * Query files shipped both in the grammar repository and in the Zed language
 * directory.
 *
 * @remarks
 * Kept in a side-effect-free module so tests can compare the canonical grammar
 * queries with the copied files without triggering a copy first.
 */
export const QUERY_FILES = [
  "highlights.scm",
  "brackets.scm",
  "indents.scm",
  "outline.scm",
  "textobjects.scm",
] as const;
