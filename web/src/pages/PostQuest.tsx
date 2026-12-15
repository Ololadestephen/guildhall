// Post quest: full form per design (title/brief/reward + Advanced timing),
// byte-length contract validation, live notice preview, cost summary.
// The draft survives in sessionStorage across connect/reject/failure;
// confirmed posts resolve the new quest id from the tx's QuestPosted event.

import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useChainClock } from "../app/chainTime";
import { useWallet } from "../app/wallet";
import { useToast } from "../app/toast";
import {
  blockToTime,
  blocksToDuration,
  fetchChainTime,
  formatLocalTime,
  secondsToBlocks,
} from "../chain/height";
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
import { PayoutExplainer } from "../components/common";
import { TransactionDialog, type TxRequest } from "../components/TransactionDialog";
import { buildPostContest, buildPostSlots } from "../wallet/tx";

// Headroom the poster needs on top of the reward for the network fee
// (spec: warn when reward > balance - 1 GNOT).
const FEE_HEADROOM = 1_000_000n;

// Mirrors the realm's minShareUgnot: each slots share and each contest
// reward must reach 0.1 GNOT or the post is dust.
const MIN_SHARE_UGNOT = 100_000n;

const DRAFT_KEY = "guildhall:post-draft";

function loadDraft(): Draft {
  try {
    const s = sessionStorage.getItem(DRAFT_KEY);
    if (s) {
      const raw = JSON.parse(s) as Partial<Draft>;
      const out = { ...DEFAULTS, ...raw };
      // Drafts saved before preset timing stored a literal deadline block.
      if (raw.deadlineSel == null && (raw.deadline ?? "").trim() !== "")
        out.deadlineSel = "custom";
      return out;
    }
  } catch {
    /* ignore */
  }
  return DEFAULTS;
}

type QuestKind = "slots" | "contest";
type TimingFieldKey = "lease" | "review" | "deadline";

interface Draft {
  kind: QuestKind;
  title: string;
  spec: string;
  reward: string;
  slots: string;
  maxEntries: string;
  lease: string;
  leaseSel: string;
  review: string;
  reviewSel: string;
  deadline: string;
  deadlineSel: string;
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
  leaseSel: "6h",
  review: "1200",
  reviewSel: "1d",
  deadline: "",
  deadlineSel: "7d",
  ack: false,
};

interface TimingPreset {
  key: string;
  label: string;
  secs: number;
}

const REVIEW_PRESETS: TimingPreset[] = [
  { key: "1h", label: "1 hour", secs: 3600 },
  { key: "6h", label: "6 hours", secs: 21600 },
  { key: "1d", label: "1 day", secs: 86400 },
  { key: "3d", label: "3 days", secs: 259200 },
];
const LEASE_PRESETS: TimingPreset[] = REVIEW_PRESETS.slice(0, 3);
const DEADLINE_PRESETS: TimingPreset[] = [
  { key: "7d", label: "7 days", secs: 604800 },
  { key: "14d", label: "14 days", secs: 1209600 },
  { key: "30d", label: "30 days", secs: 2592000 },
];

const presetSecs = (list: TimingPreset[], key: string) =>
  list.find((p) => p.key === key)?.secs ?? null;

// One timing row: preset chips + a Custom chip that reveals the blocks input.
function TimingField({
  id,
  label,
  presets,
  sel,
  onSel,
  customValue,
  onCustom,
  help,
  error,
}: {
  id: string;
  label: string;
  presets: TimingPreset[];
  sel: string;
  onSel: (key: string) => void;
  customValue: string;
  onCustom: (v: string) => void;
  help: string;
  error?: string | undefined;
}) {
  const custom = sel === "custom";
  return (
    <div className="form-group">
      <label id={`${id}-label`} htmlFor={id}>
        {label}
      </label>
      <div className="chip-row" role="radiogroup" aria-labelledby={`${id}-label`}>
        {presets.map((p) => (
          <button
            type="button"
            key={p.key}
            role="radio"
            aria-checked={sel === p.key}
            className={`chip${sel === p.key ? " active" : ""}`}
            onClick={() => onSel(p.key)}
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          role="radio"
          aria-checked={custom}
          className={`chip${custom ? " active" : ""}`}
          onClick={() => onSel("custom")}
        >
          Custom
        </button>
      </div>
      {custom ? (
        <div className="amount-field">
          <input
            id={id}
            className="input"
            inputMode="numeric"
            value={customValue}
            onChange={(e) => onCustom(e.target.value)}
            aria-describedby={`${id}-help ${id}-err`}
            aria-invalid={!!error}
          />
          <span className="mono">blocks</span>
        </div>
      ) : null}
      <p className="help" id={`${id}-help`}>
        {help}
      </p>
      {error ? (
        <p className="help" id={`${id}-err`} role="alert" style={{ color: "var(--red)" }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function PostQuest() {
  const wallet = useWallet();
  const clock = useChainClock();
  const nav = useNavigate();
  const { toast } = useToast();
  const [d, setD] = useState<Draft>(loadDraft);
  const [touched, setTouched] = useState(false);
  const [txReq, setTxReq] = useState<TxRequest | null>(null);
  const h = clock.sample?.height ?? 0n;
  const bs = clock.blockSeconds;

  useEffect(() => {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch {
      /* ignore */
    }
  }, [d]);

  const parsed = useMemo(() => {
    const rewardUgnot = parseGNOT(d.reward);
    const leaseSecs = presetSecs(LEASE_PRESETS, d.leaseSel);
    const reviewSecs = presetSecs(REVIEW_PRESETS, d.reviewSel);
    const deadlineSecs = presetSecs(DEADLINE_PRESETS, d.deadlineSel);
    const lease =
      d.leaseSel === "custom"
        ? /^\d+$/.test(d.lease)
          ? BigInt(d.lease)
          : null
        : leaseSecs != null
          ? secondsToBlocks(leaseSecs, bs)
          : null;
    const review =
      d.reviewSel === "custom"
        ? /^\d+$/.test(d.review)
          ? BigInt(d.review)
          : null
        : reviewSecs != null
          ? secondsToBlocks(reviewSecs, bs)
          : null;
    const deadline =
      d.deadlineSel === "custom"
        ? /^\d+$/.test(d.deadline)
          ? BigInt(d.deadline)
          : null
        : deadlineSecs != null && h > 0n
          ? h + secondsToBlocks(deadlineSecs, bs)
          : null;
    const slots = /^\d+$/.test(d.slots) ? Number(d.slots) : null;
    const maxEntries = /^\d+$/.test(d.maxEntries) ? Number(d.maxEntries) : null;
    return { rewardUgnot, lease, review, deadline, slots, maxEntries };
  }, [d.reward, d.slots, d.maxEntries, d.lease, d.leaseSel, d.review, d.reviewSel, d.deadline, d.deadlineSel, h, bs]);

  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    const title = d.title.trim();
    if (title === "") e.title = "A title is required.";
    else if (byteLen(title) > MaxTitle) e.title = `Over the ${MaxTitle}-byte limit (${byteLen(title)} bytes).`;
    if (byteLen(d.spec) > MaxSpec) e.spec = `Over the ${MaxSpec}-byte limit (${byteLen(d.spec)} bytes).`;
    else if (d.spec.trim() !== "" && d.spec.trim().length < 40)
      e.spec = "Give the brief a little more: at least 40 characters, with acceptance criteria.";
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
      else if (
        parsed.rewardUgnot != null &&
        parsed.rewardUgnot > 0n &&
        parsed.rewardUgnot / BigInt(parsed.slots) < MIN_SHARE_UGNOT
      )
        e.reward = `Each slot must pay at least 0.1 GNOT.`;
    } else {
      if (parsed.maxEntries == null || parsed.maxEntries < 1 || parsed.maxEntries > MaxEntries)
        e.maxEntries = `Between 1 and ${MaxEntries} entries.`;
      else if (
        parsed.rewardUgnot != null &&
        parsed.rewardUgnot > 0n &&
        parsed.rewardUgnot < BigInt(parsed.maxEntries)
      )
        e.reward = `At least 1 ugnot per possible entry. ${parsed.maxEntries} entries needs ${parsed.maxEntries} ugnot minimum.`;
      else if (parsed.rewardUgnot != null && parsed.rewardUgnot > 0n && parsed.rewardUgnot < MIN_SHARE_UGNOT)
        e.reward = `The contest reward must be at least 0.1 GNOT.`;
    }
    // Contests have no lease — only validate it when the field is shown.
    if (d.kind === "slots") {
      if (parsed.lease == null) e.lease = "A whole number of blocks.";
      else if (parsed.lease < BigInt(MinBlocks) || parsed.lease > BigInt(MaxBlocks))
        e.lease = `Between ${MinBlocks} and ${MaxBlocks} blocks.`;
    }
    if (parsed.review == null) e.review = "A whole number of blocks.";
    else if (parsed.review < BigInt(MinBlocks) || parsed.review > BigInt(MaxBlocks))
      e.review = `Between ${MinBlocks} and ${MaxBlocks} blocks.`;
    if (parsed.deadline == null)
      e.deadline =
        d.deadlineSel === "custom"
          ? "A whole block height."
          : "Still reading the current height. Try again in a moment.";
    else if (d.kind === "slots" && parsed.lease != null && parsed.deadline <= h + parsed.lease)
      e.deadline = "Must be beyond the current height plus the lease.";
    else if (d.kind === "contest" && parsed.deadline <= h + BigInt(MinBlocks))
      e.deadline = `Must be at least ${MinBlocks} blocks beyond the current height.`;
    if (!d.ack) e.ack = "Required. The reward is locked once posted.";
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

  // Switching to Custom prefills the input with the value the preset resolved to.
  const pickTiming = (field: TimingFieldKey, key: string) =>
    setD((p) => {
      const next = { ...p, [`${field}Sel`]: key };
      if (key === "custom") {
        const resolved =
          field === "lease" ? parsed.lease : field === "review" ? parsed.review : parsed.deadline;
        if (resolved != null) next[field] = String(resolved);
      }
      return next;
    });

  const durationHelp = (blocks: bigint | null) =>
    blocks != null
      ? `${blocksToDuration(blocks, bs)} · ${blocks.toLocaleString("en-US")} blocks`
      : `${MinBlocks}–${MaxBlocks} blocks.`;

  const deadlineHelp =
    parsed.deadline != null && clock.sample != null
      ? `${formatLocalTime(blockToTime(parsed.deadline, clock.sample, bs))} · block ${parsed.deadline.toLocaleString("en-US")}`
      : "The block height when the quest stops taking work.";

  const shareLine =
    d.kind === "slots"
      ? parsed.rewardUgnot != null && parsed.slots != null && parsed.slots > 0
        ? `${formatGNOT(parsed.rewardUgnot / BigInt(parsed.slots))} GNOT per slot`
        : "An equal share per slot"
      : parsed.rewardUgnot != null && parsed.rewardUgnot > 0n
        ? `${formatGNOT(parsed.rewardUgnot)} GNOT to the winner`
        : "Reward to the winner";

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
          ? `Sends ${formatGNOT(rewardUgnot)} GNOT with the call, locked until a winner is awarded or the reward splits among valid entries.`
          : `Sends ${formatGNOT(rewardUgnot)} GNOT with the call: ${slots} equal share${slots === 1 ? "" : "s"} of ${formatGNOT(rewardUgnot / BigInt(slots ?? 1))} GNOT each, locked until paid or returned.`,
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
        if (deadline <= ct.height) return "The deadline block already passed. Bump it and try again.";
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
            toast("Posted. See it on the board.", { kind: "success" });
            nav("/quests");
          }
        })
        .catch(() => {
          toast("Posted. See it on the board.", { kind: "success" });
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
      <div className="post-layout">
        <form
          id="post-form"
          className="post-form"
          onSubmit={(e) => {
            e.preventDefault();
            setTouched(true);
            if (!valid) return;
            if (!wallet.ready) {
              wallet.connect();
              return;
            }
            openPost();
          }}
        >
          <section className="form-section">
            <h3>
              <span>01</span>Pick a quest type
            </h3>
            <div className="kind-cards" role="radiogroup" aria-label="Quest kind">
              <button
                type="button"
                className={`kind-card${d.kind === "slots" ? " active" : ""}`}
                role="radio"
                aria-checked={d.kind === "slots"}
                onClick={() => set("kind", "slots")}
              >
                <strong>Several workers</strong>
                <span>Split the reward into equal slots. Each accepted worker gets a share.</span>
              </button>
              <button
                type="button"
                className={`kind-card${d.kind === "contest" ? " active" : ""}`}
                role="radio"
                aria-checked={d.kind === "contest"}
                onClick={() => set("kind", "contest")}
              >
                <strong>Contest</strong>
                <span>Many people enter, you pick one winner. No pick in time means an equal split.</span>
              </button>
            </div>
          </section>
          <section className="form-section">
            <h3>
              <span>02</span>Describe the work
            </h3>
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
              <span>03</span>Put a reward behind it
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
                  <label htmlFor="post-slots">Workers</label>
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
                    {parsed.rewardUgnot != null && parsed.slots != null && parsed.slots > 0
                      ? `Each worker gets ${formatGNOT(parsed.rewardUgnot / BigInt(parsed.slots))} GNOT`
                      : `1 to ${MaxSlots} workers`}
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
                    1 to {MaxEntries} entries.
                  </p>
                  {show("maxEntries") ? (
                    <p className="help" id="post-entries-err" role="alert" style={{ color: "var(--red)" }}>
                      {errors.maxEntries}
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          </section>
          <section className="form-section">
            <h3>
              <span>04</span>Timing
            </h3>
            <div className="two-cols timing-cols">
              <TimingField
                id="post-review"
                label={d.kind === "contest" ? "Judging window" : "Review window"}
                presets={REVIEW_PRESETS}
                sel={d.reviewSel}
                onSel={(k) => pickTiming("review", k)}
                customValue={d.review}
                onCustom={(v) => set("review", v)}
                help={durationHelp(parsed.review)}
                error={show("review") ? errors.review : undefined}
              />
              {d.kind === "slots" ? (
                <TimingField
                  id="post-lease"
                  label="Claim lease"
                  presets={LEASE_PRESETS}
                  sel={d.leaseSel}
                  onSel={(k) => pickTiming("lease", k)}
                  customValue={d.lease}
                  onCustom={(v) => set("lease", v)}
                  help={durationHelp(parsed.lease)}
                  error={show("lease") ? errors.lease : undefined}
                />
              ) : null}
            </div>
            <TimingField
              id="post-deadline"
              label="Quest deadline"
              presets={DEADLINE_PRESETS}
              sel={d.deadlineSel}
              onSel={(k) => pickTiming("deadline", k)}
              customValue={d.deadline}
              onCustom={(v) => set("deadline", v)}
              help={deadlineHelp}
              error={show("deadline") ? errors.deadline : undefined}
            />
          </section>
          <PayoutExplainer
            kind={d.kind}
            share={
              d.kind === "slots" &&
              parsed.rewardUgnot != null &&
              parsed.slots != null &&
              parsed.slots > 0
                ? parsed.rewardUgnot / BigInt(parsed.slots)
                : null
            }
            slotCount={parsed.slots}
            reward={parsed.rewardUgnot}
          />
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
                  : "I understand the GNOT is locked in the realm and I can’t refund a share after a worker submits proof."}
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
                    ? parsed.rewardUgnot != null ? `Post quest · ${formatGNOT(parsed.rewardUgnot)} GNOT` : "Post quest"
                    : "Connect wallet to post"}{" "}
                  <Icon name="arrow" />
                </button>
              )}
              <Link className="btn secondary" to="/quests">
                Back to board
              </Link>
            </div>
            <p className="help terms-note" style={{ marginTop: 13 }}>
              Nothing is sent until you approve the transaction in Adena. Your draft stays on this
              page either way.
            </p>
          </section>
        </form>
        <aside className="post-preview">
          <div className="notice post-sidecard">
            <div className="notice-top">
              <span className="eyebrow">
                NEW QUEST <span className={`mono kind-badge ${d.kind}`}>{d.kind === "slots" ? "SLOTS" : "CONTEST"}</span>
              </span>
              <div className="reward">
                <span>{d.reward || "0"}</span>
                <small>GNOT</small>
              </div>
            </div>
            <h3>{d.title || "Your quest title"}</h3>
            <p className="post-share">{shareLine}</p>
            <div className="line" />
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
                    : "connect wallet"}
                </b>
              </div>
              <div className="detail-row total">
                <span>Due when posting</span>
                <b className="mono">
                  {d.reward ? `${formatGNOT(parseGNOT(d.reward) ?? 0n)} GNOT + fee` : "0 GNOT + fee"}
                </b>
              </div>
            </div>
            <Link to="/about" className="text-link" style={{ fontSize: 11, marginTop: 16 }}>
              Understand the rules <Icon name="arrow" />
            </Link>
          </div>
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
