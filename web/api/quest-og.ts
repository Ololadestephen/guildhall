// Vercel Function: per-quest og/twitter meta for unfurl bots. A
// vercel.json rewrite sends /quests/:id here only when the user-agent
// looks like a crawler; browsers get the SPA via the index.html
// catch-all. The response is a minimal page: meta tags + instant
// refresh to the real quest page. Every failure path still returns
// 200 with the generic Guildhall tags.
//
// Fully self-contained — zero imports. (Vercel's first attempt at this
// failed with FUNCTION_INVOCATION_FAILED; keeping the bundle trivial
// removes the import-tracing variable.)

// @types/node isn't in the app's tsconfig types; declare the slice used.
declare const process: { env: Record<string, string | undefined> };

const RPC_URL = process.env.VITE_RPC_URL ?? "https://rpc.gno.land:443";
const REALM_PATH =
  process.env.VITE_REALM_PATH ?? "gno.land/r/nym-ololade001/guildhall/v2";
const CHAIN_NAME = process.env.VITE_CHAIN_NAME ?? "Gno.land mainnet";

const GENERIC_TITLE = "Guildhall: Good work deserves a reward";
const GENERIC_DESCRIPTION =
  "Post a quest, lock the GNOT, and the realm pays whoever does the work, human or agent.";

// ── pure helpers (exported for vitest; Vercel only uses the default) ──

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => {
    switch (c) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

function formatGNOT(ugnot: bigint): string {
  const whole = ugnot / 1_000_000n;
  const frac = ugnot % 1_000_000n;
  if (frac === 0n) return `${whole}`;
  return `${whole}.${frac.toString().padStart(6, "0").replace(/0+$/, "")}`;
}

function gnot(ugnot: string | undefined): string {
  if (ugnot == null) return "0";
  try {
    return formatGNOT(BigInt(ugnot));
  } catch {
    return "0";
  }
}

interface QuestJson {
  id?: number;
  kind?: string;
  title?: string;
  slot_count?: number;
  share?: string;
  slots?: { status?: string }[];
  reward?: string;
  max_entries?: number;
  entries?: unknown[];
}

/**
 * Decode a qeval repr `("{...}" string)` into the quest object.
 * json.gno's jesc only emits \" \\ and \u00XX escapes, so the outer
 * Go-quoted literal is also a valid JSON string literal — no custom
 * decoder needed.
 */
export function parseQuestJson(repr: string): QuestJson | null {
  const m = /"(?:[^"\\]|\\.)*"/.exec(repr);
  if (!m) return null;
  try {
    const inner = JSON.parse(m[0]);
    if (typeof inner !== "string") return null;
    const v: unknown = JSON.parse(inner);
    if (v === null || typeof v !== "object" || Array.isArray(v)) return null;
    return v as QuestJson;
  } catch {
    return null;
  }
}

function buildTitle(q: QuestJson): string {
  const t = typeof q.title === "string" ? q.title.trim() : "";
  return `${t || `Quest ${q.id ?? ""}`} · Guildhall`;
}

export function buildDescription(q: QuestJson, chainName: string): string {
  if (q.kind === "contest") {
    const max = typeof q.max_entries === "number" ? q.max_entries : 0;
    const n = Array.isArray(q.entries) ? q.entries.length : 0;
    return `Contest · ${gnot(q.reward)} GNOT to the winner · ${n} of ${max} entries · ${chainName}`;
  }
  const count =
    typeof q.slot_count === "number" ? q.slot_count : (q.slots?.length ?? 0);
  const open = (q.slots ?? []).filter((s) => s?.status === "free").length;
  return `Slots quest · ${count} × ${gnot(q.share)} GNOT · ${open} of ${count} slots open · ${chainName}`;
}

export interface OgMeta {
  title: string;
  description: string;
  url: string;
  image: string;
}

function metaTagsHtml(m: OgMeta): string {
  const title = escapeHtml(m.title);
  const desc = escapeHtml(m.description);
  const url = escapeHtml(m.url);
  const image = escapeHtml(m.image);
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${desc}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Guildhall" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${desc}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${desc}" />`,
    `<meta name="twitter:image" content="${image}" />`,
  ]
    .map((t) => `    ${t}`)
    .join("\n");
}

/** Meta block + instant refresh into the real quest page. */
export function questPageHtml(m: OgMeta, refreshPath: string): string {
  const to = escapeHtml(refreshPath);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="refresh" content="0;url=${to}" />
${metaTagsHtml(m)}
  </head>
  <body>
    <p><a href="${to}">Open this quest on Guildhall</a></p>
  </body>
</html>
`;
}

// ── chain fetch ──────────────────────────────────────────────────────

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

// ── handler ──────────────────────────────────────────────────────────

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const id = url.searchParams.get("id") ?? "";
    if (!/^\d{1,10}$/.test(id)) {
      return new Response("id must be digits", { status: 400 });
    }

    const host =
      request.headers.get("x-forwarded-host") ??
      request.headers.get("host") ??
      "";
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
  },
};
