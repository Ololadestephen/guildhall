import { describe, expect, it } from "vitest";
import {
  isGnoAddress,
  isQuestIdParam,
  profileExpr,
  questExpr,
  questsRangeExpr,
} from "../queries";

const ADDR = "g1jtytswezq4yvdcd4cf4fgl430j39yqmpqylc07";

describe("isGnoAddress", () => {
  it("accepts real bech32 addresses", () => {
    expect(isGnoAddress(ADDR)).toBe(true);
    expect(isGnoAddress("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")).toBe(true);
  });
  it("rejects malformed addresses", () => {
    expect(isGnoAddress("")).toBe(false);
    expect(isGnoAddress("g1jtytswezq4yvdcd4cf4fgl430j39yqmpqylc0")).toBe(false); // 39
    expect(isGnoAddress(ADDR + "x")).toBe(false); // 41
    expect(isGnoAddress(ADDR.toUpperCase())).toBe(false);
    expect(isGnoAddress("g2jtytswezq4yvdcd4cf4fgl430j39yqmpqylc07")).toBe(false);
    // bech32 charset excludes 1, b, i, o in the data part
    expect(isGnoAddress("g1btytswezq4yvdcd4cf4fgl430j39yqmpqylc07")).toBe(false);
    expect(isGnoAddress("g1otytswezq4yvdcd4cf4fgl430j39yqmpqylc07")).toBe(false);
  });
  it("rejects injection attempts", () => {
    expect(isGnoAddress('g1x")+evil()+("')).toBe(false);
    expect(isGnoAddress(`${ADDR}"))}func x()=1//`)).toBe(false);
    expect(isGnoAddress(ADDR + "\n")).toBe(false);
    expect(isGnoAddress(" " + ADDR)).toBe(false);
  });
});

describe("isQuestIdParam", () => {
  it("accepts plain positive ids", () => {
    expect(isQuestIdParam("1")).toBe(true);
    expect(isQuestIdParam("42")).toBe(true);
    expect(isQuestIdParam("9223372036854775807")).toBe(true); // int64 max
  });
  it("rejects non-id strings", () => {
    for (const bad of ["0", "007", "3.5", "-2", "abc", "q/3", " 3", "3 ",
      "", "1e3", "92233720368547758070"]) {
      expect(isQuestIdParam(bad)).toBe(false);
    }
  });
});

describe("expression builders validate their inputs", () => {
  it("profileExpr throws before interpolation on a bad address", () => {
    expect(() => profileExpr('g1x")+evil()+("')).toThrow(/invalid gno address/);
    expect(() => profileExpr("")).toThrow();
  });
  it("profileExpr interpolates a valid address", () => {
    expect(profileExpr(ADDR)).toContain(`address("${ADDR}")`);
  });
  it("questExpr/questsRangeExpr reject unsafe values", () => {
    expect(() => questExpr(0)).toThrow();
    expect(() => questExpr(-1)).toThrow();
    expect(() => questExpr(1.5)).toThrow();
    expect(() => questExpr(NaN)).toThrow();
    expect(() => questExpr(Infinity)).toThrow();
    expect(() => questsRangeExpr(5, 3)).toThrow();
    expect(() => questsRangeExpr(0, 5)).toThrow();
  });
  it("interpolates only digits into the expression", () => {
    const e = questsRangeExpr(2, 4);
    expect(e).toContain("int64(2)");
    expect(e).toContain("int64(4)");
    expect(e).not.toContain("from");
  });
});
