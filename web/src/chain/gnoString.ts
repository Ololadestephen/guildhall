// Decoder for Gno/Go double-quoted string literals as they appear in
// `abci_query vm/qeval` results, e.g. `("{\"a\":1}" string)`.
// Handles \" \\ \n \t \r \a \b \f \v \xHH \uHHHH \UHHHHHHHH and raw UTF-8.
// Do NOT JSON.parse the quoted form — it is not JSON.

const SIMPLE_ESCAPES: Record<string, string> = {
  '"': '"',
  "\\": "\\",
  "/": "/",
  n: "\n",
  t: "\t",
  r: "\r",
  a: "\x07",
  b: "\x08",
  f: "\x0c",
  v: "\x0b",
  "0": "\x00",
};

/** Decode the contents of one double-quoted Go string literal. */
export function decodeGnoStringLiteral(lit: string): string {
  // One streaming decoder for everything: \xHH escapes and raw chars are fed
  // as bytes, so multibyte UTF-8 chars can be split across escapes and the
  // decoder stitches them back together.
  const td = new TextDecoder();
  const te = new TextEncoder();
  let out = "";
  const push = (bs: Uint8Array) => {
    out += td.decode(bs, { stream: true });
  };

  for (let i = 0; i < lit.length; i++) {
    const c = lit[i];
    if (c !== "\\") {
      // raw UTF-8 char; codePointAt keeps astral chars (surrogate pairs) whole
      const cp = lit.codePointAt(i)!;
      if (cp > 0xffff) i++;
      push(te.encode(String.fromCodePoint(cp)));
      continue;
    }
    i++;
    const e = lit[i];
    if (e === undefined) break;
    if (e in SIMPLE_ESCAPES) {
      push(te.encode(SIMPLE_ESCAPES[e]));
    } else if (e === "x") {
      push(Uint8Array.of(parseInt(lit.slice(i + 1, i + 3), 16)));
      i += 2;
    } else if (e === "u") {
      push(te.encode(String.fromCodePoint(parseInt(lit.slice(i + 1, i + 5), 16))));
      i += 4;
    } else if (e === "U") {
      push(te.encode(String.fromCodePoint(parseInt(lit.slice(i + 1, i + 9), 16))));
      i += 8;
    } else {
      // unknown escape: keep literally
      push(te.encode(e));
    }
  }
  out += td.decode();
  return out;
}

/**
 * base64 → UTF-8 string. `atob` yields a Latin-1 byte string, which mangles
 * multibyte chars (an em-dash arrives as â€\x94) before the repr decoder
 * ever sees them — decode the bytes properly.
 */
export function b64ToUtf8(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/**
 * Extract and decode the first double-quoted string in a qeval result
 * like `("payload" string)`. Returns null if the shape isn't found.
 */
export function decodeQevalString(repr: string): string | null {
  const start = repr.indexOf('"');
  if (start < 0) return null;
  // find the closing quote: scan for unescaped "
  let i = start + 1;
  let lit = "";
  while (i < repr.length) {
    const c = repr[i];
    if (c === "\\") {
      lit += c + repr[i + 1];
      i += 2;
      continue;
    }
    if (c === '"') break;
    lit += c;
    i++;
  }
  return decodeGnoStringLiteral(lit);
}

/**
 * Extract the first numeric result from a qeval repr like `(42 int)` or
 * `(6 int64)`. Returns null if no `(<num> <inttype>)` shape is found.
 */
export function decodeQevalInt(repr: string): bigint | null {
  const m = repr.match(/\((-?\d+)\s+u?int\d*\)/);
  return m ? BigInt(m[1]) : null;
}
