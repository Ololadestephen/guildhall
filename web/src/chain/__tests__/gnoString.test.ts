import { describe, expect, it } from "vitest";
import {
  b64ToUtf8,
  decodeGnoStringLiteral,
  decodeQevalInt,
  decodeQevalString,
} from "../gnoString";

describe("b64ToUtf8", () => {
  const utf8ToB64 = (s: string) => {
    let bin = "";
    new TextEncoder().encode(s).forEach((b) => (bin += String.fromCharCode(b)));
    return btoa(bin);
  };
  it("decodes multibyte UTF-8 (atob alone mangles it)", () => {
    // "—" is e2 80 94; plain atob gives the mojibake "â€\x94".
    expect(b64ToUtf8(utf8ToB64("needed — the proof"))).toBe("needed — the proof");
    expect(b64ToUtf8(utf8ToB64("café ☁ 日本語"))).toBe("café ☁ 日本語");
  });
});

describe("decodeGnoStringLiteral", () => {
  it("decodes simple escapes", () => {
    expect(decodeGnoStringLiteral('a\\"b')).toBe('a"b');
    expect(decodeGnoStringLiteral("a\\\\b")).toBe("a\\b");
    expect(decodeGnoStringLiteral("a\\/b")).toBe("a/b");
    expect(decodeGnoStringLiteral("a\\nb")).toBe("a\nb");
    expect(decodeGnoStringLiteral("a\\tb")).toBe("a\tb");
    expect(decodeGnoStringLiteral("a\\rb")).toBe("a\rb");
    expect(decodeGnoStringLiteral("a\\ab")).toBe("a\x07b");
    expect(decodeGnoStringLiteral("a\\bb")).toBe("a\x08b");
    expect(decodeGnoStringLiteral("a\\fb")).toBe("a\x0cb");
    expect(decodeGnoStringLiteral("a\\vb")).toBe("a\x0bb");
  });

  it("decodes \\xHH byte escapes into UTF-8", () => {
    expect(decodeGnoStringLiteral("\\x41\\x42")).toBe("AB");
    // multi-byte UTF-8 char split across \x escapes: é = C3 A9
    expect(decodeGnoStringLiteral("\\xc3\\xa9")).toBe("é");
    // € = E2 82 AC (three bytes)
    expect(decodeGnoStringLiteral("\\xe2\\x82\\xac")).toBe("€");
  });

  it("decodes \\u and \\U escapes", () => {
    expect(decodeGnoStringLiteral("\\u0041")).toBe("A");
    expect(decodeGnoStringLiteral("\\u00e9")).toBe("é");
    expect(decodeGnoStringLiteral("\\U0001F600")).toBe("😀");
  });

  it("passes raw UTF-8 through unchanged", () => {
    expect(decodeGnoStringLiteral("héllo wörld ☁")).toBe("héllo wörld ☁");
  });

  it("handles a realistic JSON payload", () => {
    const lit =
      '{\\"title\\":\\"A \\\\\\"quoted\\\\\\\" quest\\",\\"spec\\":\\"line1\\nline2\\"}';
    expect(decodeGnoStringLiteral(lit)).toBe(
      '{"title":"A \\"quoted\\" quest","spec":"line1\nline2"}',
    );
  });

  it("keeps unknown escapes literally", () => {
    expect(decodeGnoStringLiteral("a\\qb")).toBe("aqb");
  });
});

describe("decodeQevalString", () => {
  it("extracts the string from a (… string) repr", () => {
    expect(decodeQevalString('("hello" string)')).toBe("hello");
    expect(decodeQevalString('("{\\"a\\":1}" string)')).toBe('{"a":1}');
  });

  it("handles escapes in the payload", () => {
    expect(decodeQevalString('("a\\nb" string)')).toBe("a\nb");
  });

  it("returns null when no quoted string exists", () => {
    expect(decodeQevalString("(42 int)")).toBeNull();
    expect(decodeQevalString("")).toBeNull();
  });
});

describe("decodeQevalInt", () => {
  it("extracts ints of any int type", () => {
    expect(decodeQevalInt("(42 int)")).toBe(42n);
    expect(decodeQevalInt("(6 int64)")).toBe(6n);
    expect(decodeQevalInt("(1399094 uint64)")).toBe(1399094n);
    expect(decodeQevalInt("(-5 int)")).toBe(-5n);
  });

  it("returns null on non-int shapes", () => {
    expect(decodeQevalInt('("x" string)')).toBeNull();
    expect(decodeQevalInt("(true bool)")).toBeNull();
  });
});
