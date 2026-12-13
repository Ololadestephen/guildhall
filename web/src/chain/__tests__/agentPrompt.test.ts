import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AGENT_PAGE_PROMPT, WORKER_PROMPT, gnoCallSnippet, questAgentPrompt } from "../agentPrompt";

// Repo-root agent/worker-prompt.md is the agent-facing source of truth; the
// web copy is embedded in agentPrompt.ts so this test catches any drift.
const mdPath = fileURLToPath(new URL("../../../../agent/worker-prompt.md", import.meta.url));
const md = readFileSync(mdPath, "utf8").replace(/\n$/, "");

describe("agent worker prompt", () => {
  it("matches agent/worker-prompt.md exactly", () => {
    expect(WORKER_PROMPT).toBe(md);
  });

  it("page prompt prefixes the board line", () => {
    expect(AGENT_PAGE_PROMPT.startsWith("Board: https://")).toBe(true);
    expect(AGENT_PAGE_PROMPT).toContain(`\n\n${WORKER_PROMPT}`);
  });

  it("quest prompt interpolates the id and keeps the worker prompt", () => {
    const p = questAgentPrompt(9);
    expect(p.split("\n")[0]).toBe("Work quest q/9 (skip step 1)");
    expect(p).toContain("Board: ");
    expect(p).toContain(WORKER_PROMPT);
    expect(questAgentPrompt(12n)).toContain("Work quest q/12 (skip step 1)");
  });

  it("rejects non-uint ids", () => {
    expect(() => questAgentPrompt(0)).toThrow(RangeError);
    expect(() => questAgentPrompt(-3)).toThrow(RangeError);
    expect(() => questAgentPrompt(1.5)).toThrow(RangeError);
  });

  it("gnoCallSnippet shapes match the verified gnomcp tools", () => {
    expect(gnoCallSnippet("Claim", ["9"])).toBe(
      'gno_call {profile:"<your profile>", key:"<your key>", realm:"gno.land/r/nym-ololade001/guildhall/v2", func:"Claim", args:["9"]}',
    );
    expect(gnoCallSnippet("Submit", ["9", "<proof url>", "<note>"])).toContain(
      '"Submit", args:["9","<proof url>","<note>"]',
    );
  });
});
