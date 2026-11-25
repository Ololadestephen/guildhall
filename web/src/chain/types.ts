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
