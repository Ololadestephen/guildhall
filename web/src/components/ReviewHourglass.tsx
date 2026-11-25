// ReviewHourglass: blocks remaining = max(reviewEnd - height, 0) using the
// contract cutoff (ClaimPayout opens at h > ReviewEnd). Time is
// blocksRemaining × observed block time — an estimate; the chain decides.

import { useEffect, useState } from "react";
import type { QuestView } from "../chain/types";
import { reviewEnd } from "../chain/rules";
import { useChainClock } from "../app/chainTime";
import { Icon } from "./icons";

function fmt(blocks: bigint, blockSeconds: number): string {
  const secs = Math.round(Number(blocks) * blockSeconds);
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

export function ReviewHourglass({ quest }: { quest: QuestView }) {
  const { heightNow, blockSeconds, watchCountdown } = useChainClock();
  const [h, setH] = useState<bigint>(() => heightNow());
  const end = reviewEnd(quest);
  const remaining = end > h ? end - h : 0n;
  const elapsed = Number(quest.reviewBlocks - remaining);
  const pct = Math.max(0, Math.min(100, (elapsed / Number(quest.reviewBlocks)) * 100));
  const ended = remaining === 0n && h > 0n;

  useEffect(() => {
    const off = watchCountdown();
    const t = setInterval(() => setH(heightNow()), 1000);
    setH(heightNow());
    return () => {
      off();
      clearInterval(t);
    };
  }, [watchCountdown, heightNow]);

  return (
    <div className="review-box">
      <div className="review-head">
        <Icon name="hourglass" />
        <strong>{ended ? "Review window ended" : "The hourglass is running"}</strong>
        <span className="time">{ended ? "0m 00s" : fmt(remaining, blockSeconds)}</span>
      </div>
      <div className="progress">
        <span style={{ width: `${pct}%` }} />
      </div>
      <p>
        {ended
          ? "The worker can now claim the reward. A signed transaction is still required."
          : `~${remaining} blocks remain. Time is an estimate; the on-chain deadline decides when payout can be claimed.`}
      </p>
    </div>
  );
}
