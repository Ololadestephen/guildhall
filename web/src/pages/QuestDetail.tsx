// Quest detail: journey rail, work/spec, proof, activity timeline with
// verified tx links, reward panel with eligibility-derived action (disabled —
// wallet lands in the write milestone).

import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { useChainQuery } from "../app/chainQuery";
import { useChainClock } from "../app/chainTime";
import { useWallet } from "../app/wallet";
import { fetchQuest } from "../chain/store";
import { isQuestIdParam } from "../chain/queries";
import { fetchRealmTxs, gnoscanRealmUrl, gnoscanTxUrl } from "../chain/indexer";
import {
  ContractStatus,
  canCancel,
  canClaimPayout,
  canSubmit,
  claimBlockReason,
  reviewEnd,
  statusAt,
} from "../chain/rules";
import { formatGNOT } from "../chain/amount";
import type { QuestView, RealmTx } from "../chain/types";
import { Icon } from "../components/icons";
import {
  NotConnectedBanner,
  QuestSkeleton,
  ReadError,
  StateBox,
  StatusPill,
  WorkerLink,
  addrLabel,
} from "../components/common";
import { ReviewHourglass } from "../components/ReviewHourglass";

const JOURNEY = ["Posted", "Claimed", "In review", "Paid"];

function journeyIndex(st: ContractStatus): number {
  switch (st) {
    case ContractStatus.Open:
      return 0;
    case ContractStatus.Claimed:
      return 1;
    case ContractStatus.Submitted:
      return 2;
    case ContractStatus.Paid:
      return 3;
    default:
      return 0;
  }
}

function estMinutes(blocks: bigint, blockSeconds: number): string {
  const mins = (Number(blocks) * blockSeconds) / 60;
  return `~${Math.max(1, Math.round(mins))} minutes`;
}

function Actions({ quest, st, h }: { quest: QuestView; st: ContractStatus; h: bigint }) {
  const wallet = useWallet();
  const me = wallet.address ?? "";
  const connect = (label: string) => (
    <button type="button" className="btn full" onClick={wallet.connect}>
      {label}
    </button>
  );

  if (st === ContractStatus.Paid) {
    return (
      <Link className="btn secondary full" to={quest.worker ? `/workers/${quest.worker}` : "/quests"}>
        View the guild ledger <Icon name="arrow" />
      </Link>
    );
  }
  if (st === ContractStatus.Cancelled || st === ContractStatus.Refunded) {
    return (
      <Link className="btn secondary full" to="/quests">
        Find another quest <Icon name="arrow" />
      </Link>
    );
  }
  if (!me) {
    // disconnected visitor — the label names the action they'd take
    if (st === ContractStatus.Open) return connect("Connect to claim");
    if (st === ContractStatus.Claimed) return connect("Connect to submit proof");
    return connect("Connect to continue");
  }
  // connected states (unreachable while wallet is a stub, kept for W2)
  if (st === ContractStatus.Open) {
    const why = claimBlockReason(quest, h, me);
    if (me === quest.poster) {
      return (
        <>
          <p className="terms-note">You posted this quest. A different account must claim it.</p>
          {canCancel(quest, h, me) ? (
            <button type="button" className="btn secondary full" disabled>
              Cancel &amp; refund reward
            </button>
          ) : null}
        </>
      );
    }
    return (
      <button type="button" className="btn full" disabled={why !== null} title={why ?? undefined}>
        Claim this quest <Icon name="arrow" />
      </button>
    );
  }
  if (st === ContractStatus.Claimed) {
    if (me === quest.worker && canSubmit(quest, h, me)) {
      return (
        <>
          <p className="terms-note">
            <strong>This notice is yours for now.</strong>
            <br />
            Submit your proof before the claim lease ends.
          </p>
          <a href="#proof-form" className="btn full">
            Add your proof <Icon name="arrow" />
          </a>
        </>
      );
    }
    return <p className="terms-note">The worker is building. Review actions become available after a submission.</p>;
  }
  if (st === ContractStatus.Submitted) {
    if (me === quest.poster) {
      return (
        <>
          <button type="button" className="btn green full" disabled>
            Accept &amp; pay {formatGNOT(quest.reward)} GNOT
          </button>
          <button type="button" className="btn secondary full" disabled>
            Request changes / reject
          </button>
        </>
      );
    }
    const can = me === quest.worker && canClaimPayout(quest, h, me);
    return (
      <>
        <button type="button" className={`btn full ${can ? "green" : ""}`} disabled={!can}>
          {can ? `Claim ${formatGNOT(quest.reward)} GNOT payout` : "Awaiting poster review"}
        </button>
        <p className="fine-print">
          {can
            ? "The deadline has passed. Claim your reward."
            : "You can claim the payout after the review window ends."}
        </p>
      </>
    );
  }
  return null;
}

export function QuestDetail() {
  const { id: raw = "" } = useParams();
  const valid = isQuestIdParam(raw);
  const id = valid ? Number(raw) : -1;
  const clock = useChainClock();
  const wallet = useWallet();
  const h = clock.sample?.height ?? 0n;

  const { state, refresh } = useChainQuery<QuestView | null>(
    `quest:${valid ? id : "bad"}`,
    () => fetchQuest(valid ? id : -1),
    8000,
  );
  const { state: txState } = useChainQuery<RealmTx[]>("txs", fetchRealmTxs, 30000);

  const questTxs = useMemo(() => {
    if (txState.kind !== "ok") return [];
    return txState.data.filter((t) => t.questId === id);
  }, [txState, id]);

  const quest = state.kind === "ok" ? state.data : null;
  const st = quest ? statusAt(quest, h) : null;

  if (!valid) {
    return (
      <main id="main" className="wrap">
        <div className="page-title">
          <div>
            <div className="eyebrow">QUEST NOT FOUND</div>
            <h1>A missing notice.</h1>
          </div>
        </div>
        <StateBox icon="file" title="This quest isn’t on the board" body="Check the quest number or choose another notice.">
          <Link to="/quests" className="btn secondary" style={{ marginTop: 22 }}>
            Back to the board
          </Link>
        </StateBox>
      </main>
    );
  }

  return (
    <main id="main" className="wrap">
      <div className="breadcrumb">
        <Link to="/quests">Quest board</Link>
        <Icon name="chevron" />
        <span className="mono">q/{id}</span>
      </div>
      {state.kind === "loading" ? (
        <QuestSkeleton label="quest" />
      ) : state.kind === "error" ? (
        <ReadError message={state.message} onRetry={refresh} />
      ) : !quest || st === null ? (
        <>
          <div className="page-title">
            <div>
              <div className="eyebrow">QUEST NOT FOUND</div>
              <h1>A missing notice.</h1>
            </div>
          </div>
          <StateBox icon="file" title="This quest isn’t on the board" body="Check the quest number or choose another notice.">
            <Link to="/quests" className="btn secondary" style={{ marginTop: 22 }}>
              Back to the board
            </Link>
          </StateBox>
        </>
      ) : (
        <>
          <div className="page-title">
            <div className="quest-title">
              <div className="quest-topline">
                <StatusPill status={st} />
                <span className="mono">QUEST {String(quest.id).padStart(3, "0")}</span>
              </div>
              <h1>{quest.title}</h1>
              <p>
                Posted by <WorkerLink address={quest.poster}>{addrLabel(quest.poster)}</WorkerLink> ·
                Onyx testnet
              </p>
            </div>
          </div>
          {wallet.status === "disconnected" && st !== ContractStatus.Paid ? <NotConnectedBanner /> : null}
          <div className="quest-layout">
            <article className="quest-body">
              <div className="journey" aria-label="Quest progress">
                {JOURNEY.map((t, i) => {
                  const idx = journeyIndex(st);
                  const closed = st === ContractStatus.Cancelled || st === ContractStatus.Refunded;
                  return (
                    <div
                      key={t}
                      className={`journey-step ${!closed && i < idx ? "done" : !closed && i === idx ? "current" : ""}`}
                    >
                      <span className="journey-num">{!closed && i < idx ? "✓" : i + 1}</span>
                      {t}
                    </div>
                  );
                })}
              </div>
              {st === ContractStatus.Paid ? (
                <div className="paid-panel">
                  <div className="wax">Paid</div>
                  <div>
                    <h3>A fair day’s work.</h3>
                    <p>
                      <strong className="mono">+{formatGNOT(quest.reward)} GNOT</strong> released to
                      the worker{quest.autoPaid ? " — automatically, after the poster’s silence" : ""}.
                    </p>
                  </div>
                </div>
              ) : null}
              {st === ContractStatus.Submitted ? <ReviewHourglass quest={quest} /> : null}
              {st === ContractStatus.Cancelled || st === ContractStatus.Refunded ? (
                <div className="callout">
                  <Icon name="alert" />
                  <p>
                    <strong>{st === ContractStatus.Cancelled ? "This quest was cancelled." : "This quest was refunded."}</strong>
                    <br />
                    The reward was returned to the poster. No payout was made to a worker.
                  </p>
                </div>
              ) : null}
              <h3>The work</h3>
              <p>{quest.spec}</p>
              {st === ContractStatus.Submitted || st === ContractStatus.Paid ? (
                <div className="proof-box">
                  <div className="eyebrow">WORKER SUBMISSION</div>
                  <h3 style={{ marginTop: 10 }}>Proof of work</h3>
                  {quest.proofURL ? (
                    <>
                      <a
                        className="proof-url"
                        href={quest.proofURL}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                      >
                        {quest.proofURL} ↗
                      </a>
                      {quest.note ? <p>{quest.note}</p> : null}
                    </>
                  ) : (
                    <p style={{ marginTop: 12 }}>Proof details are recorded on the realm.</p>
                  )}
                  <div className="line" />
                  <div className="detail-row">
                    <span>Worker</span>
                    {quest.worker ? <WorkerLink address={quest.worker} /> : <span className="mono">—</span>}
                  </div>
                </div>
              ) : null}
              <h3>The fine print, in plain words.</h3>
              <p>
                Claiming reserves this quest for about {estMinutes(quest.leaseBlocks, clock.blockSeconds)}{" "}
                ({String(quest.leaseBlocks)} blocks). Submit before the lease ends. Once proof is
                submitted, the poster cannot refund the reward.
              </p>
              <div className="callout">
                <Icon name="shield" />
                <p>
                  <strong>Quiet poster? You still have a path to payment.</strong>
                  <br />
                  The poster can accept at any time. They can reject until the review window ends;
                  after it ends, the worker can call ClaimPayout — whichever lands first wins.
                </p>
              </div>
              <section className="activity">
                <div className="eyebrow">QUEST ACTIVITY</div>
                {[...quest.history].reverse().map((e, i) => {
                  const tx = questTxs.find((t) => t.height === Number(e.height));
                  return (
                    <div className="activity-row" key={i}>
                      <span className="activity-dot" />
                      <div>
                        {e.action}
                        {e.detail ? ` — ${e.detail}` : ""}
                        <small>
                          block {String(e.height)}
                          {tx ? (
                            <>
                              {" · "}
                              <a href={gnoscanTxUrl(tx.hash)} target="_blank" rel="noopener noreferrer">
                                view tx <Icon name="external" />
                              </a>
                            </>
                          ) : null}
                        </small>
                      </div>
                    </div>
                  );
                })}
                {questTxs.length > 0 ? null : quest.history.length === 0 ? (
                  <p className="access-note">No recorded activity yet.</p>
                ) : null}
              </section>
            </article>
            <aside className="reward-panel">
              <div className="eyebrow brass">{st === ContractStatus.Paid ? "REWARD RELEASED" : "THE REWARD"}</div>
              <div className="amount">
                {formatGNOT(quest.reward)}
                <small> GNOT</small>
              </div>
              <p>
                {st === ContractStatus.Paid
                  ? "Paid from the realm to the worker."
                  : st === ContractStatus.Cancelled || st === ContractStatus.Refunded
                    ? "Returned to the poster."
                    : "Locked in the realm, ready for the work."}
              </p>
              <div className="line" />
              <div className="detail-row">
                <span>Status</span>
                <StatusPill status={st} />
              </div>
              <div className="detail-row">
                <span>Network</span>
                <b>Onyx testnet</b>
              </div>
              <div className="detail-row">
                <span>Claim lease</span>
                <b>
                  {estMinutes(quest.leaseBlocks, clock.blockSeconds)}{" "}
                  <span className="mono">/ {String(quest.leaseBlocks)} blocks</span>
                </b>
              </div>
              {st === ContractStatus.Submitted ? (
                <div className="detail-row">
                  <span>Review ends</span>
                  <b>
                    <span className="mono">block {String(reviewEnd(quest))}</span>
                  </b>
                </div>
              ) : null}
              <div className="line" />
              <Actions quest={quest} st={st} h={h} />
              <p className="fine-print">
                {wallet.status === "disconnected"
                  ? "Connect Adena to sign. Browsing is always free."
                  : ""}
              </p>
              {st === ContractStatus.Paid ? (
                <div style={{ textAlign: "center", marginTop: 19 }}>
                  <a className="text-link" href={gnoscanRealmUrl()} target="_blank" rel="noopener noreferrer">
                    Open realm on Gnoscan <Icon name="external" />
                  </a>
                </div>
              ) : null}
            </aside>
          </div>
        </>
      )}
    </main>
  );
}
