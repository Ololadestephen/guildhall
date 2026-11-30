// Post quest: full form per design (title/brief/reward + Advanced timing),
// byte-length contract validation, live notice preview, cost summary.
// The draft survives in sessionStorage across connect/reject/failure;
// confirmed posts resolve the new quest id from the tx's QuestPosted event.

import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useChainClock } from "../app/chainTime";
import { useWallet } from "../app/wallet";
import { useToast } from "../app/toast";
import { fetchChainTime } from "../chain/height";
import { fetchBalance, fetchTxOutcome, postedQuestId } from "../chain/txStatus";
import { formatGNOT, parseGNOT } from "../chain/amount";
import {
  MaxBlocks,
  MaxSpec,
  MaxTitle,
  MinBlocks,
  byteLen,
} from "../chain/rules";
import { CHAIN_NAME } from "../chain/config";
import { MaxEntries, MaxSlots } from "../chain/rulesV2";
import { Icon } from "../components/icons";
import { NotConnectedBanner } from "../components/common";
import { StatusPill } from "../components/common";
import { ContractStatus } from "../chain/rules";
import { TransactionDialog, type TxRequest } from "../components/TransactionDialog";
import { buildPostContest, buildPostSlots } from "../wallet/tx";

// Headroom the poster needs on top of the reward for the network fee
// (spec: warn when reward > balance - 1 GNOT).
const FEE_HEADROOM = 1_000_000n;

const DRAFT_KEY = "guildhall:post-draft";

function loadDraft(): Draft {
  try {
    const s = sessionStorage.getItem(DRAFT_KEY);
    if (s) return { ...DEFAULTS, ...(JSON.parse(s) as Partial<Draft>) };
  } catch {
    /* ignore */
  }
  return DEFAULTS;
}

type QuestKind = "slots" | "contest";

interface Draft {
  kind: QuestKind;
  title: string;
  spec: string;
  reward: string;
  slots: string;
  maxEntries: string;
  lease: string;
  review: string;
  deadline: string;
  ack: boolean;
}

const DEFAULTS: Draft = {
  kind: "slots",
  title: "",
  spec: "",
  reward: "",
  slots: "1",
  maxEntries: "5",
  lease: "600",
  review: "1200",
  deadline: "",
  ack: false,
};

export function PostQuest() {
  const wallet = useWallet();
  const clock = useChainClock();
  const nav = useNavigate();
  const { toast } = useToast();
  const [d, setD] = useState<Draft>(loadDraft);
  const [touched, setTouched] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [txReq, setTxReq] = useState<TxRequest | null>(null);
  const h = clock.sample?.height ?? 0n;

  useEffect(() => {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch {
      /* ignore */
    }
  }, [d]);

  // Default deadline: now + 7 days of blocks at the observed block time.
  const defaultDeadline = h > 0n ? h + BigInt(Math.round((7 * 86400) / clock.blockSeconds)) : 0n;

  const parsed = useMemo(() => {
    const rewardUgnot = parseGNOT(d.reward);
    const lease = /^\d+$/.test(d.lease) ? BigInt(d.lease) : null;
    const review = /^\d+$/.test(d.review) ? BigInt(d.review) : null;
    const deadline = /^\d+$/.test(d.deadline)
      ? BigInt(d.deadline)
      : d.deadline.trim() === ""
        ? defaultDeadline
        : null;
    const slots = /^\d+$/.test(d.slots) ? Number(d.slots) : null;
    const maxEntries = /^\d+$/.test(d.maxEntries) ? Number(d.maxEntries) : null;
    return { rewardUgnot, lease, review, deadline, slots, maxEntries };
  }, [d.reward, d.slots, d.maxEntries, d.lease, d.review, d.deadline, defaultDeadline]);

  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    const title = d.title.trim();
    if (title === "") e.title = "A title is required.";
    else if (byteLen(title) > MaxTitle) e.title = `Over the ${MaxTitle}-byte limit (${byteLen(title)} bytes).`;
    if (byteLen(d.spec) > MaxSpec) e.spec = `Over the ${MaxSpec}-byte limit (${byteLen(d.spec)} bytes).`;
    else if (d.spec.trim() !== "" && d.spec.trim().length < 40)
      e.spec = "Give the brief a little more — at least 40 characters, with acceptance criteria.";
    if (d.reward.trim() === "") e.reward = "Set a reward.";
    else if (parsed.rewardUgnot == null) e.reward = "Use a positive GNOT amount, up to 6 decimals.";
    else if (parsed.rewardUgnot <= 0n) e.reward = "The reward must be positive.";
    if (d.kind === "slots") {
      if (parsed.slots == null || parsed.slots < 1 || parsed.slots > MaxSlots)
        e.slots = `Between 1 and ${MaxSlots} slots.`;
      else if (
        parsed.rewardUgnot != null &&
        parsed.rewardUgnot > 0n &&
        parsed.rewardUgnot % BigInt(parsed.slots) !== 0n
      )
        e.reward = `The reward must split evenly across ${parsed.slots} slots.`;
    } else {
      if (parsed.maxEntries == null || parsed.maxEntries < 1 || parsed.maxEntries > MaxEntries)
        e.maxEntries = `Between 1 and ${MaxEntries} entries.`;
      else if (
        parsed.rewardUgnot != null &&
        parsed.rewardUgnot > 0n &&
        parsed.rewardUgnot < BigInt(parsed.maxEntries)
      )
        e.reward = `At least 1 ugnot per possible entry — ${parsed.maxEntries} entries needs ${parsed.maxEntries} ugnot minimum.`;
    }
    if (parsed.lease == null) e.lease = "A whole number of blocks.";
    else if (parsed.lease < BigInt(MinBlocks) || parsed.lease > BigInt(MaxBlocks))
      e.lease = `Between ${MinBlocks} and ${MaxBlocks} blocks.`;
    if (parsed.review == null) e.review = "A whole number of blocks.";
    else if (parsed.review < BigInt(MinBlocks) || parsed.review > BigInt(MaxBlocks))
      e.review = `Between ${MinBlocks} and ${MaxBlocks} blocks.`;
    if (parsed.deadline == null)
      e.deadline =
        d.deadline.trim() === ""
          ? "Still reading the current height — try again in a moment."
          : "A whole block height.";
    else if (d.kind === "slots" && parsed.lease != null && parsed.deadline <= h + parsed.lease)
      e.deadline = "Must be beyond the current height plus the lease.";
    else if (d.kind === "contest" && parsed.deadline <= h + BigInt(MinBlocks))
      e.deadline = `Must be at least ${MinBlocks} blocks beyond the current height.`;
    if (!d.ack)
      e.ack =
        d.kind === "contest"
          ? "Required — the reward is locked once posted."
          : "Required — the reward is locked once posted.";
    if (
      wallet.ready &&
      wallet.balance != null &&
      parsed.rewardUgnot != null &&
      parsed.rewardUgnot > 0n &&
      parsed.rewardUgnot + FEE_HEADROOM > wallet.balance
    ) {
      e.balance = `Your balance (${formatGNOT(wallet.balance)} GNOT) can’t cover the reward plus ~1 GNOT of fee headroom.`;
    }
    return e;
  }, [d, parsed, h, wallet.ready, wallet.balance]);

  const valid = Object.keys(errors).length === 0;
  const show = (k: string) => touched && errors[k];

  const set = (k: keyof Draft, v: string | boolean) => setD((p) => ({ ...p, [k]: v }));

  const openPost = () => {
    const { rewardUgnot, lease, review, deadline, slots, maxEntries } = parsed;
    if (rewardUgnot == null || review == null || deadline == null) return;
    if (d.kind === "slots" && (lease == null || slots == null)) return;
    if (d.kind === "contest" && maxEntries == null) return;
    const title = d.title.trim();
    const spec = d.spec;
    setTxReq({
      title: d.kind === "contest" ? "Post contest" : "Post quest",
      detail:
        d.kind === "contest"
          ? `Sends ${formatGNOT(rewardUgnot)} GNOT with the call — locked until a winner is awarded or the reward splits among valid entries.`
          : `Sends ${formatGNOT(rewardUgnot)} GNOT with the call — ${slots} equal share${slots === 1 ? "" : "s"} of ${formatGNOT(rewardUgnot / BigInt(slots ?? 1))} GNOT each, locked until paid or returned.`,
      amount: rewardUgnot,
      build: (caller) =>
        d.kind === "contest"
          ? buildPostContest(caller, {
              title,
              spec,
              maxEntries: BigInt(maxEntries ?? 1),
              reviewBlocks: review,
              deadline,
              rewardUgnot,
            })
          : buildPostSlots(caller, {
              title,
              spec,
              slots: BigInt(slots ?? 1),
              leaseBlocks: lease ?? 0n,
              reviewBlocks: review,
              deadline,
              rewardUgnot,
            }),
      recheck: async () => {
        const ct = await fetchChainTime();
        if (deadline <= ct.height) return "The deadline block already passed — bump it and try again.";
        const me = wallet.address;
        if (me) {
          const bal = await fetchBalance(me).catch(() => null);
          if (bal != null && rewardUgnot + FEE_HEADROOM > bal) {
            return "Your balance no longer covers the reward plus the fee.";
          }
        }
        return null;
      },
    });
  };

  const onPosted = (hash: string | null) => {
    void wallet.refreshBalance();
    setD(DEFAULTS);
    try {
      sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
    // Resolve the new quest id from the tx's QuestPosted event.
    if (hash) {
      void fetchTxOutcome(hash)
        .then((o) => o && postedQuestId(o))
        .then((qid) => {
          if (qid != null) {
            toast(`Quest #${qid} is on the board.`, { kind: "success" });
            nav(`/quests/${qid}`);
          } else {
            toast("Posted — see it on the board.", { kind: "success" });
            nav("/quests");
          }
        })
        .catch(() => {
          toast("Posted — see it on the board.", { kind: "success" });
          nav("/quests");
        });
    } else {
      nav("/quests");
    }
  };

  return (
    <main id="main" className="wrap narrow">
      <div className="page-title">
        <div>
          <div className="eyebrow brass">PIN A NEW NOTICE</div>
          <h1>
            Make good work <em>happen.</em>
          </h1>
          <p>A clear brief. A fair reward. The realm takes care of the handshake.</p>
        </div>
      </div>
      {wallet.status === "disconnected" ? <NotConnectedBanner /> : null}
      <div className="post-layout">
        <form
          id="post-form"
          className="post-form"
          onSubmit={(e) => {
            e.preventDefault();
            setTouched(true);
            if (!valid) {
              // Timing errors live inside the collapsed disclosure — reveal them.
              if (errors.lease || errors.deadline) setAdvanced(true);
              return;
            }
            if (!wallet.ready) {
              wallet.connect();
              return;
            }
            openPost();
          }}
        >
          <section className="form-section">
            <h3>
              <span>01</span>Describe the work
            </h3>
            <div className="kind-toggle" role="radiogroup" aria-label="Quest kind">
              <button
                type="button"
                className={`tab ${d.kind === "slots" ? "active" : ""}`}
                role="radio"
                aria-checked={d.kind === "slots"}
                onClick={() => set("kind", "slots")}
              >
                Several workers — slots
              </button>
              <button
                type="button"
                className={`tab ${d.kind === "contest" ? "active" : ""}`}
                role="radio"
                aria-checked={d.kind === "contest"}
                onClick={() => set("kind", "contest")}
              >
                A contest — one winner
              </button>
            </div>
            <p className="help" style={{ marginTop: -4, marginBottom: 18 }}>
              {d.kind === "slots"
                ? "The reward divides into equal shares — each accepted slot earns one."
                : "One reward, one winner — or an equal split if you let the judging window lapse."}
            </p>
            <div className="form-group">
              <label htmlFor="post-title">Quest title</label>
              <input
                id="post-title"
                name="title"
                className="input"
                required
                placeholder="e.g. Write a getting-started guide"
                value={d.title}
                onChange={(e) => set("title", e.target.value)}
                aria-describedby="post-title-help post-title-err"
                aria-invalid={!!show("title")}
              />
              <p className="help" id="post-title-help">
                A specific outcome, not a mystery. Up to {MaxTitle} bytes ({byteLen(d.title)} used).
              </p>
              {show("title") ? (
                <p className="help" id="post-title-err" role="alert" style={{ color: "var(--red)" }}>
                  {errors.title}
                </p>
              ) : null}
            </div>
            <div className="form-group">
              <label htmlFor="post-desc">The brief &amp; acceptance criteria</label>
              <textarea
                id="post-desc"
                name="desc"
                required
                placeholder="What needs doing? What does finished look like? Include the proof you want to see."
                style={{ minHeight: 170 }}
                value={d.spec}
                onChange={(e) => set("spec", e.target.value)}
                aria-describedby="post-desc-help post-desc-err"
                aria-invalid={!!show("spec")}
              />
              <p className="help" id="post-desc-help">
                At least 40 characters. Clear criteria make for a fair review. ({byteLen(d.spec)}/
                {MaxSpec} bytes)
              </p>
              {show("spec") ? (
                <p className="help" id="post-desc-err" role="alert" style={{ color: "var(--red)" }}>
                  {errors.spec}
                </p>
              ) : null}
            </div>
          </section>
          <section className="form-section">
            <h3>
              <span>02</span>Put a reward behind it
            </h3>
            <div className="two-cols">
              <div className="form-group">
                <label htmlFor="post-reward">Reward</label>
                <div className="amount-field">
                  <input
                    id="post-reward"
                    name="reward"
                    className="input"
                    inputMode="decimal"
                    required
                    placeholder="5"
                    value={d.reward}
                    onChange={(e) => set("reward", e.target.value)}
                    aria-describedby="post-reward-help post-reward-err"
                    aria-invalid={!!show("reward")}
                  />
                  <span className="mono">GNOT</span>
                </div>
                <p className="help" id="post-reward-help">
                  Sent with the post call. Locked immediately. Up to 6 decimals.
                </p>
                {show("reward") ? (
                  <p className="help" id="post-reward-err" role="alert" style={{ color: "var(--red)" }}>
                    {errors.reward}
                  </p>
                ) : null}
              </div>
              {d.kind === "slots" ? (
                <div className="form-group">
                  <label htmlFor="post-slots">Worker slots</label>
                  <div className="amount-field">
                    <input
                      id="post-slots"
                      name="slots"
                      className="input"
                      inputMode="numeric"
                      value={d.slots}
                      onChange={(e) => set("slots", e.target.value)}
                      aria-describedby="post-slots-help post-slots-err"
                      aria-invalid={!!show("slots")}
                    />
                    <span className="mono">slots</span>
                  </div>
                  <p className="help" id="post-slots-help">
                    1–{MaxSlots}. Each share pays{" "}
                    {parsed.rewardUgnot != null && parsed.slots != null && parsed.slots > 0
                      ? `${formatGNOT(parsed.rewardUgnot / BigInt(parsed.slots))} GNOT`
                      : "—"}
                    .
                  </p>
                  {show("slots") ? (
                    <p className="help" id="post-slots-err" role="alert" style={{ color: "var(--red)" }}>
                      {errors.slots}
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="form-group">
                  <label htmlFor="post-entries">Max entries</label>
                  <div className="amount-field">
                    <input
                      id="post-entries"
                      name="maxEntries"
                      className="input"
                      inputMode="numeric"
                      value={d.maxEntries}
                      onChange={(e) => set("maxEntries", e.target.value)}
                      aria-describedby="post-entries-help post-entries-err"
                      aria-invalid={!!show("maxEntries")}
                    />
                    <span className="mono">entries</span>
                  </div>
                  <p className="help" id="post-entries-help">
                    1–{MaxEntries}. At least 1 ugnot per possible entry.
                  </p>
                  {show("maxEntries") ? (
                    <p className="help" id="post-entries-err" role="alert" style={{ color: "var(--red)" }}>
                      {errors.maxEntries}
                    </p>
                  ) : null}
                </div>
              )}
            </div>
            <div className="form-group">
              <label htmlFor="post-review">{d.kind === "contest" ? "Judging window" : "Review window"}</label>
              <div className="amount-field">
                <input
                  id="post-review"
                  name="review"
                  className="input"
                  inputMode="numeric"
                  value={d.review}
                  onChange={(e) => set("review", e.target.value)}
                  aria-describedby="post-review-help post-review-err"
                  aria-invalid={!!show("review")}
                />
                <span className="mono">blocks</span>
              </div>
              <p className="help" id="post-review-help">
                {d.kind === "contest"
                  ? "How long you get to pick a winner after the deadline ("
                  : "How long the poster gets to review a submission ("}
                {parsed.review != null
                  ? `~${Math.max(1, Math.round((Number(parsed.review) * clock.blockSeconds) / 60))} min`
                  : "—"}
                ). {MinBlocks}–{MaxBlocks} blocks.
              </p>
              {show("review") ? (
                <p className="help" id="post-review-err" role="alert" style={{ color: "var(--red)" }}>
                  {errors.review}
                </p>
              ) : null}
            </div>
            <details
              className="advanced-timing"
              open={advanced}
              onToggle={(e) => setAdvanced((e.target as HTMLDetailsElement).open)}
            >
              <summary className="text-link" style={{ cursor: "pointer" }}>
                Advanced timing <Icon name="chevron" />
              </summary>
              <div className="two-cols" style={{ marginTop: 14 }}>
                {d.kind === "contest" ? null : (
                <div className="form-group">
                  <label htmlFor="post-lease">Claim lease</label>
                  <div className="amount-field">
                    <input
                      id="post-lease"
                      name="lease"
                      className="input"
                      inputMode="numeric"
                      value={d.lease}
                      onChange={(e) => set("lease", e.target.value)}
                      aria-describedby="post-lease-help post-lease-err"
                      aria-invalid={!!show("lease")}
                    />
                    <span className="mono">blocks</span>
                  </div>
                  <p className="help" id="post-lease-help">
                    How long a worker’s claim lasts (
                    {parsed.lease != null
                      ? `~${Math.max(1, Math.round((Number(parsed.lease) * clock.blockSeconds) / 60))} min`
                      : "—"}
                    ). {MinBlocks}–{MaxBlocks}.
                  </p>
                  {show("lease") ? (
                    <p className="help" id="post-lease-err" role="alert" style={{ color: "var(--red)" }}>
                      {errors.lease}
                    </p>
                  ) : null}
                </div>
                )}
                <div className="form-group">
                  <label htmlFor="post-deadline">Quest deadline</label>
                  <div className="amount-field">
                    <input
                      id="post-deadline"
                      name="deadline"
                      className="input"
                      inputMode="numeric"
                      placeholder={defaultDeadline ? String(defaultDeadline) : "block height"}
                      value={d.deadline}
                      onChange={(e) => set("deadline", e.target.value)}
                      aria-describedby="post-deadline-help post-deadline-err"
                      aria-invalid={!!show("deadline")}
                    />
                    <span className="mono">block</span>
                  </div>
                  <p className="help" id="post-deadline-help">
                    Last height a claim is allowed. Defaults to current height + ~7 days
                    {defaultDeadline ? ` (block ${defaultDeadline})` : ""}.
                  </p>
                  {show("deadline") ? (
                    <p className="help" id="post-deadline-err" role="alert" style={{ color: "var(--red)" }}>
                      {errors.deadline}
                    </p>
                  ) : null}
                </div>
              </div>
            </details>
            <div className="callout" style={{ marginTop: 10 }}>
              <Icon name="hourglass" />
              {d.kind === "contest" ? (
                <p>
                  <strong>Pick a winner inside the judging window.</strong>
                  <br />
                  If you don’t pick a winner within the judging window after the deadline, the
                  reward is split equally among valid entries; any leftover ugnot returns to you.
                </p>
              ) : (
                <p>
                  <strong>Review on time. Or the worker can claim.</strong>
                  <br />A submission starts the realm’s review window. Reject before that deadline —
                  after it, the worker can claim the payout. Accept stays possible at any time. No
                  refunds after submission.
                </p>
              )}
            </div>
          </section>
          <section className="form-section">
            <label className="check-label">
              <input
                type="checkbox"
                id="post-ack"
                name="ack"
                checked={d.ack}
                onChange={(e) => set("ack", e.target.checked)}
                aria-describedby="post-ack-err"
              />
              <span>
                {d.kind === "contest"
                  ? "I understand the GNOT is locked in the realm, and if I don’t award a winner in time it splits among valid entries."
                  : "I understand that the GNOT is locked in the realm, and I cannot refund the reward after a worker submits proof."}
              </span>
            </label>
            {show("ack") ? (
              <p className="help" id="post-ack-err" role="alert" style={{ color: "var(--red)" }}>
                {errors.ack}
              </p>
            ) : null}
            {show("balance") ? (
              <p className="help" role="alert" style={{ color: "var(--red)" }}>
                {errors.balance}
              </p>
            ) : null}
            <div className="actions">
              {wallet.status === "wrong-chain" ? (
                <button type="button" className="btn" onClick={() => void wallet.switchChain()}>
                  Switch to {CHAIN_NAME} <Icon name="arrow" />
                </button>
              ) : (
                <button type="submit" className="btn">
                  {wallet.ready
                    ? `Post quest · ${parsed.rewardUgnot != null ? formatGNOT(parsed.rewardUgnot) : "—"} GNOT`
                    : "Connect wallet to post"}{" "}
                  <Icon name="arrow" />
                </button>
              )}
              <Link className="btn secondary" to="/quests">
                Back to board
              </Link>
            </div>
            <p className="help terms-note" style={{ marginTop: 13 }}>
              Nothing is sent until you approve the transaction in Adena — your draft stays on this
              page either way.
            </p>
          </section>
        </form>
        <aside className="post-preview">
          <div className="preview-label">
            <Icon name="file" />
            YOUR NOTICE, AT A GLANCE
          </div>
          <div className="notice">
            <div className="notice-top">
              <span className="eyebrow">
                NEW QUEST <span className={`mono kind-badge ${d.kind}`}>{d.kind === "slots" ? "SLOTS" : "CONTEST"}</span>
              </span>
              <div className="reward">
                <span>{d.reward || "—"}</span>
                <small>GNOT</small>
              </div>
            </div>
            <h3>{d.title || "Your next great quest"}</h3>
            <p>{d.spec || "A clear brief brings the right people to your notice."}</p>
            <div className="notice-footer">
              <StatusPill status={ContractStatus.Open} />
              <span>Reward locked</span>
            </div>
          </div>
          <div className="cost-summary">
            <div className="detail-row">
              <span>Reward to lock</span>
              <b className="mono">{d.reward ? `${formatGNOT(parseGNOT(d.reward) ?? 0n)} GNOT` : "0 GNOT"}</b>
            </div>
            <div className="detail-row">
              <span>Network fee</span>
              <b>Shown in Adena</b>
            </div>
            <div className="detail-row">
              <span>Your balance</span>
              <b className="mono">
                {wallet.ready
                  ? wallet.balance != null
                    ? `${formatGNOT(wallet.balance)} GNOT`
                    : "reading…"
                  : "— connect wallet"}
              </b>
            </div>
            <div className="detail-row total">
              <span>Due when posting</span>
              <b className="mono">
                {d.reward ? `${formatGNOT(parseGNOT(d.reward) ?? 0n)} GNOT + fee` : "0 GNOT + fee"}
              </b>
            </div>
          </div>
          <p className="terms-note" style={{ marginTop: 17 }}>
            Writing and reading are open to everyone. Posting is a signed, on-chain transaction.
          </p>
          <Link to="/about" className="text-link" style={{ fontSize: 11, marginTop: 18 }}>
            Understand the rules <Icon name="arrow" />
          </Link>
        </aside>
      </div>
      {txReq ? (
        <TransactionDialog
          req={txReq}
          onClose={() => setTxReq(null)}
          onConfirmed={onPosted}
        />
      ) : null}
    </main>
  );
}
