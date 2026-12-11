/**
 * GitHub REST API version Sam sends in `X-GitHub-Api-Version`.
 *
 * @remarks
 * GitHub defaulted unversioned requests to `2022-11-28` and now supports
 * `2026-03-10`. Pinning the version keeps the runtime deterministic when
 * GitHub changes that default again.
 *
 * @see https://docs.github.com/en/rest/about-the-rest-api/api-versions
 */
export const GITHUB_API_VERSION = "2026-03-10";
