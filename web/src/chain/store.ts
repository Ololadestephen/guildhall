// High-level read functions over qeval + indexer.

import { qeval } from "./qeval";
import { decodeQevalString } from "./gnoString";
import {
  profileExpr,
  profileExprV2,
  questExpr,
  questExprV2,
  questsRangeExpr,
  questsRangeExprV2,
  ACTIVE_V2_EXPR,
  TOTALS_EXPR,
  TOTALS_V2_EXPR,
} from "./queries";
import {
  toActiveIDs,
  toProfileView,
  toProfileViewV2,
  toQuestList,
  toQuestListV2,
  toQuestView,
  toQuestViewV2,
  toTotals,
  toTotalsV2,
} from "./mappers";
import { ChainError } from "./qeval";
import { LEGACY_REALM_PATH, REALM_PATH } from "./config";
import type { ProfileView, ProfileViewV2, QuestView, QuestViewV2, Totals, TotalsV2 } from "./types";

export const QUEST_PAGE_SIZE = 20;

function payload(repr: string): unknown {
  const s = decodeQevalString(repr);
  if (s == null) throw new ChainError("could not decode qeval result", "shape");
  try {
    return JSON.parse(s);
  } catch (e) {
    throw new ChainError(`bad JSON payload: ${(e as Error).message}`, "shape");
  }
}

// ── legacy v1 realm ────────────────────────────────────────────────────
// Only deployed on local gnodev and the old testnet; LEGACY_REALM_PATH is
// "" on mainnet and every legacy read short-circuits to empty.

const EMPTY_TOTALS: Totals = { size: 0, escrow: 0n, paid: 0n };

const EMPTY_PROFILE: ProfileView = {
  exists: false,
  posted: 0,
  paid: 0,
  accepted: 0,
  auto: 0,
  earned: 0n,
  spent: 0n,
  postedIDs: [],
  paidIDs: [],
};

export async function fetchTotals(): Promise<Totals> {
  if (!LEGACY_REALM_PATH) return EMPTY_TOTALS;
  return toTotals(payload(await qeval(LEGACY_REALM_PATH, TOTALS_EXPR)) as Record<string, unknown>);
}

// All legacy quests, fetched in id-order pages of QUEST_PAGE_SIZE.
export async function fetchAllQuests(): Promise<{ totals: Totals; quests: QuestView[] }> {
  const totals = await fetchTotals();
  const ranges: [number, number][] = [];
  for (let from = 1; from <= totals.size; from += QUEST_PAGE_SIZE) {
    ranges.push([from, Math.min(from + QUEST_PAGE_SIZE - 1, totals.size)]);
  }
  const pages = await Promise.all(
    ranges.map(async ([from, to]) =>
      toQuestList(payload(await qeval(LEGACY_REALM_PATH, questsRangeExpr(from, to)))),
    ),
  );
  return { totals, quests: pages.flat() };
}

// One legacy quest; null when the id is beyond quests.Size() (never posted).
export async function fetchQuest(id: number): Promise<QuestView | null> {
  const totals = await fetchTotals();
  if (id < 1 || id > totals.size) return null;
  return toQuestView(payload(await qeval(LEGACY_REALM_PATH, questExpr(id))) as Record<string, unknown>);
}

export async function fetchProfile(address: string): Promise<ProfileView> {
  if (!LEGACY_REALM_PATH) return EMPTY_PROFILE;
  return toProfileView(payload(await qeval(LEGACY_REALM_PATH, profileExpr(address))) as Record<string, unknown>);
}

// ── v2 realm JSON API (gno.land/r/nym-ololade001/guildhall/v2) ──────────

export async function fetchTotalsV2(): Promise<TotalsV2> {
  return toTotalsV2(payload(await qeval(REALM_PATH, TOTALS_V2_EXPR)) as Record<string, unknown>);
}

// All v2 quests, paged through QuestsJSON in pages of QUEST_PAGE_SIZE.
export async function fetchAllQuestsV2(): Promise<{ totals: TotalsV2; quests: QuestViewV2[] }> {
  const totals = await fetchTotalsV2();
  const ranges: [number, number][] = [];
  for (let from = 1; from <= totals.size; from += QUEST_PAGE_SIZE) {
    ranges.push([from, Math.min(from + QUEST_PAGE_SIZE - 1, totals.size)]);
  }
  const pages = await Promise.all(
    ranges.map(async ([from, to]) =>
      toQuestListV2(payload(await qeval(REALM_PATH, questsRangeExprV2(from, to)))),
    ),
  );
  return { totals, quests: pages.flat() };
}

// One v2 quest; QuestJSON returns "null" for a missing id.
export async function fetchQuestV2(id: number): Promise<QuestViewV2 | null> {
  const p = payload(await qeval(REALM_PATH, questExprV2(id)));
  if (p == null) return null;
  return toQuestViewV2(p as Record<string, unknown>);
}

// ids of quests the realm still counts as active (has unspent escrow).
export async function fetchActiveIDsV2(): Promise<number[]> {
  return toActiveIDs(payload(await qeval(REALM_PATH, ACTIVE_V2_EXPR)));
}

export async function fetchProfileV2(address: string): Promise<ProfileViewV2> {
  return toProfileViewV2(
    payload(await qeval(REALM_PATH, profileExprV2(address))) as Record<string, unknown>,
  );
}
