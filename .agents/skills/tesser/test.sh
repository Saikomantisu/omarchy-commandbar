#!/usr/bin/env bash
# Runs the tests on a tesser box or in CI, which lack Omarchy's emoji list and fd.
set -euo pipefail
cd "$(dirname "$0")/../../.."

sha=ed3320cb8dc537242e3b4b4ee734466d7eeb64d1
export OMARCHY_EMOJIS="$HOME/.cache/omarchy-emojis-$sha.json"
if [ ! -s "$OMARCHY_EMOJIS" ]; then
  mkdir -p "$HOME/.cache"
  curl -fsSL --retry 3 -o "$OMARCHY_EMOJIS.part" "https://raw.githubusercontent.com/basecamp/omarchy/$sha/shell/plugins/emojis/emojis.json"
  mv "$OMARCHY_EMOJIS.part" "$OMARCHY_EMOJIS"
fi

# Unpacked in the home folder, so it needs no administrator rights.
if ! command -v fd >/dev/null; then
  fd="$HOME/.cache/fd-find"
  if [ ! -x "$fd/usr/lib/cargo/bin/fd" ]; then
    tmp=$(mktemp -d)
    (cd "$tmp" && apt-get download fd-find && dpkg -x fd-find_*.deb "$fd")
    rm -rf "$tmp"
  fi
  export PATH="$fd/usr/lib/cargo/bin:$PATH"
fi

node tests/run.js
