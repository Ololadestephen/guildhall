#!/usr/bin/env bash
# Seed three demo quests on a Guildhall deployment (local gnodev by default,
# Onyx via env overrides). On Onyx run it interactively — gnokey prompts for
# the key passphrase per tx; only the throwaway localposter key gets its
# passphrase piped.
set -euo pipefail

KEY="${KEY:-localposter}"
REMOTE="${REMOTE:-http://127.0.0.1:26657}"
CHAINID="${CHAINID:-dev}"
PKGPATH="${PKGPATH:-gno.land/r/nym-ololade001/guildhall/v1}"
# Only the throwaway local key lives in a separate gnokey home.
if [ "$KEY" = "localposter" ]; then GNOHOME="${GNOHOME:-/tmp/guildhall-gnohome}"; fi
HOMEFLAG=""
if [ -n "${GNOHOME:-}" ]; then HOMEFLAG="-home $GNOHOME"; fi
GAS_WANTED="${GAS_WANTED:-50000000}"
GAS_FEE="${GAS_FEE:-1000000ugnot}"
DEADLINE_BLOCKS="${DEADLINE_BLOCKS:-20000}"

GAS="-gas-fee $GAS_FEE -gas-wanted $GAS_WANTED"

height="$(curl -sf "$REMOTE/status" | grep -o '"latest_block_height": *"[0-9]*"' | grep -o '[0-9]*' || true)"
[ -n "$height" ] || { echo "demo-seed: cannot read height from $REMOTE/status" >&2; exit 1; }
deadline=$((height + DEADLINE_BLOCKS))
echo "demo-seed: height=$height deadline=$deadline key=$KEY remote=$REMOTE chainid=$CHAINID"

post() { # title spec lease review reward
	if [ "$KEY" = "localposter" ]; then
		printf 'throwaway-local-pass\n' | gnokey maketx call \
			-pkgpath "$PKGPATH" -func Post \
			-args "$1" -args "$2" -args "$3" -args "$4" -args "$deadline" \
			-send "$5" $GAS \
			-chainid "$CHAINID" -remote "$REMOTE" $HOMEFLAG \
			-insecure-password-stdin -broadcast "$KEY"
	else
		gnokey maketx call \
			-pkgpath "$PKGPATH" -func Post \
			-args "$1" -args "$2" -args "$3" -args "$4" -args "$deadline" \
			-send "$5" $GAS \
			-chainid "$CHAINID" -remote "$REMOTE" $HOMEFLAG \
			-broadcast "$KEY"
	fi
}

# Q1 — the agent demo quest. Proof is a public gist URL (needs no package approval).
post "Slugify package in Gno" \
	"Write a Gno function \`Slugify(title string) string\`: lowercase output, ASCII letters and digits only, single hyphens between words, no leading or trailing hyphens. Include a slugify_test.gno covering at least 5 cases and \`gno test\` must pass. Publish both files as a public GitHub gist (not secret) and submit the gist URL as proof." \
	600 1200 5000000ugnot

# Q2 — writing task.
post "Write a Guildhall FAQ entry" \
	"Write a 100-200 word FAQ answer to: \"What happens if the poster never reviews my work?\" It must accurately describe this realm's rules (review window, silence = acceptance, auto-payout via ClaimPayout). Publish it at a public URL and submit that URL as proof." \
	600 1200 2000000ugnot

# Q3 — review-window demo: minimum review period so auto-payout is visible quickly.
post "Review-window demo" \
	"Submit any public URL. This quest exists to demonstrate the auto-payout after the review window closes." \
	600 100 1000000ugnot

echo "demo-seed: posted 3 quests (ids 1-3)"
