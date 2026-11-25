// ugnot <-> GNOT conversion. ugnot has 6 decimals; all arithmetic is on
// bigint/string, never floats — money values must stay exact.

const SCALE = 1_000_000n;
const MAX_DECIMALS = 6;

/** Parse a decimal string like "5" or "0.5" or "5.250000" into ugnot. */
export function parseGNOT(text: string): bigint | null {
  const t = text.trim();
  if (!/^\d{1,18}(\.\d{1,6})?$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  const fracPadded = (frac + "000000").slice(0, MAX_DECIMALS);
  return BigInt(whole) * SCALE + BigInt(fracPadded);
}

/** Format ugnot as GNOT: whole part + trimmed fractional digits, e.g. "5" / "2.5" / "0.000001". */
export function formatGNOT(ugnot: bigint): string {
  const neg = ugnot < 0n;
  const v = neg ? -ugnot : ugnot;
  const whole = v / SCALE;
  const frac = v % SCALE;
  if (frac === 0n) return `${neg ? "-" : ""}${whole}`;
  const fracStr = frac.toString().padStart(MAX_DECIMALS, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole}.${fracStr}`;
}

/** Format ugnot with a fixed 6-decimal fraction, e.g. "5.000000". */
export function formatGNOTExact(ugnot: bigint): string {
  const neg = ugnot < 0n;
  const v = neg ? -ugnot : ugnot;
  const whole = v / SCALE;
  const frac = (v % SCALE).toString().padStart(MAX_DECIMALS, "0");
  return `${neg ? "-" : ""}${whole}.${frac}`;
}
