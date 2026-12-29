# Sam Studio updates

When it opens, the app asks `https://sammybytes.github.io/Sam/studio/latest.json` for a newer version. It installs
one only if its signature matches the public key in `apps/studio/src-tauri/tauri.conf.json` and was made for the
version announced (`requireSignedVersion`), so an old installer cannot be passed off as a new one. The app sends nothing
about the person or their projects, but the website's host sees the request, as with any download.

Settings has a switch to stop it looking.

## Who updates itself

The AppImage, the `.deb` and `.rpm` (they ask for the administrator password) and the Windows installer. A copy a package manager
installed does not: the AUR, a repository or a store updates it. Development builds never do.

The update is downloaded first and installed afterwards, so a flow started during the download is not cut off.

## The signing key

| | Where | Secret |
| --- | --- | --- |
| Public key | `tauri.conf.json`, `plugins.updater.pubkey` | no |
| Private key, used to sign | secret `TAURI_SIGNING_PRIVATE_KEY` of the `studio-signing` environment | yes |
| Private key, backup | the maintainer's password manager, as a secure note | yes |

The private key has no password, so whoever reads it can sign an update that every installed app accepts. Keep it in
those two places only, and delete the file it was generated into once the backup is checked. Never commit it, paste
it in an issue or a chat, or leave it where agents run.

Protections:

- The key reaches only the `sign` job of `studio-installers.yml`, which checks out nothing and builds nothing.
- The `studio-signing` environment admits only `main` and `studio-v*` tags, so a workflow on another branch cannot
  read it.
- GitHub does not give secrets to pull requests from forks.

### Setting up the environment

```sh
repo=SammyBytes/Sam
gh api -X PUT repos/$repo/environments/studio-signing \
  -F 'deployment_branch_policy[protected_branches]=false' -F 'deployment_branch_policy[custom_branch_policies]=true'
gh api -X POST repos/$repo/environments/studio-signing/deployment-branch-policies -f name=main -f type=branch
gh api -X POST repos/$repo/environments/studio-signing/deployment-branch-policies -f name='studio-v*' -f type=tag
gh secret set TAURI_SIGNING_PRIVATE_KEY --env studio-signing -R $repo < path/to/sam-studio-update.key
```

### If the key is lost

Installed apps cannot be updated any more. Generate a new key (`bunx tauri signer generate -w <file>`), put the new
public key in `tauri.conf.json`, and ask people to install the next version by hand.

### If the key leaks

1. Remove `latest.json` from the website, so nothing is offered.
2. Generate a new key, and publish one version that carries the new public key but is signed with the old one, so
   installed apps take it.
3. Replace the secret and the backup with the new key.

Whoever has the old key can only reach an app that has not updated yet, and only by also controlling what
`latest.json` or its download serves. Say so in the release notes.

## Publishing a version

1. Raise `version` in `tauri.conf.json`, say what it brings in `apps/studio/src/menu/news.ts` (a change with a `try`
   is what the dialog after updating shows), merge, and push the tag `studio-v<version>`.
2. Download what the "Studio installers" run kept, signatures included: `gh run download <run-id> -D artifacts`.
3. From `apps/studio`: `bun scripts/release-files.ts <version> artifacts`.
4. `gh release create studio-v<version> --prerelease dist-release/*`.
5. Commit `apps/website/updates/latest.json` (the build serves it at `/studio/latest.json`) and `install.sh` (step 3 writes both) with the new version in `apps/website/src/data/releases.ts`.
   Merging it is what offers the update, so do it after the release is public.
