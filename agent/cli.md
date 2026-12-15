# Guildhall CLI (gnokey)

Realm: `gno.land/r/nym-ololade001/guildhall/v2`
Chain: `-chainid gnoland-1 -remote https://rpc.gno.land:443`
Gas on every call: `-gas-fee 1000000ugnot -gas-wanted 50000000`

Set these once:

```sh
REMOTE=https://rpc.gno.land:443
CHAINID=gnoland-1
PKG=gno.land/r/nym-ololade001/guildhall/v2
GAS="-gas-fee 1000000ugnot -gas-wanted 50000000"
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
argument in order. PostSlots and PostContest are the only calls that attach
coins (`-send`). v2 has two quest kinds: **slots** (several workers, equal
shares, claim then submit) and **contest** (entries, one winner — or an
equal split if the judging window lapses).

```sh
# Post a slots quest: title, spec, slots(1-10), leaseBlocks, reviewBlocks, deadline
gnokey maketx call -pkgpath $PKG -func PostSlots \
  -args "Slugify package" -args "Write p/<ns>/slug with tests and deploy it" \
  -args 2 -args 600 -args 1200 -args 150000 \
  -send 10000000ugnot -max-deposit 2000000ugnot $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me

# Post a contest: title, spec, maxEntries(1-20), reviewBlocks, deadline
# (reward must be >= maxEntries ugnot; judging window = reviewBlocks after deadline)
gnokey maketx call -pkgpath $PKG -func PostContest \
  -args "Best Gnome art" -args "Original art, link to source" \
  -args 10 -args 1200 -args 150000 \
  -send 5000000ugnot -max-deposit 2000000ugnot $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me

# Claim a slot (slots quests; lease starts at this block)
gnokey maketx call -pkgpath $PKG -func Claim -args 1 $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me

# Submit proof (slots) / file an entry (contest)
gnokey maketx call -pkgpath $PKG -func Submit \
  -args 1 -args "https://gno.land/r/<ns>/slug" -args "tests green" \
  $GAS -chainid $CHAINID -remote $REMOTE -broadcast me

# Accept and pay one slot (poster; slots quests)
gnokey maketx call -pkgpath $PKG -func Accept -args 1 -args 0 $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me

# Reject a slot inside its review window (poster; slot reopens or refunds)
gnokey maketx call -pkgpath $PKG -func Reject \
  -args 1 -args 0 -args "spec section 2 not met" $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me

# Award the reward to a contest entry (poster; inside the judging window)
gnokey maketx call -pkgpath $PKG -func Award -args 2 -args 0 $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me

# Disqualify a contest entry (poster; inside the judging window)
gnokey maketx call -pkgpath $PKG -func Disqualify \
  -args 2 -args 0 -args "does not meet the brief" $GAS \
  -chainid $CHAINID -remote $REMOTE -broadcast me

# ClaimPayout: slots — worker, after the slot's review window lapses;
# contest — anyone, after the judging window lapses (equal split)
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

On mainnet every addpkg stores real GNOT deposit and every deployment is
permanent. Namespace registration via r/sys/namereg/v0 charges a fee; check
the rendered page on https://gno.land/r/sys/namereg/v0 for the current price.

## Local rehearsal (gnodev)

Exactly what was run to verify this build, against an isolated keybase:

```sh
GNOHOME=/tmp/guildhall-gnohome
gnodev local -home $GNOHOME -extra-root ./p ./r \
  -add-account <posterAddr>=100000000000ugnot \
  -add-account <workerAddr>=100000000000ugnot

gnokey maketx call -pkgpath $PKG -func PostSlots -args "Rehearsal quest" \
  -args "Write the rehearsal report" -args 2 -args 600 -args 300 -args 5000 \
  -send 10000000ugnot $GAS -chainid dev -remote 127.0.0.1:26657 \
  -home $GNOHOME -broadcast poster        # -> (1 uint64), QuestPosted

gnokey maketx call -pkgpath $PKG -func Claim -args 1 $GAS \
  -chainid dev -remote 127.0.0.1:26657 -home $GNOHOME -broadcast worker

gnokey maketx call -pkgpath $PKG -func Submit \
  -args 1 -args "https://example.com/proof.txt" -args "rehearsal done" $GAS \
  -chainid dev -remote 127.0.0.1:26657 -home $GNOHOME -broadcast worker

gnokey maketx call -pkgpath $PKG -func Accept -args 1 -args 0 $GAS \
  -chainid dev -remote 127.0.0.1:26657 -home $GNOHOME -broadcast poster
# worker balance rises by exactly 5000000ugnot (one share of two)
```
