#!/usr/bin/env bash
# Walks the prototype in a headless Chromium: `journeys/run.sh <out-dir>`, with `bun prototype/serve.ts` running.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="${1:?usage: run.sh <out-dir>}"
mkdir -p "$out"
for name in tour keys dnd other move; do
  profile="$(mktemp -d)"
  echo "== $name"
  REDUCED=1 PROFILE_DIR="$profile/p" timeout 250 bun "$here/../critic/drive.ts" "$here/$name.json" "$out/$name" 1280 800 | tail -1
  rm -rf "$profile"* 2>/dev/null || true # Chromium may still be letting go of it
done
