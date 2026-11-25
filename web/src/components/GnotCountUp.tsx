// Animated GNOT amount: React Bits CountUp drives the display while the
// animation plays; the settled text is always the bigint-exact formatGNOT.
import { useState } from "react";
import CountUp from "./reactbits/CountUp";
import { formatGNOT } from "../chain/amount";

// Integer count-up that animates a single time, then renders the plain
// value so polling updates never restart the animation.
export function CountUpOnce({
  to,
  duration = 0.7,
  className,
}: {
  to: number;
  duration?: number;
  className?: string;
}) {
  const [done, setDone] = useState(false);
  if (done) return <span className={className}>{to}</span>;
  return (
    <CountUp
      to={to}
      duration={duration}
      onEnd={() => setDone(true)}
      className={className ?? ""}
    />
  );
}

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
