// Map decoded qeval JSON payloads to typed views.
import { ContractStatus } from "./rules";
import type {
  ContestQuestViewV2,
  EntryViewV2,
  ProfileView,
  ProfileViewV2,
  QuestView,
  QuestViewV2,
  SlotStatus,
  SlotViewV2,
  SlotsQuestViewV2,
  Totals,
  TotalsV2,
} from "./types";

const B = (v: unknown): bigint => BigInt(String(v ?? 0));
const N = (v: unknown): number => Number(v ?? 0);
const S = (v: unknown): string => String(v ?? "");

export function toQuestView(p: Record<string, unknown>): QuestView {
  return {
    id: B(p.id),
    title: S(p.title),
    spec: S(p.spec),
    poster: S(p.poster),
    worker: S(p.worker),
    reward: B(p.reward),
    leaseBlocks: B(p.leaseBlocks),
    reviewBlocks: B(p.reviewBlocks),
    deadline: B(p.deadline),
    leaseEnd: B(p.leaseEnd),
    status: N(p.status) as ContractStatus,
    autoPaid: p.autoPaid === true,
    proofURL: S(p.proofURL),
    note: S(p.note),
    submittedAt: B(p.submittedAt),
    history: Array.isArray(p.history)
      ? (p.history as Record<string, unknown>[]).map((e) => ({
          height: B(e.height),
          actor: S(e.actor),
          action: S(e.action),
          detail: S(e.detail),
        }))
      : [],
  };
}

export function toQuestList(p: unknown): QuestView[] {
  if (!Array.isArray(p)) throw new Error("quest payload is not a list");
  return p.map((q) => toQuestView(q as Record<string, unknown>));
}

export function toTotals(p: Record<string, unknown>): Totals {
  return { size: N(p.size), escrow: B(p.escrow), paid: B(p.paid) };
}

export function toProfileView(p: Record<string, unknown>): ProfileView {
  return {
    exists: p.exists === true,
    posted: N(p.posted),
    paid: N(p.paid),
    accepted: N(p.accepted),
    auto: N(p.auto),
    earned: B(p.earned),
    spent: B(p.spent),
    postedIDs: Array.isArray(p.postedIDs) ? (p.postedIDs as unknown[]).map(N) : [],
    paidIDs: Array.isArray(p.paidIDs) ? (p.paidIDs as unknown[]).map(N) : [],
  };
}

const hist = (p: unknown): { height: bigint; actor: string; action: string; detail: string }[] =>
  Array.isArray(p)
    ? (p as Record<string, unknown>[]).map((e) => ({
        height: B(e.height),
        actor: S(e.actor),
        action: S(e.action),
        detail: S(e.detail),
      }))
    : [];

// v2 realm JSON (r/guildhallv2/json.gno). Amounts/heights are JSON strings.
export function toQuestViewV2(p: Record<string, unknown>): QuestViewV2 {
  const base = {
    id: B(p.id),
    phase: S(p.phase),
    title: S(p.title),
    spec: S(p.spec),
    poster: S(p.poster),
    reviewBlocks: B(p.review),
    deadline: B(p.deadline),
    escrowed: B(p.escrowed),
    history: hist(p.history),
  };
  if (p.kind === "contest") {
    const q: ContestQuestViewV2 = {
      ...base,
      kind: "contest",
      reward: B(p.reward),
      maxEntries: N(p.max_entries),
      judgeEnd: B(p.judge_end),
      state: S(p.state),
      winner: N(p.winner),
      entries: Array.isArray(p.entries)
        ? (p.entries as Record<string, unknown>[]).map(
            (e): EntryViewV2 => ({
              idx: N(e.idx),
              worker: S(e.worker),
              proofURL: S(e.proof),
              note: S(e.note),
              height: B(e.height),
              disqualified: e.disqualified === true,
              reason: S(e.reason),
            }),
          )
        : [],
    };
    return q;
  }
  const q: SlotsQuestViewV2 = {
    ...base,
    kind: "slots",
    total: B(p.total),
    share: B(p.share),
    leaseBlocks: B(p.lease),
    closed: p.closed === true,
    slotCount: N(p.slot_count),
    slots: Array.isArray(p.slots)
      ? (p.slots as Record<string, unknown>[]).map(
          (sl): SlotViewV2 => ({
            idx: N(sl.idx),
            status: S(sl.status) as SlotStatus,
            worker: S(sl.worker),
            leaseEnd: B(sl.lease_end),
            proofURL: S(sl.proof),
            note: S(sl.note),
            submittedAt: B(sl.submitted_at),
            autoPaid: sl.auto === true,
          }),
        )
      : [],
  };
  return q;
}

export function toQuestListV2(p: unknown): QuestViewV2[] {
  if (!Array.isArray(p)) throw new Error("quest payload is not a list");
  return p.map((q) => toQuestViewV2(q as Record<string, unknown>));
}

export function toTotalsV2(p: Record<string, unknown>): TotalsV2 {
  return { size: N(p.size), escrow: B(p.escrow), paid: B(p.paid), height: B(p.height) };
}

export function toActiveIDs(p: unknown): number[] {
  if (!Array.isArray(p)) return [];
  return (p as unknown[]).map(N);
}

export function toProfileViewV2(p: Record<string, unknown>): ProfileViewV2 {
  return {
    posted: N(p.posted),
    paid: N(p.paid),
    accepted: N(p.accepted),
    autoAccepted: N(p.auto_accepted),
    splits: N(p.splits),
    earned: B(p.earned),
    spent: B(p.spent),
    postedIDs: Array.isArray(p.posted_ids) ? (p.posted_ids as unknown[]).map(N) : [],
    paidIDs: Array.isArray(p.paid_ids) ? (p.paid_ids as unknown[]).map(N) : [],
  };
}
