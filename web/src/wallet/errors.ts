// Error mapping: Adena result codes/types, chain errors and realm error
// strings -> friendly user copy. Nothing raw ever lands in a headline:
// short human title + one-line "what to do" hint; raw detail only in
// `detail`, which the tx dialog shows behind a "Details" disclosure.

import { CHAIN_NAME } from "../chain/config";
import { ChainError } from "../chain/qeval";
import { WalletError } from "./adena";

export interface FriendlyError {
  title: string;
  hint?: string;
  /** Raw technical detail — only shown behind a "Details" disclosure. */
  detail?: string;
}

// Adena error table (notes/design/adena-docs.txt §error codes).
// code + type both checked — 4000 and 4001 are shared by several types.
const ADENA_COPY: Record<string, FriendlyError> = {
  "1000": { title: "Guildhall isn’t connected to Adena yet.", hint: "Connect and try again." },
  "1001": {
    title: "Adena already has a request open.",
    hint: "Finish or close it, then try again.",
  },
  "1002": { title: "The transaction didn’t match Adena’s expected format.", hint: "Try again." },
  "2000": { title: "Adena is locked.", hint: "Unlock it and try again." },
  "3001": { title: "The connected account changed.", hint: "Reconnect and try again." },
  "3002": { title: "No account exists in Adena.", hint: "Create or restore one first." },
  "4005": { title: "Adena doesn’t support this request type." },
  "9000": { title: "Adena hit an unexpected error.", hint: "Try again in a moment." },
};

const ADENA_TYPE_COPY: Record<string, FriendlyError> = {
  TRANSACTION_REJECTED: { title: "No worries. Nothing was sent." },
  SIGN_REJECTED: { title: "No worries. Nothing was sent." },
  CONNECTION_REJECTED: { title: "Connection not approved.", hint: "Guildhall stays browse-only." },
  SWITCH_NETWORK_REJECTED: { title: "Network switch declined." },
  ADD_NETWORK_REJECTED: { title: "Adding the network was declined." },
  TRANSACTION_FAILED: { title: "Adena couldn’t send the transaction.", hint: "Try again." },
  SIGN_FAILED: { title: "Adena couldn’t produce a signature.", hint: "Try again." },
  ALREADY_CONNECTED: { title: "Already connected." },
  NETWORK_TIMEOUT: { title: "The network timed out.", hint: "Check the connection and try again." },
  REDUNDANT_CHANGE_REQUEST: { title: "Already on that network." },
  NETWORK_ALREADY_EXISTS: { title: "That network is already in Adena." },
  UNADDED_NETWORK: { title: "Adena doesn’t know this network yet.", hint: "Add it first." },
  NOT_INITIALIZED_NETWORK: { title: "The network isn’t initialized in Adena." },
};

/** Rejection types are neutral — the user chose to stop. */
export function isRejection(e: unknown): boolean {
  return (
    e instanceof WalletError &&
    /REJECTED$/.test(e.type)
  );
}

/** Map any thrown value to friendly copy; raw text goes to `detail` only. */
export function friendlyError(e: unknown): FriendlyError {
  if (e instanceof WalletError) {
    return (
      ADENA_TYPE_COPY[e.type] ??
      ADENA_COPY[String(e.code)] ?? {
        title: "The wallet request failed.",
        hint: "Try again in a moment.",
        detail: e.message || undefined,
      }
    );
  }
  if (e instanceof ChainError) {
    if (e.kind === "network") {
      return { title: `Can’t reach ${CHAIN_NAME} right now.`, hint: "We’ll keep trying.", detail: e.message };
    }
    return { title: `Couldn’t read from ${CHAIN_NAME}.`, hint: "We’ll keep trying.", detail: e.message };
  }
  if (e instanceof Error) {
    return { title: "Something went wrong.", detail: e.message };
  }
  return { title: "Something went wrong." };
}

// Realm errors. v1: p/guild/guild.gno:24-47; v2: p/guildv1/guild.gno:34-68.
// The tx log carries the message text ("guild: ..."), not the identifier —
// match on the stable prefix.
const GUILD_ERR_COPY: [RegExp, FriendlyError][] = [
  // v2-specific (p/guildv1/guild.gno)
  [/no free slot/, { title: "No free slot left on this quest.", hint: "Pick another quest or check back; a claim can lapse." }],
  [/already holds a slot/, { title: "You’re already working this quest.", hint: "One live slot per worker." }],
  [/review window after the deadline is still open/, { title: "The judging window is still open.", hint: "Wait for it to lapse, then the split can be triggered." }],
  [/judging window has closed/, { title: "The judging window has closed." }],
  [/nothing left to refund/, { title: "Nothing left to refund.", hint: "No free slots remain." }],
  [/reward must split evenly/, { title: "The reward must split evenly across slots.", hint: "Pick a total that divides by the slot count." }],
  [/at least one ugnot per possible entry/, { title: "The reward is too small.", hint: "It needs at least one ugnot per possible entry." }],
  [/max entries out of range/, { title: "Max entries must be 1–20." }],
  [/already entered/, { title: "You already entered this contest." }],
  [/contest is full/, { title: "This contest is full.", hint: "All entries are in; judging comes next." }],
  [/winner already chosen/, { title: "A winner was already chosen." }],
  [/no valid entries/, { title: "No valid entries to pay." }],
  [/quest has entries/, { title: "Entries are already in, so it can’t be cancelled." }],
  [/bad index/, { title: "That slot or entry index doesn’t exist." }],
  [/entry is disqualified/, { title: "That entry is disqualified." }],
  [/wrong quest kind/, { title: "That call doesn’t apply to this kind of quest." }],
  [/quest is closed/, { title: "This quest is closed." }],
  // v1 (p/guild/guild.gno:24-47)
  [/invalid poster/, { title: "That isn’t a valid poster address." }],
  [/title is required/, { title: "A title is required." }],
  [/title exceeds 80 bytes/, { title: "The title is over 80 bytes." }],
  [/spec exceeds 2000 bytes/, { title: "The brief is over 2000 bytes." }],
  [/reward must be positive/, { title: "The reward must be more than zero." }],
  [/lease blocks out of range/, { title: "The lease must be 100–500000 blocks." }],
  [/review blocks out of range/, { title: "The review window must be 100–500000 blocks." }],
  [/deadline must be later/, { title: "The deadline must be after now plus the lease." }],
  [/quest is not open/, {
    title: "Someone else got there first. This quest is no longer open.",
    hint: "The board refreshes itself; pick another quest.",
  }],
  [/quest is not claimed/, { title: "This quest isn’t claimed right now." }],
  [/quest is not submitted/, { title: "There’s no submission to act on." }],
  [/caller is not the poster/, { title: "Only the poster can do that." }],
  [/caller is not the worker/, { title: "Only the claiming worker can do that." }],
  [/poster cannot claim/, { title: "The poster can’t claim their own quest." }],
  [/deadline has passed/, { title: "The quest deadline has passed." }],
  [/lease has expired/, { title: "The claim lease has expired. The quest is open again." }],
  [/review window is still open/, { title: "The review window hasn’t ended yet." }],
  [/review window has closed/, {
    title: "The review window has closed.",
    hint: "The worker can claim the payout now.",
  }],
  [/deadline has not passed/, { title: "The quest deadline hasn’t passed yet." }],
  [/pending submission/, { title: "There’s a pending submission; no refund or cancel now." }],
  [/proof URL is required/, { title: "A proof URL is required." }],
  [/proof URL exceeds 300 bytes/, { title: "The proof URL is over 300 bytes." }],
  [/note exceeds 500 bytes/, { title: "The note is over 500 bytes." }],
  [/reason exceeds 500 bytes/, { title: "The reason is over 500 bytes." }],
  [/insufficient/, {
    title: "Not enough GNOT for this.",
    hint: "Send this address some GNOT first, then try again.",
  }],
  [/out of gas/i, {
    title: "Not enough GNOT for this.",
    hint: "Send this address some GNOT first, then try again.",
  }],
];

/**
 * Map a realm/vm error string to friendly copy; null => caller shows the raw
 * log inside a Details disclosure.
 */
export function realmErrorCopy(log: string): FriendlyError | null {
  for (const [re, copy] of GUILD_ERR_COPY) {
    if (re.test(log)) return copy;
  }
  return null;
}
