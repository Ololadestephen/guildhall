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

import { REALM_PATH } from "../chain/config";
import type { ContractMessage, ContractTx } from "./adena";

export type RealmFunc =
  | "Post"
  | "Claim"
  | "Submit"
  | "Accept"
  | "Reject"
  | "ClaimPayout"
  | "Refund"
  | "Cancel";

export function msgCall(
  caller: string,
  func: RealmFunc,
  args: string[],
  send = "",
): ContractMessage {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send,
      pkg_path: REALM_PATH,
      func,
      args,
    },
  };
}

function tx(caller: string, func: RealmFunc, args: string[], send = ""): ContractTx {
  return { messages: [msgCall(caller, func, args, send)] };
}

export interface PostArgs {
  title: string;
  spec: string;
  leaseBlocks: bigint;
  reviewBlocks: bigint;
  deadline: bigint;
  rewardUgnot: bigint;
}

export const buildPost = (caller: string, a: PostArgs): ContractTx =>
  tx(caller, "Post",
    [a.title, a.spec, String(a.leaseBlocks), String(a.reviewBlocks), String(a.deadline)],
    `${a.rewardUgnot}ugnot`);

export const buildClaim = (caller: string, id: bigint): ContractTx =>
  tx(caller, "Claim", [String(id)]);

export const buildSubmit = (caller: string, id: bigint, proofURL: string, note: string): ContractTx =>
  tx(caller, "Submit", [String(id), proofURL, note]);

export const buildAccept = (caller: string, id: bigint): ContractTx =>
  tx(caller, "Accept", [String(id)]);

export const buildReject = (caller: string, id: bigint, reason: string): ContractTx =>
  tx(caller, "Reject", [String(id), reason]);

export const buildClaimPayout = (caller: string, id: bigint): ContractTx =>
  tx(caller, "ClaimPayout", [String(id)]);

export const buildRefund = (caller: string, id: bigint): ContractTx =>
  tx(caller, "Refund", [String(id)]);

export const buildCancel = (caller: string, id: bigint): ContractTx =>
  tx(caller, "Cancel", [String(id)]);
