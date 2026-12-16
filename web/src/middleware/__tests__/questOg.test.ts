import { describe, expect, it } from "vitest";
import {
  buildDescription,
  buildTitle,
  escapeHtml,
  injectOg,
  metaTagsHtml,
  parseQuestJson,
  questPageHtml,
} from "../questOg";

const INDEX = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta name="description" content="Post a quest, lock the GNOT." />
    <meta property="og:title" content="Guildhall: Good work deserves a reward" />
    <meta property="og:description" content="Post a quest, lock the GNOT." />
    <meta name="twitter:card" content="summary_large_image" />
    <title>Guildhall: Good work deserves a reward</title>
  </head>
  <body>
    <div id="app"></div>
  </body>
</html>
`;

const SLOTS_WIRE = {
  id: 9,
  kind: "slots",
  phase: "open",
  title: "Parse GNOT strings",
  poster: "g1poster0000000000000000000000000000000x",
  escrowed: "1000000",
  total: "1000000",
  share: "1000000",
  closed: false,
  slot_count: 1,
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

describe("escapeHtml", () => {
  it("escapes all markup-significant characters", () => {
    expect(escapeHtml(`<a href="x">&'y'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;&#39;y&#39;&lt;/a&gt;",
    );
  });
});

describe("parseQuestJson", () => {
  it("decodes a qeval string repr", () => {
    const json = JSON.stringify(SLOTS_WIRE).replace(/"/g, '\\"');
    const q = parseQuestJson(`("${json}" string)`);
    expect(q?.id).toBe(9);
    expect(q?.slots?.[0].status).toBe("free");
  });
  it("returns null for a missing quest", () => {
    expect(parseQuestJson('("null" string)')).toBeNull();
    expect(parseQuestJson("(ERROR)")).toBeNull();
    expect(parseQuestJson('("{bad json" string)')).toBeNull();
  });
});

describe("buildTitle / buildDescription", () => {
  it("slots quest", () => {
    expect(buildTitle(SLOTS_WIRE)).toBe("Parse GNOT strings · Guildhall");
    expect(buildDescription(SLOTS_WIRE, "Gno.land mainnet")).toBe(
      "Slots quest · 1 × 1 GNOT · 1 of 1 slots open · Gno.land mainnet",
    );
  });
  it("counts only free slots as open", () => {
    const q = {
      ...SLOTS_WIRE,
      slot_count: 2,
      slots: [{ status: "submitted" }, { status: "free" }],
    };
    expect(buildDescription(q, "Gno.land mainnet")).toBe(
      "Slots quest · 2 × 1 GNOT · 1 of 2 slots open · Gno.land mainnet",
    );
  });
  it("contest", () => {
    expect(buildDescription(CONTEST_WIRE, "Gno.land mainnet")).toBe(
      "Contest · 10 GNOT to the winner · 0 of 10 entries · Gno.land mainnet",
    );
  });
  it("falls back to a generic title", () => {
    expect(buildTitle({ id: 7 })).toBe("Quest 7 · Guildhall");
  });
});

describe("injectOg", () => {
  it("replaces the default tags with the quest block", () => {
    const block = metaTagsHtml({
      title: "A <b>quest</b> & \"co\" · Guildhall",
      description: "Slots quest · 1 × 1 GNOT",
      url: "https://guildhall-beryl.vercel.app/quests/9",
      image: "https://guildhall-beryl.vercel.app/og.png",
    });
    const out = injectOg(INDEX, block);
    expect(out).toContain("<title>A &lt;b&gt;quest&lt;/b&gt; &amp; &quot;co&quot; · Guildhall</title>");
    expect(out).toContain('<meta property="og:url" content="https://guildhall-beryl.vercel.app/quests/9" />');
    // defaults fully replaced: no leftover generic og tags or title
    expect(out).not.toContain("Good work deserves a reward");
    expect(out.match(/<title>/g)?.length).toBe(1);
    expect(out.match(/property="og:title"/g)?.length).toBe(1);
    expect(out).toContain('<meta charset="UTF-8" />');
    expect(out).toContain('<div id="app"></div>');
  });
  it("leaves html without </head> untouched", () => {
    expect(injectOg("<html><body>x</body></html>", "BLOCK")).toBe(
      "<html><body>x</body></html>",
    );
  });
});

describe("questPageHtml", () => {
  it("emits a standalone page with the meta block and a refresh into the SPA", () => {
    const out = questPageHtml(
      {
        title: "A <b>quest</b> · Guildhall",
        description: "Slots quest · 1 × 1 GNOT",
        url: "https://guildhall.heclab.xyz/quests/9",
        image: "https://guildhall.heclab.xyz/og.png",
      },
      "/quests/9",
    );
    expect(out).toContain('<meta http-equiv="refresh" content="0;url=/quests/9" />');
    expect(out).toContain('<title>A &lt;b&gt;quest&lt;/b&gt; · Guildhall</title>');
    expect(out).toContain('<meta property="og:title"');
    expect(out).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(out).toContain('<a href="/quests/9">');
    expect(out).not.toContain("<b>quest</b>");
  });
});
