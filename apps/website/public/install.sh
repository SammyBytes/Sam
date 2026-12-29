#!/bin/sh
# Installs Sam Studio for your user, without root (Linux x86_64):
#   curl -fsSL https://sammybytes.github.io/Sam/install.sh | sh
# To remove it:  curl -fsSL https://sammybytes.github.io/Sam/install.sh | sh -s -- --uninstall
set -eu

# both lines are written by apps/studio/scripts/release-files.ts
VERSION=0.1.0-alpha.6
SHA256=7b635a31ea6c5c586b7e350db0114be7d8483ccf83f04891b92c28ea2bfa3674

# everything runs from here, so a download cut short runs nothing
main() {
  data="${XDG_DATA_HOME:-$HOME/.local/share}"
  app="$data/sam-studio/sam-studio.AppImage"
  icon="$data/sam-studio/icon.png"
  entry="$data/applications/sam-studio.desktop"
  command="$HOME/.local/bin/sam-studio"

  if [ "${1:-}" = "--uninstall" ]; then
    rm -f "$app" "$icon" "$entry" "$command"
    rmdir "$data/sam-studio" 2>/dev/null || true
    echo "Sam Studio is removed. Your projects and saved keys stay."
    return
  fi

  if [ "$(uname -s)" != Linux ] || [ "$(uname -m)" != x86_64 ]; then
    echo "This installs Sam Studio on Linux x86_64 only. See https://sammybytes.github.io/Sam/download/" >&2
    return 1
  fi

  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  name="Sam-Studio_${VERSION}_linux_x86_64.AppImage"
  echo "Downloading Sam Studio $VERSION..."
  curl -fL --proto '=https' --progress-bar -o "$tmp/$name" "https://github.com/SammyBytes/Sam/releases/download/studio-v$VERSION/$name"
  if ! echo "$SHA256  $tmp/$name" | sha256sum -c --status; then
    echo "The download does not match its checksum. Nothing was installed." >&2
    return 1
  fi
  curl -fsSL --proto '=https' -o "$tmp/icon.png" https://sammybytes.github.io/Sam/studio/icon.png || true

  mkdir -p "$data/sam-studio" "$data/applications" "$HOME/.local/bin"
  chmod +x "$tmp/$name"
  mv "$tmp/$name" "$app"
  [ ! -f "$tmp/icon.png" ] || mv "$tmp/icon.png" "$icon"
  ln -sf "$app" "$command"
  cat > "$entry" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Sam Studio
Exec="$app"
Icon=$icon
Categories=Development;
Terminal=false
DESKTOP
  echo "Installed. Open it from your applications menu, or run: $command"
  command -v fusermount >/dev/null 2>&1 || command -v fusermount3 >/dev/null 2>&1 || echo "An AppImage needs FUSE: install the 'fuse2' or 'libfuse2' package if it does not open."
}

main "$@"
