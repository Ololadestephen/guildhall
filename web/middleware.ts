// Vercel Routing Middleware: serves per-quest og/twitter meta on /quests/:id
// so Discord/X/Telegram unfurls show the quest instead of the generic SPA
// shell. Any failure serves the unmodified index.html — humans must never
// notice this file ran.

import {
  buildDescription,
  buildTitle,
  injectOg,
  metaTagsHtml,
  parseQuestJson,
  type QuestJson,
} from "./src/middleware/questOg";

// Vercel's nodejs runtime provides process.env; the app's tsconfig doesn't
// include @types/node, so declare the slice used.
declare const process: { env: Record<string, string | undefined> };

const RPC_URL = process.env.VITE_RPC_URL ?? "https://rpc.gno.land:443";
const REALM_PATH =
  process.env.VITE_REALM_PATH ?? "gno.land/r/nym-ololade001/guildhall/v2";
const CHAIN_NAME = process.env.VITE_CHAIN_NAME ?? "Gno.land mainnet";

export const config = { matcher: ["/quests/:id(\\d{1,})"] };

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

function respond(html: string, cache: boolean): Response {
  const headers: Record<string, string> = {
    "content-type": "text/html; charset=utf-8",
    // the same security headers vercel.json sets on /(.*)
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "x-frame-options": "DENY",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
  };
  if (cache) {
    headers["cache-control"] =
      "public, s-maxage=60, stale-while-revalidate=300";
  }
  return new Response(html, { status: 200, headers });
}

export default async function middleware(
  request: Request,
): Promise<Response | undefined> {
  const url = new URL(request.url);
  const id = /^\/quests\/(\d{1,})$/.exec(url.pathname)?.[1];
  if (!id) return undefined;

  // index.html is fetched from the same origin — it isn't matched by the
  // matcher, so no recursion.
  let html: string;
  try {
    const res = await fetch(new URL("/index.html", url));
    if (!res.ok) return undefined;
    html = await res.text();
  } catch {
    return undefined;
  }

  let quest: QuestJson | null = null;
  try {
    quest = await fetchQuest(id);
  } catch {
    quest = null;
  }
  if (!quest) return respond(html, false);

  const meta = {
    title: buildTitle(quest),
    description: buildDescription(quest, CHAIN_NAME),
    url: url.toString(),
    image: new URL("/og.png", url).toString(),
  };
  return respond(injectOg(html, metaTagsHtml(meta)), true);
}
