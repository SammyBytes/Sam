# GitHub App identity for Sam

By default, anything Sam pushes or opens uses whatever account is logged into
`gh` or configured in `git`. That makes automated commits look like they came
from a person. A GitHub App gives Sam its own identity instead:

```text
sam[bot] <363373233+sam[bot]@users.noreply.github.com>
```

Commits are authored as `sam[bot]` and pull requests show `sam[bot]` as the
author. The number before the login is the **bot user id**, not the App ID; Sam
looks it up from `GET /users/<slug>[bot]`. The app never stores a long-lived
token: Sam signs a short JWT with the app private key and exchanges it for a
one-hour installation token at run time.

## 1. Create the app

You can automate steps 1–3 with the manifest flow:

```bash
bun run create:github-app --repo SammyBytes/Sam --write-env
```

It opens GitHub in your browser, creates the app with the permissions below,
writes the private key to `~/.config/sam/sam-app.pem`, records the environment
in `~/.config/sam/github-app.env`, appends any missing keys to `./.env` with
`--write-env`, and then opens the installation page. Use `--no-open` to print
URLs instead, `--org <login>` to create the app under an organization, and
`--help` for the rest.

The manual steps are below if you prefer to register the app by hand.

GitHub → **Settings → Developer settings → GitHub Apps → New GitHub App**.

- **Name**: `Sam`
- **Homepage URL**: `https://github.com/SammyBytes/Sam`
- **Webhook**: uncheck *Active*. Sam does not receive events.
- **Where can this app be installed?**: *Only on this account*.
- **Repository permissions**:
  - Contents: **Read and write** (push branches)
  - Pull requests: **Read and write** (open PRs)
  - Issues: **Read** (reserved for planned issue reads; the current runtime
    does not call the issues API)
  - Metadata: **Read** (automatic)
- Leave the rest at *No access*.

Create the app, then note the **App ID** on the app settings page.

## 2. Generate a private key

On the app page → **Private keys → Generate a private key**. GitHub downloads a
`.pem` file once. Store it outside the repository:

```bash
mkdir -p ~/.config/sam
mv ~/Downloads/sam.*.private-key.pem ~/.config/sam/sam-app.pem
chmod 600 ~/.config/sam/sam-app.pem
```

## 3. Install the app

App page → **Install App** → `SammyBytes` → **Only select repositories** →
`Sam`. After installing, the URL contains the installation id:

```text
https://github.com/settings/installations/12345678
```

You can also skip this: Sam discovers the installation from the repository when
`SAM_GITHUB_APP_INSTALLATION_ID` is not set.

## 4. Configure the environment

Add to `.env` (gitignored) or export in your shell:

```bash
SAM_GITHUB_APP_ID=123456
SAM_GITHUB_APP_PRIVATE_KEY_FILE=/home/sammy/.config/sam/sam-app.pem
SAM_GITHUB_APP_INSTALLATION_ID=12345678
```

| Variable | Required | Meaning |
|---|---|---|
| `SAM_GITHUB_APP_ID` | yes | App ID from the app settings page |
| `SAM_GITHUB_APP_PRIVATE_KEY_FILE` | one of | Path to the `.pem` |
| `SAM_GITHUB_APP_PRIVATE_KEY` | one of | PEM inline; `\n` is expanded |
| `SAM_GITHUB_APP_INSTALLATION_ID` | no | Discovered from the repo if omitted |
| `SAM_GITHUB_APP_REPOSITORY` | no | `owner/repo`; otherwise read from `origin` |

The app slug is read from `GET /app` on every run, so renaming the app changes
the bot login (`<slug>[bot]`) without touching the environment. Do not pin the
slug: a stale value resolves to a bot user that no longer exists.

If none of the `SAM_GITHUB_APP_*` variables are set, `auth: auto` uses
`GH_TOKEN`/`GITHUB_TOKEN` when either is set; with no token it fails at the
pull-request stage with `PUBLISH_FAILED`. `auth: token` has the same token
requirement. Local-only runs and `publish: commit | push` can still rely on
whatever `gh` and `git` already use. `auth: app` requires app credentials:
with no `SAM_GITHUB_APP_*` variables configured the run fails before the agent
starts with `CAPABILITY_ERROR`. A partially configured or invalid app fails
with `GITHUB_APP_AUTH_FAILED`; it does not fall back to a personal token.

## 5. What Sam injects

When a run publishes a pull request through a `forge` with `auth` unset,
`auth: app`, or `auth: auto` while `SAM_GITHUB_APP_*` is configured,
`resolveGithubAppEnv` mints a token and adds it to the agent child environment
and the publish path. Local-only runs, runs without `publish: pr`, and forges
using `auth: token` or `auth: none` never read `SAM_GITHUB_APP_*`.

The installation token is cached in memory, keyed by app id, installation id
and repository. A cached token is reused until it is within five minutes of
expiry, so multiple agents in one process do not mint a token per call. Nothing
is written to disk. These GitHub requests send
`X-GitHub-Api-Version: 2026-03-10`.

The child environment receives:

```text
GH_TOKEN                        installation token (used by gh and gh's git helper)
GIT_AUTHOR_NAME                 sam[bot]
GIT_AUTHOR_EMAIL                <bot-user-id>+sam[bot]@users.noreply.github.com
GIT_COMMITTER_NAME              sam[bot]
GIT_COMMITTER_EMAIL             <bot-user-id>+sam[bot]@users.noreply.github.com
GIT_CONFIG_COUNT                one extra entry
GIT_CONFIG_KEY_n                http.https://github.com/.extraheader
GIT_CONFIG_VALUE_n              AUTHORIZATION: basic <base64 x-access-token:token>
```

The numeric prefix is the bot user's id (`GET /users/<slug>[bot]`), **not** the
App ID. Using the App ID pushes successfully but leaves the commit unattributed:
GitHub shows a gray avatar and `author.login` is `null`.

The `extraheader` entry lets plain `git push` authenticate without writing a
credential helper and without putting the token in a remote URL. Everything is
scoped to the child process; nothing is written to disk.

If the app is configured but authentication fails, the run fails with
`GITHUB_APP_AUTH_FAILED` instead of silently falling back to your account.

## 6. Verify

```bash
# Mint a token and check the identity without printing the secret.
bun -e '
  const { resolveGithubAppEnv } = await import("./packages/runtime/src/engine/github/githubAppAuth.ts");
  const r = await resolveGithubAppEnv(process.env, { cwd: process.cwd() });
  if (!r.ok) { console.error(r.error.message); process.exit(1); }
  console.log(r.value ? Object.keys(r.value).sort().join("\n") : "no app configured");
'
```

Then run a flow and check the result:

```bash
gh pr view <number> --json author --jq .author.login   # sam[bot]
git log -1 --format='%an <%ae>'                        # sam[bot] <...>
```

## 7. CI

GitHub Actions already authenticates as `github-actions[bot]` with the workflow
`GITHUB_TOKEN`, so the app is mainly for local runs. If a workflow needs Sam's
identity specifically, mint the token with
[`actions/create-github-app-token`](https://github.com/actions/create-github-app-token)
and export it as `GH_TOKEN`.

## 8. Security notes

- The installation token expires after one hour, is cached in memory for the
  life of the process, and is scoped to the app's permissions and installed
  repositories.
- The child process can read the token from its environment. Treat any agent
  you run as able to use the app's permissions while the run is active.
- Keep the private key out of the repository and out of CI logs.
- Revoke the key or uninstall the app if a run is compromised.
- The app cannot bypass branch protection: protected branches still reject
  pushes based on the rules configured on the repository.
