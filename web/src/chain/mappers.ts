// Map decoded qeval JSON payloads to typed views.
import { ContractStatus } from "./rules";
import type { ProfileView, QuestView, Totals } from "./types";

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
