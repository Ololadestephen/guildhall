#!/usr/bin/env bash
# Mirror the Gno sources as .go so desloppify's Go plugin can scan them.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
mirror="$root/.desloppify-mirror"
rm -rf "$mirror" && mkdir -p "$mirror"
(cd "$root" && find . -path ./.desloppify-mirror -prune -o -name '*.gno' -print | while read -r f; do
  mkdir -p "$mirror/$(dirname "$f")"
  cp "$f" "$mirror/${f%.gno}.go"
done)
printf 'module guildhall\n\ngo 1.22\n' > "$mirror/go.mod"
cd "$mirror" && desloppify --lang go scan --path . "$@"
