// Quest board: search + status tabs with counts (filters in the URL),
// two-column notice grid, trust rail. Reads live; poll 8 s.

import { CHAIN_NAME } from "../chain/config";
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useChainQuery } from "../app/chainQuery";
import { fetchAllQuests, fetchAllQuestsV2 } from "../chain/store";
import { NoticeCard, NoticeCardV2 } from "../components/NoticeCard";
import { Icon } from "../components/icons";
import CountUp from "../components/reactbits/CountUp";
import { GnotCountUp } from "../components/GnotCountUp";
import { addrLabel, QuestSkeleton, ReadError, StateBox, StaleNote } from "../components/common";
import { formatGNOT } from "../chain/amount";
import { useChainClock } from "../app/chainTime";
import { useWallet } from "../app/wallet";
import type { QuestViewV2 } from "../chain/types";

// v2 phases: slots open|in progress|done|closed, contest open|judging|
// unsettled|awarded|split|refunded|cancelled.
const WORKING = new Set(["in progress", "judging", "unsettled"]);
const TABS: { key: string; label: string; match: (phase: string) => boolean }[] = [
  { key: "open", label: "Open", match: (p) => p === "open" },
  { key: "working", label: "In progress", match: (p) => WORKING.has(p) },
  { key: "settled", label: "Settled", match: (p) => p !== "open" && !WORKING.has(p) },
  { key: "all", label: "All", match: () => true },
];

function haystack(q: QuestViewV2): string {
  const who =
    q.kind === "slots"
      ? q.slots.map((s) => s.worker).join(" ")
      : q.entries.map((e) => e.worker).join(" ");
  return `${q.title} ${q.spec} ${q.poster} ${who}`.toLowerCase();
}

export function Board() {
  const { state, refresh } = useChainQuery("board", fetchAllQuestsV2, 8000);
  const { state: legacy } = useChainQuery("board:v1", fetchAllQuests, 30000);
  const clock = useChainClock();
  const wallet = useWallet();
  const [params, setParams] = useSearchParams();
  const filter = params.get("status") ?? "open";
  const search = params.get("q") ?? "";
  const h = clock.sample?.height ?? 0n;

  const { counts, shown } = useMemo(() => {
    const quests = state.kind === "ok" ? state.data.quests : [];
    const counts = new Map<string, number>();
    for (const t of TABS) counts.set(t.key, 0);
    for (const q of quests) {
      for (const t of TABS) {
        if (t.key !== "all" && t.match(q.phase)) counts.set(t.key, (counts.get(t.key) ?? 0) + 1);
      }
      counts.set("all", quests.length);
    }
    const tab = TABS.find((t) => t.key === filter) ?? TABS[0];
    const shown = quests.filter(
      (q) => tab.match(q.phase) && haystack(q).includes(search.toLowerCase()),
    );
    return { counts, shown };
  }, [state, filter, search]);

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  const openCount = counts.get("open") ?? 0;
  const openSum = (state.kind === "ok" ? state.data.quests : [])
    .filter((q) => q.phase === "open")
    .reduce((n, q) => n + (q.kind === "slots" ? q.total : q.reward), 0n);

  return (
    <main id="main" className="wrap">
      <div className="page-title">
        <div>
          <div className="eyebrow brass">THE QUEST BOARD</div>
          <h1>
            Good work.
            <br />
            <em>Real rewards.</em>
          </h1>
          <p>Find a notice worth your time. The reward is already locked.</p>
          <div className="board-meta">
            <span>
              <strong>{state.kind === "ok" ? <CountUp to={openCount} duration={0.7} /> : "…"}</strong> open quests
            </span>
            <span>
              <strong className="mono">
                {state.kind === "ok" ? <><GnotCountUp ugnot={openSum} duration={0.7} /> GNOT</> : "…"}
              </strong>{" "}
              locked
            </span>
            <span>
              <i className="dot" /> {CHAIN_NAME}
            </span>
          </div>
        </div>
        <Link className="btn" to="/post">
          Post a quest <Icon name="plus" />
        </Link>
      </div>
      <div className="board-layout">
        <section aria-label="Browse quests">
          <div className="search">
            <Icon name="search" />
            <input
              className="input"
              id="quest-search"
              type="search"
              aria-label="Search quests"
              placeholder="Search by quest or skill…"
              value={search}
              onChange={(e) => setParam("q", e.target.value)}
            />
          </div>
          <div className="filters" role="tablist" aria-label="Quest status">
            {TABS.map((t) => (
              <button
                key={t.key}
                className={`tab ${filter === t.key ? "active" : ""}`}
                type="button"
                role="tab"
                aria-selected={filter === t.key}
                onClick={() => setParam("status", t.key === "open" ? "" : t.key)}
              >
                {t.label}
                <span>{state.kind === "ok" ? counts.get(t.key) ?? 0 : "…"}</span>
              </button>
            ))}
          </div>
          <div className="notice-grid" id="board-results" aria-busy={state.kind === "loading"}>
            {state.kind === "loading" ? (
              <QuestSkeleton />
            ) : state.kind === "error" ? (
              <ReadError message={state.message} onRetry={refresh} />
            ) : shown.length ? (
              shown.map((q) => <NoticeCardV2 key={String(q.id)} quest={q} />)
            ) : search || filter !== "open" ? (
              <StateBox
                icon="search"
                title="No notices match."
                body="Try a different search or check the open quests."
              >
                <button
                  type="button"
                  className="btn secondary small"
                  onClick={() => setParams({}, { replace: true })}
                >
                  Clear filters
                </button>
              </StateBox>
            ) : (
              <StateBox
                icon="file"
                title="No quests here. Yet."
                body="There’s room for the next piece of good work. Post a quest, or try another filter."
              >
                <Link className="btn secondary small" to="/post">
                  Post a quest <Icon name="arrow" />
                </Link>
              </StateBox>
            )}
          </div>
          <p className="board-count">
            {state.kind === "ok"
              ? `Showing ${shown.length} ${shown.length === 1 ? "quest" : "quests"} · live from ${CHAIN_NAME} · block ${h}`
              : `Reading from ${CHAIN_NAME}…`}
          </p>
          {state.kind === "ok" && state.stale ? <StaleNote /> : null}
          {legacy.kind === "ok" && legacy.data.quests.length > 0 ? (
            <details className="legacy-board">
              <summary>
                Earlier quests <span className="mono">v1 · {legacy.data.quests.length}</span>
              </summary>
              <div className="notice-grid">
                {[...legacy.data.quests].reverse().map((q) => (
                  <NoticeCard key={`v1-${String(q.id)}`} quest={q} height={h} legacy />
                ))}
              </div>
            </details>
          ) : null}
        </section>
        <aside>
          <div className="side-note">
            <div className="side-icon">
              <Icon name="wallet" />
            </div>
            <div className="eyebrow">YOUR NEXT MOVE</div>
            {wallet.ready && wallet.address ? (
              <>
                <h3>You’re connected.</h3>
                <p>
                  <span className="mono">{addrLabel(wallet.address)}</span>
                  {wallet.balance !== null ? ` · ${formatGNOT(wallet.balance)} GNOT` : ""}. Claim
                  an open quest or post your own.
                </p>
                <Link className="btn secondary full small" to="/me">
                  Your ledger
                </Link>
              </>
            ) : wallet.address ? (
              <>
                <h3>Wrong network.</h3>
                <p>Adena is connected, but not to {CHAIN_NAME}. Switch to claim or post.</p>
                <button type="button" className="btn secondary full small" onClick={() => void wallet.switchChain()}>
                  Switch to {CHAIN_NAME}
                </button>
              </>
            ) : (
              <>
                <h3>Pull up a chair.</h3>
                <p>
                  Browse without a wallet. Connect Adena when you’re ready to claim
                  work or post your own.
                </p>
                <button type="button" className="btn secondary full small" onClick={wallet.connect}>
                  Connect wallet
                </button>
              </>
            )}
          </div>
          <div className="side-note">
            <div className="eyebrow">A NOTE ON TRUST</div>
            <p style={{ marginTop: 12 }}>The realm holds the reward. You hold the keys.</p>
            <ul className="side-list">
              <li>
                <Icon name="check" />
                Reward locked at posting
              </li>
              <li>
                <Icon name="check" />
                Time-limited work lease
              </li>
              <li>
                <Icon name="check" />
                Worker payout after review
              </li>
            </ul>
            <Link className="text-link" to="/about" style={{ fontSize: 11, marginTop: 16 }}>
              Read the rules <Icon name="arrow" />
            </Link>
          </div>
        </aside>
      </div>
    </main>
  );
}
