import { describe, expect, it } from "vitest";
import { formatGNOT, formatGNOTExact, parseGNOT } from "../amount";

describe("parseGNOT", () => {
  it("parses whole GNOT", () => {
    expect(parseGNOT("5")).toBe(5_000_000n);
    expect(parseGNOT("0")).toBe(0n);
    expect(parseGNOT("123")).toBe(123_000_000n);
  });

  it("parses decimals up to 6 places", () => {
    expect(parseGNOT("0.5")).toBe(500_000n);
    expect(parseGNOT("5.25")).toBe(5_250_000n);
    expect(parseGNOT("5.250000")).toBe(5_250_000n);
    expect(parseGNOT("0.000001")).toBe(1n);
    expect(parseGNOT("1.999999")).toBe(1_999_999n);
  });

  it("trims surrounding whitespace", () => {
    expect(parseGNOT("  2.5  ")).toBe(2_500_000n);
  });

  it("rejects invalid input", () => {
    expect(parseGNOT("")).toBeNull();
    expect(parseGNOT("abc")).toBeNull();
    expect(parseGNOT("1.2345678")).toBeNull(); // >6 decimals
    expect(parseGNOT("-5")).toBeNull();
    expect(parseGNOT("5.")).toBeNull();
    expect(parseGNOT(".5")).toBeNull();
    expect(parseGNOT("1e3")).toBeNull();
    expect(parseGNOT("5 GNOT")).toBeNull();
  });
});

describe("formatGNOT", () => {
  it("formats whole values without decimals", () => {
    expect(formatGNOT(5_000_000n)).toBe("5");
    expect(formatGNOT(0n)).toBe("0");
    expect(formatGNOT(16_000_000n)).toBe("16");
  });

  it("trims trailing zeros in the fraction", () => {
    expect(formatGNOT(2_500_000n)).toBe("2.5");
    expect(formatGNOT(1_250_000n)).toBe("1.25");
    expect(formatGNOT(1_000_001n)).toBe("1.000001");
    expect(formatGNOT(100_000n)).toBe("0.1");
  });

  it("roundtrips with parseGNOT", () => {
    for (const s of ["5", "2.5", "0.000001", "123.456789", "0.1"]) {
      expect(formatGNOT(parseGNOT(s)!)).toBe(s);
    }
  });
});

describe("formatGNOTExact", () => {
  it("always emits 6 decimals", () => {
    expect(formatGNOTExact(5_000_000n)).toBe("5.000000");
    expect(formatGNOTExact(1n)).toBe("0.000001");
    expect(formatGNOTExact(2_500_000n)).toBe("2.500000");
  });
});
