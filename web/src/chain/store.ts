// High-level read functions over qeval + indexer.

import { qeval } from "./qeval";
import { decodeQevalString } from "./gnoString";
import { profileExpr, questExpr, questsRangeExpr, TOTALS_EXPR } from "./queries";
import { toProfileView, toQuestList, toQuestView, toTotals } from "./mappers";
import { ChainError } from "./qeval";
import { REALM_PATH } from "./config";
import type { ProfileView, QuestView, Totals } from "./types";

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

export async function fetchTotals(): Promise<Totals> {
  return toTotals(payload(await qeval(REALM_PATH, TOTALS_EXPR)) as Record<string, unknown>);
}

// All quests, fetched in id-order pages of QUEST_PAGE_SIZE.
export async function fetchAllQuests(): Promise<{ totals: Totals; quests: QuestView[] }> {
  const totals = await fetchTotals();
  const ranges: [number, number][] = [];
  for (let from = 1; from <= totals.size; from += QUEST_PAGE_SIZE) {
    ranges.push([from, Math.min(from + QUEST_PAGE_SIZE - 1, totals.size)]);
  }
  const pages = await Promise.all(
    ranges.map(async ([from, to]) =>
      toQuestList(payload(await qeval(REALM_PATH, questsRangeExpr(from, to)))),
    ),
  );
  return { totals, quests: pages.flat() };
}

// One quest; null when the id is beyond quests.Size() (never posted).
export async function fetchQuest(id: number): Promise<QuestView | null> {
  const totals = await fetchTotals();
  if (id < 1 || id > totals.size) return null;
  return toQuestView(payload(await qeval(REALM_PATH, questExpr(id))) as Record<string, unknown>);
}

export async function fetchProfile(address: string): Promise<ProfileView> {
  return toProfileView(payload(await qeval(REALM_PATH, profileExpr(address))) as Record<string, unknown>);
}
