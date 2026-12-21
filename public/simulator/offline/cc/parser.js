/*
 * TM4C123 Simulator — offline edition: C parser and type checker.
 *
 * Original project code. Parses one preprocessed translation unit into a
 * typed syntax tree: every expression carries its C type, implicit
 * conversions are explicit `cast` nodes, array and function designators
 * decay to pointers, and integer constant expressions are folded. Checks
 * follow GCC 15's defaults where students meet them (implicit function
 * declarations and int/pointer conversions without a cast are errors).
 *
 * Not supported yet (reported as errors, never miscompiled): bit-fields,
 * goto and labels, struct or union values passed to or returned from
 * functions, compound literals, statement expressions, variable-length
 * arrays, case labels nested inside blocks of a switch.
 */
import { FORMAT_ARGUMENT, checkFormat } from "./format-check.js";
import { decodeLiteral } from "./lexer.js";
import { parseIntegerLiteral } from "./preprocessor.js";
import {
  T, array, common, func, isArithmetic, isFloat, isFunction, isInteger, isPointer, isScalar,
  isVoid, promote, ptr, qualified, sameType, typeName, unqualified,
} from "./types.js";

const KEYWORDS = new Set([
  "auto", "break", "case", "char", "const", "continue", "default", "do", "double", "else", "enum",
  "extern", "float", "for", "goto", "if", "inline", "int", "long", "register", "restrict", "return",
  "short", "signed", "sizeof", "static", "struct", "switch", "typedef", "union", "unsigned", "void",
  "volatile", "while", "_Bool", "_Static_assert", "_Noreturn", "_Alignof", "_Alignas",
  "__attribute__", "__attribute", "__asm", "__asm__", "asm", "__inline", "__inline__", "__volatile__",
  "__volatile", "__const", "__restrict", "__restrict__", "__extension__", "__signed__", "__signed",
  "__forceinline", "__typeof__", "typeof",
]);

const TYPE_WORDS = new Set(["void", "char", "short", "int", "long", "float", "double", "signed", "unsigned", "_Bool", "__signed__", "__signed"]);
const SPEC_WORDS = new Set([
  ...TYPE_WORDS, "struct", "union", "enum", "typedef", "extern", "static", "auto", "register", "inline",
  "__inline", "__inline__", "_Noreturn", "__forceinline", "const", "__const", "volatile", "__volatile__",
  "__volatile", "restrict", "__restrict", "__restrict__", "__attribute__", "__attribute", "__extension__", "_Alignas",
]);
const ASSIGN_OPS = new Set(["=", "*=", "/=", "%=", "+=", "-=", "<<=", ">>=", "&=", "^=", "|="]);
const BINARY_LEVELS = { "||": 1, "&&": 2, "|": 3, "^": 4, "&": 5, "==": 6, "!=": 6, "<": 7, ">": 7, "<=": 7, ">=": 7, "<<": 8, ">>": 8, "+": 9, "-": 9, "*": 10, "/": 10, "%": 10 };

class Stop extends Error {}

let nextTypeId = 1;

/** A token as GCC names it after "before": 'name' and 'while', numeric and string constants, '}' token. */
function describeToken(t) {
  if (t.kind === "ident") {
    return `'${t.text}'`;
  }
  if (t.kind === "number") {
    return "numeric constant";
  }
  if (t.kind === "string") {
    return "string constant";
  }
  if (t.kind === "char") {
    return `'${t.text.slice(1, -1)}'`;
  }
  return `'${t.text}' token`;
}

/** Normalizes a value to the representation of integer type `t` (Number, or BigInt for 64-bit types). */
export function normalize(v, t) {
  if (t.size === 8) {
    const big = typeof v === "bigint" ? v : BigInt(Math.trunc(Number(v)));
    return t.signed ? BigInt.asIntN(64, big) : BigInt.asUintN(64, big);
  }
  let n = typeof v === "bigint" ? Number(BigInt.asUintN(32, v)) : v;
  if (t.bool) {
    return n ? 1 : 0;
  }
  switch (t.size) {
  case 4: return t.signed ? n | 0 : n >>> 0;
  case 2: n &= 0xFFFF; return t.signed ? (n << 16) >> 16 : n;
  default: n &= 0xFF; return t.signed ? (n << 24) >> 24 : n;
  }
}

export class Parser {
  /**
   * `linkage`: shared by all units of the program, name → symbol of every
   * entity with external linkage.
   */
  constructor(tokens, linkage, diagnostics, unitName) {
    this.tokens = tokens;
    this.k = 0;
    this.linkage = linkage;
    this.diagnostics = diagnostics;
    this.unitName = unitName;
    this.scopes = [{ names: new Map(), tags: new Map() }];
    this.functions = []; // functions defined in this unit
    this.globals = []; // variables with static storage defined in this unit
    this.strings = []; // string literals that need storage
    this.fn = null; // function being parsed
    this.loops = 0;
    this.switches = [];
    this.symbolId = 0;
  }

  // --- Diagnostics and tokens -------------------------------------------------

  report(token, message, severity = "error") {
    token ??= this.tokens[this.tokens.length - 1];
    this.diagnostics.push({ file: token?.file ?? this.unitName, line: token?.line ?? 1, column: token?.column ?? 1, severity, message, origin: "compiler" });
  }

  fail(token, message) {
    this.report(token, message);
    throw new Stop(message);
  }

  peek(offset = 0) {
    return this.tokens[this.k + offset];
  }

  next() {
    return this.tokens[this.k++];
  }

  is(text, offset = 0) {
    const t = this.tokens[this.k + offset];
    return t !== undefined && t.text === text && t.kind !== "string" && t.kind !== "char";
  }

  accept(text) {
    if (this.is(text)) {
      this.k++;
      return true;
    }
    return false;
  }

  expect(text) {
    if (!this.accept(text)) {
      const t = this.peek();
      if (!t) {
        this.fail(this.tokens[this.tokens.length - 1], `expected '${text}' at end of input`);
      }
      // As GCC does: a missing ';', ')' or ']' is reported just after the token before it, where it goes (often the
      // end of the line above), unless that token comes from a macro; then at the next token.
      const before = this.tokens[this.k - 1];
      const at = [";", ")", "]"].includes(text) && before && !before.expanded
        ? { ...before, column: before.column + before.text.length }
        : t;
      this.fail(at, `expected '${text}' before ${describeToken(t)}`);
    }
  }

  /**
   * The ';' that ends a declaration, worded and placed as GCC does when it is missing: at the next token, "expected
   * ',' or ';'" after an initializer, the longer list in a function without one. A file-scope declaration without
   * an initializer is like a statement (expect).
   */
  expectDeclarationEnd(from, block) {
    if (this.accept(";")) {
      return;
    }
    const t = this.peek();
    const initialized = this.tokens.slice(from, this.k).some((token) => token.kind === "punct" && token.text === "=");
    if (!t || (!block && !initialized)) {
      this.expect(";");
      return;
    }
    this.fail(t, `expected ${initialized ? "',' or ';'" : "'=', ',', ';', 'asm' or '__attribute__'"} before ${describeToken(t)}`);
  }

  // --- Scopes -----------------------------------------------------------------

  lookup(name) {
    for (let s = this.scopes.length - 1; s >= 0; s--) {
      const sym = this.scopes[s].names.get(name);
      if (sym) {
        return sym;
      }
    }
    return null;
  }

  lookupTag(tag) {
    for (let s = this.scopes.length - 1; s >= 0; s--) {
      const type = this.scopes[s].tags.get(tag);
      if (type) {
        return type;
      }
    }
    return null;
  }

  isTypedefName(token) {
    return token?.kind === "ident" && !KEYWORDS.has(token.text) && this.lookup(token.text)?.kind === "typedef";
  }

  startsDeclaration(token = this.peek()) {
    return token !== undefined && token.kind === "ident" && (SPEC_WORDS.has(token.text) || this.isTypedefName(token));
  }

  // --- Translation unit -------------------------------------------------------

  parseUnit() {
    while (this.k < this.tokens.length) {
      try {
        this.externalDeclaration();
      } catch (error) {
        if (!(error instanceof Stop)) {
          throw error;
        }
        return; // first syntax error ends this unit, as further messages would mostly follow from it
      }
    }
  }

  externalDeclaration() {
    if (this.accept(";")) {
      return;
    }
    if (this.is("_Static_assert")) {
      this.staticAssert();
      return;
    }
    if (this.is("__asm__") || this.is("__asm") || this.is("asm")) {
      this.fail(this.peek(), "top-level inline assembly is not supported in the offline edition");
    }
    const startToken = this.peek();
    const specs = this.specifiers();
    if (!specs) {
      this.fail(startToken, `expected identifier or '(' before '${startToken.text}' token`);
    }
    if (this.accept(";")) {
      return; // a struct, union or enum declaration
    }
    for (;;) {
      const from = this.k;
      const d = this.declarator();
      const type = d.wrap(specs.type);
      if (!d.name) {
        this.fail(d.token, "expected identifier or '(' before '" + (this.peek()?.text ?? "") + "' token");
      }
      if (isFunction(type) && this.is("{")) {
        if (specs.storage === "typedef") {
          this.fail(d.token, "function definition declared 'typedef'");
        }
        this.functionDefinition(d, type, specs);
        return;
      }
      this.fileScopeDeclaration(d, type, specs);
      if (this.accept(",")) {
        continue;
      }
      this.expectDeclarationEnd(from, false);
      return;
    }
  }

  staticAssert() {
    const t = this.next();
    this.expect("(");
    const value = this.constantExpression();
    let message = "";
    if (this.accept(",")) {
      message = this.next().text;
    }
    this.expect(")");
    this.expect(";");
    if (value === 0 || value === 0n) {
      this.report(t, `static assertion failed${message ? `: ${message}` : ""}`);
    }
  }

  fileScopeDeclaration(d, type, specs) {
    const scope = this.scopes[0];
    if (specs.storage === "typedef") {
      this.declareTypedef(d, type);
      return;
    }
    if (isFunction(type)) {
      this.declareFunction(d, type, specs.storage === "static", false);
      return;
    }
    const internal = specs.storage === "static";
    let sym = scope.names.get(d.name);
    if (!sym && !internal) {
      sym = this.linkage.get(d.name);
    }
    if (sym && sym.kind !== "var") {
      this.report(d.token, `'${d.name}' redeclared as different kind of symbol`);
      sym = null;
    }
    if (sym && !sameType(sym.type, type) && !(sym.type.k === "array" && type.k === "array" && sameType(sym.type.of, type.of))) {
      this.report(d.token, `conflicting types for '${d.name}'; have '${typeName(type)}'`);
    }
    if (!sym) {
      sym = this.newSymbol({ kind: "var", name: d.name, type, storage: "global", token: d.token, defined: false, internal });
      if (!internal) {
        this.linkage.set(d.name, sym);
      }
    }
    if (sym.type.k === "array" && sym.type.len === null && type.k === "array" && type.len !== null) {
      sym.type = type;
    }
    scope.names.set(d.name, sym);
    if (this.accept("=")) {
      if (sym.init) {
        this.report(d.token, `redefinition of '${d.name}'`);
      }
      const init = this.initializer();
      sym.init = this.lowerInitializer(sym, init);
      sym.defined = true;
      sym.initToken = d.token;
    } else if (specs.storage !== "extern") {
      sym.defined = true; // tentative definition: zero-initialized
    }
    if (sym.defined && !this.globals.includes(sym)) {
      sym.unit = this.unitName; // a variable belongs to the file that defines it (as in GCC's DWARF), not the first declaration's
      this.globals.push(sym);
    }
  }

  declareTypedef(d, type) {
    const scope = this.scopes[this.scopes.length - 1];
    const old = scope.names.get(d.name);
    if (old && (old.kind !== "typedef" || !sameType(old.type, type))) {
      this.report(d.token, `conflicting types for '${d.name}'`);
    }
    const named = type.k === "int" || type.k === "struct" || type.k === "union" ? { ...type, typedefName: d.name } : type;
    // A struct keeps its identity (members are filled in later for forward declarations).
    scope.names.set(d.name, { kind: "typedef", name: d.name, type: type.k === "struct" || type.k === "union" ? type : named });
  }

  declareFunction(d, type, internal, defining) {
    const scope = this.scopes[0];
    let sym = scope.names.get(d.name) ?? (internal ? null : this.linkage.get(d.name));
    if (sym && sym.kind !== "func") {
      this.report(d.token, `'${d.name}' redeclared as different kind of symbol`);
      sym = null;
    }
    if (sym && !sameType(sym.type, type)) {
      this.report(d.token, `conflicting types for '${d.name}'; have '${typeName(type)}'`);
    }
    if (sym && defining && sym.defined) {
      this.report(d.token, `redefinition of '${d.name}'`);
    }
    if (!sym) {
      sym = this.newSymbol({ kind: "func", name: d.name, type, token: d.token, defined: false, internal });
      if (!internal) {
        this.linkage.set(d.name, sym);
      }
    }
    if (sym.type.unspecified && !type.unspecified) {
      sym.type = type;
    }
    scope.names.set(d.name, sym);
    return sym;
  }

  newSymbol(fields) {
    return { id: ++this.symbolId, unit: this.unitName, addrTaken: false, ...fields };
  }

  functionDefinition(d, type, specs) {
    const sym = this.declareFunction(d, type, specs.storage === "static", true);
    sym.defined = true;
    sym.unit = this.unitName; // the defining file, not the first declaration's (a header's prototype)
    sym.type = type;
    sym.inline = specs.inline === true;
    sym.refs = new Set(); // the functions this one names: GCC emits an inline function only when emitted code uses it
    sym.definitionToken = d.token;
    const params = (d.params?.list ?? []).map((p) => {
      if (!p.name) {
        this.report(p.token, "parameter name omitted");
      }
      return this.newSymbol({ kind: "var", name: p.name, type: p.type, storage: "param", token: p.token });
    });
    sym.params = params;
    this.fn = { sym, locals: [...params], returnType: type.ret };
    this.scopes.push({ names: new Map(params.filter((p) => p.name).map((p) => [p.name, p])), tags: new Map() });
    try {
      sym.body = this.compound(false);
    } finally {
      this.scopes.pop();
    }
    sym.locals = this.fn.locals;
    this.fn = null;
    this.functions.push(sym);
  }

  // --- Declaration specifiers and declarators ---------------------------------

  skipAttributes() {
    for (;;) {
      if (this.is("__attribute__") || this.is("__attribute")) {
        this.next();
        this.skipParens();
      } else if (this.is("__extension__")) {
        this.next();
      } else {
        return;
      }
    }
  }

  skipParens() {
    this.expect("(");
    let depth = 1;
    while (depth > 0) {
      const t = this.next();
      if (!t) {
        this.fail(null, "expected ')' at end of input");
      }
      if (t.text === "(") {
        depth++;
      } else if (t.text === ")") {
        depth--;
      }
    }
  }

  /** Declaration specifiers, or null if there are none. */
  specifiers() {
    let storage = null;
    let inline = false;
    const quals = { const: false, volatile: false };
    const counts = {};
    let base = null;
    let any = false;
    const startToken = this.peek();
    for (;;) {
      const t = this.peek();
      if (!t || t.kind !== "ident") {
        break;
      }
      const w = t.text;
      if (["typedef", "extern", "static", "auto", "register"].includes(w)) {
        if (storage) {
          this.report(t, "multiple storage classes in declaration specifiers");
        }
        storage = w;
      } else if (["inline", "__inline", "__inline__", "_Noreturn", "__forceinline"].includes(w)) {
        inline = true;
      } else if (w === "const" || w === "__const") {
        quals.const = true;
      } else if (w === "volatile" || w === "__volatile__" || w === "__volatile") {
        quals.volatile = true;
      } else if (["restrict", "__restrict", "__restrict__"].includes(w)) {
        // no effect here
      } else if (w === "__attribute__" || w === "__attribute" || w === "__extension__") {
        this.skipAttributes();
        any = true;
        continue;
      } else if (w === "_Alignas") {
        this.next();
        this.skipParens();
        any = true;
        continue;
      } else if (TYPE_WORDS.has(w)) {
        const key = w.startsWith("__signed") ? "signed" : w;
        counts[key] = (counts[key] ?? 0) + 1;
      } else if (w === "struct" || w === "union") {
        if (base) {
          this.report(t, "two or more data types in declaration specifiers");
        }
        base = this.structOrUnion();
        any = true;
        continue;
      } else if (w === "enum") {
        if (base) {
          this.report(t, "two or more data types in declaration specifiers");
        }
        base = this.enumeration();
        any = true;
        continue;
      } else if (w === "typeof" || w === "__typeof__") {
        this.fail(t, "typeof is not supported in the offline edition");
      } else if (!base && Object.keys(counts).length === 0 && this.isTypedefName(t)) {
        base = this.lookup(w).type;
      } else {
        break;
      }
      this.next();
      any = true;
    }
    if (!any) {
      return null;
    }
    let type = base ?? this.typeFromCounts(counts, startToken);
    if (!type) {
      if (storage || quals.const || quals.volatile || inline) {
        this.report(startToken, "type defaults to 'int' in declaration", "warning");
        type = T.int;
      } else {
        return null;
      }
    }
    return { type: qualified(type, quals), storage, inline };
  }

  typeFromCounts(c, token) {
    const n = (key) => c[key] ?? 0;
    const total = Object.values(c).reduce((a, b) => a + b, 0);
    if (total === 0) {
      return null;
    }
    if (n("signed") && n("unsigned")) {
      this.report(token, "both 'signed' and 'unsigned' in declaration specifiers");
    }
    const unsigned = n("unsigned") > 0;
    if (n("void")) {
      return T.void;
    }
    if (n("_Bool")) {
      return T.bool;
    }
    if (n("float")) {
      return T.float;
    }
    if (n("double")) {
      return T.double;
    }
    if (n("char")) {
      return n("signed") ? T.schar : unsigned ? T.uchar : T.char;
    }
    if (n("short")) {
      return unsigned ? T.ushort : T.short;
    }
    if (n("long") >= 2) {
      return unsigned ? T.ullong : T.llong;
    }
    if (n("long") === 1) {
      return unsigned ? T.ulong : T.long;
    }
    return unsigned ? T.uint : T.int;
  }

  structOrUnion() {
    const kind = this.next().text;
    this.skipAttributes();
    let tag = null;
    let tagToken = this.peek();
    if (this.peek()?.kind === "ident" && !KEYWORDS.has(this.peek().text)) {
      tag = this.next().text;
    }
    if (!this.is("{")) {
      if (!tag) {
        this.fail(tagToken, `expected '{' before '${tagToken?.text}' token`);
      }
      let type = this.lookupTag(tag);
      if (!type) {
        type = { k: kind, tag, id: nextTypeId++, members: [], size: 0, align: 1, complete: false };
        this.scopes[this.scopes.length - 1].tags.set(tag, type);
      } else if (type.k !== kind) {
        this.report(tagToken, `'${tag}' defined as wrong kind of tag`);
      }
      return type;
    }
    this.next();
    const scope = this.scopes[this.scopes.length - 1];
    let type = tag ? scope.tags.get(tag) : null;
    if (type?.complete) {
      this.report(tagToken, `redefinition of '${kind} ${tag}'`);
      type = null;
    }
    if (!type) {
      type = { k: kind, tag, id: nextTypeId++, members: [], size: 0, align: 1, complete: false };
      if (tag) {
        scope.tags.set(tag, type);
      }
    }
    const members = [];
    while (!this.accept("}")) {
      if (this.is("_Static_assert")) {
        this.staticAssert();
        continue;
      }
      const t = this.peek();
      const specs = this.specifiers();
      if (!specs) {
        this.fail(t, `expected specifier-qualifier-list before '${t?.text}'`);
      }
      if (this.accept(";")) {
        const inner = unqualified(specs.type);
        if ((inner.k === "struct" || inner.k === "union") && !inner.tag) {
          members.push({ anonymous: inner, type: inner, token: t });
        }
        continue;
      }
      for (;;) {
        const d = this.declarator();
        if (this.is(":")) {
          this.fail(this.peek(), "bit-fields are not supported in the offline edition yet");
        }
        const memberType = d.wrap(specs.type);
        if (isFunction(memberType)) {
          this.report(d.token, `field '${d.name}' declared as a function`);
        }
        members.push({ name: d.name, type: memberType, token: d.token });
        this.skipAttributes();
        if (!this.accept(",")) {
          break;
        }
      }
      this.expect(";");
    }
    this.skipAttributes();
    layout(type, members, (token, message) => this.report(token, message));
    return type;
  }

  enumeration() {
    this.next();
    this.skipAttributes();
    let tag = null;
    const tagToken = this.peek();
    if (this.peek()?.kind === "ident" && !KEYWORDS.has(this.peek().text)) {
      tag = this.next().text;
    }
    if (!this.accept("{")) {
      const known = tag ? this.lookupTag(`enum ${tag}`) : null;
      if (!known) {
        this.report(tagToken, `use of undefined enum '${tag}'`, "warning");
      }
      return known ?? { ...T.uint, name: `enum ${tag}` };
    }
    let value = 0;
    let negative = false;
    const scope = this.scopes[this.scopes.length - 1];
    const constants = [];
    while (!this.accept("}")) {
      const nameToken = this.next();
      if (nameToken?.kind !== "ident") {
        this.fail(nameToken, `expected identifier before '${nameToken?.text}' token`);
      }
      this.skipAttributes();
      if (this.accept("=")) {
        const v = this.constantExpression();
        value = Number(v);
      }
      if (value < 0) {
        negative = true;
      }
      const constant = { kind: "enum", name: nameToken.text, value: value | 0, type: T.int };
      if (scope.names.has(nameToken.text)) {
        this.report(nameToken, `redeclaration of '${nameToken.text}'`);
      }
      scope.names.set(nameToken.text, constant);
      constants.push(constant);
      value++;
      if (!this.accept(",")) {
        this.expect("}");
        break;
      }
    }
    // GCC: unsigned int unless a constant is negative.
    const type = { ...(negative ? T.int : T.uint), name: tag ? `enum ${tag}` : "enum <anonymous>" };
    if (tag) {
      scope.tags.set(`enum ${tag}`, type);
    }
    return type;
  }

  /**
   * Parses a declarator. Returns { name, token, wrap(baseType) → type,
   * params: the parameter list of the function being declared, if any }.
   */
  declarator() {
    const pointers = [];
    for (;;) {
      if (this.accept("*")) {
        const quals = { const: false, volatile: false };
        for (;;) {
          const w = this.peek()?.text;
          if (w === "const" || w === "__const") {
            quals.const = true;
          } else if (w === "volatile" || w === "__volatile__" || w === "__volatile") {
            quals.volatile = true;
          } else if (w === "restrict" || w === "__restrict" || w === "__restrict__") {
            // ignored
          } else if (w === "__attribute__" || w === "__attribute") {
            this.skipAttributes();
            continue;
          } else {
            break;
          }
          this.next();
        }
        pointers.push(quals);
      } else {
        break;
      }
    }
    this.skipAttributes();
    let name = null;
    let token = this.peek();
    let inner = null;
    if (this.peek()?.kind === "ident" && !KEYWORDS.has(this.peek().text)) {
      name = this.next().text;
    } else if (this.is("(") && this.nestedDeclaratorAhead()) {
      this.next();
      inner = this.declarator();
      this.expect(")");
    }
    const suffixes = [];
    for (;;) {
      if (this.accept("[")) {
        while (["static", "const", "volatile", "restrict"].includes(this.peek()?.text)) {
          this.next();
        }
        let len = null;
        if (!this.is("]")) {
          const t = this.peek();
          const v = this.constantExpression("variable-length arrays are not supported in the offline edition");
          len = Number(v);
          if (len < 0) {
            this.report(t, "size of array is negative");
            len = 0;
          }
        }
        this.expect("]");
        suffixes.push({ len });
      } else if (this.is("(")) {
        this.next();
        suffixes.push({ params: this.parameterList() });
      } else {
        break;
      }
    }
    this.skipAttributes();
    if (this.is("__asm__") || this.is("__asm")) {
      this.next();
      this.skipParens();
    }
    this.skipAttributes();
    const wrap = (base) => {
      let type = base;
      for (const quals of pointers) {
        type = qualified(ptr(type), quals);
      }
      for (let s = suffixes.length - 1; s >= 0; s--) {
        const suffix = suffixes[s];
        if (suffix.params) {
          if (type.k === "array" || type.k === "func") {
            this.report(token, `'${name ?? "type name"}' declared as function returning ${type.k === "array" ? "an array" : "a function"}`);
          }
          type = func(type, suffix.params.list.map((p) => p.type), suffix.params.variadic, suffix.params.unspecified);
        } else {
          if (type.k === "func") {
            this.report(token, `declaration of '${name ?? "type name"}' as array of functions`);
          }
          type = array(type, suffix.len);
        }
      }
      return inner ? inner.wrap(type) : type;
    };
    return {
      name: inner ? inner.name : name,
      token: inner ? inner.token : token,
      wrap,
      params: inner?.params ?? (suffixes[0]?.params ?? null),
    };
  }

  nestedDeclaratorAhead() {
    const t = this.peek(1);
    if (!t) {
      return false;
    }
    if (t.text === "*" || t.text === "(" || t.text === "[") {
      return t.text !== "(" || this.peek(2)?.text !== ")";
    }
    if (t.text === "__attribute__") {
      return true;
    }
    return t.kind === "ident" && !KEYWORDS.has(t.text) && !this.isTypedefName(t);
  }

  parameterList() {
    if (this.accept(")")) {
      return { list: [], variadic: false, unspecified: true };
    }
    if (this.is("void") && this.is(")", 1)) {
      this.next();
      this.next();
      return { list: [], variadic: false, unspecified: false };
    }
    const list = [];
    let variadic = false;
    this.scopes.push({ names: new Map(), tags: new Map() }); // prototype scope
    try {
      for (;;) {
        if (this.accept("...")) {
          variadic = true;
          this.expect(")");
          break;
        }
        const t = this.peek();
        const specs = this.specifiers();
        if (!specs) {
          this.fail(t, `expected declaration specifiers or '...' before '${t?.text}' token`);
        }
        const d = this.declarator();
        let type = d.wrap(specs.type);
        if (type.k === "array") {
          type = qualified(ptr(type.of), {});
        } else if (type.k === "func") {
          type = ptr(type);
        }
        if (isVoid(type)) {
          this.report(d.token ?? t, "'void' must be the only parameter");
        }
        list.push({ name: d.name, type, token: d.name ? d.token : t });
        if (this.accept(",")) {
          continue;
        }
        this.expect(")");
        break;
      }
    } finally {
      this.scopes.pop();
    }
    return { list, variadic, unspecified: false };
  }

  /** A type name, as in casts and sizeof. */
  typeName() {
    const t = this.peek();
    const specs = this.specifiers();
    if (!specs) {
      this.fail(t, `expected type name before '${t?.text}'`);
    }
    if (specs.storage) {
      this.report(t, `storage class specified for type name`);
    }
    const d = this.declarator();
    if (d.name) {
      this.report(d.token, `unexpected identifier '${d.name}' in type name`);
    }
    return d.wrap(specs.type);
  }

  // --- Initializers -----------------------------------------------------------

  initializer() {
    const token = this.peek();
    if (this.accept("{")) {
      const items = [];
      while (!this.accept("}")) {
        const designators = [];
        for (;;) {
          if (this.accept(".")) {
            const nameToken = this.next();
            designators.push({ field: nameToken.text, token: nameToken });
          } else if (this.is("[")) {
            const t = this.next();
            const index = Number(this.constantExpression());
            this.expect("]");
            designators.push({ index, token: t });
          } else {
            break;
          }
        }
        if (designators.length) {
          this.expect("=");
        }
        items.push({ designators, init: this.initializer() });
        if (!this.accept(",")) {
          this.expect("}");
          break;
        }
      }
      return { list: items, token };
    }
    return { expr: this.assignment(), token };
  }

  /**
   * Turns an initializer into stores: [{ offset, type, expr } | { offset, bytes }].
   * Unknown array lengths are set from the initializer.
   */
  lowerInitializer(sym, init) {
    const out = [];
    const type = sym.type;
    if (type.k === "array" && type.len === null) {
      const length = this.initializerLength(type, init);
      sym.type = array(type.of, length);
    }
    this.lowerInto(sym.type, init, 0, out);
    return out;
  }

  initializerLength(type, init) {
    if (init.expr?.op === "str" && type.of.k === "int" && type.of.size === 1) {
      return init.expr.bytes.length;
    }
    if (!init.list) {
      this.report(init.token, "invalid initializer");
      return 1;
    }
    // A first pass only counts: its diagnostics would repeat those of the real pass.
    const diagnostics = this.diagnostics;
    this.diagnostics = [];
    try {
      return this.fill(type, init.list.slice(), { i: 0 }, 0, [], true);
    } finally {
      this.diagnostics = diagnostics;
    }
  }

  lowerInto(type, init, offset, out) {
    if (init.expr) {
      const e = init.expr;
      if (type.k === "array") {
        if (e.op === "str" && type.of.k === "int" && type.of.size === 1) {
          const bytes = e.bytes.slice(0, type.len ?? e.bytes.length);
          if (type.len !== null && e.bytes.length - 1 > type.len) {
            this.report(init.token, "initializer-string for array of 'char' is too long", "warning");
          }
          out.push({ offset, bytes });
          return;
        }
        this.report(init.token, "invalid initializer");
        return;
      }
      if (type.k === "struct" || type.k === "union") {
        if (sameType(rvalue(e).type, type)) {
          out.push({ offset, type, expr: e });
          return;
        }
        // Brace elision for the first member.
        this.fill(type, [{ designators: [], init }], { i: 0 }, offset, out, false);
        return;
      }
      out.push({ offset, type, expr: this.convert(e, type, "initialization", init.token) });
      return;
    }
    if (isScalar(type)) {
      if (init.list.length === 0) {
        out.push({ offset, type, expr: this.zero(type) });
        return;
      }
      if (init.list.length > 1) {
        this.report(init.token, "excess elements in scalar initializer", "warning");
      }
      this.lowerInto(type, init.list[0].init, offset, out);
      return;
    }
    const cursor = { i: 0 };
    this.fill(type, init.list, cursor, offset, out, true);
    if (cursor.i < init.list.length) {
      this.report(init.list[cursor.i].init.token, `excess elements in ${type.k === "array" ? "array" : type.k} initializer`, "warning");
    }
  }

  /** Fills one aggregate from `items` starting at cursor.i. Returns the number of elements (for arrays). */
  fill(type, items, cursor, offset, out, braced) {
    const isArray = type.k === "array";
    const fields = isArray ? null : flattenMembers(type);
    let index = 0;
    let count = 0;
    while (cursor.i < items.length) {
      const item = items[cursor.i];
      if (item.designators.length) {
        if (!braced) {
          break;
        }
        if (item.designators.length > 1) {
          this.fail(item.designators[1].token, "nested designators are not supported in the offline edition");
        }
        const d = item.designators[0];
        if (isArray) {
          if (d.index === undefined) {
            this.fail(d.token, "field name not in record or union initializer");
          }
          index = d.index;
        } else {
          const found = fields.findIndex((f) => f.name === d.field);
          if (found < 0) {
            this.fail(d.token, `'${typeName(type)}' has no member named '${d.field}'`);
          }
          index = found;
        }
      }
      if (isArray ? type.len !== null && index >= type.len : index >= fields.length || (type.k === "union" && index > 0 && !item.designators.length)) {
        if (!braced) {
          break;
        }
        this.report(item.init.token, `excess elements in ${isArray ? "array" : type.k} initializer`, "warning");
        cursor.i++;
        continue;
      }
      const sub = isArray ? type.of : fields[index].type;
      const subOffset = offset + (isArray ? index * type.of.size : fields[index].offset);
      const init = item.init;
      if (init.list || isScalar(sub) || (sub.k === "array" && init.expr?.op === "str") || ((sub.k === "struct" || sub.k === "union") && sameType(rvalue(init.expr).type, sub))) {
        this.lowerInto(sub, init, subOffset, out);
        cursor.i++;
      } else {
        // Brace elision: the following items fill the sub-aggregate.
        const before = { ...item, designators: [] };
        items[cursor.i] = before;
        this.fill(sub, items, cursor, subOffset, out, false);
      }
      index++;
      count = Math.max(count, index);
      if (type.k === "union") {
        break;
      }
    }
    return count;
  }

  zero(type) {
    return isFloat(type) ? { op: "fnum", value: 0, type } : { op: "num", value: normalize(0, type.k === "ptr" ? T.uint : type), type };
  }

  // --- Statements -------------------------------------------------------------

  compound(newScope = true) {
    const open = this.peek();
    this.expect("{");
    if (newScope) {
      this.scopes.push({ names: new Map(), tags: new Map() });
    }
    const body = [];
    try {
      while (!this.is("}")) {
        if (!this.peek()) {
          this.fail(open, "expected '}' at end of input");
        }
        body.push(...this.blockItem());
      }
      this.next();
    } finally {
      if (newScope) {
        this.scopes.pop();
      }
    }
    return { s: "block", body, token: open };
  }

  blockItem() {
    if (this.is("_Static_assert")) {
      this.staticAssert();
      return [];
    }
    if (this.startsDeclaration() && !(this.peek(1)?.text === ":" && !SPEC_WORDS.has(this.peek().text))) {
      return this.localDeclaration();
    }
    return [this.statement()];
  }

  localDeclaration() {
    const startToken = this.peek();
    const specs = this.specifiers();
    if (this.accept(";")) {
      return [];
    }
    const out = [];
    for (;;) {
      const from = this.k;
      const d = this.declarator();
      if (!d.name) {
        this.fail(d.token, `expected identifier or '(' before '${this.peek()?.text}' token`);
      }
      let type = d.wrap(specs.type);
      const scope = this.scopes[this.scopes.length - 1];
      if (specs.storage === "typedef") {
        this.declareTypedef(d, type);
      } else if (isFunction(type) || specs.storage === "extern") {
        if (isFunction(type)) {
          const sym = this.declareFunction(d, type, false, false);
          scope.names.set(d.name, sym);
        } else {
          let sym = this.linkage.get(d.name);
          if (!sym) {
            sym = this.newSymbol({ kind: "var", name: d.name, type, storage: "global", token: d.token, defined: false });
            this.linkage.set(d.name, sym);
          }
          scope.names.set(d.name, sym);
        }
      } else {
        if (scope.names.has(d.name)) {
          this.report(d.token, `redeclaration of '${d.name}'`);
        }
        if (isVoid(type)) {
          this.report(d.token, `variable or field '${d.name}' declared void`);
          type = T.int;
        }
        const isStatic = specs.storage === "static";
        const sym = this.newSymbol({ kind: "var", name: d.name, type, storage: isStatic ? "static" : "local", token: d.token, defined: true, function: this.fn.sym.name });
        scope.names.set(d.name, sym);
        let init = null;
        if (this.accept("=")) {
          init = this.lowerInitializer(sym, this.initializer());
        }
        if (sym.type.k === "array" && sym.type.len === null) {
          this.report(d.token, `array size missing in '${d.name}'`);
          sym.type = array(sym.type.of, 1);
        }
        if (isStatic) {
          sym.init = init;
          this.globals.push(sym);
        } else {
          this.fn.locals.push(sym);
          out.push({ s: "decl", sym, init, token: d.token });
        }
      }
      if (this.accept(",")) {
        continue;
      }
      this.expectDeclarationEnd(from, true);
      return out;
    }
  }

  statement() {
    const t = this.peek();
    if (!t) {
      this.fail(null, "expected statement at end of input");
    }
    if (t.kind === "ident") {
      switch (t.text) {
      case "if": {
        this.next();
        this.expect("(");
        const c = this.condition(this.expression());
        this.expect(")");
        const then = this.statement();
        const otherwise = this.accept("else") ? this.statement() : null;
        return { s: "if", c, then, otherwise, token: t };
      }
      case "while": {
        this.next();
        this.expect("(");
        const c = this.condition(this.expression());
        this.expect(")");
        this.loops++;
        const body = this.statement();
        this.loops--;
        return { s: "while", c, body, token: t };
      }
      case "do": {
        this.next();
        this.loops++;
        const body = this.statement();
        this.loops--;
        if (!this.accept("while")) {
          this.fail(this.peek(), `expected 'while' before '${this.peek()?.text}' token`);
        }
        this.expect("(");
        const c = this.condition(this.expression());
        this.expect(")");
        this.expect(";");
        return { s: "do", c, body, token: t };
      }
      case "for": {
        this.next();
        this.expect("(");
        this.scopes.push({ names: new Map(), tags: new Map() });
        try {
          let init = null;
          if (this.startsDeclaration()) {
            init = { s: "block", body: this.localDeclaration(), token: t, inline: true };
          } else if (!this.accept(";")) {
            init = { s: "expr", e: this.expression(), token: t };
            this.expect(";");
          }
          const c = this.is(";") ? null : this.condition(this.expression());
          this.expect(";");
          const step = this.is(")") ? null : this.expression();
          this.expect(")");
          this.loops++;
          const body = this.statement();
          this.loops--;
          return { s: "for", init, c, step, body, token: t };
        } finally {
          this.scopes.pop();
        }
      }
      case "switch": {
        this.next();
        this.expect("(");
        let e = rvalue(this.expression());
        if (!isInteger(e.type)) {
          this.report(t, "switch quantity not an integer");
          e = this.zero(T.int);
        }
        e = this.cast(e, promote(e.type));
        this.expect(")");
        const context = { type: e.type, cases: new Set(), hasDefault: false, depth: this.scopes.length };
        this.switches.push(context);
        const body = this.statement();
        this.switches.pop();
        return { s: "switch", e, body, token: t };
      }
      case "case": {
        this.next();
        const context = this.switches[this.switches.length - 1];
        if (!context) {
          this.report(t, "case label not within a switch statement");
        }
        const value = this.constantExpression();
        this.expect(":");
        const v = context ? normalize(value, context.type) : 0;
        if (context?.cases.has(v)) {
          this.report(t, "duplicate case value");
        }
        context?.cases.add(v);
        return { s: "case", value: v, token: t, context, stmt: this.labeledStatement() };
      }
      case "default":
        this.next();
        this.expect(":");
        if (!this.switches.length) {
          this.report(t, "'default' label not within a switch statement");
        }
        return { s: "default", token: t, context: this.switches[this.switches.length - 1], stmt: this.labeledStatement() };
      case "break":
        this.next();
        this.expect(";");
        if (!this.loops && !this.switches.length) {
          this.report(t, "break statement not within loop or switch");
        }
        return { s: "break", token: t };
      case "continue":
        this.next();
        this.expect(";");
        if (!this.loops) {
          this.report(t, "continue statement not within a loop");
        }
        return { s: "continue", token: t };
      case "return": {
        this.next();
        const ret = this.fn.returnType;
        if (this.accept(";")) {
          if (!isVoid(ret)) {
            this.report(t, "'return' with no value, in function returning non-void");
          }
          return { s: "return", e: null, token: t };
        }
        let e = this.expression();
        this.expect(";");
        if (isVoid(ret)) {
          if (!isVoid(e.type)) {
            this.report(t, "'return' with a value, in function returning void");
          }
          return { s: "return", e: isVoid(e.type) ? e : null, token: t, discard: isVoid(e.type) };
        }
        if (ret.k === "struct" || ret.k === "union") {
          this.fail(t, "returning a struct or union is not supported in the offline edition yet");
        }
        e = this.convert(e, unqualified(ret), "return", t);
        return { s: "return", e, token: t };
      }
      case "goto":
        this.fail(t, "goto is not supported in the offline edition yet");
        break;
      case "asm":
      case "__asm":
      case "__asm__":
        return this.asmStatement();
      default:
        if (this.is(":", 1) && !KEYWORDS.has(t.text)) {
          this.fail(t, "labels are not supported in the offline edition yet");
        }
      }
    }
    if (t.text === "{") {
      return this.compound();
    }
    if (this.accept(";")) {
      return { s: "empty", token: t };
    }
    const e = this.expression();
    this.expect(";");
    return { s: "expr", e, token: t };
  }

  /** The statement after a case or default label (none before a closing brace). */
  labeledStatement() {
    return this.is("}") ? { s: "empty", token: this.peek() } : this.statement();
  }

  asmStatement() {
    const t = this.next();
    while (["volatile", "__volatile__", "__volatile", "inline", "goto"].includes(this.peek()?.text)) {
      this.next();
    }
    this.expect("(");
    let template = "";
    while (this.peek()?.kind === "string") {
      template += String.fromCharCode(...decodeLiteral(this.next().text.slice(1, -1)));
    }
    const operands = [[], []];
    for (let section = 0; section < 3 && this.accept(":"); section++) {
      while (this.peek()?.kind === "string" || this.is("[")) {
        if (this.accept("[")) {
          this.next();
          this.expect("]");
        }
        const constraint = this.next().text.slice(1, -1);
        if (section < 2) {
          this.expect("(");
          const e = this.expression();
          this.expect(")");
          operands[section].push({ constraint, e: section === 0 ? e : rvalue(e) });
        }
        if (!this.accept(",")) {
          break;
        }
      }
    }
    this.expect(")");
    this.expect(";");
    return { s: "asm", template: template.trim().replace(/\s+/g, " ").toLowerCase(), outputs: operands[0], inputs: operands[1], token: t };
  }

  condition(e) {
    const r = rvalue(e);
    if (!isScalar(r.type)) {
      this.report(e.token, `used ${typeName(r.type)} type value where scalar is required`);
      return this.zero(T.int);
    }
    return r;
  }

  // --- Expressions ------------------------------------------------------------

  constantExpression(vlaMessage) {
    const t = this.peek();
    const e = rvalue(this.conditional());
    if (e.op !== "num") {
      this.fail(t, vlaMessage ?? "expression must be an integer constant");
    }
    return e.value;
  }

  expression() {
    let e = this.assignment();
    while (this.is(",")) {
      const t = this.next();
      const r = this.assignment();
      e = { op: "comma", l: e, r: rvalue(r), type: rvalue(r).type, token: t };
    }
    return e;
  }

  assignment() {
    const left = this.conditional();
    const t = this.peek();
    if (t && t.kind === "punct" && ASSIGN_OPS.has(t.text)) {
      this.next();
      const right = this.assignment();
      return this.makeAssign(t, left, right);
    }
    return left;
  }

  conditional() {
    const c = this.binary(1);
    if (this.is("?")) {
      const t = this.next();
      const a = this.expression();
      this.expect(":");
      const b = this.conditional();
      return this.makeConditional(t, c, a, b);
    }
    return c;
  }

  binary(minLevel) {
    let left = this.castExpression();
    for (;;) {
      const t = this.peek();
      const level = t?.kind === "punct" ? BINARY_LEVELS[t.text] : undefined;
      if (level === undefined || level < minLevel) {
        return left;
      }
      this.next();
      const right = this.binary(level + 1);
      left = this.makeBinary(t, t.text, left, right);
    }
  }

  castExpression() {
    if (this.is("(") && this.startsDeclaration(this.peek(1))) {
      const t = this.next();
      const type = this.typeName();
      this.expect(")");
      if (this.is("{")) {
        this.fail(t, "compound literals are not supported in the offline edition yet");
      }
      const arg = this.castExpression();
      return this.explicitCast(t, arg, type);
    }
    return this.unary();
  }

  unary() {
    const t = this.peek();
    if (t?.kind === "punct") {
      switch (t.text) {
      case "++":
      case "--": {
        this.next();
        const lv = this.unary();
        return this.makeIncDec(t, lv, t.text === "++" ? 1 : -1, false);
      }
      case "&": {
        this.next();
        const lv = this.castExpression();
        return this.addressOf(t, lv);
      }
      case "*": {
        this.next();
        const p = rvalue(this.castExpression());
        return this.dereference(t, p);
      }
      case "+":
      case "-":
      case "~":
      case "!": {
        this.next();
        const arg = rvalue(this.castExpression());
        return this.makeUnary(t, t.text, arg);
      }
      default:
        break;
      }
    }
    if (t?.kind === "ident" && (t.text === "sizeof" || t.text === "_Alignof")) {
      this.next();
      let type;
      if (this.is("(") && this.startsDeclaration(this.peek(1))) {
        this.next();
        type = this.typeName();
        this.expect(")");
      } else {
        type = this.unary().type;
      }
      if (isFunction(type) || (type.k === "array" && type.len === null) || ((type.k === "struct" || type.k === "union") && !type.complete)) {
        this.report(t, `invalid application of '${t.text}' to ${isFunction(type) ? "a function type" : "incomplete type"}`);
      }
      return { op: "num", value: t.text === "sizeof" ? (isVoid(type) ? 1 : type.size) : type.align, type: T.uint, token: t };
    }
    return this.postfix();
  }

  postfix() {
    let e = this.primary();
    for (;;) {
      const t = this.peek();
      if (!t || t.kind !== "punct") {
        return e;
      }
      if (t.text === "[") {
        this.next();
        const index = this.expression();
        this.expect("]");
        e = this.dereference(t, this.makeBinary(t, "+", e, index));
      } else if (t.text === "(") {
        this.next();
        const args = [];
        if (!this.accept(")")) {
          for (;;) {
            args.push(this.assignment());
            if (this.accept(",")) {
              continue;
            }
            this.expect(")");
            break;
          }
        }
        e = this.makeCall(t, e, args);
      } else if (t.text === "." || t.text === "->") {
        this.next();
        const nameToken = this.next();
        if (nameToken?.kind !== "ident") {
          this.fail(nameToken ?? t, `expected identifier before '${nameToken?.text}' token`);
        }
        e = this.member(t, e, nameToken, t.text === "->");
      } else if (t.text === "++" || t.text === "--") {
        this.next();
        e = this.makeIncDec(t, e, t.text === "++" ? 1 : -1, true);
      } else {
        return e;
      }
    }
  }

  primary() {
    const t = this.next();
    if (!t) {
      this.fail(null, "expected expression at end of input");
    }
    switch (t.kind) {
    case "number":
      return this.numberLiteral(t);
    case "char": {
      const prefixed = t.text[0] !== "'";
      const bytes = decodeLiteral(t.text.slice(t.text.indexOf("'") + 1, -1));
      if (bytes.length === 0) {
        this.report(t, "empty character constant");
      }
      // An int whose value is the char converted as (char), which is unsigned on ARM.
      return { op: "num", value: prefixed ? bytes.reduce((a, b) => a * 256 + b, 0) | 0 : (bytes[bytes.length - 1] ?? 0), type: T.int, token: t };
    }
    case "string": {
      const bytes = [];
      let last = t;
      for (let s = t; ; s = this.next()) {
        last = s;
        bytes.push(...decodeLiteral(s.text.slice(s.text.indexOf("\"") + 1, -1)));
        if (this.peek()?.kind !== "string") {
          break;
        }
      }
      bytes.push(0);
      const node = { op: "str", bytes, type: array(T.char, bytes.length), token: t, end: last };
      this.strings.push(node);
      return node;
    }
    case "ident": {
      if (t.text === "__func__" || t.text === "__FUNCTION__") {
        const bytes = [...new TextEncoder().encode(this.fn?.sym.name ?? ""), 0];
        const node = { op: "str", bytes, type: array(T.char, bytes.length), token: t };
        this.strings.push(node);
        return node;
      }
      if (t.text === "__builtin_expect") {
        this.expect("(");
        const e = this.assignment();
        this.expect(",");
        this.assignment();
        this.expect(")");
        return e;
      }
      if (KEYWORDS.has(t.text)) {
        this.fail(t, `expected expression before '${t.text}'`);
      }
      const sym = this.lookup(t.text);
      if (!sym) {
        if (this.is("(")) {
          this.report(t, `implicit declaration of function '${t.text}' [-Wimplicit-function-declaration]`);
          const implicit = this.declareFunction({ name: t.text, token: t }, func(T.int, [], false, true), false, false);
          return { op: "fnref", sym: implicit, type: implicit.type, token: t };
        }
        this.report(t, `'${t.text}' undeclared${this.fn ? " (first use in this function)" : " here (not in a function)"}`);
        return { op: "num", value: 0, type: T.int, token: t };
      }
      switch (sym.kind) {
      case "enum": return { op: "num", value: sym.value, type: T.int, token: t };
      case "typedef": this.fail(t, `expected expression before '${t.text}'`); break;
      case "func":
        sym.used = true;
        if (this.fn) {
          this.fn.sym.refs.add(sym);
        } else {
          sym.namedAtFileScope = true;
        }
        return { op: "fnref", sym, type: sym.type, token: t };
      default: sym.used = true; return { op: "var", sym, type: sym.type, token: t, lvalue: true };
      }
      break;
    }
    case "punct":
      if (t.text === "(") {
        if (this.is("{")) {
          this.fail(t, "statement expressions are not supported in the offline edition");
        }
        const e = this.expression();
        this.expect(")");
        return e;
      }
      break;
    default:
      break;
    }
    this.fail(t, `expected expression before '${t.text}' token`);
    return null;
  }

  numberLiteral(t) {
    const text = t.text;
    const hex = /^0[xX]/.test(text);
    if (hex ? /[.pP]/.test(text) : /[.eE]/.test(text)) {
      if (!/^(0[xX][0-9A-Fa-f]*\.?[0-9A-Fa-f]*[pP][+-]?\d+|(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?)[fFlL]?$/.test(text)) {
        this.report(t, `invalid suffix on floating constant "${text}"`);
        return { op: "fnum", value: 0, type: T.double, token: t };
      }
      const isFloatSuffix = /[fF]$/.test(text);
      const body = text.replace(/[fFlL]$/, "");
      const value = /^0[xX]/.test(body) ? hexFloat(body) : Number(body);
      return isFloatSuffix ? { op: "fnum", value: Math.fround(value), type: T.float, token: t } : { op: "fnum", value, type: T.double, token: t };
    }
    let parsed;
    try {
      parsed = parseIntegerLiteral(text);
    } catch {
      this.report(t, `invalid suffix on integer constant "${text}"`);
      return { op: "num", value: 0, type: T.int, token: t };
    }
    // C11 6.4.4.1: the first type of the list that can represent the value.
    const { v, u, longs, decimal } = parsed;
    const candidates = [];
    if (longs < 2) {
      if (!u) {
        candidates.push(longs ? T.long : T.int);
      }
      if (u || !decimal) {
        candidates.push(longs ? T.ulong : T.uint);
      }
      if (!u && decimal && longs === 0) {
        candidates.push(T.long);
      }
    }
    if (!u) {
      candidates.push(T.llong);
    }
    if (u || !decimal) {
      candidates.push(T.ullong);
    }
    const type = candidates.find((c) => v <= (c.size === 8 ? (c.signed ? 0x7FFFFFFFFFFFFFFFn : 0xFFFFFFFFFFFFFFFFn) : (c.signed ? 0x7FFFFFFFn : 0xFFFFFFFFn))) ?? T.ullong;
    if (type.size === 8) {
      return { op: "num", value: normalize(v, type), type, token: t };
    }
    return { op: "num", value: Number(v), type, token: t };
  }

  // --- Semantic constructors --------------------------------------------------

  /** Implicit conversion as by assignment (C11 6.5.16.1). */
  convert(e, to, context, token) {
    const value = rvalue(e);
    const from = value.type;
    token ??= e.token;
    const where = context === "argument" ? "passing argument" : context === "return" ? "returning" : context === "initialization" ? "initialization of" : "assignment to";
    if (isVoid(from) && !isVoid(to)) {
      this.report(token, "void value not ignored as it ought to be");
      return this.zero(to.k === "ptr" ? T.uint : to);
    }
    if (isArithmetic(to) && isArithmetic(from)) {
      return this.cast(value, to);
    }
    if (isPointer(to) && isPointer(from)) {
      const a = unqualified(to.to);
      const b = unqualified(from.to);
      if (!isVoid(a) && !isVoid(b) && !sameType(a, b) && !(a.k === "int" && b.k === "int" && a.size === b.size && !a.bool && !b.bool)) {
        this.report(token, `${context === "argument" ? "passing argument of incompatible pointer type" : `${where} '${typeName(to)}' from incompatible pointer type '${typeName(from)}'`} [-Wincompatible-pointer-types]`);
      } else if (a.k === "int" && b.k === "int" && a.signed !== b.signed && !isVoid(a)) {
        this.report(token, `pointer targets in ${context === "argument" ? "passing argument" : where.replace(" of", "")} differ in signedness [-Wpointer-sign]`, "warning");
      }
      if (from.to.const && !to.to.const) {
        this.report(token, `${where} discards 'const' qualifier from pointer target type [-Wdiscarded-qualifiers]`, "warning");
      }
      return this.cast(value, to);
    }
    if (isPointer(to) && isInteger(from)) {
      if (value.op === "num" && Number(value.value) === 0) {
        return { op: "num", value: 0, type: to, token: value.token };
      }
      this.report(token, `${context === "argument" ? "passing argument makes pointer from integer without a cast" : `${where} '${typeName(to)}' from '${typeName(from)}' makes pointer from integer without a cast`} [-Wint-conversion]`);
      return this.cast(value, to);
    }
    if (isInteger(to) && isPointer(from)) {
      if (!to.bool) {
        this.report(token, `${context === "argument" ? "passing argument makes integer from pointer without a cast" : `${where} '${typeName(to)}' from '${typeName(from)}' makes integer from pointer without a cast`} [-Wint-conversion]`);
      }
      return this.cast(value, to);
    }
    if ((to.k === "struct" || to.k === "union") && sameType(from, to)) {
      return value;
    }
    this.report(token, `incompatible types when ${context === "return" ? "returning" : context === "argument" ? "passing" : "assigning to"} type '${typeName(to)}' from type '${typeName(from)}'`);
    return isScalar(to) ? this.zero(to.k === "ptr" ? T.uint : to) : value;
  }

  /** Conversion of an rvalue to a scalar type, folding constants. */
  cast(e, to) {
    to = unqualified(to);
    const from = e.type;
    if (sameType(from, to) && !(to.bool && !from.bool)) {
      return e.type === to ? e : { ...e, type: to };
    }
    if (isVoid(to)) {
      return { op: "cast", arg: e, type: to, token: e.token };
    }
    if (e.op === "num" && (to.k === "int" || to.k === "ptr")) {
      const target = to.k === "ptr" ? T.uint : to;
      return { op: "num", value: normalize(e.value, target), type: to, token: e.token };
    }
    if (e.op === "num" && to.k === "float") {
      const value = Number(e.value);
      return { op: "fnum", value: to.size === 4 ? Math.fround(value) : value, type: to, token: e.token };
    }
    if (e.op === "fnum" && to.k === "float") {
      return { op: "fnum", value: to.size === 4 ? Math.fround(e.value) : e.value, type: to, token: e.token };
    }
    if (e.op === "fnum" && to.k === "int") {
      return { op: "num", value: floatToInt(e.value, to), type: to, token: e.token };
    }
    return { op: "cast", arg: e, type: to, token: e.token };
  }

  explicitCast(t, arg, type) {
    const value = rvalue(arg);
    if (isVoid(type)) {
      return { op: "cast", arg: value, type: T.void, token: t };
    }
    if (!isScalar(unqualified(type))) {
      if ((type.k === "struct" || type.k === "union") && sameType(value.type, type)) {
        return value;
      }
      this.report(t, "conversion to non-scalar type requested");
      return value;
    }
    if (!isScalar(value.type)) {
      this.report(t, `aggregate value used where ${isPointer(type) ? "a pointer" : "an integer"} was expected`);
      return this.zero(isPointer(type) ? T.uint : type);
    }
    if (isFloat(type) && isPointer(value.type) || isPointer(type) && isFloat(value.type)) {
      this.report(t, `cannot convert ${isPointer(type) ? "to a pointer type" : "a pointer to a floating type"}`);
    }
    const result = this.cast(value, type);
    return { ...result, token: t, lvalue: false };
  }

  addressOf(t, lv) {
    if (lv.op === "fnref") {
      return { op: "fnaddr", sym: lv.sym, type: ptr(lv.type), token: t };
    }
    if (lv.op === "str") {
      return { op: "addr", lv, type: ptr(lv.type), token: t };
    }
    if (!lv.lvalue) {
      this.report(t, "lvalue required as unary '&' operand");
      return { op: "num", value: 0, type: ptr(lv.type), token: t };
    }
    if (lv.op === "var") {
      if (lv.sym.storage === "register") {
        this.report(t, `address of register variable '${lv.sym.name}' requested`);
      }
      lv.sym.addrTaken = true;
    }
    if (lv.op === "deref") {
      return { ...lv.ptr, type: ptr(lv.type), token: t };
    }
    return { op: "addr", lv, type: ptr(lv.type), token: t };
  }

  dereference(t, p) {
    if (!isPointer(p.type)) {
      this.report(t, `invalid type argument of ${t.text === "[" ? "array subscript" : "unary '*'"} (have '${typeName(p.type)}')`);
      return { op: "num", value: 0, type: T.int, token: t };
    }
    const type = p.type.to;
    if (isFunction(type)) {
      return { op: "fnptr", ptr: p, type, token: t };
    }
    if (isVoid(type)) {
      this.report(t, "dereferencing 'void *' pointer", "warning");
    }
    return { op: "deref", ptr: p, type, token: t, lvalue: true };
  }

  member(t, e, nameToken, arrow) {
    let base;
    if (arrow) {
      const p = rvalue(e);
      if (!isPointer(p.type) || (p.type.to.k !== "struct" && p.type.to.k !== "union")) {
        this.fail(t, `invalid type argument of '->' (have '${typeName(p.type)}')`);
      }
      base = p;
    } else {
      if (e.type.k !== "struct" && e.type.k !== "union") {
        this.fail(nameToken, `request for member '${nameToken.text}' in something not a structure or union`);
      }
      if (!e.lvalue) {
        this.fail(t, "member access on a struct value that is not stored is not supported in the offline edition");
      }
      base = this.addressOf(t, e);
    }
    const st = base.type.to;
    if (!st.complete) {
      this.fail(nameToken, `invalid use of incomplete typedef '${typeName(st)}'`);
    }
    const field = flattenMembers(st).find((m) => m.name === nameToken.text);
    if (!field) {
      this.fail(nameToken, `'${typeName(st)}' has no member named '${nameToken.text}'`);
    }
    const quals = { const: !!st.const, volatile: !!st.volatile };
    const type = qualified(field.type, quals);
    const address = foldOffset(base, field.offset, ptr(type), t);
    return { op: "deref", ptr: address, type, token: nameToken, lvalue: true };
  }

  makeUnary(t, op, arg) {
    if (op === "!") {
      if (!isScalar(arg.type)) {
        this.report(t, "wrong type argument to unary exclamation mark");
        return this.zero(T.int);
      }
      if (arg.op === "num" || arg.op === "fnum") {
        return { op: "num", value: truthy(arg.value) ? 0 : 1, type: T.int, token: t };
      }
      return { op: "unary", o: "!", arg, type: T.int, token: t };
    }
    if (!isArithmetic(arg.type) || (op === "~" && !isInteger(arg.type))) {
      this.report(t, `wrong type argument to ${op === "~" ? "bit-complement" : op === "-" ? "unary minus" : "unary plus"}`);
      return this.zero(T.int);
    }
    const type = promote(arg.type);
    const value = this.cast(arg, type);
    if (op === "+") {
      return value;
    }
    if (value.op === "num") {
      return { op: "num", value: normalize(op === "-" ? (typeof value.value === "bigint" ? -value.value : -value.value) : (typeof value.value === "bigint" ? ~value.value : ~value.value), type), type, token: t };
    }
    if (value.op === "fnum") {
      return { op: "fnum", value: type.size === 4 ? Math.fround(-value.value) : -value.value, type, token: t };
    }
    return { op: "unary", o: op, arg: value, type, token: t };
  }

  makeBinary(t, op, left, right) {
    const l = rvalue(left);
    const r = rvalue(right);
    if (op === "&&" || op === "||") {
      if (!isScalar(l.type) || !isScalar(r.type)) {
        this.report(t, `invalid operands to binary ${op}`);
        return this.zero(T.int);
      }
      if ((l.op === "num" || l.op === "fnum") && (r.op === "num" || r.op === "fnum")) {
        const a = truthy(l.value);
        const b = truthy(r.value);
        return { op: "num", value: (op === "&&" ? a && b : a || b) ? 1 : 0, type: T.int, token: t };
      }
      return { op: op === "&&" ? "and" : "or", l, r, type: T.int, token: t };
    }
    if ((op === "+" || op === "-") && (isPointer(l.type) || isPointer(r.type))) {
      return this.pointerArithmetic(t, op, l, r);
    }
    const comparison = ["==", "!=", "<", ">", "<=", ">="].includes(op);
    if (comparison && (isPointer(l.type) || isPointer(r.type))) {
      const isNull = (e) => e.op === "num" && Number(e.value) === 0 && isInteger(e.type);
      if (isPointer(l.type) && isPointer(r.type)) {
        if (!isVoid(unqualified(l.type.to)) && !isVoid(unqualified(r.type.to)) && !sameType(unqualified(l.type.to), unqualified(r.type.to))) {
          this.report(t, "comparison of distinct pointer types lacks a cast", "warning");
        }
      } else if (!(isNull(l) || isNull(r))) {
        this.report(t, "comparison between pointer and integer", "warning");
      }
      return { op: "binary", o: op, l: this.cast(l, T.uint), r: this.cast(r, T.uint), type: T.int, token: t };
    }
    const integerOnly = ["%", "<<", ">>", "&", "|", "^"].includes(op);
    if (!isArithmetic(l.type) || !isArithmetic(r.type) || (integerOnly && (!isInteger(l.type) || !isInteger(r.type)))) {
      this.report(t, `invalid operands to binary ${op} (have '${typeName(l.type)}' and '${typeName(r.type)}')`);
      return this.zero(T.int);
    }
    if (op === "<<" || op === ">>") {
      const type = promote(l.type);
      const a = this.cast(l, type);
      const b = this.cast(r, promote(r.type));
      if (b.op === "num" && (Number(b.value) < 0 || Number(b.value) >= type.size * 8)) {
        this.report(t, `${op === "<<" ? "left" : "right"} shift count ${Number(b.value) < 0 ? "is negative" : ">= width of type"} [-Wshift-count-${Number(b.value) < 0 ? "negative" : "overflow"}]`, "warning");
      }
      return fold({ op: "binary", o: op, l: a, r: b, type, token: t });
    }
    const ct = common(l.type, r.type);
    const node = { op: "binary", o: op, l: this.cast(l, ct), r: this.cast(r, ct), type: comparison ? T.int : ct, token: t };
    if ((op === "/" || op === "%") && node.r.op === "num" && Number(node.r.value) === 0 && isInteger(ct)) {
      this.report(t, "division by zero [-Wdiv-by-zero]", "warning");
      return node;
    }
    return fold(node);
  }

  pointerArithmetic(t, op, l, r) {
    if (op === "-" && isPointer(l.type) && isPointer(r.type)) {
      if (!sameType(unqualified(l.type.to), unqualified(r.type.to))) {
        this.report(t, `invalid operands to binary - (have '${typeName(l.type)}' and '${typeName(r.type)}')`);
      }
      return { op: "ptrdiff", l, r, size: Math.max(1, elementSize(l.type)), type: T.int, token: t };
    }
    const p = isPointer(l.type) ? l : r;
    const i = isPointer(l.type) ? r : l;
    if (!isInteger(i.type) || (op === "-" && p === r)) {
      this.report(t, `invalid operands to binary ${op} (have '${typeName(l.type)}' and '${typeName(r.type)}')`);
      return p;
    }
    if (isFunction(p.type.to) || (p.type.to.k === "struct" || p.type.to.k === "union") && !p.type.to.complete) {
      this.report(t, "arithmetic on pointer to an incomplete type");
    }
    const size = elementSize(p.type);
    let index = this.cast(i, i.type.size === 8 ? T.llong : T.int);
    if (index.type.size === 8) {
      index = this.cast(index, T.int);
    }
    if (op === "-") {
      index = this.makeUnary(t, "-", index);
    }
    if (index.op === "num" && p.op === "num") {
      return { op: "num", value: (p.value + index.value * size) >>> 0, type: p.type, token: t };
    }
    if (index.op === "num") {
      return foldOffset(p, index.value * size, p.type, t);
    }
    return { op: "ptradd", p, i: index, size, type: p.type, token: t };
  }

  makeConditional(t, c, a, b) {
    const cond = this.condition(c);
    let x = rvalue(a);
    let y = rvalue(b);
    let type;
    if (isArithmetic(x.type) && isArithmetic(y.type)) {
      type = common(x.type, y.type);
    } else if (isVoid(x.type) && isVoid(y.type)) {
      type = T.void;
    } else if (isPointer(x.type) && isPointer(y.type)) {
      type = isVoid(unqualified(x.type.to)) ? y.type : x.type;
    } else if (isPointer(x.type) && isInteger(y.type) && y.op === "num" && Number(y.value) === 0) {
      type = x.type;
    } else if (isPointer(y.type) && isInteger(x.type) && x.op === "num" && Number(x.value) === 0) {
      type = y.type;
    } else if ((x.type.k === "struct" || x.type.k === "union") && sameType(x.type, y.type)) {
      this.fail(t, "conditional expressions of struct type are not supported in the offline edition");
    } else {
      this.report(t, "type mismatch in conditional expression");
      type = x.type;
    }
    if (!isVoid(type)) {
      x = this.cast(x, type);
      y = this.cast(y, type);
    }
    if (cond.op === "num" || cond.op === "fnum") {
      return truthy(cond.value) ? x : y;
    }
    return { op: "cond", c: cond, a: x, b: y, type, token: t };
  }

  checkModifiable(t, lv, what) {
    if (!lv.lvalue) {
      this.report(t, `lvalue required as ${what}`);
      return false;
    }
    if (lv.type.k === "array") {
      this.report(t, `assignment to expression with array type`);
      return false;
    }
    if (lv.type.const) {
      this.report(t, lv.op === "var" ? `${what.includes("assignment") ? "assignment of" : what.includes("increment") ? "increment of" : "decrement of"} read-only variable '${lv.sym.name}'` : `${what.includes("assignment") ? "assignment of" : "modification of"} read-only location`);
    }
    if ((lv.type.k === "struct" || lv.type.k === "union") && !lv.type.complete) {
      this.report(t, "invalid use of incomplete type");
      return false;
    }
    return true;
  }

  makeAssign(t, lv, right) {
    if (!this.checkModifiable(t, lv, "left operand of assignment")) {
      return rvalue(right);
    }
    const target = unqualified(lv.type);
    if (t.text === "=") {
      if (target.k === "struct" || target.k === "union") {
        const value = rvalue(right);
        if (!sameType(value.type, target)) {
          this.report(t, `incompatible types when assigning to type '${typeName(target)}' from type '${typeName(value.type)}'`);
        }
        if (!value.lvalue) {
          this.fail(t, "assigning a struct value that is not stored is not supported in the offline edition");
        }
        return { op: "copy", lv, src: value, type: target, token: t };
      }
      return { op: "assign", lv, value: this.convert(right, target, "assignment", t), type: target, token: t };
    }
    const op = t.text.slice(0, -1);
    const r = rvalue(right);
    if (isPointer(target)) {
      if ((op !== "+" && op !== "-") || !isInteger(r.type)) {
        this.report(t, `invalid operands to binary ${op}`);
        return r;
      }
      let index = this.cast(r, T.int);
      if (op === "-") {
        index = this.makeUnary(t, "-", index);
      }
      return { op: "opassign", o: "ptr+", lv, value: index, ctype: target, size: elementSize(target), type: target, token: t };
    }
    const integerOnly = ["%", "<<", ">>", "&", "|", "^"].includes(op);
    if (!isArithmetic(target) || !isArithmetic(r.type) || (integerOnly && (!isInteger(target) || !isInteger(r.type)))) {
      this.report(t, `invalid operands to binary ${op} (have '${typeName(target)}' and '${typeName(r.type)}')`);
      return r;
    }
    if (op === "<<" || op === ">>") {
      return { op: "opassign", o: op, lv, value: this.cast(r, promote(r.type)), ctype: promote(target), type: target, token: t };
    }
    const ctype = common(target, r.type);
    return { op: "opassign", o: op, lv, value: this.cast(r, ctype), ctype, type: target, token: t };
  }

  makeIncDec(t, lv, delta, post) {
    const what = delta > 0 ? (post ? "increment operand" : "increment operand") : "decrement operand";
    if (!this.checkModifiable(t, lv, what)) {
      return rvalue(lv);
    }
    const type = unqualified(lv.type);
    if (!isScalar(type)) {
      this.report(t, `wrong type argument to ${delta > 0 ? "increment" : "decrement"}`);
      return rvalue(lv);
    }
    return { op: "incdec", lv, delta, post, size: isPointer(type) ? elementSize(type) : 1, type, token: t };
  }

  makeCall(t, callee, args) {
    let fnType;
    let target;
    if (callee.op === "fnref") {
      fnType = callee.sym.type;
      target = { direct: callee.sym };
    } else {
      const p = callee.op === "fnptr" ? callee.ptr : rvalue(callee);
      if (!isPointer(p.type) || !isFunction(p.type.to)) {
        this.report(t, "called object is not a function or function pointer");
        return this.zero(T.int);
      }
      fnType = p.type.to;
      target = { pointer: p };
    }
    const name = callee.op === "fnref" ? callee.sym.name : null;
    const converted = [];
    if (!fnType.unspecified) {
      if (args.length < fnType.params.length || (args.length > fnType.params.length && !fnType.variadic)) {
        this.report(t, `too ${args.length < fnType.params.length ? "few" : "many"} arguments to function${name ? ` '${name}'` : ""}; expected ${fnType.params.length}, have ${args.length}`);
      }
    }
    args.forEach((arg, n) => {
      const paramType = fnType.unspecified ? null : fnType.params[n];
      let value;
      if (paramType) {
        value = this.convert(arg, unqualified(paramType), "argument", arg.token ?? t);
      } else {
        value = rvalue(arg);
        if (value.type.k === "float" && value.type.size === 4) {
          value = this.cast(value, T.double);
        } else if (isInteger(value.type) && value.type.size < 4) {
          value = this.cast(value, T.int);
        }
      }
      if (value.type.k === "struct" || value.type.k === "union") {
        this.fail(arg.token ?? t, "passing a struct or union by value is not supported in the offline edition yet");
      }
      converted.push(value);
    });
    if (fnType.ret.k === "struct" || fnType.ret.k === "union") {
      this.fail(t, "calling a function that returns a struct or union is not supported in the offline edition yet");
    }
    // -Wformat (GCC -Wall), for the formatting functions that <stdio.h> declares
    if (name && Object.hasOwn(FORMAT_ARGUMENT, name) && callee.sym.token?.file === "stdio.h") {
      checkFormat(name, args, converted, t, (token, message) => this.report(token, message, "warning"));
    }
    return { op: "call", ...target, args: converted, type: unqualified(fnType.ret), fnType, token: callee.token ?? t };
  }
}

// --- Helpers --------------------------------------------------------------------

/** Lvalue-to-rvalue and decay of arrays and functions to pointers. */
export function rvalue(e) {
  if (!e) {
    return e;
  }
  if (e.type.k === "array") {
    if (e.op === "deref") {
      return { ...e.ptr, type: ptr(e.type.of), lvalue: false };
    }
    return { op: "addr", lv: e, type: ptr(e.type.of), token: e.token };
  }
  if (e.type.k === "func") {
    if (e.op === "fnref") {
      return { op: "fnaddr", sym: e.sym, type: ptr(e.type), token: e.token };
    }
    if (e.op === "fnptr") {
      return e.ptr;
    }
  }
  return e;
}

function elementSize(pointerType) {
  const to = pointerType.to;
  return isVoid(to) || isFunction(to) ? 1 : to.size;
}

/** Address + constant byte offset, folding constant addresses (register blocks such as GPIOF->DATA). */
function foldOffset(base, offset, type, token) {
  if (base.op === "num") {
    return { op: "num", value: (base.value + offset) >>> 0, type, token };
  }
  if (base.op === "offset") {
    return { op: "offset", base: base.base, offset: base.offset + offset, type, token };
  }
  return offset === 0 ? { ...base, type, token } : { op: "offset", base, offset, type, token };
}

function truthy(v) {
  return typeof v === "bigint" ? v !== 0n : v !== 0;
}

function floatToInt(value, t) {
  if (Number.isNaN(value)) {
    return t.size === 8 ? 0n : 0;
  }
  const v = Math.trunc(value);
  if (t.size === 8) {
    const min = t.signed ? -(2n ** 63n) : 0n;
    const max = t.signed ? 2n ** 63n - 1n : 2n ** 64n - 1n;
    const big = BigInt(Math.max(-1e30, Math.min(1e30, v)));
    return big < min ? min : big > max ? max : big;
  }
  // VCVT saturates.
  const min = t.signed ? -(2 ** (t.size * 8 - 1)) : 0;
  const max = t.signed ? 2 ** (t.size * 8 - 1) - 1 : 2 ** (t.size * 8) - 1;
  return normalize(Math.min(max, Math.max(min, v)), t);
}

export { floatToInt };

function hexFloat(text) {
  const match = /^0[xX]([0-9A-Fa-f]*)\.?([0-9A-Fa-f]*)[pP]([+-]?\d+)$/.exec(text);
  if (!match) {
    return Number.NaN;
  }
  const mantissa = Number.parseInt(`${match[1]}${match[2]}` || "0", 16) / 16 ** match[2].length;
  return mantissa * 2 ** Number(match[3]);
}

/** Folds a binary node whose operands are constants. */
function fold(node) {
  const { l, r, o, type } = node;
  if (l.op === "fnum" && r.op === "fnum") {
    const a = l.value;
    const b = r.value;
    const result = { "+": a + b, "-": a - b, "*": a * b, "/": a / b, "<": a < b, ">": a > b, "<=": a <= b, ">=": a >= b, "==": a === b, "!=": a !== b }[o];
    if (result === undefined) {
      return node;
    }
    if (typeof result === "boolean") {
      return { op: "num", value: result ? 1 : 0, type: T.int, token: node.token };
    }
    return { op: "fnum", value: type.size === 4 ? Math.fround(result) : result, type, token: node.token };
  }
  if (l.op !== "num" || r.op !== "num" || type.k !== "int") {
    return node;
  }
  const operandType = l.type;
  const value = evaluateBinary(o, l.value, r.value, operandType);
  if (value === null) {
    return node;
  }
  return { op: "num", value: ["<", ">", "<=", ">=", "==", "!="].includes(o) ? value : normalize(value, type), type, token: node.token };
}

/** Integer binary operation with C semantics on normalized operands of `t` (Number or BigInt). */
export function evaluateBinary(o, a, b, t) {
  if (t.size === 8) {
    const x = BigInt(a);
    const y = BigInt(b);
    switch (o) {
    case "+": return x + y;
    case "-": return x - y;
    case "*": return x * y;
    case "/": return y === 0n ? 0n : x / y;
    case "%": return y === 0n ? x : x % y;
    case "<<": return x << (y & 63n);
    case ">>": return x >> (y & 63n);
    case "&": return x & y;
    case "|": return x | y;
    case "^": return x ^ y;
    case "<": return x < y ? 1 : 0;
    case ">": return x > y ? 1 : 0;
    case "<=": return x <= y ? 1 : 0;
    case ">=": return x >= y ? 1 : 0;
    case "==": return x === y ? 1 : 0;
    case "!=": return x !== y ? 1 : 0;
    default: return null;
    }
  }
  const x = Number(a);
  const y = Number(b);
  switch (o) {
  case "+": return x + y;
  case "-": return x - y;
  case "*": return t.signed ? Math.imul(x, y) : Math.imul(x, y) >>> 0;
  case "/": return y === 0 ? 0 : Math.trunc(x / y);
  case "%": return y === 0 ? x : x % y;
  case "<<": return y >= 32 || y < 0 ? 0 : x << y;
  case ">>": return y >= 32 || y < 0 ? (t.signed && x < 0 ? -1 : 0) : t.signed ? x >> y : x >>> y;
  case "&": return x & y;
  case "|": return x | y;
  case "^": return x ^ y;
  case "<": return x < y ? 1 : 0;
  case ">": return x > y ? 1 : 0;
  case "<=": return x <= y ? 1 : 0;
  case ">=": return x >= y ? 1 : 0;
  case "==": return x === y ? 1 : 0;
  case "!=": return x !== y ? 1 : 0;
  default: return null;
  }
}

/** Members of a struct or union, with anonymous struct/union members flattened. */
export function flattenMembers(type) {
  const out = [];
  for (const m of type.members) {
    if (m.anonymous) {
      for (const inner of flattenMembers(m.anonymous)) {
        out.push({ ...inner, offset: inner.offset + m.offset });
      }
    } else {
      out.push(m);
    }
  }
  return out;
}

function layout(type, members, report) {
  let offset = 0;
  let align = 1;
  let size = 0;
  members.forEach((m, n) => {
    const t = m.type;
    if ((t.k === "struct" || t.k === "union") && !t.complete) {
      report(m.token, `field '${m.name}' has incomplete type`);
    }
    if (t.k === "array" && t.len === null && (n !== members.length - 1 || type.k === "union")) {
      report(m.token, "flexible array member not at end of struct");
    }
    align = Math.max(align, t.align);
    if (type.k === "union") {
      m.offset = 0;
      size = Math.max(size, t.size);
    } else {
      offset = Math.ceil(offset / t.align) * t.align;
      m.offset = offset;
      offset += t.size;
      size = offset;
    }
  });
  type.members = members;
  type.align = align;
  type.size = Math.ceil(size / align) * align;
  type.complete = true;
}
