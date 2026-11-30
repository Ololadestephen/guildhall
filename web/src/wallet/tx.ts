// MsgCall builders for the Guildhall realm API.
// Signatures (r/guildhall/guildhall.gno): the `cur realm` param is injected by
// the chain — callers supply only the remaining args, all as strings.
//   Post(cur realm, title, spec string, leaseBlocks, reviewBlocks, deadline int64)  — send = reward
//   Claim(cur realm, id uint64)
//   Submit(cur realm, id uint64, proofURL, note string)
//   Accept(cur realm, id uint64)
//   Reject(cur realm, id uint64, reason string)
//   ClaimPayout(cur realm, id uint64)
//   Refund(cur realm, id uint64)
//   Cancel(cur realm, id uint64)

import { LEGACY_REALM_PATH, REALM_PATH } from "../chain/config";
import type { ContractMessage, ContractTx } from "./adena";

export type RealmFunc =
  | "Post"
  | "PostSlots"
  | "PostContest"
  | "Claim"
  | "Submit"
  | "Accept"
  | "Reject"
  | "Award"
  | "Disqualify"
  | "ClaimPayout"
  | "Refund"
  | "Cancel";

export function msgCall(
  caller: string,
  func: RealmFunc,
  args: string[],
  send = "",
  pkgPath: string = REALM_PATH,
): ContractMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send,
      pkg_path: pkgPath,
      func,
      args,
    },
  };
}

function tx(
  caller: string,
  func: RealmFunc,
  args: string[],
  send = "",
  pkgPath: string = REALM_PATH,
): ContractTx {
  return { messages: [msgCall(caller, func, args, send, pkgPath)] };
}

export interface PostArgs {
  title: string;
  spec: string;
  leaseBlocks: bigint;
  reviewBlocks: bigint;
  deadline: bigint;
  rewardUgnot: bigint;
}

// Legacy v1 Post — the old form still signs it for /v1 flows.
export const buildPost = (caller: string, a: PostArgs): ContractTx =>
  tx(caller, "Post",
    [a.title, a.spec, String(a.leaseBlocks), String(a.reviewBlocks), String(a.deadline)],
    `${a.rewardUgnot}ugnot`, LEGACY_REALM_PATH);

// v2 PostSlots: title, spec, slots, lease, review, deadline + -send total.
export const buildPostSlots = (caller: string, a: PostArgs & { slots: bigint }): ContractTx =>
  tx(caller, "PostSlots",
    [a.title, a.spec, String(a.slots), String(a.leaseBlocks), String(a.reviewBlocks), String(a.deadline)],
    `${a.rewardUgnot}ugnot`);

// v2 PostContest: title, spec, maxEntries, review, deadline + -send reward.
export const buildPostContest = (caller: string, a: {
  title: string; spec: string; maxEntries: bigint;
  reviewBlocks: bigint; deadline: bigint; rewardUgnot: bigint;
}): ContractTx =>
  tx(caller, "PostContest",
    [a.title, a.spec, String(a.maxEntries), String(a.reviewBlocks), String(a.deadline)],
    `${a.rewardUgnot}ugnot`);

export const buildClaim = (caller: string, id: bigint, pkgPath: string = REALM_PATH): ContractTx =>
  tx(caller, "Claim", [String(id)], "", pkgPath);

export const buildSubmit = (
  caller: string,
  id: bigint,
  proofURL: string,
  note: string,
  pkgPath: string = REALM_PATH,
): ContractTx => tx(caller, "Submit", [String(id), proofURL, note], "", pkgPath);

// v2 Accept/Reject carry a slot index.
export const buildAccept = (
  caller: string,
  id: bigint,
  slot?: bigint,
  pkgPath: string = REALM_PATH,
): ContractTx =>
  tx(caller, "Accept", slot === undefined ? [String(id)] : [String(id), String(slot)], "", pkgPath);

export const buildReject = (
  caller: string,
  id: bigint,
  reason: string,
  slot?: bigint,
  pkgPath: string = REALM_PATH,
): ContractTx =>
  tx(
    caller,
    "Reject",
    slot === undefined ? [String(id), reason] : [String(id), String(slot), reason],
    "",
    pkgPath,
  );

export const buildAward = (caller: string, id: bigint, entry: bigint): ContractTx =>
  tx(caller, "Award", [String(id), String(entry)]);

export const buildDisqualify = (caller: string, id: bigint, entry: bigint, reason: string): ContractTx =>
  tx(caller, "Disqualify", [String(id), String(entry), reason]);

export const buildClaimPayout = (
  caller: string,
  id: bigint,
  pkgPath: string = REALM_PATH,
): ContractTx => tx(caller, "ClaimPayout", [String(id)], "", pkgPath);

export const buildRefund = (
  caller: string,
  id: bigint,
  pkgPath: string = REALM_PATH,
): ContractTx => tx(caller, "Refund", [String(id)], "", pkgPath);

export const buildCancel = (
  caller: string,
  id: bigint,
  pkgPath: string = REALM_PATH,
): ContractTx => tx(caller, "Cancel", [String(id)], "", pkgPath);
