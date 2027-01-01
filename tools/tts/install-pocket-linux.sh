#!/usr/bin/env bash
set -euo pipefail
# User-run, user-local install of official CPU-only standalone Linux package.
dir="$HOME/.local/opt/mikan-pocket-tts-4.0.1"
archive="pocket-tts-4.0.1-x86_64-unknown-linux-gnu.tar.gz"
[[ "$(uname -m)" == x86_64 ]] || { echo "This installer targets x86_64 Linux."; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf -- "$tmp"' EXIT
curl -fL --retry 2 "https://github.com/kyutai-labs/pocket-tts/releases/download/v4.0.2/$archive" -o "$tmp/$archive"
echo "f89e1d3c85d5290796eb732407f3ef563243504f01473caf2c8640e5402ba79f  $tmp/$archive" | sha256sum -c -
mkdir -p "$tmp/unpack"
tar -xzf "$tmp/$archive" -C "$tmp/unpack"
bin=$(find "$tmp/unpack" -type f -name pocket-tts -print -quit)
[[ -n "$bin" ]] || { echo "Pocket executable missing."; exit 1; }
mkdir -p "$dir"
install -m 0755 "$bin" "$dir/pocket-tts"
"$dir/pocket-tts" --help
echo "Installed $dir/pocket-tts. No models downloaded and no service started."
