// Client-side mirrors of the p/guildv1 guards (p/guildv1/guild.gno) for the
// v2 realm. Every function is pure — the same checks run before a tx is
// offered and the contract re-checks them on-chain. Line refs follow the
// package guards; when code and doc disagree, code wins.

import { MaxBlocks, MinBlocks, byteLen } from "./rules";
import type { ContestQuestViewV2, QuestViewV2, SlotViewV2, SlotsQuestViewV2 } from "./types";

export const MaxSlots = 10;
export const MaxEntries = 20;

// slot.status is the realm-computed effective status: a stored "claimed"
// past leaseEnd is reported as "free", which is exactly what Claim's free-
// slot scan uses (guild.gno statusAt). Submit still needs stored "claimed"
// plus h<=leaseEnd — equivalent to effective claimed here, since an expired
// lease fails either check.

const live = (s: SlotViewV2) => s.status === "claimed" || s.status === "submitted" || s.status === "paid";

const holderSlot = (q: SlotsQuestViewV2, who: string) =>
  q.slots.find((s) => s.worker === who && s.status !== "free" && s.status !== "refunded");

// ── slots ────────────────────────────────────────────────────────────
// Claim: !closed, who!=poster, h<deadline, no live slot held, a free slot
// exists (guild.gno ClaimSlot 255-280).
export function canClaimSlot(q: SlotsQuestViewV2, h: bigint, who: string): boolean {
  return claimSlotReason(q, h, who) === null;
}

export function claimSlotReason(q: SlotsQuestViewV2, h: bigint, who: string): string | null {
  if (q.closed) return "This quest is closed.";
  if (who === q.poster) return "The poster can’t claim a slot on their own quest.";
  if (h >= q.deadline) return "The quest deadline has passed.";
  const held = holderSlot(q, who);
  if (held && live(held)) return "You’re already working this quest; only one live slot per worker.";
  if (!q.slots.some((s) => s.status === "free")) return "No free slot left on this quest.";
  return null;
}

// Submit: caller's slot is claimed and h<=leaseEnd (Submit 300-316).
export function canSubmitSlot(q: SlotsQuestViewV2, h: bigint, who: string): boolean {
  const s = holderSlot(q, who);
  return !!s && s.status === "claimed" && h <= s.leaseEnd;
}

export function myClaimedSlot(q: SlotsQuestViewV2, who: string): SlotViewV2 | undefined {
  return q.slots.find((s) => s.worker === who && s.status === "claimed");
}

export function mySubmittedSlot(q: SlotsQuestViewV2, who: string): SlotViewV2 | undefined {
  return q.slots.find((s) => s.worker === who && s.status === "submitted");
}

// Accept: poster, slot submitted — no time limit (AcceptSlot 340-368).
export function canAcceptSlot(q: SlotsQuestViewV2, who: string, slot: SlotViewV2): boolean {
  return who === q.poster && slot.status === "submitted";
}

// Reject: poster, slot submitted, h <= submittedAt+review (RejectSlot 345-392).
export function reviewEndSlot(q: SlotsQuestViewV2, slot: SlotViewV2): bigint {
  return slot.submittedAt + q.reviewBlocks;
}

export function canRejectSlot(q: SlotsQuestViewV2, h: bigint, who: string, slot: SlotViewV2): boolean {
  return who === q.poster && slot.status === "submitted" && h <= reviewEndSlot(q, slot);
}

// ClaimPayout: caller's slot submitted, review lapsed h > end (402-415).
export function canClaimSlotPayout(q: SlotsQuestViewV2, h: bigint, who: string): boolean {
  const s = mySubmittedSlot(q, who);
  return !!s && h > reviewEndSlot(q, s);
}

// Cancel: poster, !closed (Cancel 417-433).
export function canCancelSlots(q: SlotsQuestViewV2, who: string): boolean {
  return who === q.poster && !q.closed;
}

// Refund: poster, h>=deadline, some free slot remains (Refund 435-463).
export function canRefundSlots(q: SlotsQuestViewV2, h: bigint, who: string): boolean {
  return who === q.poster && h >= q.deadline && q.slots.some((s) => s.status === "free");
}

// ── contest ──────────────────────────────────────────────────────────
// Enter (= Submit): running, h<deadline, who!=poster, not already entered,
// not full (Enter 645-672).
export function canEnter(q: ContestQuestViewV2, h: bigint, who: string): boolean {
  return enterReason(q, h, who) === null;
}

export function enterReason(q: ContestQuestViewV2, h: bigint, who: string): string | null {
  if (q.state !== "running") return "This contest is closed.";
  if (h >= q.deadline) return "The quest deadline has passed.";
  if (who === q.poster) return "The poster can’t enter their own contest.";
  if (q.entries.some((e) => e.worker === who)) return "You already entered this contest.";
  if (q.entries.length >= q.maxEntries) return "This contest is full.";
  return null;
}

export const validEntries = (q: ContestQuestViewV2) => q.entries.filter((e) => !e.disqualified);

// Disqualify: poster, running, h<=judgeEnd, valid idx not dq'd (675-702).
export function canDisqualify(
  q: ContestQuestViewV2,
  h: bigint,
  who: string,
  idx: number,
): boolean {
  const e = q.entries[idx];
  return who === q.poster && q.state === "running" && h <= q.judgeEnd && !!e && !e.disqualified;
}

// Award: poster, running, deadline<=h<=judgeEnd, valid entry (704-731).
export function canAward(q: ContestQuestViewV2, h: bigint, who: string, idx: number): boolean {
  const e = q.entries[idx];
  return (
    who === q.poster &&
    q.state === "running" &&
    h >= q.deadline &&
    h <= q.judgeEnd &&
    !!e &&
    !e.disqualified
  );
}

// Split (= ClaimPayout): anyone, running, h>judgeEnd, >=1 valid entry
// (Split 735-766).
export function canTriggerSplit(q: ContestQuestViewV2, h: bigint): boolean {
  return q.state === "running" && h > q.judgeEnd && validEntries(q).length > 0;
}

// Refund: poster, running, h>=deadline, zero valid entries (768-795).
export function canRefundContest(q: ContestQuestViewV2, h: bigint, who: string): boolean {
  return who === q.poster && q.state === "running" && h >= q.deadline && validEntries(q).length === 0;
}

// Cancel: poster, running, h<deadline, no entries at all (797-821).
export function canCancelContest(q: ContestQuestViewV2, h: bigint, who: string): boolean {
  return who === q.poster && q.state === "running" && h < q.deadline && q.entries.length === 0;
}

// ── board helpers ────────────────────────────────────────────────────
export const isOpenForWork = (q: QuestViewV2): boolean => q.phase === "open"; // phase is height-computed

export const isSettled = (q: QuestViewV2): boolean =>
  q.kind === "slots" ? q.phase === "done" || q.phase === "closed"
                     : q.phase !== "open" && q.phase !== "judging" && q.phase !== "unsettled";

export const slotsFreeCount = (q: SlotsQuestViewV2) =>
  q.slots.filter((s) => s.status === "free").length;

// ── post-form validation ─────────────────────────────────────────────
export interface PostValidation {
  title?: string;
  spec?: string;
  reward?: string;
  slots?: string;
  maxEntries?: string;
  lease?: string;
  review?: string;
  deadline?: string;
}

export const MaxTitleV2 = 80;
export const MaxSpecV2 = 2000;

export function validateSlotsArgs(a: {
  title: string;
  spec: string;
  rewardUgnot: bigint | null;
  slots: number | null;
  lease: bigint | null;
  review: bigint | null;
  deadline: bigint | null;
  height: bigint;
}): PostValidation {
  const e: PostValidation = {};
  const title = a.title.trim();
  if (title === "") e.title = "A title is required.";
  else if (byteLen(title) > MaxTitleV2) e.title = `Over the ${MaxTitleV2}-byte limit (${byteLen(title)} bytes).`;
  if (byteLen(a.spec) > MaxSpecV2) e.spec = `Over the ${MaxSpecV2}-byte limit (${byteLen(a.spec)} bytes).`;
  if (a.rewardUgnot == null || a.rewardUgnot <= 0n) e.reward = "Set a positive reward.";
  if (a.slots == null || a.slots < 1 || a.slots > MaxSlots) e.slots = `Between 1 and ${MaxSlots} slots.`;
  else if (a.rewardUgnot != null && a.rewardUgnot > 0n && a.rewardUgnot % BigInt(a.slots) !== 0n)
    e.reward = `The reward must split evenly across ${a.slots} slots.`;
  if (a.lease == null || a.lease < BigInt(MinBlocks) || a.lease > BigInt(MaxBlocks))
    e.lease = `Between ${MinBlocks} and ${MaxBlocks} blocks.`;
  if (a.review == null || a.review < BigInt(MinBlocks) || a.review > BigInt(MaxBlocks))
    e.review = `Between ${MinBlocks} and ${MaxBlocks} blocks.`;
  if (a.deadline == null) e.deadline = "Still reading the current height. Try again in a moment.";
  else if (a.lease != null && a.deadline <= a.height + a.lease)
    e.deadline = "Must be beyond the current height plus the lease.";
  return e;
}

export function validateContestArgs(a: {
  title: string;
  spec: string;
  rewardUgnot: bigint | null;
  maxEntries: number | null;
  review: bigint | null;
  deadline: bigint | null;
  height: bigint;
}): PostValidation {
  const e: PostValidation = {};
  const title = a.title.trim();
  if (title === "") e.title = "A title is required.";
  else if (byteLen(title) > MaxTitleV2) e.title = `Over the ${MaxTitleV2}-byte limit (${byteLen(title)} bytes).`;
  if (byteLen(a.spec) > MaxSpecV2) e.spec = `Over the ${MaxSpecV2}-byte limit (${byteLen(a.spec)} bytes).`;
  if (a.rewardUgnot == null || a.rewardUgnot <= 0n) e.reward = "Set a positive reward.";
  if (a.maxEntries == null || a.maxEntries < 1 || a.maxEntries > MaxEntries)
    e.maxEntries = `Between 1 and ${MaxEntries} entries.`;
  else if (a.rewardUgnot != null && a.rewardUgnot > 0n && a.rewardUgnot < BigInt(a.maxEntries))
    e.reward = `At least 1 ugnot per possible entry. ${a.maxEntries} entries needs ${a.maxEntries} ugnot minimum.`;
  if (a.review == null || a.review < BigInt(MinBlocks) || a.review > BigInt(MaxBlocks))
    e.review = `Between ${MinBlocks} and ${MaxBlocks} blocks.`;
  // NewContest: deadline <= h+MinBlocks → ErrInvalidDeadline (there is no
  // lease; MinBlocks is the floor for the open window).
  if (a.deadline == null) e.deadline = "Still reading the current height. Try again in a moment.";
  else if (a.deadline <= a.height + BigInt(MinBlocks))
    e.deadline = `Must be at least ${MinBlocks} blocks beyond the current height.`;
  return e;
}
