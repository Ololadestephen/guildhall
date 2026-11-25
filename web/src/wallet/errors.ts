// Error mapping: Adena result codes and realm error strings -> user copy.

import { WalletError } from "./adena";

// Adena error table (notes/design/adena-docs.txt §error codes).
// code + type both checked — 4000 and 4001 are shared by several types.
const ADENA_COPY: Record<string, string> = {
  "1000": "Guildhall isn’t connected to Adena yet. Connect and try again.",
  "1001": "A transaction is already waiting for approval in Adena. Resolve it first.",
  "1002": "The transaction didn’t match Adena’s expected format.",
  "2000": "Adena is locked. Unlock it and try again.",
  "3001": "The connected account changed. Reconnect and try again.",
  "3002": "No account exists in Adena. Create or restore one first.",
  "4005": "Adena doesn’t support this request type.",
  "9000": "Adena hit an unexpected error.",
};

const ADENA_TYPE_COPY: Record<string, string> = {
  TRANSACTION_REJECTED: "Rejected — nothing was sent.",
  SIGN_REJECTED: "Signature declined — nothing was sent.",
  CONNECTION_REJECTED: "Connection not approved. Guildhall stays browse-only.",
  SWITCH_NETWORK_REJECTED: "Network switch declined.",
  ADD_NETWORK_REJECTED: "Adding the network was declined.",
  TRANSACTION_FAILED: "Adena couldn’t send the transaction.",
  SIGN_FAILED: "Adena couldn’t produce a signature.",
  ALREADY_CONNECTED: "Already connected.",
  NETWORK_TIMEOUT: "The network timed out. Check the connection and retry.",
  REDUNDANT_CHANGE_REQUEST: "Already on that network.",
  NETWORK_ALREADY_EXISTS: "That network is already in Adena.",
  UNADDED_NETWORK: "Adena doesn’t know this network yet — add it first.",
  NOT_INITIALIZED_NETWORK: "The network isn’t initialized in Adena.",
};

/** Rejection types are neutral — the user chose to stop. */
export function isRejection(e: unknown): boolean {
  return (
    e instanceof WalletError &&
    /REJECTED$/.test(e.type)
  );
}

export function walletErrorCopy(e: unknown): string {
  if (e instanceof WalletError) {
    return (
      ADENA_TYPE_COPY[e.type] ??
      ADENA_COPY[String(e.code)] ??
      e.message ??
      "The wallet request failed."
    );
  }
  return e instanceof Error ? e.message : "The wallet request failed.";
}

// Realm errors (p/guild/guild.gno:24-47). The tx log carries the message
// text ("guild: ..."), not the identifier — match on the stable prefix.
const GUILD_ERR_COPY: [RegExp, string][] = [
  [/invalid poster/, "That isn’t a valid poster address."],
  [/title is required/, "A title is required."],
  [/title exceeds 80 bytes/, "The title is over 80 bytes."],
  [/spec exceeds 2000 bytes/, "The brief is over 2000 bytes."],
  [/reward must be positive/, "The reward must be more than zero."],
  [/lease blocks out of range/, "The lease must be 100–500000 blocks."],
  [/review blocks out of range/, "The review window must be 100–500000 blocks."],
  [/deadline must be later/, "The deadline must be after now plus the lease."],
  [/quest is not open/, "This quest is no longer open — someone may have claimed it."],
  [/quest is not claimed/, "This quest isn’t claimed right now."],
  [/quest is not submitted/, "There’s no submission to act on."],
  [/caller is not the poster/, "Only the poster can do that."],
  [/caller is not the worker/, "Only the claiming worker can do that."],
  [/poster cannot claim/, "The poster can’t claim their own quest."],
  [/deadline has passed/, "The quest deadline has passed."],
  [/lease has expired/, "The claim lease has expired — the quest is open again."],
  [/review window is still open/, "The review window hasn’t ended yet."],
  [/review window has closed/, "The review window has closed — the worker can claim the payout."],
  [/deadline has not passed/, "The quest deadline hasn’t passed yet."],
  [/pending submission/, "There’s a pending submission — no refund or cancel now."],
  [/proof URL is required/, "A proof URL is required."],
  [/proof URL exceeds 300 bytes/, "The proof URL is over 300 bytes."],
  [/note exceeds 500 bytes/, "The note is over 500 bytes."],
  [/reason exceeds 500 bytes/, "The reason is over 500 bytes."],
  [/insufficient/, "Insufficient balance for the reward plus fees."],
  [/out of gas/i, "The transaction ran out of gas."],
];

/** Map a realm/vm error string to friendly copy; null => show raw. */
export function realmErrorCopy(log: string): string | null {
  for (const [re, copy] of GUILD_ERR_COPY) {
    if (re.test(log)) return copy;
  }
  return null;
}
