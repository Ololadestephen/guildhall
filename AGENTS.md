# AGENTS.md: Guildhall

Gno realm + package for the gno.land Gnome Tavern hackathon. Target: Onyx testnet (onyx-1).

- .gno is not Go: no goroutines, channels, os, net. Imports are gno.land/{p,r}/... or stdlib only.
- Build tools from the gno repo's chain/onyx tag (or the current Onyx version in UPGRADES.md), never master.
- Before writing realm code read, in the gno repo: docs/resources/gno-interrealm.md, effective-gno.md,
  gno-security-guide.md, gno-ai-contract-review.md. Also load gnomcp's `gno` skill.
- Crossing functions are `func X(cur realm, ...)`. Caller = cur.Previous().Address().
  Payments in: cur.Previous().IsUserCall() + unsafe.OriginSend(), always together.
  Payments out: banker.NewBanker(banker.BankerTypeRealmSend, cur) made inside the call, never stored.
  Update state before sending coins. Read balances with GetCoin, not GetCoins.
- Render input is untrusted: sanitize with gno.land/p/nt/markdown/sanitize/v0.
- `gno fmt` and `gno test ./...` must pass before any commit that touches .gno.
- Deployed paths are permanent: bump /vN for breaking changes; never change the final demo path after M5.
- After addpkg, wait for gpao to enable the package (https://gpas.latest.testnets.gno.land) before calling it.
- Name: "Guildhall". Never prefix the name with "Gno" or use official gno.land branding.
- Commit always: after every working change (a passing test, a new function, a doc section), make a small
  conventional commit (feat:, fix:, test:, docs:, chore:). Do NOT push or change repo visibility until the owner explicitly says so. Don't batch a day's work into one commit,
  and don't add an AI co-author line.
- Never commit notes or private files. Your scratch notes go in notes/ (gitignored). Before every commit, stage
  files by path (no `git add -A` or `git add .`) and check `git diff --cached --name-only`: nothing from notes/,
  private/, .env*, keys, mnemonics, .desloppify*/ or scorecard.png. If one slips in, remove it with
  `git rm --cached` before pushing.
- desloppify: run scripts/desloppify.sh at the end of every milestone and work `desloppify next` until the strict
  score reaches at least 85 (the tool's default target). Fix findings in the .gno files, never in the mirror.
  go vet / golangci-lint findings caused by Gno-only syntax get wontfix with that reason.
- Do not merge or force-push to main during judging (Dec 18–21).
- Hosting: Vercel project `guildhall` is connected to GitHub with Root Directory `web/`. Every push to main
  deploys production (https://guildhall-beryl.vercel.app), so push only when the web build is green.
