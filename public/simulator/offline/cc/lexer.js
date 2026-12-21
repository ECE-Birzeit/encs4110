/*
 * TM4C123 Simulator — offline edition: C tokenizer.
 *
 * Original project code. Splits C source into preprocessing tokens. Every
 * token keeps its file, line and column for GCC-style diagnostics, and two
 * flags the preprocessor needs: `bol` (first token on its line) and `space`
 * (whitespace before it, which tells `#define F(x)` from `#define F (x)`).
 */

const PUNCTUATORS = [
  "...", "<<=", ">>=",
  "->", "++", "--", "<<", ">>", "<=", ">=", "==", "!=", "&&", "||",
  "*=", "/=", "%=", "+=", "-=", "&=", "^=", "|=", "##",
  "[", "]", "(", ")", "{", "}", ".", "&", "*", "+", "-", "~", "!", "/", "%",
  "<", ">", "^", "|", "?", ":", ";", "=", ",", "#",
];

const IDENT_START = /[A-Za-z_$]/;
const IDENT_PART = /[A-Za-z0-9_$]/;

/**
 * Tokenizes `text`. Kinds: ident, number, char, string, punct. Problems are
 * pushed to `diagnostics` ({ file, line, column, severity, message }).
 */
export function lex(text, file, diagnostics) {
  const tokens = [];
  let i = 0;
  let line = 1;
  let lineStart = 0;
  let bol = true;
  let space = false;
  const at = (offset) => text[offset] ?? "";
  const error = (message, column) => diagnostics.push({ file, line, column, severity: "error", message, origin: "compiler" });
  // GCC's column of offset i: a tab reaches the next multiple of 8 (-ftabstop=8).
  const columnAt = (offset) => {
    let column = 1;
    for (let k = lineStart; k < offset; k++) {
      column = text[k] === "\t" ? column + 8 - ((column - 1) % 8) : column + 1;
    }
    return column;
  };

  while (i < text.length) {
    const c = text[i];
    if (c === "\n") {
      line++;
      i++;
      lineStart = i;
      bol = true;
      space = false;
      continue;
    }
    if (c === " " || c === "\t" || c === "\r" || c === "\f" || c === "\v") {
      space = true;
      i++;
      continue;
    }
    if (c === "\\" && (at(i + 1) === "\n" || (at(i + 1) === "\r" && at(i + 2) === "\n"))) {
      // Line splice: the logical line goes on (multi-line #define).
      i += at(i + 1) === "\n" ? 2 : 3;
      line++;
      lineStart = i;
      space = true;
      continue;
    }
    if (c === "/" && at(i + 1) === "*") {
      const end = text.indexOf("*/", i + 2);
      if (end < 0) {
        error("unterminated comment", columnAt(i));
        break;
      }
      for (let k = i; k < end; k++) {
        if (text[k] === "\n") {
          line++;
          lineStart = k + 1;
        }
      }
      i = end + 2;
      space = true;
      continue;
    }
    if (c === "/" && at(i + 1) === "/") {
      while (i < text.length && text[i] !== "\n") {
        i++;
      }
      space = true;
      continue;
    }

    const column = columnAt(i);
    const token = { kind: "", text: "", file, line, column, bol, space };
    bol = false;
    space = false;

    if (IDENT_START.test(c) && !((c === "L" || c === "u" || c === "U") && (at(i + 1) === "'" || at(i + 1) === "\""))) {
      let j = i + 1;
      while (j < text.length && IDENT_PART.test(text[j])) {
        j++;
      }
      token.kind = "ident";
      token.text = text.slice(i, j);
      i = j;
    } else if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(at(i + 1)))) {
      // pp-number: digits, letters, dots, and signs after an exponent letter.
      let j = i + 1;
      while (j < text.length) {
        const d = text[j];
        if ((d === "+" || d === "-") && /[eEpP]/.test(text[j - 1])) {
          j++;
        } else if (/[0-9A-Za-z_.]/.test(d)) {
          j++;
        } else {
          break;
        }
      }
      token.kind = "number";
      token.text = text.slice(i, j);
      i = j;
    } else if (c === "'" || c === "\"" || ((c === "L" || c === "u" || c === "U") && (at(i + 1) === "'" || at(i + 1) === "\""))) {
      const quote = c === "'" || c === "\"" ? c : at(i + 1);
      let j = text.indexOf(quote, i) + 1;
      while (j < text.length && text[j] !== quote && text[j] !== "\n") {
        j += text[j] === "\\" ? 2 : 1;
      }
      if (text[j] !== quote) {
        error(`missing terminating ${quote} character`, column);
        token.kind = quote === "'" ? "char" : "string";
        token.text = text.slice(i, j) + quote;
        i = j;
      } else {
        token.kind = quote === "'" ? "char" : "string";
        token.text = text.slice(i, j + 1);
        i = j + 1;
      }
    } else {
      const punct = PUNCTUATORS.find((p) => text.startsWith(p, i));
      if (!punct) {
        error(`stray '${c}' in program`, column);
        i++;
        continue;
      }
      token.kind = "punct";
      token.text = punct;
      i += punct.length;
    }
    tokens.push(token);
  }
  return tokens;
}

/** Decodes the escapes of a char or string literal body into byte values (UTF-8 for other characters). */
export function decodeLiteral(body) {
  const bytes = [];
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c !== "\\") {
      const code = body.codePointAt(i);
      if (code > 0xFFFF) {
        i++;
      }
      bytes.push(...new TextEncoder().encode(String.fromCodePoint(code)));
      continue;
    }
    const e = body[++i];
    const simple = { n: 10, t: 9, r: 13, a: 7, b: 8, f: 12, v: 11, "\\": 92, "'": 39, "\"": 34, "?": 63, e: 27 };
    if (e in simple) {
      bytes.push(simple[e]);
    } else if (e === "x") {
      let j = i + 1;
      while (j < body.length && /[0-9A-Fa-f]/.test(body[j])) {
        j++;
      }
      bytes.push(Number.parseInt(body.slice(i + 1, j) || "0", 16) & 0xFF);
      i = j - 1;
    } else if (/[0-7]/.test(e)) {
      let j = i;
      while (j < body.length && j < i + 3 && /[0-7]/.test(body[j])) {
        j++;
      }
      bytes.push(Number.parseInt(body.slice(i, j), 8) & 0xFF);
      i = j - 1;
    } else {
      bytes.push(e.charCodeAt(0));
    }
  }
  return bytes;
}
