// Vercel Function: per-quest og/twitter meta for unfurl bots. vercel.json
// rewrites /quests/:id here only when the user-agent looks like a crawler;
// browsers get the SPA via the index.html catch-all. The response is a
// minimal page: meta tags + instant refresh to the real quest page.
// Every failure path still returns 200 with the generic Guildhall tags.

import {
  buildDescription,
  buildTitle,
  parseQuestJson,
  questPageHtml,
  type OgMeta,
  type QuestJson,
} from "../src/middleware/questOg";

// @types/node isn't in the app's tsconfig types; declare the slice used.
declare const process: { env: Record<string, string | undefined> };

const RPC_URL = process.env.VITE_RPC_URL ?? "https://rpc.gno.land:443";
const REALM_PATH =
  process.env.VITE_REALM_PATH ?? "gno.land/r/nym-ololade001/guildhall/v2";
const CHAIN_NAME = process.env.VITE_CHAIN_NAME ?? "Gno.land mainnet";

const GENERIC_TITLE = "Guildhall: Good work deserves a reward";
const GENERIC_DESCRIPTION =
  "Post a quest, lock the GNOT, and the realm pays whoever does the work, human or agent.";

interface AbciResponse {
  result?: {
    response?: { ResponseBase?: { Error: unknown; Data: string | null } };
  };
  error?: { message?: string; data?: string };
}

async function fetchQuest(id: string): Promise<QuestJson | null> {
  const data = btoa(`${REALM_PATH}.QuestJSON(${id})`);
  const url = `${RPC_URL}/abci_query?path=${encodeURIComponent("vm/qeval")}&data=${encodeURIComponent(data)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
  if (!res.ok) return null;
  const body = (await res.json()) as AbciResponse;
  const base = body.result?.response?.ResponseBase;
  if (body.error || !base || base.Error || base.Data == null) return null;
  const bin = atob(base.Data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return parseQuestJson(new TextDecoder().decode(bytes));
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  if (!/^\d{1,10}$/.test(id)) {
    return new Response("id must be digits", { status: 400 });
  }

  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
  const origin = `https://${host}`;
  const questPath = `/quests/${id}`;

  let quest: QuestJson | null = null;
  try {
    quest = await fetchQuest(id);
  } catch {
    quest = null;
  }

  const meta: OgMeta = quest
    ? {
        title: buildTitle(quest),
        description: buildDescription(quest, CHAIN_NAME),
        url: `${origin}${questPath}`,
        image: `${origin}/og.png`,
      }
    : {
        title: GENERIC_TITLE,
        description: GENERIC_DESCRIPTION,
        url: `${origin}${questPath}`,
        image: `${origin}/og.png`,
      };

  return new Response(questPageHtml(meta, questPath), {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, s-maxage=60, stale-while-revalidate=300",
    },
  });
}
