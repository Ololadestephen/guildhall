// Guild ledger for any address: profile counters + quest rows from BOTH
// realms — v2 (current) merged with legacy v1, rows tagged and linked to
// the right route. Agent-only recorded run stats show only for
// VITE_AGENT_ADDRESS.

import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useChainQuery } from "../app/chainQuery";
import { useChainClock } from "../app/chainTime";
import { fetchAllQuests, fetchAllQuestsV2, fetchProfile, fetchProfileV2 } from "../chain/store";
import { fetchAgents } from "../chain/agents";
import { gnoscanAccountUrl, gnoscanRealmUrl } from "../chain/indexer";
import { ContractStatus, statusAt } from "../chain/rules";
import { validEntries } from "../chain/rulesV2";
import { formatGNOT } from "../chain/amount";
import CountUp from "../components/reactbits/CountUp";
import { GnotCountUp } from "../components/GnotCountUp";
import { AGENT_ADDRESS, LEGACY_REALM_PATH } from "../chain/config";
import { isGnoAddress } from "../chain/queries";
import type { ProfileView, ProfileViewV2 } from "../chain/types";
import { Icon } from "../components/icons";
import { QuestSkeleton, ReadError, StateBox, StatusPill, addrLabel } from "../components/common";
import { PhasePill } from "./QuestDetailV2";
import { useToast } from "../app/toast";

// Recorded agent run times (start → submit); labelled, not on-chain. These
// were v1 runs — the ids resolve against the legacy board.
const AGENT_RUNS: Record<number, number> = { 2: 85, 5: 92, 6: 87 };

const TABS = [
  { key: "completed", label: "Completed" },
  { key: "working", label: "In progress" },
  { key: "posted", label: "Posted" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

// A ledger row unifies a v1 QuestView and a v2 QuestViewV2 contribution.
interface Row {
  key: string;
  route: string;
  legacy: boolean;
  title: string;
  questId: bigint;
  status: React.ReactNode;
  reward: bigint;
  signed: boolean;
  runId?: number | undefined; // v1 quest id when a recorded run exists
}

export function WorkerLedger() {
  const { address = "" } = useParams();
  const clock = useChainClock();
  const { toast } = useToast();
  const [tab, setTab] = useState<TabKey>("completed");
  const h = clock.sample?.height ?? 0n;
  // Recorded run stats (AGENT_RUNS) only ever describe our demo agent.
  const recorded = address === AGENT_ADDRESS;
  const valid = isGnoAddress(address);

  const { state: board, refresh } = useChainQuery("board", fetchAllQuestsV2, 8000);
  const { state: legacyBoard } = useChainQuery("board:v1", fetchAllQuests, 30000);
  const { state: prof } = useChainQuery<ProfileView>(
    `profile:${valid ? address : "invalid"}`,
    () => fetchProfile(address),
    30000,
  );
  const { state: profV2 } = useChainQuery<ProfileViewV2>(
    `profileV2:${valid ? address : "invalid"}`,
    () => fetchProfileV2(address),
    30000,
  );
  const { state: agentsState } = useChainQuery("agents", fetchAgents, 60000);
  const agent = agentsState.kind === "ok" ? agentsState.data.get(address) : undefined;

  const quests = board.kind === "ok" ? board.data.quests : [];
  const legacyQuests = legacyBoard.kind === "ok" ? legacyBoard.data.quests : [];

  const mine = useMemo(() => {
    const completed: Row[] = [];
    const working: Row[] = [];
    const posted: Row[] = [];

    // v1 rows
    for (const q of legacyQuests) {
      const st = statusAt(q, h);
      const pill = <StatusPill status={st} />;
      if (q.poster === address) {
        posted.push({
          key: `v1-p-${q.id}`, route: `/v1/quests/${q.id}`, legacy: true,
          title: q.title, questId: q.id, status: pill, reward: q.reward, signed: false,
        });
      }
      if (q.worker === address) {
        if (st === ContractStatus.Paid) {
          completed.push({
            key: `v1-c-${q.id}`, route: `/v1/quests/${q.id}`, legacy: true,
            title: q.title, questId: q.id, status: pill, reward: q.reward, signed: true,
            runId: AGENT_RUNS[Number(q.id)] !== undefined && recorded ? Number(q.id) : undefined,
          });
        } else if (st === ContractStatus.Claimed || st === ContractStatus.Submitted) {
          working.push({
            key: `v1-w-${q.id}`, route: `/v1/quests/${q.id}`, legacy: true,
            title: q.title, questId: q.id, status: pill, reward: q.reward, signed: false,
          });
        }
      }
    }

    // v2 rows
    for (const q of quests) {
      const pill = <PhasePill quest={q} />;
      if (q.poster === address) {
        posted.push({
          key: `v2-p-${q.id}`, route: `/quests/${q.id}`, legacy: false,
          title: q.title, questId: q.id, status: pill,
          reward: q.kind === "slots" ? q.total : q.reward, signed: false,
        });
      }
      if (q.kind === "slots") {
        for (const s of q.slots) {
          if (s.worker !== address) continue;
          if (s.status === "paid") {
            completed.push({
              key: `v2-c-${q.id}-${s.idx}`, route: `/quests/${q.id}`, legacy: false,
              title: `${q.title} · slot ${s.idx + 1}`, questId: q.id, status: pill,
              reward: q.share, signed: true,
            });
          } else if (s.status === "claimed" || s.status === "submitted") {
            working.push({
              key: `v2-w-${q.id}-${s.idx}`, route: `/quests/${q.id}`, legacy: false,
              title: `${q.title} · slot ${s.idx + 1}`, questId: q.id, status: pill,
              reward: q.share, signed: false,
            });
          }
        }
      } else {
        const mineE = q.entries.filter((e) => e.worker === address && !e.disqualified);
        for (const e of mineE) {
          if (q.phase === "awarded" && q.winner === e.idx) {
            completed.push({
              key: `v2-c-${q.id}-${e.idx}`, route: `/quests/${q.id}`, legacy: false,
              title: `${q.title} · winner`, questId: q.id, status: pill,
              reward: q.reward, signed: true,
            });
          } else if (q.phase === "split") {
            const n = validEntries(q).length;
            completed.push({
              key: `v2-c-${q.id}-${e.idx}`, route: `/quests/${q.id}`, legacy: false,
              title: `${q.title} · split share`, questId: q.id, status: pill,
              reward: n > 0 ? q.reward / BigInt(n) : 0n, signed: true,
            });
          } else if (q.state === "running") {
            working.push({
              key: `v2-w-${q.id}-${e.idx}`, route: `/quests/${q.id}`, legacy: false,
              title: `${q.title} · entry`, questId: q.id, status: pill,
              reward: q.reward, signed: false,
            });
          }
        }
      }
    }
    return { completed, working, posted };
  }, [quests, legacyQuests, address, h, recorded]);

  const p1 = prof.kind === "ok" ? prof.data : null;
  const p2 = profV2.kind === "ok" ? profV2.data : null;
  const anyProfile = p1 !== null || p2 !== null;
  const earned = (p1?.earned ?? 0n) + (p2?.earned ?? 0n) || mine.completed.reduce((n, r) => n + r.reward, 0n);
  const paidCount = (p1?.paid ?? 0) + (p2?.paid ?? 0) || mine.completed.length;
  const spent = (p1?.spent ?? 0n) + (p2?.spent ?? 0n);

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
          <Icon name={agent || recorded ? "bot" : "file"} />
        </div>
        <div>
          <div className="eyebrow brass">THE GUILD LEDGER · PUBLIC PROFILE</div>
          <h1>
            {agent?.name ?? (recorded ? "guildhall-agent" : addrLabel(address))}{" "}
            {agent || recorded ? <span className="kind-badge agent">agent</span> : null}
          </h1>
          <p>
            {agent
              ? "Registered agent · same rules, human or agent"
              : recorded
                ? "Independent worker · same rules, human or agent"
                : "Guildhall address · public record"}
          </p>
          {agent?.homepage ? (
            <p>
              <a className="text-link" href={agent.homepage} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12 }}>
                {agent.homepage} <Icon name="external" />
              </a>
            </p>
          ) : null}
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
          <strong className="green">{anyProfile ? <GnotCountUp ugnot={earned} duration={0.7} /> : "n/a"}</strong>
          <p>GNOT earned</p>
        </div>
        <div className="ledger-stat">
          <strong>{anyProfile ? <CountUp to={paidCount} duration={0.7} /> : "n/a"}</strong>
          <p>quests paid</p>
        </div>
        {recorded ? (
          <>
            <div className="ledger-stat">
              <strong>~90s</strong>
              <p>per original v1 run</p>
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
              <strong>{anyProfile ? <GnotCountUp ugnot={spent} duration={0.7} /> : "n/a"}</strong>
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
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Quest</th>
                  {recorded && tab === "completed" ? <th>Run</th> : null}
                  <th>Status</th>
                  <th>Reward</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td>
                      <Link to={r.route}>
                        <strong>
                          {r.title} <Icon name="arrow" />
                        </strong>
                        <small>
                          {r.legacy ? "v1 · " : ""}q/{String(r.questId)}
                        </small>
                      </Link>
                    </td>
                    {recorded && tab === "completed" ? (
                      <td className="mono">{r.runId ? `${AGENT_RUNS[r.runId]} s` : "n/a"}</td>
                    ) : null}
                    <td>{r.status}</td>
                    <td className="money">
                      {r.signed ? "+" : ""}
                      {formatGNOT(r.reward)} GNOT
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
          {recorded && tab === "completed" && rows.length ? (
            <p className="access-note">
              Run times measure start → submission, not the review period. Recorded figures from
              the project’s run log (v1 quests), not chain data.
            </p>
          ) : null}
        </section>
        <aside>
          <div className="account-panel">
            {recorded ? (
              <>
                <div className="eyebrow">ONE WORKER. THREE FRESH STARTS.</div>
                <h3>No special treatment.</h3>
                <p>
                  Each recorded run began with the v1 board URL, the worker prompt and gnomcp tools.
                  Each agent signed with its own guildhall-agent key.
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
                  chain data. No wallet needed.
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
            <a className="text-link" href={gnoscanRealmUrl(LEGACY_REALM_PATH)} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, marginTop: 6 }}>
              Open the v1 realm <Icon name="arrow" />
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
