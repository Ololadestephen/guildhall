// Transaction review → approve → broadcast → confirmed dialog (spec §4).
// The broadcast hash is watched module-level (app/txWatch), so closing the
// dialog never loses the tx and reopening never re-sends it.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { CHAIN_NAME, REALM_PATH } from "../chain/config";
import { gnoscanTxUrl } from "../chain/indexer";
import { formatGNOT } from "../chain/amount";
import { useWallet } from "../app/wallet";
import { useWatchedTx, watchTx } from "../app/txWatch";
import { friendlyError, isRejection, realmErrorCopy, type FriendlyError } from "../wallet/errors";
import { useToast } from "../app/toast";
import type { ContractTx } from "../wallet/adena";

export interface TxRequest {
  /** Short action name, e.g. "Claim quest". */
  title: string;
  /** One-line description of what the tx does. */
  detail: string;
  /** Reward amount shown for pay-affecting calls, ugnot. */
  amount?: bigint;
  /** Who receives the reward (Accept / ClaimPayout). */
  recipient?: string | undefined;
  /** Build the /vm.m_call tx for the connected caller. */
  build: (caller: string) => ContractTx;
  /** Re-check eligibility at fresh height; null = still allowed. */
  recheck: () => Promise<string | null>;
  /** Extra content rendered in the review step (e.g. a reason field). */
  extra?: ReactNode;
  /** Validate user input before signing; null = ok. */
  validate?: () => string | null;
}

type Phase = "review" | "awaiting" | "sent" | "rejected" | "error";

export function TransactionDialog({
  req,
  onClose,
  onConfirmed,
}: {
  req: TxRequest;
  onClose: () => void;
  onConfirmed?: (hash: string | null) => void;
}) {
  const wallet = useWallet();
  const { toast } = useToast();
  const [phase, setPhase] = useState<Phase>("review");
  const [err, setErr] = useState<FriendlyError | null>(null);
  const [hash, setHash] = useState<string | null>(null);
  const [ack, setAck] = useState(false);
  const watched = useWatchedTx(hash);
  const ref = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);

  // Focus trap + Escape + restore focus.
  useEffect(() => {
    lastFocus.current = document.activeElement as HTMLElement;
    const el = ref.current;
    el?.querySelector<HTMLElement>("button, [href], input")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
      if (e.key !== "Tab" || !el) return;
      const items = Array.from(
        el.querySelectorAll<HTMLElement>("button, [href], input, [tabindex]:not([tabindex='-1'])"),
      ).filter((n) => !n.hasAttribute("disabled"));
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      lastFocus.current?.focus();
    };
  }, [onClose]);

  // Notify when the watched tx confirms (or fails) — once each.
  const toastedPhase = useRef<string | null>(null);
  useEffect(() => {
    if (!watched || toastedPhase.current === watched.phase) return;
    if (watched.phase === "confirmed") {
      toastedPhase.current = "confirmed";
      onConfirmed?.(hash);
    } else if (watched.phase === "failed") {
      toastedPhase.current = "failed";
      const f = watched.log
        ? (realmErrorCopy(watched.log) ?? { title: "The realm rejected the transaction." })
        : { title: "The realm rejected the transaction." };
      toast(f.title, { hint: f.hint, kind: "error" });
    }
  }, [watched, onConfirmed, hash, toast]);

  const send = useCallback(async () => {
    setErr(null);
    if (req.validate) {
      const bad = req.validate();
      if (bad) {
        setErr({ title: bad });
        setPhase("error");
        return;
      }
    }
    // Re-check eligibility at fresh state before asking for a signature.
    try {
      const why = await req.recheck();
      if (why) {
        setErr({ title: why });
        setPhase("error");
        return;
      }
    } catch {
      setErr({ title: "Couldn’t re-check the quest — try again." });
      setPhase("error");
      return;
    }
    setPhase("awaiting");
    try {
      const res = await wallet.sign(req.build(wallet.address!));
      if (!res.hash) throw new Error("the wallet returned no tx hash");
      setHash(res.hash);
      watchTx(res.hash, req.title);
      setPhase("sent");
    } catch (e) {
      const f = friendlyError(e);
      if (isRejection(e)) {
        // Neutral — the user chose to stop.
        toast(f.title, { hint: f.hint, kind: "info" });
        setPhase("rejected");
      } else {
        toast(f.title, { hint: f.hint, kind: "error" });
        setErr(f);
        setPhase("error");
      }
    }
  }, [req, wallet, toast]);

  const failedRealm = watched?.phase === "failed";
  const failedCopy: FriendlyError | null = failedRealm
    ? (watched.log
        ? (realmErrorCopy(watched.log) ?? {
            title: "The realm rejected the transaction.",
            detail: watched.log,
          })
        : { title: "The realm rejected the transaction." })
    : null;

  return (
    <div className="modal-backdrop" role="presentation" onClick={phase === "awaiting" ? undefined : onClose}>
      <div
        ref={ref}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tx-dialog-title"
        onClick={(e) => e.stopPropagation()}
      >
        {phase === "review" || phase === "awaiting" ? (
          <>
            <h2 id="tx-dialog-title">{req.title}</h2>
            <p>{req.detail}</p>
            <dl>
              <div className="detail-row">
                <dt>Realm</dt>
                <dd className="mono">{REALM_PATH}</dd>
              </div>
              <div className="detail-row">
                <dt>Network</dt>
                <dd>{CHAIN_NAME}</dd>
              </div>
              {req.amount !== undefined ? (
                <div className="detail-row">
                  <dt>Amount</dt>
                  <dd className="mono">{formatGNOT(req.amount)} GNOT</dd>
                </div>
              ) : null}
              {req.recipient ? (
                <div className="detail-row">
                  <dt>Goes to</dt>
                  <dd className="mono">{req.recipient}</dd>
                </div>
              ) : null}
              <div className="detail-row">
                <dt>Fee</dt>
                <dd>Set by Adena at signing</dd>
              </div>
            </dl>
            {req.extra ?? null}
            {req.amount !== undefined ? (
              <label className="check-label" style={{ marginTop: 14 }}>
                <input
                  type="checkbox"
                  checked={ack}
                  onChange={(e) => setAck(e.target.checked)}
                />
                <span>I’ve checked the quest and the amount.</span>
              </label>
            ) : null}
            <div className="actions" style={{ marginTop: 18 }}>
              <button
                type="button"
                className="btn full green"
                onClick={send}
                disabled={phase === "awaiting" || (req.amount !== undefined && !ack)}
              >
                {phase === "awaiting" ? "Approve in Adena…" : "Sign with Adena"}
              </button>
              {phase === "awaiting" ? (
                <p className="fine-print">Check the Adena window to approve.</p>
              ) : (
                <button type="button" className="quiet-button" onClick={onClose}>
                  Cancel
                </button>
              )}
            </div>
          </>
        ) : null}

        {phase === "sent" ? (
          <>
            <h2 id="tx-dialog-title">
              {watched?.phase === "confirmed"
                ? "Confirmed on chain"
                : failedRealm
                  ? "The realm said no"
                  : watched?.phase === "unknown"
                    ? "Confirmation unknown"
                    : "Broadcast"}
            </h2>
            {failedRealm && failedCopy ? (
              <>
                <p>
                  {failedCopy.title}
                  {failedCopy.hint ? <> {failedCopy.hint}</> : null}
                </p>
                {failedCopy.detail ? (
                  <details className="tx-details">
                    <summary>Details</summary>
                    <p className="mono">{failedCopy.detail}</p>
                  </details>
                ) : null}
              </>
            ) : watched?.phase === "unknown" ? (
              <>
                <p>Sent — but confirmation timed out. It may still land on chain.</p>
                {watched.log ? (
                  <details className="tx-details">
                    <summary>Details</summary>
                    <p className="mono">{watched.log}</p>
                  </details>
                ) : null}
              </>
            ) : (
              <p>
                {watched?.phase === "confirmed"
                  ? "The transaction is in a block."
                  : "Sent — waiting for the next block."}
              </p>
            )}
            {hash ? (
              <p className="mono" style={{ overflowWrap: "anywhere", fontSize: 10 }}>
                <a href={gnoscanTxUrl(hash)} target="_blank" rel="noopener noreferrer">
                  {hash}
                </a>
              </p>
            ) : null}
            <div className="actions" style={{ marginTop: 18 }}>
              <button type="button" className="btn full" onClick={onClose}>
                Done
              </button>
            </div>
          </>
        ) : null}

        {phase === "rejected" ? (
          <>
            <h2 id="tx-dialog-title">Nothing was sent</h2>
            <p>You declined the signature in Adena. The quest is unchanged.</p>
            <div className="actions" style={{ marginTop: 18 }}>
              <button type="button" className="btn secondary full" onClick={() => setPhase("review")}>
                Try again
              </button>
              <button type="button" className="quiet-button" onClick={onClose}>
                Close
              </button>
            </div>
          </>
        ) : null}

        {phase === "error" ? (
          <>
            <h2 id="tx-dialog-title">Couldn’t send</h2>
            <p>
              {err?.title}
              {err?.hint ? <> {err.hint}</> : null}
            </p>
            {err?.detail ? (
              <details className="tx-details">
                <summary>Details</summary>
                <p className="mono">{err.detail}</p>
              </details>
            ) : null}
            <div className="actions" style={{ marginTop: 18 }}>
              <button type="button" className="btn secondary full" onClick={() => setPhase("review")}>
                Back
              </button>
              <button type="button" className="quiet-button" onClick={onClose}>
                Close
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
