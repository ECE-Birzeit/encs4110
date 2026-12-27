/*
 * TM4C123 Simulator — offline edition: the names that can be written at a place in the code,
 * for the editor's list (code completion, decision D-065).
 *
 * Original project code. The compiler itself answers. It reads the file up to the word that
 * is being written, with a marker in place of the word. Where the parser meets the marker it
 * knows what C takes there, which names are visible, and what type stands before a "->". So
 * the list follows the student's code and the headers of the simulator, and a name that does
 * not compile at that place is not in it.
 *
 * Unlike a compile, this reading goes on at the next line after an error, because the code is
 * being written, and it passes over the functions above the one with the marker.
 */
import { NO_CONSOLE } from "../libc.js";
import { vectorTable } from "./index.js";
import { flattenMembers, Parser, rvalue } from "./parser.js";
import { Preprocessor } from "./preprocessor.js";
import { isFunction, isVoid, sameType, T, typeName } from "./types.js";

/** Stands in the code in place of the word that is being written. */
const MARKER = "__word_being_written__";
const isMarker = (token) => token?.text === MARKER;

/** The words of C that the list offers, the usual ones first. Not here: goto, which the simulator does not compile. */
const STATEMENT_WORDS = ["if", "else", "for", "while", "do", "switch", "case", "default", "break", "continue", "return"];
const TYPE_WORDS = ["int", "void", "unsigned", "char", "short", "long", "float", "double", "signed", "const", "volatile", "struct", "enum", "union"];
const STORAGE_WORDS = ["static", "typedef", "extern", "inline", "register"];
/** Words after which a type is still to come, and the types that can go on with another word. */
const BEFORE_TYPE = new Set([...STORAGE_WORDS, "auto", "const", "volatile"]);
const LONGER_TYPE = { unsigned: ["int", "char", "short", "long"], signed: ["int", "char", "short", "long"], short: ["int"], long: ["int", "long", "double"] };

/** The likely names first: the function's own, the project's (the words of C come after them), and what the headers declare. */
const [LOCAL, OWN, PERIPHERAL, HEADER, HEADER_VALUE, REST] = [0, 1, 2, 3, 4, 5];

/** Thrown where the code cannot be read. */
class Unreadable extends Error {}

/** Thrown at the marker: what C takes there (`takes`, `about`), and the names visible there (`scopes`). */
class Place extends Error {
  constructor(takes, about, scopes) {
    super(takes);
    Object.assign(this, { takes, about, scopes });
  }
}

/** Whether a macro's call, from its "(" on, goes on past the marker. */
function unfinishedCall({ stack }) {
  let depth = 0;
  for (let k = stack.length - 1; k >= 0; k--) { // the next token is the last one
    const { text } = stack[k];
    depth += text === "(" ? 1 : text === ")" ? -1 : 0;
    if (depth === 0 || text === MARKER) {
      return depth > 0;
    }
  }
  return false;
}

/** The preprocessor. It does not read the simulator's headers again for each word: `library` knows what they declare. */
class Reader extends Preprocessor {
  constructor(files, library) {
    super(files, {}, []);
    this.names = new Map();
    this.tags = new Map();
    for (const name of library.names) {
      Object.defineProperty(this.headers, name, { get: () => this.take(library.header(name)) }); // when the code includes it
    }
  }

  /** What a header declares is known from here on; none of its text is left to read. */
  take({ macros, names, tags }) {
    macros.forEach((macro, name) => this.macros.set(name, macro));
    names.forEach((item, name) => this.names.set(name, { ...item }));
    tags.forEach((type, tag) => this.tags.set(tag, type));
    return "";
  }

  /** A macro's call that is still being written stays as it is: the parser reads it like a function's. */
  expand(token, stream) {
    return this.macros.get(token.text)?.fn && unfinishedCall(stream) ? false : super.expand(token, stream);
  }
}

/** Stands for the function around code that is in none. */
const noFunction = () => ({ sym: { name: "", refs: new Set() }, locals: [], returnType: T.void });

/** The parser, which stops at the marker and says what C takes there (Place), or reads all of `tokens` without one. */
class Finder extends Parser {
  constructor(tokens, { names, tags } = { names: new Map(), tags: new Map() }) {
    super(tokens, new Map(), [], "");
    this.scopes = [{ names, tags }];
    this.marker = this.findMarker(tokens);
    this.declared = null; // the variable whose initializer is being read
    this.unknownType = false; // the marker stands after "->" or "." and something that is no struct
  }

  findMarker(tokens) {
    const at = tokens.findIndex(isMarker);
    return at < 0 ? Infinity : at;
  }

  report() {} // the messages are for a compile

  /** `token`: what does not fit. The reading goes on from it, as it may be the first of the next line. */
  fail(token) {
    if (token && token === this.peek(-1) && !isMarker(token)) {
      this.k--;
    }
    throw new Unreadable();
  }

  atMarker() {
    return isMarker(this.peek());
  }

  stop(takes, about = {}) {
    const scopes = this.scopes.map(({ names, tags }) => ({ names, tags }));
    throw new Place(takes, { ...about, declared: this.declared }, scopes);
  }

  // --- Reading on after an error ----------------------------------------------

  beginsLine(k) {
    const [before, token] = [this.tokens[k - 1], this.tokens[k]];
    return !before || before.line !== token.line || before.file !== token.file;
  }

  /** Whether `read` can read the code from `start` on. */
  reads(start, read) {
    this.k = start;
    try {
      read();
      return true;
    } catch (error) {
      if (!(error instanceof Unreadable)) {
        throw error;
      }
      return false;
    }
  }

  /** The code from `start` on cannot be read, up to where the parser is now: goes on where a statement can begin. */
  goOn(start) {
    const { tokens, marker } = this;
    if (this.k > marker) {
      let line = marker;
      while (!this.beginsLine(line)) {
        line--;
      }
      if (!this.unknownType || line <= start) {
        this.stop("nothing"); // the marker is a new name, or follows something without members
      }
      this.unknownType = false;
      this.k = line; // a ";" may be missing above: the marker's line on its own
      return;
    }
    let k = Math.max(this.k, start + 1);
    while (k !== marker && k < tokens.length && !this.beginsLine(k) && !["{", "}", ";"].includes(tokens[k].text)) {
      k++;
    }
    if (tokens[k]?.text === ";") {
      k++;
    }
    const before = tokens[k - 1];
    if (k === marker && !this.beginsLine(k) && !["{", "}", ";", ":", "else", "do"].includes(before.text)) {
      this.stop(before.kind === "punct" && ![")", "]", ".", "->"].includes(before.text) ? "expression" : "nothing");
    }
    this.k = k;
  }

  parseUnit() {
    while (this.peek()) {
      const start = this.k;
      if (!this.reads(start, () => this.externalDeclaration())) {
        const end = this.k;
        this.fn = noFunction(); // a "}" too many above leaves a function's code outside it
        if (!this.reads(start, () => this.statement())) {
          this.k = Math.max(this.k, end);
          this.goOn(start);
        }
        this.fn = null;
      }
    }
  }

  blockItem() {
    const start = this.k;
    let items = [];
    if (!this.reads(start, () => { items = super.blockItem(); })) {
      this.goOn(start);
    }
    return items;
  }

  /** The text of a macro that is being written, read as the statement that it will mostly be. */
  macroBody(tokens, params) {
    this.tokens = tokens;
    this.marker = this.findMarker(tokens);
    this.fn = noFunction();
    this.scopes.push({ names: new Map(params.map((name) => [name, { kind: "var", name, type: T.int }])), tags: new Map() });
    this.reads(0, () => this.statement());
  }

  // --- The places where the marker can stand ----------------------------------

  externalDeclaration() {
    if (this.atMarker()) {
      this.stop("declaration");
    }
    super.externalDeclaration();
  }

  statement() {
    if (this.atMarker()) {
      this.stop("statement");
    }
    return super.statement();
  }

  primary() {
    if (this.atMarker()) {
      const [before, open] = [this.peek(-2), this.peek(-1)];
      const cast = open?.text === "(" && (before?.kind !== "ident" ? ![")", "]"].includes(before?.text) : ["for", "sizeof", "return", "case"].includes(before.text));
      this.stop("expression", { cast });
    }
    return super.primary();
  }

  member(t, e, nameToken, arrow) {
    if (!isMarker(nameToken)) {
      return super.member(t, e, nameToken, arrow);
    }
    const left = arrow ? rvalue(e) : e;
    const type = arrow ? left.type.to : left.type;
    if (!type?.members || !type.complete) {
      this.unknownType = true;
      throw new Unreadable();
    }
    const at = arrow ? left : left.ptr; // for a register: the address of its struct, a constant
    return this.stop("members", { type, base: at?.op === "num" ? at.value : null });
  }

  specifiers() {
    const start = this.k;
    const specs = super.specifiers();
    if (this.atMarker()) {
      const words = this.tokens.slice(start, this.k).map(({ text }) => text);
      if (words.every((word) => BEFORE_TYPE.has(word))) {
        this.stop("type");
      }
      if (Object.hasOwn(LONGER_TYPE, words.at(-1))) {
        this.stop("words", { words: LONGER_TYPE[words.at(-1)] });
      }
    }
    return specs;
  }

  structOrUnion() {
    if (isMarker(this.peek(1))) {
      this.stop("tag", { of: this.peek().text });
    }
    return super.structOrUnion();
  }

  enumeration() {
    if (isMarker(this.peek(1))) {
      this.stop("tag", { of: "enum" });
    }
    return super.enumeration();
  }

  fileScopeDeclaration(d, type, specs) {
    if (d.name === MARKER) {
      this.stop("definition", { type, storage: specs.storage });
    }
    super.fileScopeDeclaration(d, type, specs);
  }

  initializer() {
    const outer = this.declared;
    this.declared ??= [...this.scopes.at(-1).names.keys()].at(-1);
    try {
      return super.initializer();
    } finally {
      this.declared = outer;
    }
  }

  // --- What the list says about a name ----------------------------------------

  /** The body of a function above the marker is passed over: nothing in it is visible outside it. */
  functionDefinition(d, type, specs) {
    let depth = 0;
    for (let k = this.k; k !== this.marker && k < this.tokens.length; k++) {
      const { text } = this.tokens[k];
      depth += text === "{" ? 1 : text === "}" ? -1 : 0;
      if (depth === 0) {
        this.declareFunction(d, type, specs.storage === "static", true).defined = true;
        this.k = k + 1;
        return;
      }
    }
    super.functionDefinition(d, type, specs);
  }

  declareFunction(d, type, internal, defining) {
    const sym = super.declareFunction(d, type, internal, defining);
    sym.undeclared = d.params === undefined; // called in the code, but declared nowhere
    sym.parameters = d.params?.list ?? sym.parameters;
    return sym;
  }

  declareTypedef(d, type) {
    super.declareTypedef(d, type);
    if (type.members) {
      type.typedefName ??= d.name; // the name that typeName() gives a struct
    }
  }

  /** Whether `tokens` are the name of a type. */
  isType() {
    return this.startsDeclaration() && this.reads(0, () => super.typeName()) && !this.peek();
  }

  /** The value of `tokens`, an expression, or null. */
  value() {
    let value = null;
    return this.reads(0, () => { value = rvalue(this.expression()); }) && !this.peek() ? value : null;
  }
}

/** A function's type with the names of its parameters: `void (int ms)`. */
function signature({ type, parameters }) {
  if (!parameters?.length) {
    return typeName(type);
  }
  const list = parameters.map(({ type: of, name }) => {
    const text = typeName(of);
    return name ? `${text}${text.endsWith("*") ? "" : " "}${name}` : text;
  });
  return `${typeName(type.ret)} (${[...list, ...(type.variadic ? ["..."] : [])].join(", ")})`;
}

/** The text of a macro as it is written. */
const textOf = (body) => body.map(({ text, space }, k) => (k && space ? ` ${text}` : text)).join("");

/** A symbol of the parser for the list: { name, kind, detail }. */
function describeSymbol(sym) {
  switch (sym.kind) {
  case "func": return { name: sym.name, kind: "function", detail: signature(sym) };
  case "enum": return { name: sym.name, kind: "constant", detail: String(sym.value) };
  case "typedef": return { name: sym.name, kind: "type", detail: "" };
  default: return { name: sym.name, kind: "variable", detail: typeName(sym.type) };
  }
}

/** A macro for the list. `type`: it stands for a type, as bool does. */
function describeMacro({ name, fn, params, body }, type) {
  if (fn) {
    return { name, kind: "function", detail: `(${params.join(", ")})` };
  }
  return type ? { name, kind: "type", detail: "" } : { name, kind: "constant", detail: textOf(body) };
}

/** The names of a list are in the order of `rank` and `order`: the alphabet's, numbers by their value (uint8_t before uint16_t). */
const inOrder = (name) => name.toLowerCase().replace(/\d+/g, (digits) => digits.padStart(4, "0"));
const forList = (rank, entry) => ({ rank, order: entry && inOrder(entry.name), entry });
const byOrder = (a, b) => a.rank - b.rank || (a.order < b.order ? -1 : 1);

/** What the simulator's own headers declare. Each is read once. */
class Library {
  /** `headers`: their texts by name; `models(address)`: whether the simulator has the register at an address. */
  constructor(headers, models) {
    this.headers = headers;
    this.names = Object.keys(headers);
    this.models = models;
    this.known = new Map();
    this.peripherals = new Map(); // name -> { type, base }, of the headers read so far
  }

  /** { macros, names, tags } of a header and what it includes, each name with its `entry` for the list. */
  header(name) {
    if (!this.known.has(name)) {
      const reader = new Preprocessor([{ name: "", text: `#include <${name}>\n` }], this.headers, []);
      const builtIn = new Set(reader.macros.keys());
      const finder = new Finder(reader.run(""));
      finder.parseUnit();
      const [{ names, tags }] = finder.scopes;
      const macros = new Map();
      for (const [macro, item] of reader.macros) {
        if (!builtIn.has(macro)) {
          macros.set(macro, { ...item, header: true, ...this.macro(item, reader, { names, tags }) });
        }
      }
      names.forEach((sym, key) => {
        const hidden = NO_CONSOLE.includes(key) || key.startsWith("tm4c123_"); // no program can call the first; the others are for the header itself
        names.set(key, { ...sym, header: true, ...forList(sym.kind === "enum" ? HEADER_VALUE : HEADER, hidden ? null : describeSymbol(sym)) });
      });
      this.known.set(name, { macros, names, tags });
    }
    return this.known.get(name);
  }

  /** What a header's macro is: a type, a peripheral such as GPIOF, or a value. */
  macro(macro, reader, scope) {
    if (!macro.body.length || macro.name.startsWith("_")) {
      return forList(REST, null); // for the headers themselves: TM4C123_H, __CM4_REV
    }
    if (macro.fn) {
      return forList(HEADER, describeMacro(macro));
    }
    const tokens = reader.expandList(macro.body);
    if (new Finder(tokens, scope).isType()) {
      return forList(HEADER, describeMacro(macro, true));
    }
    const value = new Finder(tokens, scope).value();
    const type = value?.op === "num" && value.type.k === "ptr" ? value.type.to : null;
    if (!type?.members) {
      return forList(macro.name.endsWith("_BASE") ? REST : HEADER_VALUE, describeMacro(macro));
    }
    const peripheral = { type, base: value.value };
    this.peripherals.set(macro.name, peripheral);
    const simulated = this.members(peripheral).some((entry) => entry.simulated !== false);
    const entry = { name: macro.name, kind: "peripheral", detail: typeName(value.type), ...(simulated ? {} : { simulated }) };
    return forList(simulated ? PERIPHERAL : REST, entry);
  }

  /** The members of a struct for the list. `base`: its address, for registers. */
  members({ type, base }) {
    return flattenMembers(type).filter(({ name }) => !/^RESERVED\d*$/.test(name)).map(({ name, type: of, offset }) => {
      if (base === null) {
        return { name, kind: "field", detail: typeName(of) };
      }
      const detail = of.k === "array" ? `[${of.len}]` : of.const ? "read only" : "";
      return { name, kind: "register", detail, ...(this.models(base + offset) ? {} : { simulated: false }) };
    });
  }
}

export class NameFinder {
  /**
   * `headers`, `deviceSources`: see index.js. `examples`: the simulator's, with their files.
   * `models(address)`: whether the simulator has the register at an address.
   */
  constructor({ headers, deviceSources, examples = [], models = () => true }) {
    this.library = new Library(headers, models);
    this.used = examples.map(({ files }) => [...new Set(files.flatMap(({ text }) => text.match(/\b\w+->\w+/g) ?? []))]); // GPIOF->DATA, once for each example
    this.uses = new Map(); // by a struct's name: usesOf()
    this.handlers = [...new Set(vectorTable(deviceSources["startup.s"]))].filter((name) => name && name !== "Default_Handler");
  }

  /**
   * The names that can be written at `offset` of `file`, where a word begins: [{ name, kind, detail }], the likely ones
   * first, with `simulated: false` for hardware that the simulator has no model of. None where C takes a new name, and in
   * a comment, a string or a number.
   */
  at(files, file, offset) {
    const { text } = files.find(({ name }) => name === file);
    const project = files.map((other) => (other.name === file ? { name: file, text: text.slice(0, offset) + MARKER } : other));
    // A header is read as part of the first .c file that includes it.
    const units = /\.h$/i.test(file) ? [...files.map(({ name }) => name).filter((name) => /\.c$/i.test(name)), file] : [file];
    for (const unit of units) {
      const reader = new Reader(project, this.library);
      const place = this.find(reader, reader.run(unit));
      if (place) {
        return this.list(place, reader);
      }
    }
    return [];
  }

  /** The marker's Place, or null: it is in a comment, a string, or code that the preprocessor leaves out. */
  find(reader, tokens) {
    const macro = [...reader.macros.values()].find(({ body }) => body.some(isMarker));
    if (!macro && !tokens.some(isMarker)) {
      return null;
    }
    const finder = new Finder(tokens, reader);
    try {
      finder.parseUnit();
      if (macro) {
        finder.macroBody(reader.expandList(macro.body), macro.params);
      }
    } catch (error) {
      if (error instanceof Place) {
        return error;
      }
      throw error;
    }
    return null;
  }

  list({ takes, about, scopes }, reader) {
    if (takes === "nothing") {
      return [];
    }
    if (takes === "members") {
      return this.members(about);
    }
    if (takes === "definition") {
      return this.definitions(about, scopes[0].names);
    }
    if (takes === "tag") {
      const tags = scopes.flatMap((scope) => [...scope.tags]);
      return tags.flatMap(([tag, { k }]) => {
        const name = about.of === "enum" ? /^enum (\w+)$/.exec(tag)?.[1] : k === about.of ? tag : null;
        return name ? [{ name, kind: "type", detail: about.of }] : [];
      });
    }
    const asEntries = (words) => words.map((name) => ({ name, kind: "keyword", detail: "" }));
    if (takes === "words") {
      return asEntries(about.words);
    }
    const types = takes !== "expression" || about.cast;
    const values = takes === "statement" || takes === "expression";
    const words = asEntries([
      ...(takes === "statement" ? STATEMENT_WORDS : []),
      ...(types ? TYPE_WORDS : []),
      ...(takes === "statement" || takes === "declaration" ? STORAGE_WORDS : []),
      ...(values ? ["sizeof"] : []),
    ]);
    const names = this.visible(scopes, reader)
      .filter(({ entry }) => (entry.kind === "type" ? types : values) && entry.name !== about.declared && entry.name !== MARKER)
      .sort(byOrder);
    const ofHeaders = names.findIndex(({ rank }) => rank > OWN);
    const entries = names.map(({ entry }) => entry);
    return ofHeaders < 0 ? [...entries, ...words] : [...entries.slice(0, ofHeaders), ...words, ...entries.slice(ofHeaders)];
  }

  /** The names that the marker's place can see (forList). The inner ones hide the outer ones, and a macro hides them all. */
  visible(scopes, reader) {
    const items = new Map();
    for (const [depth, { names }] of scopes.entries()) {
      for (const [name, sym] of names) {
        items.set(name, sym.header ? sym : forList(depth ? LOCAL : OWN, sym.undeclared ? null : describeSymbol(sym)));
      }
    }
    for (const [name, macro] of reader.macros) {
      const own = !macro.header && macro.body.length > 0 && !macro.body.some(isMarker) && macro.body[0].file !== "<built-in>";
      const type = own && !macro.fn && new Finder(reader.expandList(macro.body), scopes[0]).isType();
      items.set(name, macro.header ? macro : forList(OWN, own ? describeMacro(macro, type) : null));
    }
    return [...items.values()].filter(({ entry }) => entry);
  }

  /**
   * What stands after "->" or ".". Registers: those that the examples use come first, the most used at the top, then the
   * others in the header's order, and at the end those that the simulator has no model of.
   */
  members({ type, base }) {
    const of = typeName(type);
    const known = [...this.library.peripherals.values()].find((peripheral) => typeName(peripheral.type) === of);
    const entries = this.library.members({ type, base: base ?? known?.base ?? null }); // a pointer: any peripheral of its kind
    if (!known) {
      return entries;
    }
    const uses = this.usesOf(of);
    return entries.sort((a, b) => (a.simulated === false) - (b.simulated === false) || (uses.get(b.name) ?? 0) - (uses.get(a.name) ?? 0));
  }

  /** How many examples use each register of the peripherals whose struct has this name. */
  usesOf(struct) {
    if (!this.uses.has(struct)) {
      const isOne = (name) => this.library.peripherals.has(name) && typeName(this.library.peripherals.get(name).type) === struct;
      const uses = new Map();
      for (const used of this.used) {
        const registers = used.map((use) => use.split("->")).filter(([name]) => isOne(name)).map(([, register]) => register);
        new Set(registers).forEach((register) => uses.set(register, (uses.get(register) ?? 0) + 1));
      }
      this.uses.set(struct, uses);
    }
    return this.uses.get(struct);
  }

  /** Where a function begins (`void |`): the project's functions that are declared but not written yet, and the interrupt handlers. */
  definitions({ type, storage }, names) {
    if (storage === "typedef") {
      return [];
    }
    const own = [...names.values()].filter((sym) => sym.kind === "func" && !sym.header && !sym.undeclared && !sym.defined && isFunction(sym.type) && sameType(sym.type.ret, type));
    const handlers = isVoid(type) && !storage ? this.handlers.filter((name) => !names.get(name)) : [];
    return [...own.map(describeSymbol), ...handlers.map((name) => ({ name, kind: "handler", detail: "interrupt handler" }))];
  }
}
