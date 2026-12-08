# Guildhall web

Read/write web app for the Guildhall realm (`gno.land/r/nym-ololade001/guildhall/v1`).
Vite + React + TypeScript. Reads via `vm/qeval`; writes through the injected
Adena API (`window.adena`) behind a narrow `WalletProvider` interface.

## Develop

```sh
npm install
npm run dev        # vite dev server, Onyx env from .env / .env.local
npm run build      # production build into dist/
npm run build:onyx # the Vercel build (Onyx config) into dist-onyx/
npm run preview    # serve dist/ (default port 4173)
```

Chain config is env-driven — see `.env.example`. All writes are signed in the
connected wallet; nothing is broadcast without Adena's approval sheet.

## Test

```sh
npm run typecheck  # app tsconfig + e2e tsconfig
npm test           # vitest unit tests (src/**/__tests__)
npm run test:e2e   # playwright e2e against local gnodev
npm run test:e2e:live  # live Onyx run (see below)
```

### Local e2e (gnodev)

The Playwright suite drives the real UI with an injected `window.adena` that
signs with funded test mnemonics and broadcasts to `http://127.0.0.1:26657`
(chain `dev`). Worker mnemonics are generated once into `../notes/e2e/`
(gitignored) on first use; only addresses are ever printed.

```sh
# 1. print (or generate) the funded e2e account addresses
npm run e2e:keys

# 2. start gnodev from the repo root with the printed worker addresses funded
cd .. && GNOROOT=/Users/apple/Desktop/gno gnodev local \
  -home notes/gnodev-home \
  -add-account <workerA-address>=100000000000ugnot \
  -add-account <workerB-address>=100000000000ugnot

# 3. run the suite (spins up its own vite dev server on :4174)
cd web && npm run test:e2e
```

`test1` (`g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5`, gnodev's built-in funded
deployer) plays the poster; the two generated accounts play workers. Artifacts
(traces, videos, screenshots on failure) land in `../notes/e2e/`.

### Live e2e (Onyx)

`playwright.live.config.ts` runs the same injected-signer flow against the
real Onyx deployment — only with the throwaway keys in `../notes/e2e-live/`.
It broadcasts real Onyx transactions; run it explicitly:

```sh
npm run test:e2e:live
```

## Notices

This app vendors components from React Bits (https://reactbits.dev,
github.com/DavidHDev/react-bits) under the MIT License + Commons Clause —
copyright (c) David Haz. Copied sources live in `src/components/reactbits/`
with attribution headers; `FadeContent` was ported from the GSAP variant to
`motion/react` (the app's single animation library). Commons Clause permits
use inside this application; the components may not be sold as a standalone
product.
