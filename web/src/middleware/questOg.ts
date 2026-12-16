// Pure helpers for the Vercel routing middleware (web/middleware.ts) that
// rewrites /quests/:id responses into index.html with per-quest og/twitter
// meta. No imports from ./config: it reads import.meta.env, which doesn't
// exist outside the Vite build — defaults are duplicated in middleware.ts.

import { formatGNOT } from "../chain/amount";
import { decodeQevalString } from "../chain/gnoString";

/** Minimal wire shape of r/guildhallv2 json.gno's QuestJSON output. */
export interface QuestJson {
  id?: number;
  kind?: string;
  phase?: string;
  title?: string;
  closed?: boolean;
  slot_count?: number;
  share?: string;
  slots?: { status?: string }[];
  reward?: string;
  max_entries?: number;
  entries?: unknown[];
}

/** Decode a qeval repr like `("{\"id\":3,...}" string)` into the quest object. */
export function parseQuestJson(repr: string): QuestJson | null {
  const s = decodeQevalString(repr);
  if (s == null) return null;
  let v: unknown;
  try {
    v = JSON.parse(s);
  } catch {
    return null;
  }
  if (v === null || typeof v !== "object" || Array.isArray(v)) return null;
  return v as QuestJson;
}

/** Escape a value for HTML text/attribute contexts. Titles are user input. */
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

function gnot(ugnot: string | undefined): string {
  if (ugnot == null) return "0";
  try {
    return formatGNOT(BigInt(ugnot));
  } catch {
    return "0";
  }
}

export function buildTitle(q: QuestJson): string {
  const t = typeof q.title === "string" ? q.title.trim() : "";
  return `${t || `Quest ${q.id ?? ""}`} · Guildhall`;
}

/**
 * One-line card description from real fields only, e.g.
 * "Slots quest · 1 × 1 GNOT · 0 of 1 slots open · Gno.land mainnet" or
 * "Contest · 10 GNOT to the winner · 0 of 10 entries · Gno.land mainnet".
 */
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

/** The full <head> block for a quest page. All values HTML-escaped here. */
export function metaTagsHtml(m: OgMeta): string {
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

/**
 * Standalone og-card page served to unfurl bots by api/quest-og.ts: the
 * meta block plus a zero-delay refresh (and a link) into the real SPA page,
 * so a human who somehow lands here still ends up on the quest.
 */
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

/**
 * Swap index.html's generic title/description/og/twitter tags for `block`.
 * Returns `html` untouched when it has no </head> to inject into.
 */
export function injectOg(html: string, block: string): string {
  const stripped = html
    .replace(/[ \t]*<title>[\s\S]*?<\/title>\s*\n?/i, "")
    .replace(/[ \t]*<meta\s+name="description"[^>]*>\s*\n?/gi, "")
    .replace(/[ \t]*<meta\s+property="og:[^"]*"[^>]*>\s*\n?/gi, "")
    .replace(/[ \t]*<meta\s+name="twitter:[^"]*"[^>]*>\s*\n?/gi, "");
  if (!/<\/head>/i.test(stripped)) return html;
  return stripped.replace(/<\/head>/i, `${block}\n  </head>`);
}
