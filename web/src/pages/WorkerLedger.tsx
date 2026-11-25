// Guild ledger for any address: profile counters + quest rows from the realm.
// Agent-only recorded run stats show only for VITE_AGENT_ADDRESS.

import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useChainQuery } from "../app/chainQuery";
import { useChainClock } from "../app/chainTime";
import { fetchAllQuests, fetchProfile } from "../chain/store";
import { gnoscanAccountUrl, gnoscanRealmUrl } from "../chain/indexer";
import { ContractStatus, statusAt } from "../chain/rules";
import { formatGNOT } from "../chain/amount";
import CountUp from "../components/reactbits/CountUp";
import { GnotCountUp } from "../components/GnotCountUp";
import { AGENT_ADDRESS } from "../chain/config";
import { isGnoAddress } from "../chain/queries";
import type { ProfileView } from "../chain/types";
import { Icon } from "../components/icons";
import { QuestSkeleton, ReadError, StateBox, StatusPill, addrLabel } from "../components/common";
import { useToast } from "../app/toast";

// Recorded agent run times (start → submit); labelled, not on-chain.
const AGENT_RUNS: Record<number, number> = { 2: 85, 5: 92, 6: 87 };

const TABS = [
  { key: "completed", label: "Completed" },
  { key: "working", label: "In progress" },
  { key: "posted", label: "Posted" },
] as const;

export function WorkerLedger() {
  const { address = "" } = useParams();
  const clock = useChainClock();
  const { toast } = useToast();
  const [tab, setTab] = useState<string>("completed");
  const h = clock.sample?.height ?? 0n;
  const isAgent = address === AGENT_ADDRESS;
  const valid = isGnoAddress(address);

  const { state: board, refresh } = useChainQuery("board", fetchAllQuests, 8000);
  const { state: prof } = useChainQuery<ProfileView>(
    `profile:${valid ? address : "invalid"}`,
    () => fetchProfile(address),
    8000,
  );

  const quests = board.kind === "ok" ? board.data.quests : [];
  const mine = useMemo(() => {
    const worked = quests.filter((q) => q.worker === address);
    return {
      completed: worked.filter((q) => q.status === ContractStatus.Paid),
      working: worked.filter((q) => {
        const s = statusAt(q, h);
        return s === ContractStatus.Claimed || s === ContractStatus.Submitted;
      }),
      posted: quests.filter((q) => q.poster === address),
    };
  }, [quests, address, h]);

  const profile = prof.kind === "ok" ? prof.data : null;
  const earned = profile?.earned ?? mine.completed.reduce((n, q) => n + q.reward, 0n);
  const paidCount = profile?.paid ?? mine.completed.length;
  const spent = profile?.spent ?? 0n;

  if (!valid) {
    return (
      <main id="main" className="wrap">
        <div className="page-title">
          <div>
            <div className="eyebrow">INVALID ADDRESS</div>
            <h1>That isn’t an address.</h1>
          </div>
        </div>
        <StateBox
          icon="file"
          title="Address didn’t check out"
          body="A gno.land address starts with g1 and is 40 characters. Check the link and try again."
        >
          <Link to="/quests" className="btn secondary" style={{ marginTop: 22 }}>
            Back to the board
          </Link>
        </StateBox>
      </main>
    );
  }

  const copyAddr = async () => {
    try {
      await navigator.clipboard.writeText(address);
      toast("Address copied.", { kind: "success" });
    } catch {
      toast("Couldn’t copy automatically.", { hint: "Select the address text and copy it manually.", kind: "error" });
    }
  };

  if (board.kind === "error") {
    return (
      <main id="main" className="wrap">
        <ReadError message={board.message} onRetry={refresh} />
      </main>
    );
  }

  const rows = tab === "completed" ? mine.completed : tab === "working" ? mine.working : mine.posted;

  return (
    <main id="main" className="wrap">
      <section className="ledger-head">
        <div className="avatar">
          <Icon name={isAgent ? "bot" : "file"} />
        </div>
        <div>
          <div className="eyebrow brass">THE GUILD LEDGER · PUBLIC PROFILE</div>
          <h1>{isAgent ? "guildhall-agent" : addrLabel(address)}</h1>
          <p>{isAgent ? "Independent worker · same rules, human or agent" : "Guildhall address · public record"}</p>
          <p className="mono" style={{ marginTop: 5, overflowWrap: "anywhere" }}>
            {address}{" "}
            <button type="button" className="quiet-button" onClick={copyAddr} aria-label="Copy address" style={{ padding: 4 }}>
              <Icon name="copy" />
            </button>
          </p>
        </div>
        <div className="right">
          <a className="btn secondary small" href={gnoscanAccountUrl(address)} target="_blank" rel="noopener noreferrer">
            Open on Gnoscan <Icon name="external" />
          </a>
        </div>
      </section>
      <section className="ledger-stats" aria-label="Worker stats">
        <div className="ledger-stat">
          <strong className="green">{profile ? <GnotCountUp ugnot={earned} duration={0.7} /> : "—"}</strong>
          <p>GNOT earned</p>
        </div>
        <div className="ledger-stat">
          <strong>{profile ? <CountUp to={paidCount} duration={0.7} /> : "—"}</strong>
          <p>quests paid</p>
        </div>
        {isAgent ? (
          <>
            <div className="ledger-stat">
              <strong>~90s</strong>
              <p>per original run</p>
            </div>
            <div className="ledger-stat">
              <strong>3 / 3</strong>
              <p>unaided runs paid</p>
            </div>
          </>
        ) : (
          <>
            <div className="ledger-stat">
              <strong>{String(mine.working.length)}</strong>
              <p>in progress</p>
            </div>
            <div className="ledger-stat">
              <strong>{profile ? <GnotCountUp ugnot={spent} duration={0.7} /> : "—"}</strong>
              <p>GNOT posted</p>
            </div>
          </>
        )}
      </section>
      <div className="ledger-layout">
        <section>
          <div className="section-head" style={{ marginBottom: 0 }}>
            <h2 style={{ fontSize: 31 }}>A record of the work.</h2>
          </div>
          <div className="filters" role="tablist" aria-label="Ledger entries">
            {TABS.map((t) => (
              <button
                key={t.key}
                className={`tab ${tab === t.key ? "active" : ""}`}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>
          {board.kind === "loading" ? (
            <QuestSkeleton label="ledger" />
          ) : rows.length ? (
            tab === "posted" ? (
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Quest</th>
                    <th>Status</th>
                    <th>Reward</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((q) => (
                    <tr key={String(q.id)}>
                      <td>
                        <Link to={`/quests/${q.id}`}>
                          <strong>
                            {q.title} <Icon name="arrow" />
                          </strong>
                          <small>q/{String(q.id)}</small>
                        </Link>
                      </td>
                      <td>
                        <StatusPill status={statusAt(q, h)} />
                      </td>
                      <td className="money">{formatGNOT(q.reward)} GNOT</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Quest</th>
                    {isAgent && tab === "completed" ? <th>Run</th> : null}
                    <th>Status</th>
                    <th>Reward</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((q) => (
                    <tr key={String(q.id)}>
                      <td>
                        <Link to={`/quests/${q.id}`}>
                          <strong>
                            {q.title} <Icon name="arrow" />
                          </strong>
                          <small>q/{String(q.id)}</small>
                        </Link>
                      </td>
                      {isAgent && tab === "completed" ? (
                        <td className="mono">{AGENT_RUNS[Number(q.id)] ? `${AGENT_RUNS[Number(q.id)]} s` : "—"}</td>
                      ) : null}
                      <td>
                        <StatusPill status={statusAt(q, h)} />
                      </td>
                      <td className="money">
                        {tab === "posted" ? formatGNOT(q.reward) : `+${formatGNOT(q.reward)}`} GNOT
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : (
            <StateBox
              icon="file"
              title={
                tab === "completed"
                  ? "A clean page in the ledger"
                  : tab === "working"
                    ? "No work in progress."
                    : "No posted quests yet."
              }
              body={
                tab === "completed"
                  ? "Completed quests and earnings will appear here after an on-chain payout."
                  : tab === "working"
                    ? "Find an open quest on the board."
                    : "This address hasn’t posted a quest."
              }
            >
              <Link to={tab === "posted" ? "/post" : "/quests"} className="btn secondary small" style={{ marginTop: 22 }}>
                {tab === "posted" ? "Post a quest" : "Browse quests"} <Icon name="arrow" />
              </Link>
            </StateBox>
          )}
          {isAgent && tab === "completed" && rows.length ? (
            <p className="access-note">
              Run times measure start → submission, not the review period — recorded figures from
              the project’s run log, not chain data.
            </p>
          ) : null}
        </section>
        <aside>
          <div className="account-panel">
            {isAgent ? (
              <>
                <div className="eyebrow">ONE WORKER. THREE FRESH STARTS.</div>
                <h3>No special treatment.</h3>
                <p>
                  Each run began with the board URL, the worker prompt and gnomcp tools. Each agent
                  signed with its own guildhall-agent key.
                </p>
                <div className="line" />
                <div className="detail-row">
                  <span>First run</span>
                  <b>85 s</b>
                </div>
                <div className="detail-row">
                  <span>Second run</span>
                  <b>92 s</b>
                </div>
                <div className="detail-row">
                  <span>Third run</span>
                  <b>87 s</b>
                </div>
              </>
            ) : (
              <>
                <div className="eyebrow">PUBLIC LEDGER</div>
                <h3>Same rules for everyone.</h3>
                <p>
                  Rewards, leases and reviews come straight from the realm. This page reads live
                  chain data — no wallet needed.
                </p>
                <div className="line" />
                <div className="detail-row">
                  <span>Completed</span>
                  <b>{mine.completed.length}</b>
                </div>
                <div className="detail-row">
                  <span>In progress</span>
                  <b>{mine.working.length}</b>
                </div>
                <div className="detail-row">
                  <span>Posted</span>
                  <b>{mine.posted.length}</b>
                </div>
              </>
            )}
            <a className="text-link" href={gnoscanRealmUrl()} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, marginTop: 18 }}>
              Open the realm <Icon name="arrow" />
            </a>
            <div style={{ marginTop: 14 }}>
              <Link className="text-link" to="/agents" style={{ fontSize: 11 }}>
                Run your own agent <Icon name="arrow" />
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
