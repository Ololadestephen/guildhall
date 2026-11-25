// Faithful TypeScript port of the contract rules in
// p/guild/guild.gno and r/guildhall/guildhall.gno.
// Every comment cites the source line it mirrors. The UI derives eligibility
// from these + the current block height — never device time.

// ── Limits (p/guild/guild.gno:14-20) ─────────────────────────────────────────
export const MaxTitle = 80;      // bytes, title trimmed non-empty ≤ MaxTitle
export const MaxSpec = 2000;     // bytes
export const MaxURL = 300;       // bytes, proofURL non-empty ≤ MaxURL
export const MaxNote = 500;      // bytes
export const MinBlocks = 100;    // lease & review minimum
export const MaxBlocks = 500000; // lease & review maximum

// ── Status enum (p/guild/guild.gno:50-60, iota order) ────────────────────────
export const enum ContractStatus {
  Open = 0,
  Claimed = 1,
  Submitted = 2,
  Paid = 3,
  Refunded = 4,
  Cancelled = 5,
}

// ── Quest shape mirrored from p/guild/guild.gno:90-110 ───────────────────────
export interface Quest {
  id: bigint;
  poster: string;
  title: string;
  spec: string;
  reward: bigint;        // ugnot
  leaseBlocks: bigint;
  reviewBlocks: bigint;
  deadline: bigint;      // block height
  status: ContractStatus;
  worker: string;
  leaseEnd: bigint;
  proofURL: string;
  note: string;
  submittedAt: bigint;
  autoPaid: boolean;
  history: QuestEvent[];
}

export interface QuestEvent {
  height: bigint;
  actor: string;
  action: string;
  detail: string;
}

// StatusAt (p/guild/guild.gno:155-160): a Claimed quest whose lease ran out
// reads as Open again — uses `h > leaseEnd`, so AT leaseEnd it is still Claimed.
export function statusAt(q: Quest, h: bigint): ContractStatus {
  if (q.status === ContractStatus.Claimed && h > q.leaseEnd) {
    return ContractStatus.Open;
  }
  return q.status;
}

// ReviewEnd (p/guild/guild.gno:163-165): last height the poster may reject.
export function reviewEnd(q: Quest): bigint {
  return q.submittedAt + q.reviewBlocks;
}

export const isTerminal = (s: ContractStatus): boolean =>
  s === ContractStatus.Paid ||
  s === ContractStatus.Refunded ||
  s === ContractStatus.Cancelled;

// ── Transition eligibility ──────────────────────────────────────────────────
// Each mirrors the guard clauses of the named method. All heights are
// block heights (int64) — bigint here.

// Claim (guild.gno:169-187): effective status must be Open (covers stale
// claims), claimant != poster, and h < deadline (strict: h >= deadline fails).
export function canClaim(q: Quest, h: bigint, who: string): boolean {
  return statusAt(q, h) === ContractStatus.Open && who !== q.poster && h < q.deadline;
}
export function claimBlockReason(q: Quest, h: bigint, who: string): string | null {
  if (statusAt(q, h) !== ContractStatus.Open) return "quest is not open";
  if (who === q.poster) return "the poster cannot claim their own quest";
  if (h >= q.deadline) return "past the deadline";
  return null;
}

// Submit (guild.gno:190-215): stored status must be Claimed (a stale claim
// reads Open and cannot submit), caller == worker, h <= leaseEnd (inclusive).
export function canSubmit(q: Quest, h: bigint, who: string): boolean {
  return q.status === ContractStatus.Claimed && who === q.worker && h <= q.leaseEnd;
}
export function submitBlockReason(q: Quest, h: bigint, who: string): string | null {
  if (q.status !== ContractStatus.Claimed) return "quest is not claimed";
  if (who !== q.worker) return "only the claiming worker can submit";
  if (h > q.leaseEnd) return "the claim lease has expired";
  return null;
}

// Accept (guild.gno:219-228): stored Submitted, caller == poster, NO time limit.
export function canAccept(q: Quest, who: string): boolean {
  return q.status === ContractStatus.Submitted && who === q.poster;
}

// Reject (guild.gno:233-260): stored Submitted, caller == poster,
// h <= ReviewEnd() (inclusive — AT reviewEnd the poster can still reject).
export function canReject(q: Quest, h: bigint, who: string): boolean {
  return q.status === ContractStatus.Submitted && who === q.poster && h <= reviewEnd(q);
}

// AutoAccept via ClaimPayout (guild.gno:268-278): stored Submitted,
// caller == worker, h > ReviewEnd() (strict — AT reviewEnd it fails).
export function canClaimPayout(q: Quest, h: bigint, who: string): boolean {
  return q.status === ContractStatus.Submitted && who === q.worker && h > reviewEnd(q);
}

// Refund (guild.gno:287-302): impossible while Submitted; effective status
// must be Open; caller == poster; h >= deadline (inclusive).
export function canRefund(q: Quest, h: bigint, who: string): boolean {
  if (q.status === ContractStatus.Submitted) return false;
  return statusAt(q, h) === ContractStatus.Open && who === q.poster && h >= q.deadline;
}

// Cancel (guild.gno:307-315): effective status Open (incl. stale claim),
// caller == poster. No time condition.
export function canCancel(q: Quest, h: bigint, who: string): boolean {
  return statusAt(q, h) === ContractStatus.Open && who === q.poster;
}

// ── New-quest validation (guild.gno:112-137) ────────────────────────────────
// Title/spec limits are BYTE lengths — validate on UTF-8 bytes, not chars.
export function byteLen(s: string): number {
  return new TextEncoder().encode(s).length;
}

export function validatePost(input: {
  title: string;
  spec: string;
  rewardUgnot: bigint;
  leaseBlocks: bigint;
  reviewBlocks: bigint;
  deadline: bigint;
  height: bigint;
}): string | null {
  const title = input.title.trim(); // strings.TrimSpace (guild.gno:116)
  if (title === "") return "a title is required"; // ErrEmptyTitle
  if (byteLen(title) > MaxTitle) return `title is over ${MaxTitle} bytes`; // ErrTitleTooLong
  if (byteLen(input.spec) > MaxSpec) return `brief is over ${MaxSpec} bytes`; // ErrSpecTooLong
  if (input.rewardUgnot <= 0n) return "reward must be positive"; // ErrInvalidReward
  if (input.leaseBlocks < BigInt(MinBlocks) || input.leaseBlocks > BigInt(MaxBlocks))
    return `lease must be ${MinBlocks}–${MaxBlocks} blocks`; // ErrInvalidLease
  if (input.reviewBlocks < BigInt(MinBlocks) || input.reviewBlocks > BigInt(MaxBlocks))
    return `review window must be ${MinBlocks}–${MaxBlocks} blocks`; // ErrInvalidReview
  if (input.deadline <= input.height + input.leaseBlocks)
    return "deadline must be after the current height plus the lease"; // ErrInvalidDeadline
  return null;
}
