/*
 * TM4C123 Simulator — offline edition: C preprocessor.
 *
 * Original project code. Implements what lab firmware and the project's
 * device header use: #include (project files first, then the bundled
 * headers), object- and function-like #define with # and ## and
 * __VA_ARGS__, #undef, #if/#ifdef/#ifndef/#elif/#else/#endif with
 * `defined`, #error, #warning, #pragma once. Macro rescanning uses hide
 * sets, so a macro never expands inside its own expansion.
 */
import { lex } from "./lexer.js";

const MAX_INCLUDE_DEPTH = 200;

const PREDEFINED = `
#define __STDC__ 1
#define __STDC_VERSION__ 201112L
#define __STDC_HOSTED__ 0
#define __GNUC__ 15
#define __GNUC_MINOR__ 2
#define __arm__ 1
#define __thumb__ 1
#define __thumb2__ 1
#define __ARM_ARCH 7
#define __ARM_ARCH_7EM__ 1
#define __ARM_EABI__ 1
#define __CHAR_BIT__ 8
#define __CHAR_UNSIGNED__ 1
#define __SIZEOF_INT__ 4
#define __SIZEOF_LONG__ 4
#define __SIZEOF_POINTER__ 4
#define __TM4C123_OFFLINE__ 1
`;

class TokenStream {
  constructor(tokens = []) {
    this.stack = tokens.slice().reverse();
  }

  next() {
    return this.stack.pop();
  }

  peek() {
    return this.stack[this.stack.length - 1];
  }

  /** Puts `tokens` in front of what is left, in order. */
  unshift(tokens) {
    for (let k = tokens.length - 1; k >= 0; k--) {
      this.stack.push(tokens[k]);
    }
  }

  get empty() {
    return this.stack.length === 0;
  }
}

export class Preprocessor {
  /**
   * `files`: the project ({ name, text }[]); `headers`: bundled headers by
   * name (stdint.h, TM4C123.h, …). Problems go to `diagnostics`.
   */
  constructor(files, headers, diagnostics) {
    this.files = new Map(files.map((f) => [f.name, f.text]));
    this.headers = headers;
    this.diagnostics = diagnostics;
    this.macros = new Map();
    this.onceFiles = new Set();
    this.included = new Set(); // every header name that was included
    const scratch = [];
    this.processTokens(lex(PREDEFINED, "<built-in>", scratch), "<built-in>");
  }

  error(token, message, severity = "error") {
    this.diagnostics.push({ file: token?.file ?? null, line: token?.line ?? null, column: token?.column ?? null, severity, message, origin: "compiler" });
  }

  /** Preprocesses one translation unit; returns its tokens (no directives, macros expanded). */
  run(fileName) {
    const text = this.files.get(fileName);
    return this.processTokens(lex(text, fileName, this.diagnostics), fileName);
  }

  processTokens(tokens, fileName) {
    const out = [];
    const stream = new TokenStream([...tokens, { kind: "end-of-file", file: fileName, depth: 0 }]);
    const conditions = []; // { active, taken, sawElse, token }
    const fileStack = [];
    const skipping = () => conditions.length > 0 && !conditions[conditions.length - 1].active;

    while (!stream.empty) {
      const token = stream.next();
      if (token.kind === "end-of-file") {
        while (conditions.length > token.depth) {
          this.error(conditions.pop().token, "unterminated conditional directive");
        }
        fileStack.pop();
        continue;
      }
      if (token.text === "#" && token.kind === "punct" && token.bol && !token.expanded) {
        const line = [];
        while (!stream.empty && !stream.peek().bol && stream.peek().kind !== "end-of-file") {
          line.push(stream.next());
        }
        this.directive(token, line, stream, conditions, fileStack, skipping());
        continue;
      }
      if (skipping()) {
        continue;
      }
      if (token.kind === "ident" && this.expand(token, stream)) {
        continue;
      }
      out.push(token);
    }
    return out;
  }

  directive(hash, line, stream, conditions, fileStack, skipping) {
    const name = line[0];
    if (!name) {
      return; // null directive
    }
    const rest = line.slice(1);
    const top = conditions[conditions.length - 1];
    switch (name.text) {
    case "if":
    case "ifdef":
    case "ifndef": {
      if (skipping) {
        conditions.push({ active: false, taken: true, sawElse: false, token: name });
        return;
      }
      let value;
      if (name.text === "if") {
        value = this.condition(rest, name);
      } else {
        if (rest[0]?.kind !== "ident") {
          this.error(name, `no macro name given in #${name.text} directive`);
        }
        value = this.macros.has(rest[0]?.text) === (name.text === "ifdef");
      }
      conditions.push({ active: value, taken: value, sawElse: false, token: name });
      return;
    }
    case "elif":
      if (!top) {
        this.error(name, "#elif without #if");
        return;
      }
      if (top.sawElse) {
        this.error(name, "#elif after #else");
      }
      if (top.taken || (conditions.length > 1 && !conditions[conditions.length - 2].active)) {
        top.active = false;
      } else {
        top.active = this.condition(rest, name);
        top.taken = top.active;
      }
      return;
    case "else":
      if (!top) {
        this.error(name, "#else without #if");
        return;
      }
      if (top.sawElse) {
        this.error(name, "#else after #else");
      }
      top.sawElse = true;
      top.active = !top.taken && (conditions.length < 2 || conditions[conditions.length - 2].active);
      top.taken = true;
      return;
    case "endif":
      if (!top) {
        this.error(name, "#endif without #if");
        return;
      }
      conditions.pop();
      return;
    default:
      break;
    }
    if (skipping) {
      return;
    }
    switch (name.text) {
    case "define":
      this.define(name, rest);
      return;
    case "undef":
      if (rest[0]?.kind !== "ident") {
        this.error(name, "no macro name given in #undef directive");
        return;
      }
      this.macros.delete(rest[0].text);
      return;
    case "include":
      this.include(name, rest, stream, conditions, fileStack);
      return;
    case "error":
      this.error(name, `#error ${rest.map((t) => (t.space ? " " : "") + t.text).join("").trim()}`);
      return;
    case "warning":
      this.error(name, `#warning ${rest.map((t) => (t.space ? " " : "") + t.text).join("").trim()}`, "warning");
      return;
    case "pragma":
      if (rest[0]?.text === "once") {
        this.onceFiles.add(name.file);
      }
      return;
    case "line":
      return;
    default:
      this.error(name, `invalid preprocessing directive #${name.text}`);
    }
  }

  define(directive, tokens) {
    const nameToken = tokens[0];
    if (nameToken?.kind !== "ident") {
      this.error(directive, "macro names must be identifiers");
      return;
    }
    let body = tokens.slice(1);
    const macro = { name: nameToken.text, fn: false, params: [], variadic: false, body: [] };
    if (body[0]?.text === "(" && !body[0].space) {
      macro.fn = true;
      let k = 1;
      while (k < body.length && body[k].text !== ")") {
        const t = body[k];
        if (t.text === "...") {
          macro.variadic = true;
          macro.params.push("__VA_ARGS__");
        } else if (t.kind === "ident") {
          macro.params.push(t.text);
        } else if (t.text !== ",") {
          this.error(t, `expected parameter name, found "${t.text}"`);
          return;
        }
        k++;
      }
      if (body[k]?.text !== ")") {
        this.error(directive, "missing ')' in macro parameter list");
        return;
      }
      body = body.slice(k + 1);
    }
    macro.body = body;
    const old = this.macros.get(macro.name);
    if (old && (old.fn !== macro.fn || old.body.map((t) => t.text).join(" ") !== macro.body.map((t) => t.text).join(" "))) {
      this.error(nameToken, `"${macro.name}" redefined`, "warning");
    }
    this.macros.set(macro.name, macro);
  }

  include(directive, tokens, stream, conditions, fileStack) {
    let parts = tokens;
    if (parts[0]?.kind !== "string" && parts[0]?.text !== "<") {
      parts = this.expandList(tokens);
    }
    let name;
    let quoted;
    if (parts[0]?.kind === "string") {
      name = parts[0].text.slice(1, -1);
      quoted = true;
    } else if (parts[0]?.text === "<") {
      const end = parts.findIndex((t) => t.text === ">");
      name = parts.slice(1, end < 0 ? parts.length : end).map((t) => t.text).join("");
      quoted = false;
    } else {
      this.error(directive, "#include expects \"FILENAME\" or <FILENAME>");
      return;
    }
    if (fileStack.length >= MAX_INCLUDE_DEPTH) {
      this.error(directive, "#include nested depth 200 exceeds maximum of 200");
      return;
    }
    const base = name.split("/").pop();
    let text = quoted ? this.files.get(name) : undefined;
    let file = name;
    if (text === undefined && this.headers[base] !== undefined) {
      text = this.headers[base];
      file = base;
    }
    if (text === undefined && !quoted) {
      text = this.files.get(name);
    }
    if (text === undefined) {
      this.error(directive, `${name}: No such file or directory`);
      return;
    }
    this.included.add(file);
    if (this.onceFiles.has(file)) {
      return;
    }
    fileStack.push(file);
    stream.unshift([...lex(text, file, this.diagnostics), { kind: "end-of-file", file, depth: conditions.length }]);
  }

  /** Evaluates a #if / #elif condition. */
  condition(tokens, directive) {
    const replaced = [];
    for (let k = 0; k < tokens.length; k++) {
      const t = tokens[k];
      if (t.kind === "ident" && t.text === "defined") {
        let nameToken = tokens[k + 1];
        if (nameToken?.text === "(") {
          nameToken = tokens[k + 2];
          k += 3;
        } else {
          k += 1;
        }
        replaced.push({ ...t, kind: "number", text: this.macros.has(nameToken?.text) ? "1" : "0" });
      } else {
        replaced.push(t);
      }
    }
    const expanded = this.expandList(replaced);
    try {
      const evaluator = new ConditionEvaluator(expanded);
      const value = evaluator.parse();
      return value.v !== 0n;
    } catch (error) {
      this.error(directive, error.message);
      return false;
    }
  }

  /** Fully macro-expands a token list (no directives). */
  expandList(tokens) {
    const stream = new TokenStream(tokens);
    const out = [];
    while (!stream.empty) {
      const token = stream.next();
      if (token.kind === "ident" && this.expand(token, stream)) {
        continue;
      }
      out.push(token);
    }
    return out;
  }

  /** If `token` names a macro, puts its expansion in front of `stream` and returns true. */
  expand(token, stream) {
    if (token.text === "__LINE__") {
      stream.unshift([{ ...token, kind: "number", text: String(token.line), expanded: true }]);
      return true;
    }
    if (token.text === "__FILE__") {
      stream.unshift([{ ...token, kind: "string", text: JSON.stringify(token.file), expanded: true }]);
      return true;
    }
    const macro = this.macros.get(token.text);
    if (!macro || token.hide?.has(macro.name)) {
      return false;
    }
    const hide = new Set(token.hide ?? []);
    hide.add(macro.name);
    const place = (t) => ({ ...t, file: token.file, line: token.line, column: token.column, bol: false, expanded: true, hide: new Set([...(t.hide ?? []), ...hide]) });
    if (!macro.fn) {
      stream.unshift(macro.body.map((t, k) => ({ ...place(t), space: k === 0 ? token.space : t.space })));
      return true;
    }
    if (stream.peek()?.text !== "(") {
      return false; // a function-like macro name without arguments is an ordinary identifier
    }
    stream.next();
    const args = [[]];
    let depth = 1;
    for (;;) {
      const t = stream.next();
      if (!t || t.kind === "end-of-file") {
        this.error(token, `unterminated argument list invoking macro "${macro.name}"`);
        if (t) {
          stream.unshift([t]);
        }
        return true;
      }
      if (t.text === "(") {
        depth++;
      } else if (t.text === ")") {
        depth--;
        if (depth === 0) {
          break;
        }
      } else if (t.text === "," && depth === 1 && !(macro.variadic && args.length >= macro.params.length)) {
        args.push([]);
        continue;
      }
      args[args.length - 1].push({ ...t, bol: false });
    }
    const wanted = macro.params.length;
    if (wanted === 0 && args.length === 1 && args[0].length === 0) {
      args.length = 0;
    }
    if (macro.variadic && args.length === wanted - 1) {
      args.push([]);
    }
    if (args.length !== wanted) {
      this.error(token, `macro "${macro.name}" ${args.length > wanted ? "passed" : "requires"} ${wanted > args.length ? wanted : args.length} arguments, but ${args.length > wanted ? `takes just ${wanted}` : `only ${args.length} given`}`);
      return true;
    }
    const body = macro.body;
    const result = [];
    let paste = false;
    const paramIndex = (t) => (t?.kind === "ident" ? macro.params.indexOf(t.text) : -1);
    for (let k = 0; k < body.length; k++) {
      const t = body[k];
      let items;
      if (t.text === "#" && paramIndex(body[k + 1]) >= 0) {
        items = [{ ...t, kind: "string", text: stringize(args[paramIndex(body[k + 1])]), space: t.space }];
        k++;
      } else if (t.text === "##" && result.length > 0) {
        paste = true;
        continue;
      } else if (paramIndex(t) >= 0) {
        const arg = args[paramIndex(t)];
        const raw = paste || body[k + 1]?.text === "##";
        items = raw ? arg : this.expandList(arg);
        items = items.length ? items.map((a, n) => ({ ...a, space: n === 0 ? t.space : a.space })) : [{ kind: "placemarker", text: "" }];
      } else {
        items = [t];
      }
      if (paste) {
        paste = false;
        const left = result.pop();
        const right = items[0];
        if (left.kind === "placemarker") {
          result.push(right);
        } else if (right.kind === "placemarker") {
          result.push(left);
        } else {
          const glued = lex(left.text + right.text, token.file, []);
          if (glued.length !== 1) {
            this.error(token, `pasting "${left.text}" and "${right.text}" does not give a valid preprocessing token`);
            result.push(left, right);
          } else {
            result.push({ ...left, kind: glued[0].kind, text: glued[0].text });
          }
        }
        result.push(...items.slice(1));
      } else {
        result.push(...items);
      }
    }
    stream.unshift(result.filter((t) => t.kind !== "placemarker").map((t, k) => ({ ...place(t), space: k === 0 ? token.space : t.space })));
    return true;
  }
}

function stringize(tokens) {
  let text = "";
  tokens.forEach((t, k) => {
    if (k > 0 && t.space) {
      text += " ";
    }
    text += t.kind === "string" || t.kind === "char" ? t.text.replace(/\\/g, "\\\\").replace(/"/g, "\\\"") : t.text;
  });
  return `"${text}"`;
}

/** Integer constant expressions of #if, in 64-bit arithmetic (C: intmax_t / uintmax_t). */
class ConditionEvaluator {
  constructor(tokens) {
    this.tokens = tokens;
    this.k = 0;
  }

  peek() {
    return this.tokens[this.k]?.text;
  }

  take(text) {
    if (this.peek() === text) {
      this.k++;
      return true;
    }
    return false;
  }

  parse() {
    const value = this.ternary();
    if (this.k < this.tokens.length) {
      throw new Error(`missing binary operator before token "${this.tokens[this.k].text}"`);
    }
    return value;
  }

  ternary() {
    const c = this.binary(0);
    if (this.take("?")) {
      const a = this.ternary();
      if (!this.take(":")) {
        throw new Error("expected ':' in #if expression");
      }
      const b = this.ternary();
      return c.v !== 0n ? a : b;
    }
    return c;
  }

  binary(minLevel) {
    const LEVELS = [["||"], ["&&"], ["|"], ["^"], ["&"], ["==", "!="], ["<", ">", "<=", ">="], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]];
    let left = this.unary();
    for (;;) {
      const op = this.peek();
      const level = LEVELS.findIndex((ops) => ops.includes(op));
      if (level < minLevel || level < 0) {
        return left;
      }
      this.k++;
      const right = this.binary(level + 1);
      left = apply(op, left, right);
    }
  }

  unary() {
    const t = this.tokens[this.k++];
    if (!t) {
      throw new Error("#if with no expression");
    }
    switch (t.text) {
    case "(": {
      const v = this.ternary();
      if (!this.take(")")) {
        throw new Error("missing ')' in expression");
      }
      return v;
    }
    case "!": return { v: this.unary().v === 0n ? 1n : 0n, u: false };
    case "-": { const a = this.unary(); return norm(-a.v, a.u); }
    case "+": return this.unary();
    case "~": { const a = this.unary(); return norm(~a.v, a.u); }
    default:
      break;
    }
    if (t.kind === "number") {
      return parseIntegerLiteral(t.text);
    }
    if (t.kind === "char") {
      const body = t.text.slice(t.text.indexOf("'") + 1, -1);
      return { v: BigInt(body.startsWith("\\") ? { n: 10, t: 9, r: 13, 0: 0, "\\": 92, "'": 39 }[body[1]] ?? 0 : body.charCodeAt(0)), u: false };
    }
    if (t.kind === "ident") {
      return { v: 0n, u: false }; // identifiers that are not macros are 0
    }
    throw new Error(`token "${t.text}" is not valid in preprocessor expressions`);
  }
}

function norm(v, u) {
  return { v: u ? BigInt.asUintN(64, v) : BigInt.asIntN(64, v), u };
}

function apply(op, a, b) {
  const u = a.u || b.u;
  const x = u ? BigInt.asUintN(64, a.v) : a.v;
  const y = u ? BigInt.asUintN(64, b.v) : b.v;
  const bool = (c) => ({ v: c ? 1n : 0n, u: false });
  switch (op) {
  case "||": return bool(x !== 0n || y !== 0n);
  case "&&": return bool(x !== 0n && y !== 0n);
  case "|": return norm(x | y, u);
  case "^": return norm(x ^ y, u);
  case "&": return norm(x & y, u);
  case "==": return bool(x === y);
  case "!=": return bool(x !== y);
  case "<": return bool(x < y);
  case ">": return bool(x > y);
  case "<=": return bool(x <= y);
  case ">=": return bool(x >= y);
  case "<<": return norm(x << (b.v & 63n), a.u);
  case ">>": return norm(x >> (b.v & 63n), a.u);
  case "+": return norm(x + y, u);
  case "-": return norm(x - y, u);
  case "*": return norm(x * y, u);
  case "/":
  case "%":
    if (y === 0n) {
      throw new Error("division by zero in #if");
    }
    return norm(op === "/" ? x / y : x % y, u);
  default:
    throw new Error(`unknown operator ${op}`);
  }
}

/** Parses a C integer literal: { v: BigInt, u: unsigned?, long: count of L, text }. */
export function parseIntegerLiteral(text) {
  const match = /^(0[xX][0-9A-Fa-f]+|0[bB][01]+|0[0-7]*|[1-9][0-9]*)([uUlL]*)$/.exec(text);
  if (!match) {
    throw new Error(`invalid integer constant "${text}"`);
  }
  const digits = match[1];
  const suffix = match[2].toLowerCase();
  let v;
  if (/^0[xX]/.test(digits)) {
    v = BigInt(digits);
  } else if (/^0[bB]/.test(digits)) {
    v = BigInt(`0b${digits.slice(2)}`);
  } else if (digits.length > 1 && digits[0] === "0") {
    v = BigInt(`0o${digits.slice(1)}`);
  } else {
    v = BigInt(digits);
  }
  const longs = (suffix.match(/l/g) ?? []).length;
  if (longs > 2 || (suffix.match(/u/g) ?? []).length > 1) {
    throw new Error(`invalid suffix "${match[2]}" on integer constant`);
  }
  return { v, u: suffix.includes("u"), longs, decimal: !/^0/.test(digits) || digits === "0" };
}
