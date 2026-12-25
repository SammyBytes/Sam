/**
 * Keeps Sam's own credentials out of the processes it starts.
 *
 * @remarks
 * Covers the keys a program gives to its providers and the GitHub App
 * credentials. Keys are matched by value, so a copy under another name goes
 * too. Other environment variables are inherited unchanged.
 */

type Env = Record<string, string | undefined>;

/** Shorter values are not credentials, and matching them would remove unrelated variables. */
const MIN_SECRET_LENGTH = 8;

const protectedValues = new Set<string>();

/** Registers credential values for the rest of the process. */
export function protectSecrets(values: ReadonlyArray<string | undefined>): void {
  for (const value of values) {
    if (value && value.length >= MIN_SECRET_LENGTH) protectedValues.add(value);
  }
}

/**
 * Names in `env` that a child process must not receive.
 *
 * @param keep - Variables the child needs to sign in itself.
 */
export function withheldNames(env: Env, keep: readonly string[] = []): string[] {
  return Object.entries(env)
    .filter(([name, value]) =>
      !keep.includes(name) && (name.startsWith("SAM_GITHUB_APP_") || (value !== undefined && protectedValues.has(value))),
    )
    .map(([name]) => name);
}

/**
 * Environment for Sam's own `git commit` and `git push`: their hooks can run
 * code an agent just edited, so only the forge token stays.
 */
export function publishEnv(env: Env, githubEnv: Env = {}): Env {
  return { ...withoutSecrets(env, ["GH_TOKEN", "GITHUB_TOKEN"]), ...githubEnv };
}

/** A copy of `env` without the withheld variables. */
export function withoutSecrets(env: Env, keep: readonly string[] = []): Env {
  const withheld = new Set(withheldNames(env, keep));
  return Object.fromEntries(Object.entries(env).filter(([name]) => !withheld.has(name)));
}
