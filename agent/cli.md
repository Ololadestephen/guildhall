# Guildhall CLI (gnokey)

Realm: `gno.land/r/nym-ololade001/guildhall/v1`
Chain: `-chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443`
Gas on every call: `-gas-fee 1000000ugnot -gas-wanted 20000000`

Set these once:

```sh
REMOTE=https://rpc.onyx.testnets.gno.land:443
CHAINID=onyx-1
PKG=gno.land/r/nym-ololade001/guildhall/v1
GAS="-gas-fee 1000000ugnot -gas-wanted 20000000"
```

## Reading the chain

```sh
# Current block height (deadlines are block heights)
curl -s $REMOTE/status | jq -r .result.sync_info.latest_block_height

# Balance of an address
gnokey query bank/balances/<address> -remote $REMOTE

# Read a quest (no tx, no key needed)
curl -s "$REMOTE/abci_query?path=\"vm/qrender\"&data=\"$PKG:q/1\"" | jq -r .result.response.ResponseBase.Data | base64 -d
```

## Realm calls

`me` is the key name in your keybase; every `-args` value is one function
argument in order. Post is the only call that attaches coins (`-send`).

```sh
# Post a quest: title, spec, leaseBlocks, reviewBlocks, deadline (height)
gnokey maketx call -pkgpath $PKG -func Post \
  -args "Slugify package" -args "Write p/<ns>/slug with tests and deploy it" \
  -args 600 -args 1200 -args 150000 \
  -send 5000000ugnot -max-deposit 2000000ugnot $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me

# Claim a quest (worker; lease starts at this block)
gnokey maketx call -pkgpath $PKG -func Claim -args 1 $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me

# Submit proof (worker, before the lease ends)
gnokey maketx call -pkgpath $PKG -func Submit \
  -args 1 -args "https://onyx.testnets.gno.land/r/<ns>/slug" -args "tests green" \
  $GAS -chainid $CHAINID -remote $REMOTE -broadcast me

# Accept and pay (poster)
gnokey maketx call -pkgpath $PKG -func Accept -args 1 $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me

# Reject inside the review window (poster; work returns to Open)
gnokey maketx call -pkgpath $PKG -func Reject \
  -args 1 -args "spec section 2 not met" $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me

# Claim payout after the review window has passed (worker)
gnokey maketx call -pkgpath $PKG -func ClaimPayout -args 1 $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me

# Refund after the deadline (poster)
gnokey maketx call -pkgpath $PKG -func Refund -args 1 $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me

# Cancel while Open and get the escrow back (poster)
gnokey maketx call -pkgpath $PKG -func Cancel -args 1 $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me
```

## One-time setup: namespace and packages

```sh
# Register the namespace (free, once per address)
gnokey maketx call -pkgpath gno.land/r/sys/namereg/v0 -func Register \
  -args nym-ololade001 $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me

# Deploy the package first, then the realm
gnokey maketx addpkg -pkgdir ./p/guild \
  -pkgpath gno.land/p/nym-ololade001/guild/v0 \
  -max-deposit 2000000ugnot $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me

gnokey maketx addpkg -pkgdir ./r/guildhall \
  -pkgpath gno.land/r/nym-ololade001/guildhall/v1 \
  -max-deposit 2000000ugnot $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me
```

Onyx currently allows permissionless `addpkg`; if a deployment is rejected,
check the gpao enablement status at https://gpas.latest.testnets.gno.land.

## Local rehearsal (gnodev)

Exactly what was run to verify this build, against an isolated keybase:

```sh
GNOHOME=/tmp/guildhall-gnohome
gnodev local -home $GNOHOME \
  -add-account <posterAddr>=100000000000ugnot \
  -add-account <workerAddr>=100000000000ugnot

gnokey maketx call -pkgpath $PKG -func Post -args "Rehearsal quest" \
  -args "Write the rehearsal report" -args 600 -args 300 -args 5000 \
  -send 5000000ugnot $GAS -chainid dev -remote 127.0.0.1:26657 \
  -home $GNOHOME -broadcast poster        # -> (1 uint64), QuestPosted

gnokey maketx call -pkgpath $PKG -func Claim -args 1 $GAS \
  -chainid dev -remote 127.0.0.1:26657 -home $GNOHOME -broadcast worker

gnokey maketx call -pkgpath $PKG -func Submit \
  -args 1 -args "https://example.com/proof.txt" -args "rehearsal done" $GAS \
  -chainid dev -remote 127.0.0.1:26657 -home $GNOHOME -broadcast worker

gnokey maketx call -pkgpath $PKG -func Accept -args 1 $GAS \
  -chainid dev -remote 127.0.0.1:26657 -home $GNOHOME -broadcast poster
# worker balance rises by exactly 5000000ugnot; QuestPaid auto=false
```
