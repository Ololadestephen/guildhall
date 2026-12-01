// v2 quest detail (/quests/:id): slots quests show a per-slot table with
// Accept/Reject, contests an entries list with Award/Disqualify and the
// judging-window countdown. The action panel is driven by rulesV2 mirrors
// of the p/guildv1 guards.

import { Fragment, useCallback, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useChainQuery } from "../app/chainQuery";
import { useChainClock } from "../app/chainTime";
import { useWallet } from "../app/wallet";
import { useToast } from "../app/toast";
import { fetchQuestV2 } from "../chain/store";
import { isQuestIdParam } from "../chain/queries";
import {
  fetchRealmTxs,
  gnoscanRealmUrl,
  gnoscanTxUrl,
  payoutTxFor,
  txAtHeight,
} from "../chain/indexer";
import {
  canAcceptSlot,
  canAward,
  canCancelContest,
  canCancelSlots,
  canClaimSlotPayout,
  canDisqualify,
  canEnter,
  canRefundContest,
  canRefundSlots,
  canRejectSlot,
  canSubmitSlot,
  canTriggerSplit,
  claimSlotReason,
  enterReason,
  myClaimedSlot,
  mySubmittedSlot,
  reviewEndSlot,
  validEntries,
} from "../chain/rulesV2";
import { MaxNote, MaxURL, byteLen } from "../chain/rules";
import {
  blocksToDuration,
  blockToTime,
  fetchChainTime,
  formatLocalTime,
  relativeBlocks,
  type ChainTime,
} from "../chain/height";
import { CHAIN_NAME } from "../chain/config";
import { gnoCallSnippet, questAgentPrompt } from "../chain/agentPrompt";
import { formatGNOT } from "../chain/amount";
import type {
  ContestQuestViewV2,
  QuestViewV2,
  RealmTx,
  SlotStatus,
  SlotsQuestViewV2,
} from "../chain/types";
import { Icon } from "../components/icons";
import AnimatedList, { type AnimatedListItem } from "../components/reactbits/AnimatedList";
import SpotlightCard from "../components/reactbits/SpotlightCard";
import { GnotCountUp } from "../components/GnotCountUp";
import {
  ReadError,
  StateBox,
  WorkerLink,
  addrLabel,
} from "../components/common";
import { CodeBlock } from "../components/common";
import { TransactionDialog, type TxRequest } from "../components/TransactionDialog";
import {
  buildAccept,
  buildAward,
  buildCancel,
  buildClaim,
  buildClaimPayout,
  buildDisqualify,
  buildRefund,
  buildReject,
  buildSubmit,
} from "../wallet/tx";

type TxKind =
  | "claim"
  | "submit"
  | "accept"
  | "reject"
  | "award"
  | "disqualify"
  | "split"
  | "refund"
  | "cancel";

// ── display helpers ──────────────────────────────────────────────────

export function phaseLabel(q: QuestViewV2): string {
  return q.phase === "in progress" ? "In progress" : q.phase[0].toUpperCase() + q.phase.slice(1);
}

export function phasePillClass(q: QuestViewV2): string {
  switch (q.phase) {
    case "open":
      return "open";
    case "in progress":
    case "judging":
    case "unsettled":
      return "submitted";
    case "done":
    case "awarded":
    case "split":
      return "paid";
    default:
      return "cancelled";
  }
}

export function PhasePill({ quest }: { quest: QuestViewV2 }) {
  return <span className={`pill ${phasePillClass(quest)}`}>{phaseLabel(quest)}</span>;
}

function slotPill(s: SlotStatus) {
  const cls =
    s === "free" ? "open" : s === "claimed" ? "claimed" : s === "submitted" ? "submitted" : s === "paid" ? "paid" : "cancelled";
  return <span className={`pill ${cls}`}>{s === "free" ? "Open" : s[0].toUpperCase() + s.slice(1)}</span>;
}

function fmtBlock(h: bigint): string {
  return `block ${Number(h).toLocaleString("en-US")}`;
}

function rewardText(q: QuestViewV2): bigint {
  return q.kind === "slots" ? q.total : q.reward;
}

const JOURNEYS: Record<QuestViewV2["kind"], string[]> = {
  slots: ["Posted", "Slots filled", "In review", "Settled"],
  contest: ["Posted", "Entries", "Judging", "Settled"],
};

function journeyIndex(q: QuestViewV2): number {
  switch (q.phase) {
    case "open":
      return q.kind === "contest" ? (q.entries.length > 0 ? 1 : 0) : 1;
    case "in progress":
      return 1;
    case "judging":
      return 2;
    case "unsettled":
      return 3;
    default:
      return 4; // terminal — every step done
  }
}

function isTerminal(q: QuestViewV2): boolean {
  return journeyIndex(q) >= 4;
}

// The paid moment: React Bits CountUp drives the display while the reward
// counts up; the settled text is the bigint-exact formatGNOT.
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

// ── human time ───────────────────────────────────────────────────────

// "in ~40 min" / "~2 h ago" plus the raw block in small muted text.
function RelTime({
  target,
  h,
  blockSeconds,
}: {
  target: bigint;
  h: bigint;
  blockSeconds: number;
}) {
  return (
    <>
      {relativeBlocks(target, h, blockSeconds)}{" "}
      <small className="time-sub">({fmtBlock(target)})</small>
    </>
  );
}

// Sidebar date: absolute local estimate when future, relative when past,
// raw block underneath.
function SideDate({
  label,
  target,
  h,
  clock,
}: {
  label: string;
  target: bigint;
  h: bigint;
  clock: { sample: ChainTime | null; blockSeconds: number };
}) {
  const past = target <= h;
  const when = past
    ? `closed ${relativeBlocks(target, h, clock.blockSeconds)}`
    : clock.sample
      ? formatLocalTime(blockToTime(target, clock.sample, clock.blockSeconds))
      : relativeBlocks(target, h, clock.blockSeconds);
  return (
    <div className="detail-row">
      <span>{label}</span>
      <b className="time-cell">
        {when}
        <small className="time-sub">{fmtBlock(target)}</small>
      </b>
    </div>
  );
}

function AgentCard({ quest }: { quest: QuestViewV2 }) {
  const workable = quest.phase === "open";
  return (
    <details className="agent-card" id="agent-section">
      <summary>Have an agent work this quest</summary>
      {workable ? (
        <>
          <p>Give your agent this prompt, or wire the calls yourself:</p>
          <CodeBlock code={questAgentPrompt(quest.id)} label="Copy prompt" wrap />
          <div className="agent-calls mono">
            {quest.kind === "slots" ? (
              <code>{gnoCallSnippet("Claim", [String(quest.id)])}</code>
            ) : null}
            <code>{gnoCallSnippet("Submit", [String(quest.id), "<proof url>", "<note>"])}</code>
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

// ── slots table ──────────────────────────────────────────────────────

function SlotsTable({
  quest,
  h,
  bs,
  me,
  openTx,
}: {
  quest: SlotsQuestViewV2;
  h: bigint;
  bs: number;
  me: string;
  openTx: (kind: TxKind, slot: number) => void;
}) {
  return (
    <div className="slot-list">
      {quest.slots.map((s) => (
        <div key={s.idx} className="slot-row">
          <div className="slot-head">
            <span className="mono">SLOT {s.idx + 1}</span>
            {slotPill(s.status)}
            <span className="mono slot-share">{formatGNOT(quest.share)} GNOT</span>
          </div>
          {s.worker ? (
            <div className="detail-row">
              <span>Worker</span>
              <WorkerLink address={s.worker}>{addrLabel(s.worker)}</WorkerLink>
            </div>
          ) : null}
          {s.status === "claimed" ? (
            <div className="detail-row">
              <span>Lease ends</span>
              <b>
                <RelTime target={s.leaseEnd} h={h} blockSeconds={bs} />
              </b>
            </div>
          ) : null}
          {s.proofURL ? (
            <a className="proof-url" href={s.proofURL} target="_blank" rel="noopener noreferrer nofollow">
              {s.proofURL} ↗
            </a>
          ) : null}
          {s.note ? <p className="slot-note">{s.note}</p> : null}
          {s.status === "paid" && s.autoPaid ? (
            <p className="fine-print">Paid automatically after the review window.</p>
          ) : null}
          {me === quest.poster && s.status === "submitted" ? (
            <div className="slot-actions">
              {canAcceptSlot(quest, me, s) ? (
                <button type="button" className="btn green small" onClick={() => openTx("accept", s.idx)}>
                  Accept &amp; pay
                </button>
              ) : null}
              {canRejectSlot(quest, h, me, s) ? (
                <button
                  type="button"
                  className="btn secondary small"
                  onClick={() => openTx("reject", s.idx)}
                >
                  Reject
                </button>
              ) : (
                <span className="fine-print">Review window closed</span>
              )}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

// ── contest entries ──────────────────────────────────────────────────

function EntriesList({
  quest,
  h,
  me,
  openTx,
}: {
  quest: ContestQuestViewV2;
  h: bigint;
  me: string;
  openTx: (kind: TxKind, entry: number) => void;
}) {
  if (quest.entries.length === 0) {
    return <p className="access-note">No entries yet — the first good work takes the prize.</p>;
  }
  return (
    <div className="slot-list">
      {quest.entries.map((e) => {
        const winner = quest.winner === e.idx;
        return (
          <div key={e.idx} className={`slot-row${e.disqualified ? " slot-dq" : ""}`}>
            <div className="slot-head">
              <span className="mono">ENTRY {e.idx + 1}</span>
              {winner ? <span className="pill paid">Winner</span> : null}
              {e.disqualified ? <span className="pill cancelled">Disqualified</span> : null}
            </div>
            <div className="detail-row">
              <span>Worker</span>
              <WorkerLink address={e.worker}>{addrLabel(e.worker)}</WorkerLink>
            </div>
            {e.proofURL ? (
              <a className="proof-url" href={e.proofURL} target="_blank" rel="noopener noreferrer nofollow">
                {e.proofURL} ↗
              </a>
            ) : null}
            {e.note ? <p className="slot-note">{e.note}</p> : null}
            {e.disqualified && e.reason ? <p className="slot-note">Reason: {e.reason}</p> : null}
            {me === quest.poster && !e.disqualified ? (
              <div className="slot-actions">
                {canAward(quest, h, me, e.idx) ? (
                  <button type="button" className="btn green small" onClick={() => openTx("award", e.idx)}>
                    Award the reward
                  </button>
                ) : null}
                {canDisqualify(quest, h, me, e.idx) ? (
                  <button
                    type="button"
                    className="btn secondary small"
                    onClick={() => openTx("disqualify", e.idx)}
                  >
                    Disqualify
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

// ── proof / entry form ───────────────────────────────────────────────

function ProofForm({
  mode,
  proofURL,
  proofNote,
  setProofURL,
  setProofNote,
  onSubmit,
}: {
  mode: "slots" | "contest";
  proofURL: string;
  proofNote: string;
  setProofURL: (v: string) => void;
  setProofNote: (v: string) => void;
  onSubmit: () => void;
}) {
  const contest = mode === "contest";
  return (
    <form
      id="proof-form"
      className="proof-box"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <div className="eyebrow">{contest ? "YOUR ENTRY" : "YOUR SUBMISSION"}</div>
      <h3 style={{ marginTop: 10 }}>{contest ? "Enter the contest" : "Ready for review?"}</h3>
      <p>
        {contest
          ? "A public proof URL and a short note. Entries are final — make it count."
          : "A public proof URL and a short note are all the poster needs."}
      </p>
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
        {contest ? "File your entry" : "Submit proof"} <Icon name="arrow" />
      </button>
    </form>
  );
}

// ── viewer actions ───────────────────────────────────────────────────

function Actions({
  quest,
  h,
  bs,
  openTx,
  onEnter,
}: {
  quest: QuestViewV2;
  h: bigint;
  bs: number;
  openTx: (kind: TxKind, idx?: number) => void;
  onEnter: () => void;
}) {
  const wallet = useWallet();
  const me = wallet.address ?? "";

  if (isTerminal(quest)) {
    const paid = quest.kind === "slots" ? quest.slots.find((s) => s.status === "paid") : null;
    const link =
      quest.kind === "contest" && quest.winner >= 0
        ? `/workers/${quest.entries[quest.winner]?.worker ?? ""}`
        : paid
          ? `/workers/${paid.worker}`
          : "/quests";
    return (
      <Link className="btn secondary full" to={link}>
        {quest.kind === "contest" && quest.winner >= 0
          ? "View the winner's ledger"
          : paid
            ? "View the guild ledger"
            : "Find another quest"}{" "}
        <Icon name="arrow" />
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
    return (
      <button type="button" className="btn full" onClick={wallet.connect}>
        {me === quest.poster ? "Connect to manage" : "Connect to work this quest"}
      </button>
    );
  }

  if (quest.kind === "slots") {
    const myClaimed = myClaimedSlot(quest, me);
    const mySubmitted = mySubmittedSlot(quest, me);
    const why = claimSlotReason(quest, h, me);
    return (
      <>
        {me === quest.poster ? (
          <>
            <p className="terms-note">You posted this quest. Workers fill the slots.</p>
            {canCancelSlots(quest, me) ? (
              <button type="button" className="btn secondary full" onClick={() => openTx("cancel")}>
                Cancel &amp; refund open shares
              </button>
            ) : null}
            {canRefundSlots(quest, h, me) ? (
              <button type="button" className="btn secondary full" onClick={() => openTx("refund")}>
                Refund open shares
              </button>
            ) : null}
          </>
        ) : myClaimed && canSubmitSlot(quest, h, me) ? (
          <>
            <p className="terms-note">
              <strong>Slot {myClaimed.idx + 1} is yours.</strong>
              <br />
              Submit your proof before the lease ends.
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
        ) : mySubmitted ? (
          <>
            <button
              type="button"
              className={`btn full ${canClaimSlotPayout(quest, h, me) ? "green" : ""}`}
              disabled={!canClaimSlotPayout(quest, h, me)}
              onClick={() => openTx("split")}
            >
              {canClaimSlotPayout(quest, h, me)
                ? `Claim ${formatGNOT(quest.share)} GNOT payout`
                : "Awaiting poster review"}
            </button>
            <p className="fine-print">
              {canClaimSlotPayout(quest, h, me)
                ? "The review window ended — claim your share."
                : `You can claim the payout ${relativeBlocks(reviewEndSlot(quest, mySubmitted), h, bs)} (${fmtBlock(reviewEndSlot(quest, mySubmitted))}).`}
            </p>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn full"
              disabled={why !== null}
              title={why ?? undefined}
              onClick={() => openTx("claim")}
            >
              Claim a slot <Icon name="arrow" />
            </button>
            {why ? <p className="fine-print">{why}</p> : null}
          </>
        )}
      </>
    );
  }

  // contest
  const entered = quest.entries.some((e) => e.worker === me);
  const why = enterReason(quest, h, me);
  return (
    <>
      {me === quest.poster ? (
        <>
          <p className="terms-note">
            You posted this contest.
            {quest.phase === "judging"
              ? " Pick a winner before judging ends, or the reward splits."
              : ""}
          </p>
          {canCancelContest(quest, h, me) ? (
            <button type="button" className="btn secondary full" onClick={() => openTx("cancel")}>
              Cancel &amp; refund reward
            </button>
          ) : null}
          {canRefundContest(quest, h, me) ? (
            <button type="button" className="btn secondary full" onClick={() => openTx("refund")}>
              Refund {formatGNOT(quest.reward)} GNOT
            </button>
          ) : null}
        </>
      ) : entered ? (
        <p className="terms-note">
          <strong>Your entry is in.</strong>
          <br />
          {quest.phase === "judging"
            ? "Judging is open — the poster picks a winner."
            : quest.phase === "unsettled"
              ? "Judging lapsed — anyone can trigger the equal split."
              : "The poster judges after the deadline."}
        </p>
      ) : quest.phase === "open" ? (
        <>
          <button type="button" className="btn full" onClick={onEnter}>
            Enter this contest <Icon name="arrow" />
          </button>
          {why && !canEnter(quest, h, me) ? <p className="fine-print">{why}</p> : null}
        </>
      ) : null}
      {canTriggerSplit(quest, h) ? (
        <button type="button" className="btn green full" onClick={() => openTx("split")}>
          Trigger payout split <Icon name="arrow" />
        </button>
      ) : null}
    </>
  );
}

// ── page ─────────────────────────────────────────────────────────────

export function QuestDetailV2() {
  const { id: raw = "" } = useParams();
  const valid = isQuestIdParam(raw);
  const id = valid ? Number(raw) : -1;
  const clock = useChainClock();
  const wallet = useWallet();
  const { toast } = useToast();
  const h = clock.sample?.height ?? 0n;

  const { state, refresh } = useChainQuery<QuestViewV2 | null>(
    `questV2:${valid ? id : "bad"}`,
    () => fetchQuestV2(valid ? id : -1),
    8000,
  );
  const { state: txState, refresh: refreshTxs } = useChainQuery<RealmTx[]>(
    "txs",
    () => fetchRealmTxs(),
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

  const me = wallet.address ?? "";

  const [txKind, setTxKind] = useState<{ kind: TxKind; idx: number } | null>(null);
  const [justPaid, setJustPaid] = useState(false);
  const [entryFormOpen, setEntryFormOpen] = useState(false);
  const [proofURL, setProofURL] = useState("");
  const [proofNote, setProofNote] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const pendingKind = useRef<TxKind | null>(null);

  const connectOrSwitch = useCallback(() => {
    if (wallet.status === "wrong-chain") void wallet.switchChain();
    else void wallet.connect();
  }, [wallet]);

  // Contest entry: reveal the inline form (eligible) or the connect dialog.
  const openEntryForm = useCallback(() => {
    if (!wallet.ready) {
      connectOrSwitch();
      return;
    }
    if (quest?.kind === "contest" && canEnter(quest, h, me)) {
      setEntryFormOpen(true);
      requestAnimationFrame(() => {
        document.getElementById("proof-form")?.scrollIntoView({ behavior: "smooth" });
        document.getElementById("proof-url")?.focus();
      });
    } else {
      document.getElementById("action-area")?.scrollIntoView({ behavior: "smooth" });
    }
  }, [wallet.ready, connectOrSwitch, quest, h, me]);

  const openAgent = useCallback(() => {
    const el = document.getElementById("agent-section") as HTMLDetailsElement | null;
    if (!el) return;
    el.open = true;
    el.scrollIntoView({ behavior: "smooth" });
  }, []);

  // Fresh-quest + fresh-height recheck inside the dialog, right before
  // Adena signs.
  const recheck = useCallback(
    (check: (q: QuestViewV2, h: bigint) => string | null) => async () => {
      const [fresh, ct] = await Promise.all([fetchQuestV2(id), fetchChainTime()]);
      if (!fresh) return "The quest isn’t on the board anymore.";
      return check(fresh, ct.height);
    },
    [id],
  );

  const openTx = useCallback((kind: TxKind, idx = 0) => {
    pendingKind.current = kind;
    setTxKind({ kind, idx });
  }, []);

  const txReq: TxRequest | null = useMemo(() => {
    if (!quest || !txKind) return null;
    const qid = quest.id;
    const idx = txKind.idx;
    const slots = quest.kind === "slots" ? quest : null;
    const contest = quest.kind === "contest" ? quest : null;
    const slot = slots?.slots[idx];
    const entry = contest?.entries[idx];
    const share = slots ? slots.share : contest ? contest.reward : 0n;

    const reqs: Record<TxKind, TxRequest | null> = {
      claim: {
        title: "Claim a slot",
        detail: `Reserves one slot for ${String(slots?.leaseBlocks ?? 0n)} blocks (${blocksToDuration(slots?.leaseBlocks ?? 0n, clock.blockSeconds)}). Each accepted share pays ${formatGNOT(share)} GNOT.`,
        build: (caller) => buildClaim(caller, BigInt(qid)),
        recheck: recheck((q, hh) =>
          q.kind === "slots" ? claimSlotReason(q, hh, me) : "The quest changed kind.",
        ),
      },
      submit: {
        title: quest.kind === "contest" ? "Enter the contest" : "Submit proof",
        detail:
          quest.kind === "contest"
            ? "Files your entry — entries are final once posted."
            : "The proof URL and note are recorded on the realm. Once submitted, that share can’t be refunded.",
        build: (caller) => buildSubmit(caller, BigInt(qid), proofURL.trim(), proofNote),
        validate: () => {
          const url = proofURL.trim();
          if (!/^https?:\/\//.test(url)) return "Proof must be an http:// or https:// URL.";
          if (byteLen(url) > MaxURL) return `Proof URL is over ${MaxURL} bytes.`;
          if (byteLen(proofNote) > MaxNote) return `The note is over ${MaxNote} bytes.`;
          return null;
        },
        recheck: recheck((q, hh) => {
          if (q.kind === "slots") {
            return canSubmitSlot(q, hh, me) ? null : "Your slot changed — the window may have lapsed.";
          }
          return enterReason(q, hh, me);
        }),
      },
      accept:
        slots && slot
          ? {
              title: `Accept & pay slot ${idx + 1}`,
              detail: `Releases ${formatGNOT(share)} GNOT to the worker. This cannot be undone.`,
              amount: share,
              recipient: slot.worker || undefined,
              build: (caller) => buildAccept(caller, BigInt(qid), BigInt(idx)),
              recheck: recheck((q, _hh) =>
                q.kind === "slots" && q.slots[idx] && canAcceptSlot(q, me, q.slots[idx])
                  ? null
                  : "That slot is no longer awaiting review.",
              ),
            }
          : null,
      reject:
        slots && slot
          ? {
              title: `Reject slot ${idx + 1}`,
              detail:
                "Reopens the slot — or refunds its share to you if the quest is already past its deadline. A short reason is recorded in the quest history.",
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
              build: (caller) => buildReject(caller, BigInt(qid), rejectReason.trim(), BigInt(idx)),
              recheck: recheck((q, hh) =>
                q.kind === "slots" && q.slots[idx] && canRejectSlot(q, hh, me, q.slots[idx])
                  ? null
                  : "The review window has closed or the slot changed.",
              ),
            }
          : null,
      award:
        contest && entry
          ? {
              title: `Award entry ${idx + 1}`,
              detail: `Pays the whole ${formatGNOT(contest.reward)} GNOT reward to this entrant. This cannot be undone.`,
              amount: contest.reward,
              recipient: entry.worker,
              build: (caller) => buildAward(caller, BigInt(qid), BigInt(idx)),
              recheck: recheck((q, hh) =>
                q.kind === "contest" && canAward(q, hh, me, idx)
                  ? null
                  : "That entry can’t be awarded now — judging may have lapsed.",
              ),
            }
          : null,
      disqualify:
        contest && entry
          ? {
              title: `Disqualify entry ${idx + 1}`,
              detail:
                "Removes the entry from judging. If it was the last valid entry past the deadline, the escrow can be refunded.",
              extra: (
                <div className="form-group" style={{ marginTop: 16 }}>
                  <label htmlFor="reject-reason">Reason</label>
                  <textarea
                    id="reject-reason"
                    className="input"
                    rows={3}
                    maxLength={600}
                    placeholder="Why is this entry out?"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                  />
                  <p className="help">Required · at most {MaxNote} bytes.</p>
                </div>
              ),
              validate: () => {
                const r = rejectReason.trim();
                if (!r) return "A reason is required to disqualify.";
                if (byteLen(r) > MaxNote) return `The reason is over ${MaxNote} bytes.`;
                return null;
              },
              build: (caller) => buildDisqualify(caller, BigInt(qid), BigInt(idx), rejectReason.trim()),
              recheck: recheck((q, hh) =>
                q.kind === "contest" && canDisqualify(q, hh, me, idx)
                  ? null
                  : "That entry can’t be disqualified now.",
              ),
            }
          : null,
      split:
        contest && contest.state === "running"
          ? {
              title: "Trigger payout split",
              detail: `Splits ${formatGNOT(contest.reward)} GNOT equally among ${validEntries(contest).length} valid entries; any leftover ugnot returns to the poster.`,
              amount: contest.reward,
              build: (caller) => buildClaimPayout(caller, BigInt(qid)),
              recheck: recheck((q, hh) =>
                q.kind === "contest" && canTriggerSplit(q, hh)
                  ? null
                  : "The split isn’t available — judging may still be open or a winner was picked.",
              ),
            }
          : slots && mySubmittedSlot(slots, me)
            ? {
                title: "Claim payout",
                detail: "The review window ended without a review — the realm releases your share.",
                amount: slots.share,
                recipient: me || undefined,
                build: (caller) => buildClaimPayout(caller, BigInt(qid)),
                recheck: recheck((q, hh) =>
                  q.kind === "slots" && canClaimSlotPayout(q, hh, me)
                    ? null
                    : "The quest changed — the payout isn’t available to you right now.",
                ),
              }
            : null,
      refund: {
        title: "Refund",
        detail:
          quest.kind === "slots"
            ? "Returns every still-open share to you. Submitted and paid shares are unaffected."
            : `Returns ${formatGNOT(rewardText(quest))} GNOT to you — only possible when no valid entries remain.`,
        amount: rewardText(quest),
        build: (caller) => buildRefund(caller, BigInt(qid)),
        recheck: recheck((q, hh) => {
          if (q.kind === "slots") return canRefundSlots(q, hh, me) ? null : "No open shares to refund.";
          return canRefundContest(q, hh, me) ? null : "The quest changed — a refund isn’t available.";
        }),
      },
      cancel: {
        title: "Cancel & refund",
        detail:
          quest.kind === "slots"
            ? "Closes the quest and returns every open share to you."
            : `Removes the quest and returns ${formatGNOT(rewardText(quest))} GNOT — possible only before the deadline with no entries.`,
        amount: rewardText(quest),
        build: (caller) => buildCancel(caller, BigInt(qid)),
        recheck: recheck((q, hh) => {
          if (q.kind === "slots") return canCancelSlots(q, me) ? null : "The quest is closed.";
          return canCancelContest(q, hh, me)
            ? null
            : "Entries exist or the deadline passed — it can’t be cancelled.";
        }),
      },
    };
    return reqs[txKind.kind];
  }, [quest, txKind, me, clock.blockSeconds, recheck, proofURL, proofNote, rejectReason]);

  const onConfirmed = useCallback(() => {
    const kind = pendingKind.current;
    refresh();
    void wallet.refreshBalance();
    refreshTxs();
    window.setTimeout(refreshTxs, 4000);
    window.setTimeout(refreshTxs, 12000);
    if (kind === "accept" || kind === "award" || kind === "split") {
      setJustPaid(true);
      toast("Paid — the reward was released.", { kind: "success" });
    } else if (kind === "claim") {
      toast("Slot claimed — submit before the lease ends.", { kind: "success" });
    } else if (kind === "submit") {
      toast(
        quest?.kind === "contest" ? "Entry filed — good luck." : "Proof submitted — the poster’s review window is open.",
        { kind: "success" },
      );
      setProofURL("");
      setProofNote("");
    } else if (kind === "reject" || kind === "disqualify") {
      toast(kind === "reject" ? "Rejected — the slot reopened." : "Entry disqualified.", {
        kind: "success",
      });
      setRejectReason("");
    } else if (kind) {
      toast("Done — the board has been refreshed.", { kind: "success" });
    }
  }, [refresh, refreshTxs, wallet, toast, quest]);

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

  const terminal = quest ? isTerminal(quest) : false;
  const slotsQ = quest && quest.kind === "slots" ? quest : null;
  const contestQ = quest && quest.kind === "contest" ? quest : null;
  const myClaimed = slotsQ ? myClaimedSlot(slotsQ, me) : undefined;
  const mySubmitted = slotsQ ? mySubmittedSlot(slotsQ, me) : undefined;
  const entered = contestQ ? contestQ.entries.some((e) => e.worker === me) : false;
  const claimWhy = slotsQ && !terminal ? claimSlotReason(slotsQ, h, me) : null;
  const enterWhy = contestQ && !terminal ? enterReason(contestQ, h, me) : null;

  return (
    <main id="main" className="wrap">
      <div className="breadcrumb">
        <Link to="/quests">Quest board</Link>
        <Icon name="chevron" />
        <span className="mono">Quest #{id}</span>
      </div>
      {state.kind === "loading" ? (
        <>
          <div className="page-title">
            <div className="quest-title sk-quest-title">
              <div className="skeleton sk-line sk-short" style={{ width: 120, marginBottom: 14 }} />
              <div className="skeleton sk-title" style={{ maxWidth: 560 }} />
              <div className="skeleton sk-line" style={{ maxWidth: 300, marginTop: 14 }} />
            </div>
          </div>
          <div className="quest-layout">
            <article className="quest-body">
              <div className="skeleton sk-line" style={{ width: 300, height: 15, marginBottom: 26 }} />
              <div className="skeleton-card" style={{ minHeight: 110, marginBottom: 30 }} />
              <div className="skeleton-card" style={{ minHeight: 300, marginBottom: 30 }} />
              <div className="skeleton-card" style={{ minHeight: 190, marginBottom: 30 }} />
              <div className="skeleton-card" style={{ minHeight: 540 }} />
            </article>
            <aside className="reward-panel">
              <div className="skeleton-card" style={{ minHeight: 408, border: 0, padding: 0 }} />
            </aside>
          </div>
        </>
      ) : state.kind === "error" ? (
        <div className="quest-empty">
          <ReadError message={state.message} onRetry={refresh} />
        </div>
      ) : !quest ? (
        <div className="quest-empty">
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
        </div>
      ) : (
        <>
          <div className="page-title">
            <div className="quest-title">
              <div className="quest-topline">
                <PhasePill quest={quest} />
                <span className={`mono kind-badge ${quest.kind}`}>
                  {quest.kind === "slots" ? `${quest.slotCount} SLOTS` : "CONTEST"}
                </span>
                <span className="mono">QUEST {String(quest.id).padStart(3, "0")}</span>
              </div>
              <h1>{quest.title}</h1>
              <p>
                Posted by <WorkerLink address={quest.poster}>{addrLabel(quest.poster)}</WorkerLink> ·{" "}
                {CHAIN_NAME}
              </p>
            </div>
          </div>
          <div className="quest-layout">
            <article className="quest-body">
              <div className="journey-line" aria-label="Quest progress">
                {JOURNEYS[quest.kind].map((t, i) => {
                  const idx = journeyIndex(quest);
                  return (
                    <Fragment key={t}>
                      {i > 0 ? <span className="j-sep">→</span> : null}
                      <span className={`j-step ${i < idx ? "done" : i === idx ? "current" : ""}`}>
                        {i < idx ? "✓ " : null}
                        {t}
                      </span>
                    </Fragment>
                  );
                })}
              </div>
              {terminal && quest.phase !== "closed" && quest.phase !== "refunded" && quest.phase !== "cancelled" ? (
                <div className="paid-panel">
                  <div className={`wax${justPaid ? " pop" : ""}`}>
                    {quest.kind === "contest" && quest.phase === "split" ? "Split" : "Paid"}
                  </div>
                  <div>
                    <h3>A fair day’s work.</h3>
                    <p>
                      <strong className="mono">+{formatGNOT(quest.kind === "slots" ? quest.total : quest.reward)} GNOT</strong>{" "}
                      {quest.kind === "slots"
                        ? "released across the paid slots."
                        : quest.phase === "split"
                          ? "split among the valid entries."
                          : "awarded to the winning entry."}
                    </p>
                  </div>
                </div>
              ) : null}
              {terminal && (quest.phase === "closed" || quest.phase === "refunded" || quest.phase === "cancelled") ? (
                <div className="callout">
                  <Icon name="alert" />
                  <p>
                    <strong>
                      {quest.phase === "cancelled" ? "This quest was cancelled." : "This quest was closed out."}
                    </strong>
                    <br />
                    The remaining escrow was returned to the poster.
                  </p>
                </div>
              ) : null}
              {quest.kind === "contest" && quest.phase === "judging" ? (
                <div className="callout">
                  <Icon name="hourglass" />
                  <p>
                    <strong>Judging is open.</strong>
                    <br />
                    The poster picks a winner for the next{" "}
                    <RelTime target={quest.judgeEnd} h={h} blockSeconds={clock.blockSeconds} /> —
                    after that, anyone can trigger an equal split among the valid entries.
                  </p>
                </div>
              ) : null}
              {quest.kind === "contest" && quest.phase === "unsettled" ? (
                <div className="callout">
                  <Icon name="hourglass" />
                  <p>
                    <strong>Judging lapsed without a winner.</strong>
                    <br />
                    Anyone can trigger the payout split now — the reward divides equally among the
                    valid entries and any leftover ugnot returns to the poster.
                  </p>
                </div>
              ) : null}
              <h3>The work</h3>
              <p className="quest-spec">{quest.spec}</p>
              <h3>{quest.kind === "slots" ? "The slots" : "The entries"}</h3>
              {quest.kind === "slots" ? (
                <SlotsTable quest={quest} h={h} bs={clock.blockSeconds} me={me} openTx={openTx} />
              ) : (
                <EntriesList quest={quest} h={h} me={me} openTx={openTx} />
              )}
              {!terminal && me !== quest.poster ? (
                <div className="action-area" id="action-area">
                  {quest.kind === "slots" ? (
                    myClaimed && canSubmitSlot(quest, h, me) ? (
                      <>
                        <p className="terms-note">
                          <strong>Slot {myClaimed.idx + 1} is yours.</strong>
                          <br />
                          Submit proof before the lease ends{" "}
                          <RelTime target={myClaimed.leaseEnd} h={h} blockSeconds={clock.blockSeconds} />.
                        </p>
                        <ProofForm
                          mode="slots"
                          proofURL={proofURL}
                          proofNote={proofNote}
                          setProofURL={setProofURL}
                          setProofNote={setProofNote}
                          onSubmit={() => openTx("submit")}
                        />
                      </>
                    ) : !mySubmitted ? (
                      <>
                        <button
                          type="button"
                          className="btn"
                          disabled={wallet.ready && claimWhy !== null}
                          onClick={() => {
                            if (!wallet.ready) connectOrSwitch();
                            else openTx("claim");
                          }}
                        >
                          Claim a slot <Icon name="arrow" />
                        </button>
                        {wallet.ready && claimWhy ? <p className="fine-print">{claimWhy}</p> : null}
                        <p className="fine-print">
                          Deadline <RelTime target={quest.deadline} h={h} blockSeconds={clock.blockSeconds} />.
                        </p>
                      </>
                    ) : null
                  ) : quest.phase === "open" && !entered ? (
                    <>
                      <button
                        type="button"
                        className="btn"
                        disabled={wallet.ready && enterWhy !== null}
                        onClick={openEntryForm}
                      >
                        Enter this contest <Icon name="arrow" />
                      </button>
                      {wallet.ready && enterWhy ? <p className="fine-print">{enterWhy}</p> : null}
                      <p className="fine-print">
                        Entries close{" "}
                        <RelTime target={quest.deadline} h={h} blockSeconds={clock.blockSeconds} />.
                      </p>
                      {entryFormOpen && canEnter(quest, h, me) ? (
                        <ProofForm
                          mode="contest"
                          proofURL={proofURL}
                          proofNote={proofNote}
                          setProofURL={setProofURL}
                          setProofNote={setProofNote}
                          onSubmit={() => openTx("submit")}
                        />
                      ) : null}
                    </>
                  ) : null}
                </div>
              ) : null}
              <div className="callout rules-box">
                <Icon name="shield" />
                <div>
                  <div className="eyebrow">HOW PAYOUT WORKS</div>
                  {quest.kind === "slots" ? (
                    <p>
                      Each accepted slot pays <span className="mono">{formatGNOT(quest.share)} GNOT</span>{" "}
                      — the reward divides into {quest.slotCount} equal shares. The poster can
                      accept at any time and reject inside the review window; once it lapses, the
                      worker claims the payout — whichever lands first wins.
                    </p>
                  ) : (
                    <p>
                      The poster can award the{" "}
                      <span className="mono">{formatGNOT(quest.reward)} GNOT</span> between the
                      deadline and the end of judging. Miss that window and anyone can trigger an
                      equal split among the valid entries — leftover ugnot goes back to the poster.
                    </p>
                  )}
                </div>
              </div>
              <AgentCard quest={quest} />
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
            <aside className="reward-panel quest-side">
              <SpotlightCard
                className="spotlight-overlay"
                spotlightColor="rgba(148, 186, 156, 0.45)"
                intensity={0.5}
                borderGlow={0}
                grain={0}
                theme="light"
              >
              <div className="eyebrow brass">{terminal ? "REWARD SETTLED" : "THE REWARD"}</div>
              <div className="amount">
                <PaidAmount value={rewardText(quest)} play={justPaid} />
              </div>
              <p>
                {terminal
                  ? quest.kind === "slots"
                    ? "Paid slots released their shares."
                    : quest.phase === "split"
                      ? "Split among the valid entries."
                      : quest.phase === "awarded"
                        ? "Awarded to the winning entry."
                        : "Returned to the poster."
                  : quest.kind === "slots"
                    ? `${formatGNOT(quest.share)} GNOT per accepted slot.`
                    : `${formatGNOT(quest.reward)} GNOT to the winner.`}
              </p>
              <div className="line" />
              <SideDate
                label={quest.kind === "contest" ? "Entries close" : "Deadline"}
                target={quest.deadline}
                h={h}
                clock={clock}
              />
              {quest.kind === "contest" && quest.state === "running" ? (
                <SideDate label="Judging ends" target={quest.judgeEnd} h={h} clock={clock} />
              ) : null}
              {quest.kind === "slots" ? (
                <div className="detail-row">
                  <span>Slots</span>
                  <b>
                    {quest.slots.filter((s) => s.status === "free").length} of {quest.slotCount} open
                  </b>
                </div>
              ) : (
                <div className="detail-row">
                  <span>Entries</span>
                  <b>
                    {quest.entries.length} of {quest.maxEntries}
                  </b>
                </div>
              )}
              <div className="line" />
              <Actions quest={quest} h={h} bs={clock.blockSeconds} openTx={openTx} onEnter={openEntryForm} />
              <button type="button" className="text-link agent-scroll" onClick={openAgent}>
                Have an agent do it <Icon name="arrow" />
              </button>
              <p className="fine-print">
                {wallet.status === "disconnected"
                  ? "Connect Adena to sign. Browsing is always free."
                  : ""}
              </p>
              {terminal ? (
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
                    <a className="text-link" href={gnoscanRealmUrl()} target="_blank" rel="noopener noreferrer">
                      Open realm on Gnoscan <Icon name="external" />
                    </a>
                  )}
                </div>
              ) : null}
              </SpotlightCard>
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
