// View types for realm data. Heights and ugnot are bigint — exact, never float.
import type { ContractStatus } from "./rules";

export interface QuestEventView {
  height: bigint;
  actor: string;
  action: string;
  detail: string;
}

export interface QuestView {
  id: bigint;
  title: string;
  spec: string;
  poster: string;
  worker: string; // "" when unclaimed
  reward: bigint; // ugnot
  leaseBlocks: bigint;
  reviewBlocks: bigint;
  deadline: bigint;
  leaseEnd: bigint;
  status: ContractStatus;
  autoPaid: boolean;
  proofURL: string;
  note: string;
  submittedAt: bigint;
  history: QuestEventView[];
}

export interface Totals {
  size: number;
  escrow: bigint;
  paid: bigint;
}

export interface ProfileView {
  exists: boolean;
  posted: number;
  paid: number;
  accepted: number;
  auto: number;
  earned: bigint;
  spent: bigint;
  postedIDs: number[];
  paidIDs: number[];
}

// One MsgCall to the realm as returned by the tx indexer.
export interface RealmTx {
  hash: string; // base64, as the indexer and gnoscan use it
  height: number;
  success: boolean;
  func: string;
  args: string[];
  caller: string;
  send: string;
  questId: number | null;
  events: { type: string; attrs: Record<string, string> }[];
}

export type ReadState<T> =
  | { kind: "loading" }
  | { kind: "ok"; data: T; stale: boolean }
  | { kind: "error"; message: string; last?: T };

// ── v2 realm views (r/guildhall/v2 JSON read API) ──────────────────────
// Amounts and heights arrive as JSON strings; kinds/phases as strings.

export type SlotStatus = "free" | "claimed" | "submitted" | "paid" | "refunded";

export interface SlotViewV2 {
  idx: number;
  status: SlotStatus; // effective status at the read height (realm-computed)
  worker: string; // "" when unset
  leaseEnd: bigint;
  proofURL: string;
  note: string;
  submittedAt: bigint;
  autoPaid: boolean;
}

export interface EntryViewV2 {
  idx: number;
  worker: string;
  proofURL: string;
  note: string;
  height: bigint;
  disqualified: boolean;
  reason: string;
}

interface QuestBaseV2 {
  id: bigint;
  phase: string;
  title: string;
  spec: string;
  poster: string;
  reviewBlocks: bigint;
  deadline: bigint;
  escrowed: bigint;
  history: QuestEventView[];
}

export interface SlotsQuestViewV2 extends QuestBaseV2 {
  kind: "slots";
  total: bigint;
  share: bigint;
  leaseBlocks: bigint;
  closed: boolean;
  slotCount: number;
  slots: SlotViewV2[];
}

export interface ContestQuestViewV2 extends QuestBaseV2 {
  kind: "contest";
  reward: bigint;
  maxEntries: number;
  judgeEnd: bigint;
  state: string; // running|awarded|split|refunded|cancelled
  winner: number; // -1 none
  entries: EntryViewV2[];
}

export type QuestViewV2 = SlotsQuestViewV2 | ContestQuestViewV2;

export interface TotalsV2 extends Totals {
  height: bigint;
}

export interface ProfileViewV2 {
  posted: number;
  paid: number;
  accepted: number;
  autoAccepted: number;
  splits: number;
  earned: bigint;
  spent: bigint;
  postedIDs: number[];
  paidIDs: number[];
}
