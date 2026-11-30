// Legacy v1 quest detail (/v1/q/:id) — reads and writes the v1 realm
// (gno.land/r/nym-ololade001/guildhall/v1) which stays live. The current
// realm's quest page is QuestDetailV2.

import { useCallback, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useChainQuery } from "../app/chainQuery";
import { useChainClock } from "../app/chainTime";
import { useWallet } from "../app/wallet";
import { useToast } from "../app/toast";
import { fetchQuest } from "../chain/store";
import { isQuestIdParam } from "../chain/queries";
import {
  fetchRealmTxs,
  gnoscanRealmUrl,
  gnoscanTxUrl,
  payoutTxFor,
  txAtHeight,
} from "../chain/indexer";
import {
  ContractStatus,
  MaxNote,
  MaxURL,
  byteLen,
  canAccept,
  canCancel,
  canClaimPayout,
  canRefund,
  canReject,
  canSubmit,
  claimBlockReason,
  submitBlockReason,
  reviewEnd,
  statusAt,
} from "../chain/rules";
import { fetchChainTime } from "../chain/height";
import { CHAIN_NAME, LEGACY_REALM_PATH } from "../chain/config";
import {
  gnoCallSnippet,
  questAgentPrompt,
  LEGACY_BOARD_LINE,
  LEGACY_WORKER_PROMPT,
} from "../chain/agentPrompt";
import { formatGNOT } from "../chain/amount";
import type { QuestView, RealmTx } from "../chain/types";
import { Icon } from "../components/icons";
import AnimatedList, { type AnimatedListItem } from "../components/reactbits/AnimatedList";
import SpotlightCard from "../components/reactbits/SpotlightCard";
import { GnotCountUp } from "../components/GnotCountUp";
import {
  NotConnectedBanner,
  ReadError,
  StateBox,
  StatusPill,
  WorkerLink,
  addrLabel,
} from "../components/common";
import { CodeBlock } from "../components/common";
import { ReviewHourglass } from "../components/ReviewHourglass";
import { TransactionDialog, type TxRequest } from "../components/TransactionDialog";
import {
  buildAccept,
  buildCancel,
  buildClaim,
  buildClaimPayout,
  buildRefund,
  buildReject,
  buildSubmit,
} from "../wallet/tx";

const JOURNEY = ["Posted", "Claimed", "In review", "Paid"];

type TxKind = "claim" | "submit" | "accept" | "reject" | "payout" | "refund" | "cancel";

function journeyIndex(st: ContractStatus): number {
  switch (st) {
    case ContractStatus.Open:
      return 0;
    case ContractStatus.Claimed:
      return 1;
    case ContractStatus.Submitted:
      return 2;
    case ContractStatus.Paid:
      return JOURNEY.length; // every step done — Paid is the terminal state
    default:
      return 0;
  }
}

function estMinutes(blocks: bigint, blockSeconds: number): string {
  const mins = (Number(blocks) * blockSeconds) / 60;
  return `~${Math.max(1, Math.round(mins))} minutes`;
}

// The paid moment: React Bits CountUp drives the display while the reward
// counts up; the settled text is the bigint-exact formatGNOT. Reduced motion
// jumps straight to the final value inside CountUp.
function PaidAmount({ value, play }: { value: bigint; play: boolean }) {
  if (!play) {
    return (
      <>
        {formatGNOT(value)}
        <small> GNOT</small>
      </>
    );
  }
  return (
    <>
      <GnotCountUp ugnot={value} duration={0.65} />
      <small> GNOT</small>
    </>
  );
}

function AgentCard({ quest, st, h }: { quest: QuestView; st: ContractStatus; h: bigint }) {
  const workable = st === ContractStatus.Open && h < quest.deadline;
  return (
    <details className="agent-card">
      <summary>Have an agent work this quest</summary>
      {workable ? (
        <>
          <p>Give your agent this prompt, or wire the calls yourself:</p>
          <CodeBlock
            code={questAgentPrompt(quest.id, LEGACY_WORKER_PROMPT, LEGACY_BOARD_LINE)}
            label="Copy prompt"
            wrap
          />
          <div className="agent-calls mono">
            <code>{gnoCallSnippet("Claim", [String(quest.id)], LEGACY_REALM_PATH)}</code>
            <code>{gnoCallSnippet("Submit", [String(quest.id), "<proof url>", "<note>"], LEGACY_REALM_PATH)}</code>
            <code>{gnoCallSnippet("ClaimPayout", [String(quest.id)], LEGACY_REALM_PATH)}</code>
          </div>
        </>
      ) : (
        <p>This quest isn't open for work right now.</p>
      )}
      <Link className="text-link" to="/agents">
        Agent setup <Icon name="arrow" />
      </Link>
    </details>
  );
}

function Actions({
  quest,
  st,
  h,
  openTx,
}: {
  quest: QuestView;
  st: ContractStatus;
  h: bigint;
  openTx: (kind: TxKind) => void;
}) {
  const wallet = useWallet();
  const me = wallet.address ?? "";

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
  if (!wallet.ready) {
    if (wallet.status === "wrong-chain") {
      return (
        <button type="button" className="btn full" onClick={() => void wallet.switchChain()}>
          Switch to {CHAIN_NAME}
        </button>
      );
    }
    if (st === ContractStatus.Open) {
      return (
        <button type="button" className="btn full" onClick={wallet.connect}>
          {me === quest.poster ? "Connect to manage" : "Connect to claim"}
        </button>
      );
    }
    if (st === ContractStatus.Claimed) {
      return (
        <button type="button" className="btn full" onClick={wallet.connect}>
          Connect to submit proof
        </button>
      );
    }
    return (
      <button type="button" className="btn full" onClick={wallet.connect}>
        Connect to continue
      </button>
    );
  }
  if (st === ContractStatus.Open) {
    const why = claimBlockReason(quest, h, me);
    if (me === quest.poster) {
      return (
        <>
          <p className="terms-note">You posted this quest. A different account must claim it.</p>
          {canCancel(quest, h, me) ? (
            <button type="button" className="btn secondary full" onClick={() => openTx("cancel")}>
              Cancel &amp; refund reward
            </button>
          ) : null}
          {canRefund(quest, h, me) ? (
            <button type="button" className="btn secondary full" onClick={() => openTx("refund")}>
              Refund {formatGNOT(quest.reward)} GNOT
            </button>
          ) : null}
        </>
      );
    }
    return (
      <button
        type="button"
        className="btn full"
        disabled={why !== null}
        title={why ?? undefined}
        onClick={() => openTx("claim")}
      >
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
          <a
            href="#proof-form"
            className="btn full"
            onClick={(e) => {
              e.preventDefault();
              document.getElementById("proof-form")?.scrollIntoView({ behavior: "smooth" });
              document.getElementById("proof-url")?.focus();
            }}
          >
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
          <button type="button" className="btn green full" onClick={() => openTx("accept")}>
            Accept &amp; pay {formatGNOT(quest.reward)} GNOT
          </button>
          {canReject(quest, h, me) ? (
            <button type="button" className="btn secondary full" onClick={() => openTx("reject")}>
              Request changes / reject
            </button>
          ) : (
            <p className="fine-print">The review window has closed — the worker can claim the payout.</p>
          )}
        </>
      );
    }
    const can = me === quest.worker && canClaimPayout(quest, h, me);
    return (
      <>
        <button
          type="button"
          className={`btn full ${can ? "green" : ""}`}
          disabled={!can}
          onClick={() => openTx("payout")}
        >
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

export function LegacyQuestDetail() {
  const { id: raw = "" } = useParams();
  const valid = isQuestIdParam(raw);
  const id = valid ? Number(raw) : -1;
  const clock = useChainClock();
  const wallet = useWallet();
  const { toast } = useToast();
  const h = clock.sample?.height ?? 0n;

  const { state, refresh } = useChainQuery<QuestView | null>(
    `quest:${valid ? id : "bad"}`,
    () => fetchQuest(valid ? id : -1),
    8000,
  );
  const { state: txState, refresh: refreshTxs } = useChainQuery<RealmTx[]>(
    "txs:v1",
    () => fetchRealmTxs(LEGACY_REALM_PATH),
    30000,
  );

  const questTxs = useMemo(() => {
    if (txState.kind !== "ok") return [];
    return txState.data.filter((t) => t.questId === id);
  }, [txState, id]);

  const quest = state.kind === "ok" ? state.data : null;
  const payoutTx = useMemo(
    () => (quest ? payoutTxFor(quest, questTxs) : undefined),
    [quest, questTxs],
  );

  const st = quest ? statusAt(quest, h) : null;
  const me = wallet.address ?? "";

  const [txKind, setTxKind] = useState<TxKind | null>(null);
  const [justPaid, setJustPaid] = useState(false);
  const [proofURL, setProofURL] = useState("");
  const [proofNote, setProofNote] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const pendingKind = useRef<TxKind | null>(null);

  // Fresh-quest + fresh-height recheck, run inside the dialog right before
  // Adena is asked to sign (spec: abort if eligibility changed meanwhile).
  const recheck = useCallback(
    (check: (q: QuestView, h: bigint) => string | null) => async () => {
      const [fresh, ct] = await Promise.all([fetchQuest(id), fetchChainTime()]);
      if (!fresh) return "The quest isn’t on the board anymore.";
      return check(fresh, ct.height);
    },
    [id],
  );

  const openTx = useCallback(
    (kind: TxKind) => {
      pendingKind.current = kind;
      setTxKind(kind);
    },
    [],
  );

  // The request is rebuilt every render so input fields (proof URL, reject
  // reason) are read live by validate/build rather than snapshotted.
  const txReq: TxRequest | null = useMemo(() => {
    if (!quest || !txKind) return null;
    const qid = quest.id;
    const reqs: Record<TxKind, TxRequest> = {
        claim: {
          title: "Claim this quest",
          detail: `Reserves the notice for you for ${String(quest.leaseBlocks)} blocks (${estMinutes(quest.leaseBlocks, clock.blockSeconds)}). Submit your proof before the lease ends.`,
          build: (caller) => buildClaim(caller, BigInt(qid), LEGACY_REALM_PATH),
          recheck: recheck((q, hh) => {
            const why = claimBlockReason(q, hh, me);
            if (why === "quest is not open") return "Someone else claimed it first — the board has been refreshed.";
            return why;
          }),
        },
        submit: {
          title: "Submit proof",
          detail: "The proof URL and note are recorded on the realm. Once submitted, the poster cannot refund the reward.",
          build: (caller) => buildSubmit(caller, BigInt(qid), proofURL.trim(), proofNote, LEGACY_REALM_PATH),
          validate: () => {
            const url = proofURL.trim();
            if (!/^https?:\/\//.test(url)) return "Proof must be an http:// or https:// URL.";
            if (byteLen(url) > MaxURL) return `Proof URL is over ${MaxURL} bytes.`;
            if (byteLen(proofNote) > MaxNote) return `The note is over ${MaxNote} bytes.`;
            return null;
          },
          recheck: recheck((q, hh) => {
            const why = submitBlockReason(q, hh, me);
            return why ? `The window changed: ${why}.` : null;
          }),
        },
        accept: {
          title: "Accept & pay",
          detail: "Releases the locked reward to the worker. This cannot be undone.",
          amount: quest.reward,
          recipient: quest.worker || undefined,
          build: (caller) => buildAccept(caller, BigInt(qid), undefined, LEGACY_REALM_PATH),
          recheck: recheck((q) =>
            canAccept(q, me) ? null : "The quest is no longer awaiting your review.",
          ),
        },
        reject: {
          title: "Reject the work",
          detail: "Sends the quest back to the board as Open and clears the worker. A short reason is required — it is recorded in the quest history.",
          extra: (
            <div className="form-group" style={{ marginTop: 16 }}>
              <label htmlFor="reject-reason">Reason</label>
              <textarea
                id="reject-reason"
                className="input"
                rows={3}
                maxLength={600}
                placeholder="What would make this acceptable?"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
              <p className="help">Required · at most {MaxNote} bytes.</p>
            </div>
          ),
          validate: () => {
            const r = rejectReason.trim();
            if (!r) return "A reason is required to reject.";
            if (byteLen(r) > MaxNote) return `The reason is over ${MaxNote} bytes.`;
            return null;
          },
          build: (caller) => buildReject(caller, BigInt(qid), rejectReason.trim(), undefined, LEGACY_REALM_PATH),
          recheck: recheck((q, hh) =>
            canReject(q, hh, me) ? null : "The review window has closed or the quest changed.",
          ),
        },
        payout: {
          title: "Claim payout",
          detail: "The review window has ended without a review — the realm releases the reward to you.",
          amount: quest.reward,
          recipient: me || undefined,
          build: (caller) => buildClaimPayout(caller, BigInt(qid), LEGACY_REALM_PATH),
          recheck: recheck((q, hh) =>
            canClaimPayout(q, hh, me)
              ? null
              : "The quest changed — the payout isn’t available to you right now.",
          ),
        },
        refund: {
          title: "Refund reward",
          detail: `The deadline passed with nothing submitted. Returns ${formatGNOT(quest.reward)} GNOT to you.`,
          amount: quest.reward,
          build: (caller) => buildRefund(caller, BigInt(qid), LEGACY_REALM_PATH),
          recheck: recheck((q, hh) =>
            canRefund(q, hh, me) ? null : "The quest changed — a refund isn’t available right now.",
          ),
        },
        cancel: {
          title: "Cancel & refund",
          detail: `Removes the notice and returns ${formatGNOT(quest.reward)} GNOT to you. Possible while the quest is open.`,
          amount: quest.reward,
          build: (caller) => buildCancel(caller, BigInt(qid), LEGACY_REALM_PATH),
          recheck: recheck((q, hh) =>
            canCancel(q, hh, me) ? null : "The quest is no longer open — it can’t be cancelled.",
          ),
        },
    };
    return reqs[txKind];
  }, [quest, txKind, me, clock.blockSeconds, recheck, proofURL, proofNote, rejectReason]);

  const onConfirmed = useCallback(() => {
    const kind = pendingKind.current;
    refresh();
    void wallet.refreshBalance();
    // The indexer trails the RPC by a few seconds: refresh now and retry so
    // the just-confirmed tx gets its "view tx" link without a 30 s wait.
    refreshTxs();
    window.setTimeout(refreshTxs, 4000);
    window.setTimeout(refreshTxs, 12000);
    if (kind === "accept" || kind === "payout") {
      setJustPaid(true);
      toast("Paid — the reward was released to the worker.", { kind: "success" });
    } else if (kind === "claim") {
      toast("Claimed — the notice is yours until the lease ends.", { kind: "success" });
    } else if (kind === "submit") {
      toast("Proof submitted — the poster’s review window is open.", { kind: "success" });
      setProofURL("");
      setProofNote("");
    } else if (kind === "reject") {
      toast("Rejected — the quest is open again.", { kind: "success" });
      setRejectReason("");
    } else if (kind) {
      toast("Done — the board has been refreshed.", { kind: "success" });
    }
  }, [refresh, refreshTxs, wallet, toast]);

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
        <span className="mono">v1 · q/{id}</span>
      </div>
      {state.kind === "loading" ? (
        <>
          <div className="page-title">
            <div className="quest-title">
              <div className="skeleton sk-line sk-short" style={{ width: 120, marginBottom: 14 }} />
              <div className="skeleton sk-title" style={{ maxWidth: 560 }} />
              <div className="skeleton sk-line" style={{ maxWidth: 300, marginTop: 14 }} />
            </div>
          </div>
          <div className="quest-layout">
            <article className="quest-body">
              <div className="skeleton-card" style={{ minHeight: 96, marginBottom: 28 }} />
              <div className="skeleton-card" style={{ minHeight: 640 }} />
            </article>
            <aside className="reward-panel">
              <div className="skeleton-card" style={{ minHeight: 460, border: 0, padding: 0 }} />
            </aside>
          </div>
        </>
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
                <span className="mono kind-badge">LEGACY V1</span>
              </div>
              <h1>{quest.title}</h1>
              <p>
                Posted by <WorkerLink address={quest.poster}>{addrLabel(quest.poster)}</WorkerLink> ·{" "}
                {CHAIN_NAME}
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
                  <div className={`wax${justPaid ? " pop" : ""}`}>Paid</div>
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
              {st === ContractStatus.Claimed && me === quest.worker && canSubmit(quest, h, me) ? (
                <form
                  id="proof-form"
                  className="proof-box"
                  onSubmit={(e) => {
                    e.preventDefault();
                    openTx("submit");
                  }}
                >
                  <div className="eyebrow">YOUR SUBMISSION</div>
                  <h3 style={{ marginTop: 10 }}>Ready for review?</h3>
                  <p>A public proof URL and a short note are all the poster needs.</p>
                  <div className="form-group" style={{ marginTop: 16 }}>
                    <label htmlFor="proof-url">Proof URL</label>
                    <input
                      id="proof-url"
                      className="input"
                      type="url"
                      required
                      placeholder="https://…"
                      value={proofURL}
                      onChange={(e) => setProofURL(e.target.value)}
                    />
                    <p className="help">http/https only · at most {MaxURL} bytes.</p>
                  </div>
                  <div className="form-group">
                    <label htmlFor="proof-note">Note for the poster (optional)</label>
                    <textarea
                      id="proof-note"
                      className="input"
                      rows={3}
                      value={proofNote}
                      onChange={(e) => setProofNote(e.target.value)}
                    />
                    <p className="help">At most {MaxNote} bytes.</p>
                  </div>
                  <button type="submit" className="btn full">
                    Submit proof <Icon name="arrow" />
                  </button>
                </form>
              ) : null}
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
                <AnimatedList
                  items={[...quest.history].reverse().map((e, i): AnimatedListItem => ({ id: i, title: e.action }))}
                  renderItem={(_item, index) => {
                    const e = [...quest.history].reverse()[index];
                    const tx = txAtHeight(questTxs, e.height);
                    return (
                      <div className="activity-row">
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
                  }}
                  animation="fade"
                  gap={0}
                  stagger={0.06}
                  animateOnce
                  frame={false}
                  showGradients={false}
                  displayScrollbar={false}
                  selectOnHover={false}
                  enableArrowNavigation={false}
                  theme="light"
                  itemClassName="al-plain"
                  className="activity-al"
                  width="100%"
                />
                {questTxs.length > 0 ? null : quest.history.length === 0 ? (
                  <p className="access-note">No recorded activity yet.</p>
                ) : null}
              </section>
            </article>
            <aside className="reward-panel">
              <SpotlightCard
                className="spotlight-overlay"
                spotlightColor="rgba(148, 186, 156, 0.45)"
                intensity={0.5}
                borderGlow={0}
                grain={0}
                theme="light"
              >
              <div className="eyebrow brass">{st === ContractStatus.Paid ? "REWARD RELEASED" : "THE REWARD"}</div>
              <div className="amount">
                <PaidAmount value={quest.reward} play={justPaid} />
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
                <b>{CHAIN_NAME}</b>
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
              <Actions quest={quest} st={st} h={h} openTx={openTx} />
              <p className="fine-print">
                {wallet.status === "disconnected"
                  ? "Connect Adena to sign. Browsing is always free."
                  : ""}
              </p>
              {st === ContractStatus.Paid ? (
                <div style={{ textAlign: "center", marginTop: 19 }}>
                  {payoutTx ? (
                    <a
                      className="text-link"
                      href={gnoscanTxUrl(payoutTx.hash)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      View payout transaction <Icon name="external" />
                    </a>
                  ) : (
                    <a className="text-link" href={gnoscanRealmUrl(LEGACY_REALM_PATH)} target="_blank" rel="noopener noreferrer">
                      Open realm on Gnoscan <Icon name="external" />
                    </a>
                  )}
                </div>
              ) : null}
              </SpotlightCard>
              <AgentCard quest={quest} st={st} h={h} />
            </aside>
          </div>
        </>
      )}
      {txReq ? (
        <TransactionDialog
          req={txReq}
          onClose={() => {
            setTxKind(null);
            setJustPaid(false);
            refresh();
          }}
          onConfirmed={onConfirmed}
        />
      ) : null}
    </main>
  );
}
