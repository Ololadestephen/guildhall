#!/usr/bin/env bash
# Mirror the Gno sources as .go so desloppify's Go plugin can scan them.
# The .desloppify state dir lives inside the mirror; preserve it across
# rebuilds or scores, skips and review history reset on every run.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
mirror="$root/.desloppify-mirror"
state="$(mktemp -d)/saved-state"
[ -d "$mirror/.desloppify" ] && cp -R "$mirror/.desloppify" "$state"
rm -rf "$mirror" && mkdir -p "$mirror"
(cd "$root" && find . \( -path ./.desloppify-mirror -o -path ./notes \) -prune -o -name '*.gno' -print | while read -r f; do
  mkdir -p "$mirror/$(dirname "$f")"
  cp "$f" "$mirror/${f%.gno}.go"
done)
[ -d "$state" ] && mv "$state" "$mirror/.desloppify"
printf 'module guildhall\n\ngo 1.22\n' > "$mirror/go.mod"
cd "$mirror" && desloppify --lang go scan --path . "$@"
