// Animated GNOT amount: React Bits CountUp drives the display while the
// animation plays; the settled text is always the bigint-exact formatGNOT.
import { useState } from "react";
import CountUp from "./reactbits/CountUp";
import { formatGNOT } from "../chain/amount";

export function GnotCountUp({
  ugnot,
  duration = 0.65,
  className,
  startWhen = true,
  suffix,
}: {
  ugnot: bigint;
  duration?: number;
  className?: string;
  startWhen?: boolean;
  suffix?: string;
}) {
  const [done, setDone] = useState(false);
  const exact = formatGNOT(ugnot);
  const decimals = exact.includes(".") ? exact.split(".")[1].length : 0;
  if (done || !startWhen) return <span className={className}>{exact}{suffix}</span>;
  return (
    <CountUp
      to={Number(ugnot) / 1_000_000}
      duration={duration}
      decimals={decimals}
      startWhen={startWhen}
      {...(suffix !== undefined ? { suffix } : {})}
      onEnd={() => setDone(true)}
      className={className ?? ""}
    />
  );
}
