// Tests for the self-contained helpers inlined in api/quest-og.ts (the
// Vercel Function file must keep zero imports, so these live there).
import { describe, expect, it } from "vitest";
import {
  buildDescription,
  escapeHtml,
  parseQuestJson,
  questPageHtml,
} from "../../../api/quest-og";

const SLOTS_WIRE = {
  id: 9,
  kind: "slots",
  phase: "open",
  title: "Parse GNOT strings",
  slot_count: 1,
  share: "1000000",
  slots: [{ idx: 0, status: "free" }],
};

const CONTEST_WIRE = {
  id: 4,
  kind: "contest",
  phase: "open",
  title: "Best logo",
  reward: "10000000",
  max_entries: 10,
  entries: [],
};

describe("api/quest-og helpers", () => {
  it("escapeHtml", () => {
    expect(escapeHtml(`<a href="x">&'y'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;&#39;y&#39;&lt;/a&gt;",
    );
  });

  it("parseQuestJson decodes the qeval repr and rejects junk", () => {
    const repr = `("${JSON.stringify(SLOTS_WIRE).replace(/"/g, '\\"')}" string)`;
    const q = parseQuestJson(repr);
    expect(q?.id).toBe(9);
    expect(q?.slots?.[0].status).toBe("free");
    expect(parseQuestJson('("null" string)')).toBeNull();
    expect(parseQuestJson("(ERROR)")).toBeNull();
    expect(parseQuestJson('("{bad" string)')).toBeNull();
  });

  it("buildDescription slots + contest", () => {
    expect(buildDescription(SLOTS_WIRE, "Gno.land mainnet")).toBe(
      "Slots quest · 1 × 1 GNOT · 1 of 1 slots open · Gno.land mainnet",
    );
    expect(buildDescription(CONTEST_WIRE, "Gno.land mainnet")).toBe(
      "Contest · 10 GNOT to the winner · 0 of 10 entries · Gno.land mainnet",
    );
  });

  it("questPageHtml emits tags + refresh into the SPA", () => {
    const out = questPageHtml(
      {
        title: "A <b>quest</b> · Guildhall",
        description: "Slots quest · 1 × 1 GNOT",
        url: "https://guildhall.heclab.xyz/quests/9",
        image: "https://guildhall.heclab.xyz/og.png",
      },
      "/quests/9",
    );
    expect(out).toContain(
      '<meta http-equiv="refresh" content="0;url=/quests/9" />',
    );
    expect(out).toContain(
      "<title>A &lt;b&gt;quest&lt;/b&gt; · Guildhall</title>",
    );
    expect(out).toContain('<meta property="og:title"');
    expect(out).toContain(
      '<meta name="twitter:card" content="summary_large_image" />',
    );
    expect(out).toContain('<a href="/quests/9">');
    expect(out).not.toContain("<b>quest</b>");
  });
});
