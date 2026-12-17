/**
 * Sam version as seen by the host.
 *
 * @remarks
 * `SAM_VERSION` lets a packaged build override the version without editing
 * source. The `Bun` check keeps this module importable outside Bun.
 */
export const VERSION =
  typeof Bun !== "undefined" && Bun.env.SAM_VERSION
    ? Bun.env.SAM_VERSION
    : "0.12.0";
