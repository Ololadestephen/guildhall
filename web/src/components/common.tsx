// Shared building blocks: status pill, state boxes, skeletons, addresses.

import { Link } from "react-router-dom";
import { ContractStatus } from "../chain/rules";
import { AGENT_ADDRESS, CHAIN_NAME } from "../chain/config";
import { useToast } from "../app/toast";
import { Icon } from "./icons";

export function statusLabel(s: ContractStatus): string {
  switch (s) {
    case ContractStatus.Open:
      return "Open";
    case ContractStatus.Claimed:
      return "Claimed";
    case ContractStatus.Submitted:
      return "In review";
    case ContractStatus.Paid:
      return "Paid";
    case ContractStatus.Refunded:
      return "Refunded";
    case ContractStatus.Cancelled:
      return "Cancelled";
  }
}

export function pillClass(s: ContractStatus): string {
  switch (s) {
    case ContractStatus.Open:
      return "open";
    case ContractStatus.Claimed:
      return "claimed";
    case ContractStatus.Submitted:
      return "submitted";
    case ContractStatus.Paid:
      return "paid";
    default:
      return "cancelled";
  }
}

export function StatusPill({ status }: { status: ContractStatus }) {
  return <span className={`pill ${pillClass(status)}`}>{statusLabel(status)}</span>;
}

/** Display label for an address: known alias or shortened g1… form. */
export function addrLabel(address: string): string {
  if (address === AGENT_ADDRESS) return "guildhall-agent";
  if (address.length <= 16) return address;
  return `${address.slice(0, 10)}…${address.slice(-6)}`;
}

export function shortAddr(address: string): string {
  if (address.length <= 18) return address;
  return `${address.slice(0, 8)}…${address.slice(-6)}`;
}

export function StateBox({
  icon,
  title,
  body,
  children,
  alert,
}: {
  icon: "file" | "search" | "alert";
  title: string;
  body: string;
  children?: React.ReactNode;
  alert?: boolean;
}) {
  return (
    <div className="state-box" role={alert ? "alert" : undefined}>
      <div className="state-symbol">
        <Icon name={icon} />
      </div>
      <h3>{title}</h3>
      <p>{body}</p>
      {children}
    </div>
  );
}

export function QuestSkeleton({ label = "quests" }: { label?: string }) {
  return (
    <div className="skeleton-card" role="status" aria-label={`Loading ${label}`} aria-busy="true">
      <div className="skeleton sk-line sk-short" />
      <div className="skeleton sk-title" />
      <div className="skeleton sk-line" />
      <div className="skeleton sk-line" />
      <div className="skeleton sk-line sk-short" />
      <p className="access-note">Reading from Onyx…</p>
    </div>
  );
}

export function ReadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="state-box" role="alert">
      <div className="state-symbol">
        <Icon name="alert" />
      </div>
      <h3>The board is taking a breather</h3>
      <p>
        We couldn’t read the realm. Your funds and quest state are unchanged.
        <br />
        <span className="mono" style={{ fontSize: "0.85em" }}>{message}</span>
      </p>
      <button type="button" className="btn secondary small" onClick={onRetry}>
        Try again <Icon name="refresh" />
      </button>
    </div>
  );
}

export function StaleNote() {
  return (
    <p className="access-note" role="status">
      Showing the last successful read; reconnecting to {CHAIN_NAME}…
    </p>
  );
}

export function NotConnectedBanner() {
  return (
    <div className="banner">
      <Icon name="wallet" />
      <div>
        <strong>Your wallet is not connected</strong>
        <p>You can explore Guildhall. Connect Adena to sign a transaction.</p>
      </div>
    </div>
  );
}

export function WorkerLink({ address, children }: { address: string; children?: React.ReactNode }) {
  return (
    <Link className="mono" to={`/workers/${address}`}>
      {children ?? addrLabel(address)} <Icon name="arrow" />
    </Link>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string | undefined }) {
  const { toast } = useToast();
  return (
    <button
      type="button"
      className="btn small secondary copy-btn"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          toast("Copied.", { kind: "success" });
        } catch {
          toast("Couldn’t copy automatically.", {
            hint: "Select the text and copy it manually.",
            kind: "error",
          });
        }
      }}
    >
      <Icon name="copy" /> {label}
    </button>
  );
}

/** Code block in JetBrains Mono with a copy button. Default: horizontal
 * scroll inside the block; `wrap` soft-wraps long lines instead. */
export function CodeBlock({
  code,
  label,
  wrap,
}: {
  code: string;
  label?: string | undefined;
  wrap?: boolean | undefined;
}) {
  return (
    <div className={`code-block${wrap ? " wrap" : ""}`}>
      <pre>
        <code>{code}</code>
      </pre>
      <CopyButton text={code} label={label} />
    </div>
  );
}
