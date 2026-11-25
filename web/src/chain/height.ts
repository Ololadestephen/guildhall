// Chain height + observed block time. /status returns latest_block_height and
// latest_block_time; consecutive reads give a rolling block-time estimate with
// a 3.3 s fallback (measured Onyx average).

import { RPC_URL } from "./config";
import { ChainError } from "./qeval";

export const FALLBACK_BLOCK_SECONDS = 3.3;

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
