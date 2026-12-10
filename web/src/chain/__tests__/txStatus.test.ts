import { describe, expect, it } from "vitest";
import { hashBase64ToHex, normalizeTxHash } from "../txStatus";

const B64 = "MsRN7gDDwoRbPVu8v0b8yZftulQ3V03yUPEoXciYacw=";
const HEX = "32C44DEE00C3C2845B3D5BBCBF46FCC997EDBA5437574DF250F1285DC89869CC";

describe("normalizeTxHash", () => {
  it("converts Adena's hex hash to base64", () => {
    expect(normalizeTxHash(HEX)).toBe(B64);
    expect(normalizeTxHash(HEX.toLowerCase())).toBe(B64);
    expect(normalizeTxHash(`0x${HEX}`)).toBe(B64);
  });
  it("leaves a base64 hash alone", () => {
    expect(normalizeTxHash(B64)).toBe(B64);
  });
  it("round-trips through hashBase64ToHex", () => {
    expect(hashBase64ToHex(normalizeTxHash(HEX))).toBe(HEX);
  });
});
