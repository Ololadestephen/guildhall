// Chain height + observed block time. /status returns latest_block_height and
// latest_block_time; block time is measured against an anchor block far back
// (/block?height=) so short-term jitter can't swing far-off dates, with a
// 3.5 s fallback (gnoland-1 average measured over 2,000 blocks, 2026-12).

import { RPC_URL } from "./config";
import { ChainError } from "./qeval";

export const FALLBACK_BLOCK_SECONDS = 3.5;

export interface ChainTime {
  height: bigint;
  at: Date; // latest_block_time
  fetchedAt: number; // local ms clock
}

interface StatusResponse {
  result?: {
    sync_info?: {
      latest_block_height?: string;
      latest_block_time?: string;
    };
  };
}

export async function fetchChainTime(): Promise<ChainTime> {
  let res: Response;
  try {
    res = await fetch(`${RPC_URL}/status`);
  } catch (e) {
    throw new ChainError(`RPC unreachable: ${(e as Error).message}`, "network");
  }
  if (!res.ok) throw new ChainError(`RPC HTTP ${res.status}`, "network");
  const body = (await res.json()) as StatusResponse;
  const si = body.result?.sync_info;
  const h = si?.latest_block_height;
  if (!h) throw new ChainError("unexpected /status shape", "shape");
  return {
    height: BigInt(h),
    at: si?.latest_block_time ? new Date(si.latest_block_time) : new Date(),
    fetchedAt: Date.now(),
  };
}

// Anchor ~2,000 blocks (~2 h) back; spans under 200 blocks are too noisy.
export const BLOCK_TIME_WINDOW = 2000n;
export const MIN_BLOCK_TIME_SPAN = 200n;

interface BlockResponse {
  result?: { block_meta?: { header?: { height?: string; time?: string } } };
}

export async function fetchBlockSample(height: bigint): Promise<ChainTime> {
  let res: Response;
  try {
    res = await fetch(`${RPC_URL}/block?height=${height}`);
  } catch (e) {
    throw new ChainError(`RPC unreachable: ${(e as Error).message}`, "network");
  }
  if (!res.ok) throw new ChainError(`RPC HTTP ${res.status}`, "network");
  const hdr = ((await res.json()) as BlockResponse).result?.block_meta?.header;
  if (!hdr?.height || !hdr.time) throw new ChainError("unexpected /block shape", "shape");
  return { height: BigInt(hdr.height), at: new Date(hdr.time), fetchedAt: Date.now() };
}

// Block time over a wide span; the fallback until the span is wide enough.
export function windowedBlockTime(anchor: ChainTime | null, next: ChainTime): number {
  if (!anchor || next.height - anchor.height < MIN_BLOCK_TIME_SPAN) return FALLBACK_BLOCK_SECONDS;
  return observedBlockTime(anchor, next);
}

// Estimate the chain's height right now from a sample + block time.
export function estimateHeight(sample: ChainTime | null, blockSeconds: number): bigint {
  if (!sample) return 0n;
  const elapsed = (Date.now() - sample.fetchedAt) / 1000;
  return sample.height + BigInt(Math.max(0, Math.floor(elapsed / blockSeconds)));
}

// Rolling block-time estimate from two /status samples.
export function observedBlockTime(prev: ChainTime | null, next: ChainTime): number {
  if (!prev || next.height <= prev.height) return FALLBACK_BLOCK_SECONDS;
  const dt = (next.at.getTime() - prev.at.getTime()) / 1000;
  if (dt <= 0) return FALLBACK_BLOCK_SECONDS;
  const secs = dt / Number(next.height - prev.height);
  if (secs < 0.5 || secs > 60) return FALLBACK_BLOCK_SECONDS;
  return secs;
}

// "~40 min" / "~2 h" / "~3 days" — coarse human duration for a block span.
export function blocksToDuration(blocks: bigint | number, blockSeconds: number): string {
  const n = typeof blocks === "bigint" ? Number(blocks) : blocks;
  const mins = Math.round((Math.max(0, n) * blockSeconds) / 60);
  if (mins < 90) return `~${Math.max(1, mins)} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `~${Math.max(1, hours)} h`;
  const days = Math.max(1, Math.round(hours / 24));
  return `~${days} day${days === 1 ? "" : "s"}`;
}

// Estimated wall time a chain height lands, projected from a status sample.
export function blockToTime(target: bigint, sample: ChainTime, blockSeconds: number): Date {
  const ms = (Number(target) - Number(sample.height)) * blockSeconds * 1000;
  return new Date(sample.at.getTime() + ms);
}

// "Dec 4, ~20:00" — local wall time, approximate by construction.
export function formatLocalTime(d: Date): string {
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return `${date}, ~${time}`;
}

// "in ~3 days" when the target height is ahead, "~2 h ago" when behind.
export function relativeBlocks(target: bigint, now: bigint, blockSeconds: number): string {
  const diff = target - now;
  if (diff > 0n) return `in ${blocksToDuration(diff, blockSeconds)}`;
  return `${blocksToDuration(-diff, blockSeconds)} ago`;
}

// Seconds to blocks at the observed block time (post-form presets).
export function secondsToBlocks(seconds: number, blockSeconds: number): bigint {
  return BigInt(Math.max(1, Math.round(seconds / blockSeconds)));
}
