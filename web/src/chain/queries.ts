// qeval expression templates. File-scope imports (strconv, ufmt, runtime)
// are NOT available inside qeval, so these hand-roll `itoa` and a JSON
// escaper inline in package scope. Each returns ONE JSON string.

// Shared preamble: itoa + jesc, injected into every func literal.
const PREAMBLE = `
itoa := func(v int64) string {
  if v == 0 { return "0" }
  neg := v < 0
  if neg { v = -v }
  s := ""
  for v > 0 { s = string(rune(48+v%10)) + s; v /= 10 }
  if neg { s = "-" + s }
  return s
}
jesc := func(s string) string {
  o := ""
  for i := 0; i < len(s); i++ {
    c := s[i]
    if c == 34 || c == 92 {
      o += "\\\\" + string(c)
    } else if c < 32 {
      o += "\\\\u00" + string("0123456789abcdef"[c>>4]) + string("0123456789abcdef"[c&15])
    } else {
      // raw byte, including UTF-8 continuation bytes >= 0x80: string(c)
      // would convert the byte to rune U+00XX and mangle multibyte chars.
      o += s[i:i+1]
    }
  }
  return o
}
bstr := func(v bool) string {
  if v { return "true" }
  return "false"
}
questJSON := func(id uint64) string {
  q := mustQuest(id)
  s := "{\\"id\\":" + itoa(int64(q.ID)) +
    ",\\"title\\":\\"" + jesc(q.Title) + "\\"" +
    ",\\"spec\\":\\"" + jesc(q.Spec) + "\\"" +
    ",\\"poster\\":\\"" + q.Poster.String() + "\\"" +
    ",\\"worker\\":\\"" + q.Worker.String() + "\\"" +
    ",\\"reward\\":" + itoa(q.Reward) +
    ",\\"leaseBlocks\\":" + itoa(q.LeaseBlocks) +
    ",\\"reviewBlocks\\":" + itoa(q.ReviewBlocks) +
    ",\\"deadline\\":" + itoa(q.Deadline) +
    ",\\"leaseEnd\\":" + itoa(q.LeaseEnd) +
    ",\\"status\\":" + itoa(int64(q.Status)) +
    ",\\"autoPaid\\":" + bstr(q.AutoPaid) +
    ",\\"proofURL\\":\\"" + jesc(q.ProofURL) + "\\"" +
    ",\\"note\\":\\"" + jesc(q.Note) + "\\"" +
    ",\\"submittedAt\\":" + itoa(q.SubmittedAt) +
    ",\\"history\\":["
  for i, e := range q.History {
    if i > 0 { s += "," }
    s += "{\\"height\\":" + itoa(e.Height) +
      ",\\"actor\\":\\"" + e.Actor.String() + "\\"" +
      ",\\"action\\":\\"" + jesc(e.Action) + "\\"" +
      ",\\"detail\\":\\"" + jesc(e.Detail) + "\\"}"
  }
  return s + "]}"
}
`;

// Totals + size for the board header / landing evidence.
export const TOTALS_EXPR = `func() string {
${PREAMBLE}
return "{\\"size\\":" + itoa(int64(quests.Size())) +
  ",\\"escrow\\":" + itoa(escrowTotal) +
  ",\\"paid\\":" + itoa(paidTotal) + "}"
}()`;

// A page of quests by id range [from, to] inclusive.
export function questsRangeExpr(from: number, to: number): string {
  const lo = safeUint(from, "range start");
  const hi = safeUint(to, "range end");
  if (hi < lo) throw new Error("range end before start");
  return `func() string {
${PREAMBLE}
s := "["
for id := int64(${lo}); id <= int64(${hi}); id++ {
  if id > int64(${lo}) { s += "," }
  s += questJSON(uint64(id))
}
return s + "]"
}()`;
}

// ── Input validation ────────────────────────────────────────────────────────
// Every value interpolated into qeval code MUST pass these first — the
// expression is evaluated as Gno code, so an unchecked string is injection.

/** bech32 address: "g1" + 38 chars from the bech32 data charset. */
export function isGnoAddress(addr: string): boolean {
  return /^g1[02-9ac-hj-np-z]{38}$/.test(addr);
}

/** Route id like "3": 1-19 digits, no leading zero, fits int64. */
export function isQuestIdParam(raw: string): boolean {
  return /^[1-9][0-9]{0,18}$/.test(raw);
}

function safeUint(v: number, what: string): number {
  if (!Number.isInteger(v) || v < 1 || v > Number.MAX_SAFE_INTEGER) {
    throw new Error(`${what} must be a positive integer`);
  }
  return v;
}

// One quest by id.
export function questExpr(id: number): string {
  const n = safeUint(id, "quest id");
  return `func() string {
${PREAMBLE}
return questJSON(uint64(${n}))
}()`;
}

// Profile for an address: existence flag + counters + id lists.
// profiles tree key is addr.String(); missing => exists:false, zeros.
export function profileExpr(addr: string): string {
  if (!isGnoAddress(addr)) throw new Error("invalid gno address");
  return `func() string {
${PREAMBLE}
s := "{\\"exists\\":"
p := findProfile(address("${addr}"))
if p == nil {
  s += "false,\\"posted\\":0,\\"paid\\":0,\\"accepted\\":0,\\"auto\\":0,\\"earned\\":0,\\"spent\\":0,\\"postedIDs\\":[],\\"paidIDs\\":[]"
} else {
  s += "true,\\"posted\\":" + itoa(int64(p.Posted)) +
    ",\\"paid\\":" + itoa(int64(p.Paid)) +
    ",\\"accepted\\":" + itoa(int64(p.Accepted)) +
    ",\\"auto\\":" + itoa(int64(p.AutoAccepted)) +
    ",\\"earned\\":" + itoa(p.Earned) +
    ",\\"spent\\":" + itoa(p.Spent) +
    ",\\"postedIDs\\":["
  for i, id := range p.PostedIDs {
    if i > 0 { s += "," }
    s += itoa(int64(id))
  }
  s += "],\\"paidIDs\\":["
  for i, id := range p.PaidIDs {
    if i > 0 { s += "," }
    s += itoa(int64(id))
  }
  s += "]"
}
return s + "}"
}()`;
}

// ── v2 realm JSON read API (r/guildhallv2/json.gno) ────────────────────
// Each expr is a plain realm function call evaluated in the realm's scope —
// no PREAMBLE plumbing needed. ids go through safeUint, addresses through
// isGnoAddress before interpolation.
export const TOTALS_V2_EXPR = "TotalsJSON()";
export const ACTIVE_V2_EXPR = "ActiveJSON()";

export function questExprV2(id: number | bigint): string {
  return `QuestJSON(${safeUint(Number(id), "quest id")})`;
}

export function questsRangeExprV2(from: number, to: number): string {
  return `QuestsJSON(${safeUint(from, "range start")},${safeUint(to, "range end")})`;
}

export function profileExprV2(address: string): string {
  if (!isGnoAddress(address)) throw new Error(`not a gno address: ${address}`);
  return `ProfileJSON("${address}")`;
}
