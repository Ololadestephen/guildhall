// NoticeCard: semantic link covering the card (spec §4). No action buttons
// inside — navigation opens the quest detail first.

import { Link } from "react-router-dom";
import type { QuestView, QuestViewV2 } from "../chain/types";
import { statusAt } from "../chain/rules";
import { formatGNOT } from "../chain/amount";
import { PhasePill } from "../pages/QuestDetailV2";
import { StatusPill } from "./common";
import { Icon } from "./icons";
import { ContractStatus } from "../chain/rules";
import SpotlightCard from "./reactbits/SpotlightCard";

export function NoticeCard({
  quest,
  height,
  legacy = false,
}: {
  quest: QuestView;
  height: bigint;
  legacy?: boolean;
}) {
  const st = statusAt(quest, height);
  return (
    <Link
      to={legacy ? `/v1/quests/${quest.id}` : `/quests/${quest.id}`}
      className="notice notice-card"
      aria-label={`${quest.title}, ${formatGNOT(quest.reward)} GNOT, ${st === ContractStatus.Paid ? "Paid" : "open"}`}
    >
      <SpotlightCard
        className="spotlight-overlay"
        spotlightColor="rgba(148, 186, 156, 0.5)"
        intensity={0.55}
        borderGlow={0}
        grain={0}
        theme="light"
      >
      <div className="notice-top">
        <span className="eyebrow">QUEST {String(quest.id).padStart(3, "0")}</span>
        <div className="reward">
          {formatGNOT(quest.reward)}
          <small>GNOT</small>
        </div>
      </div>
      <h3>{quest.title}</h3>
      <p className="notice-brief">{quest.spec}</p>
      <div className="notice-footer">
        <StatusPill status={st} />
        <span>
          {st === ContractStatus.Paid ? "Reward released" : "Reward locked in realm"} <Icon name="arrow" />
        </span>
      </div>
      </SpotlightCard>
    </Link>
  );
}

// v2 board card: kind badge + slots/entries occupancy.
export function NoticeCardV2({ quest }: { quest: QuestViewV2 }) {
  const occupancy =
    quest.kind === "slots"
      ? `${quest.slots.filter((s) => s.status === "free").length} of ${quest.slotCount} slots open`
      : `${quest.entries.length} of ${quest.maxEntries} entries`;
  const reward =
    quest.kind === "slots" ? `${formatGNOT(quest.share)} × ${quest.slotCount}` : formatGNOT(quest.reward);
  return (
    <Link
      to={`/quests/${quest.id}`}
      className="notice notice-card"
      aria-label={`${quest.title}, ${reward} GNOT, ${quest.phase}`}
    >
      <SpotlightCard
        className="spotlight-overlay"
        spotlightColor="rgba(148, 186, 156, 0.5)"
        intensity={0.55}
        borderGlow={0}
        grain={0}
        theme="light"
      >
      <div className="notice-top">
        <span className="eyebrow">
          QUEST {String(quest.id).padStart(3, "0")}{" "}
          <span className={`mono kind-badge ${quest.kind}`}>
            {quest.kind === "slots" ? "SLOTS" : "CONTEST"}
          </span>
        </span>
        <div className="reward">
          {reward}
          <small>GNOT</small>
        </div>
      </div>
      <h3>{quest.title}</h3>
      <p className="notice-brief">{quest.spec}</p>
      <div className="notice-footer">
        <PhasePill quest={quest} />
        <span>
          {occupancy} <Icon name="arrow" />
        </span>
      </div>
      </SpotlightCard>
    </Link>
  );
}
