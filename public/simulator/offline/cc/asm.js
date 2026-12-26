/*
 * TM4C123 Simulator — offline edition: GNU assembler files (.s).
 *
 * Original project code. Reads Thumb-2 assembly in the unified syntax that
 * arm-none-eabi-as reads (the syntax of the simulator's Lab 5 examples) and
 * turns it into JavaScript that runs on a register file r0-r12, sp, lr and
 * the N, Z, C, V flags. Every instruction counts as one, the rate the
 * Renode model gives every instruction. Labels, `.equ`, data directives,
 * `=` literals, IT blocks and the AAPCS calls between C and assembly are
 * supported; anything else is reported as an error with the line, as GNU as
 * reports it, instead of being run differently.
 *
 * Code addresses are pseudo addresses from ASM_BASE (4 bytes per
 * instruction); data in .text and .rodata goes to flash, .data and .bss to
 * SRAM, at real addresses.
 */

export const ASM_BASE = 0x00004000;
export const ASM_LIMIT = 0x00010000;
/** Return addresses that end the JavaScript call of assembly code: from C, and exception returns. */
export const RETURN_MAGIC = 0xFFFFFFFF;

const REGISTER_ALIASES = { sp: 13, lr: 14, pc: 15, ip: 12, fp: 11, sb: 9, sl: 10, a1: 0, a2: 1, a3: 2, a4: 3, v1: 4, v2: 5, v3: 6, v4: 7, v5: 8, v6: 9, v7: 10, v8: 11 };
const CONDITIONS = {
  eq: "$Z", ne: "!$Z", cs: "$C", hs: "$C", cc: "!$C", lo: "!$C", mi: "$N", pl: "!$N", vs: "$V", vc: "!$V",
  hi: "($C && !$Z)", ls: "(!$C || $Z)", ge: "($N === $V)", lt: "($N !== $V)", gt: "(!$Z && $N === $V)", le: "($Z || $N !== $V)", al: "true",
};
const INVERSE = { eq: "ne", ne: "eq", cs: "cc", hs: "lo", cc: "cs", lo: "hs", mi: "pl", pl: "mi", vs: "vc", vc: "vs", hi: "ls", ls: "hi", ge: "lt", lt: "ge", gt: "le", le: "gt" };
/** Mnemonics, longest first so that `ldrsb` is not read as `ldr` + `sb`. `s`: takes the S suffix. */
const MNEMONICS = Object.entries({
  add: "s", adc: "s", sub: "s", sbc: "s", rsb: "s", and: "s", orr: "s", eor: "s", bic: "s", orn: "s",
  mov: "s", mvn: "s", movw: "", movt: "", lsl: "s", lsr: "s", asr: "s", ror: "s", rrx: "s", neg: "s",
  cmp: "", cmn: "", tst: "", teq: "", mul: "s", mla: "", mls: "", udiv: "", sdiv: "", umull: "", smull: "", umlal: "", smlal: "",
  sxtb: "", sxth: "", uxtb: "", uxth: "", clz: "", rbit: "", rev: "", rev16: "", revsh: "", bfc: "", bfi: "", ubfx: "", sbfx: "",
  ldr: "", ldrb: "", ldrh: "", ldrsb: "", ldrsh: "", ldrd: "", str: "", strb: "", strh: "", strd: "",
  ldm: "", ldmia: "", ldmfd: "", ldmdb: "", ldmea: "", stm: "", stmia: "", stmea: "", stmdb: "", stmfd: "", push: "", pop: "",
  adr: "", b: "", bl: "", bx: "", blx: "", cbz: "", cbnz: "",
  nop: "", wfi: "", wfe: "", sev: "", yield: "", cpsie: "", cpsid: "", dsb: "", dmb: "", isb: "", bkpt: "", svc: "", mrs: "", msr: "", udf: "",
}).sort((a, b) => b[0].length - a[0].length);

const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase()}`;

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

class AsmError extends Error {}

/**
 * Reads one .s file into a unit: its instructions, data, labels and symbols.
 * Errors go to `diagnostics` as GNU as words them (`main.s:12: Error: …`).
 */
export function parseAssembly(file, text, diagnostics) {
  const unit = {
    file,
    code: [], // instructions
    sections: { rodata: [], data: [], bss: [] }, // data items: { line, size, bytes | fixup }
    sizes: { rodata: 0, data: 0, bss: 0 },
    labels: new Map(), // name -> { section, offset (code: index) , line }
    globals: new Set(),
    thumbFunctions: new Set(),
    equates: new Map(), // name -> expression tokens
    numeric: [], // local numeric labels: { name, section, offset, order }
    errors: 0,
  };
  let section = "code"; // code, rodata, data, bss
  let pending = []; // labels waiting for the next item
  let itBlock = null; // { conditions: [...], next }
  let order = 0;
  let thumbFuncNext = false;
  const error = (line, message) => {
    unit.errors += 1;
    diagnostics.push({ file, line, column: null, severity: "error", message, origin: "assembler" });
  };
  const place = () => {
    for (const { name, line } of pending) {
      if (thumbFuncNext && section === "code") {
        unit.thumbFunctions.add(name);
        thumbFuncNext = false;
      }
      const offset = section === "code" ? unit.code.length : unit.sizes[section];
      if (/^\d+$/.test(name)) {
        unit.numeric.push({ name, section, offset, order: order++ });
      } else if (unit.labels.has(name)) {
        error(line, `symbol \`${name}' is already defined`);
      } else {
        unit.labels.set(name, { section, offset, line });
      }
    }
    pending = [];
  };
  // Data placed in a text section goes to flash (rodata).
  const dataSection = () => (section === "code" ? "rodata" : section);
  const addData = (line, item) => {
    const target = dataSection();
    const saved = section;
    section = target;
    place();
    section = saved;
    item.offset = unit.sizes[target];
    unit.sections[target].push(item);
    unit.sizes[target] += item.size;
  };
  const align = (line, bytes) => {
    const target = dataSection();
    const pad = (bytes - (unit.sizes[target] % bytes)) % bytes;
    if (pad && target !== "bss") {
      unit.sections[target].push({ line, size: pad, bytes: new Array(pad).fill(0), offset: unit.sizes[target] });
    }
    unit.sizes[target] += pad;
  };

  const source = stripBlockComments(text);
  const lines = source.split("\n");
  for (let index = 0; index < lines.length; index++) {
    const lineNumber = index + 1;
    for (const raw of splitStatements(stripLineComment(lines[index]))) {
      let statement = raw.trim();
      // Labels: `name:` (several allowed), `1:` local numeric labels.
      for (;;) {
        const label = /^([A-Za-z_.$][\w.$]*|\d+):/.exec(statement);
        if (!label) {
          break;
        }
        pending.push({ name: label[1], line: lineNumber });
        statement = statement.slice(label[0].length).trim();
      }
      if (!statement) {
        continue;
      }
      try {
        const assignment = /^([A-Za-z_.$][\w.$]*)\s*=\s*(.+)$/.exec(statement);
        if (assignment) {
          unit.equates.set(assignment[1], { tokens: tokenize(assignment[2]), line: lineNumber });
          continue;
        }
        const space = statement.search(/\s/);
        const word = (space < 0 ? statement : statement.slice(0, space)).toLowerCase();
        const rest = space < 0 ? "" : statement.slice(space + 1).trim();
        if (word.startsWith(".")) {
          const next = directive(word, rest, lineNumber);
          if (next) {
            if (section !== next) {
              place(); // labels before a section change stay in the old section
            }
            section = next;
          }
          continue;
        }
        if (section !== "code") {
          throw new AsmError(`bad instruction \`${statement}' (instructions belong in .text)`);
        }
        const instruction = parseInstruction(statement, lineNumber);
        if (itBlock) {
          const expected = itBlock.conditions[itBlock.next++];
          if (instruction.cond !== expected) {
            throw new AsmError(`incorrect condition in IT block -- \`${statement}'`);
          }
          if (itBlock.next === itBlock.conditions.length) {
            itBlock = null;
          }
        } else if (instruction.cond !== "al" && instruction.base !== "b") {
          throw new AsmError(`thumb conditional instruction should be in IT block -- \`${statement}'`);
        }
        if (instruction.base === "it") {
          itBlock = { conditions: instruction.it, next: 0 };
        }
        place();
        instruction.index = unit.code.length;
        unit.code.push(instruction);
      } catch (e) {
        if (!(e instanceof AsmError)) {
          throw e;
        }
        error(lineNumber, e.message);
      }
    }
  }
  place();
  return unit;

  /** Handles a directive; returns the new section, if it changes. */
  function directive(word, rest, line) {
    const args = () => splitOperands(rest);
    switch (word) {
    case ".text": return "code";
    case ".data": return "data";
    case ".bss": return "bss";
    case ".section": {
      const name = rest.split(",")[0].trim().replace(/^"|"$/g, "");
      if (/^\.text/.test(name) || name === ".isr_vector") {
        return "code";
      }
      if (/^\.(rodata|const)/.test(name)) {
        return "rodata";
      }
      if (/^\.bss/.test(name)) {
        return "bss";
      }
      if (/^\.data/.test(name)) {
        return "data";
      }
      throw new AsmError(`section ${name} is not supported in the offline edition`);
    }
    case ".global":
    case ".globl":
    case ".weak":
      for (const name of args()) {
        unit.globals.add(name.trim());
      }
      return null;
    case ".thumb_func":
      thumbFuncNext = true;
      return null;
    case ".type": {
      const [name, kind] = args();
      if (/function/.test(kind ?? "")) {
        unit.thumbFunctions.add(name.trim());
      }
      return null;
    }
    case ".equ":
    case ".set": {
      const comma = rest.indexOf(",");
      if (comma < 0) {
        throw new AsmError(`expected comma after name \`${rest}' in ${word} directive`);
      }
      unit.equates.set(rest.slice(0, comma).trim(), { tokens: tokenize(rest.slice(comma + 1)), line });
      return null;
    }
    case ".word": case ".long": case ".int": case ".4byte":
    case ".hword": case ".short": case ".2byte":
    case ".byte": {
      const size = /word|long|int|4byte/.test(word) ? 4 : /hword|short|2byte/.test(word) ? 2 : 1;
      for (const value of args()) {
        addData(line, { line, size, expr: tokenize(value) });
      }
      return null;
    }
    case ".ascii": case ".asciz": case ".string": {
      for (const literal of splitOperands(rest)) {
        const bytes = stringBytes(literal.trim());
        if (word !== ".ascii") {
          bytes.push(0);
        }
        addData(line, { line, size: bytes.length, bytes });
      }
      return null;
    }
    case ".space": case ".skip": case ".zero": {
      const [count, fill = "0"] = args();
      const n = constant(tokenize(count), unit, line);
      const value = constant(tokenize(fill), unit, line) & 0xFF;
      if (dataSection() === "bss") {
        place();
        unit.sizes.bss += n;
      } else {
        addData(line, { line, size: n, bytes: new Array(n).fill(value) });
      }
      return null;
    }
    case ".fill": {
      const [repeat, size = "1", value = "0"] = args();
      const n = constant(tokenize(repeat), unit, line);
      const s = Math.min(8, constant(tokenize(size), unit, line));
      const v = constant(tokenize(value), unit, line);
      const bytes = [];
      for (let k = 0; k < n; k++) {
        for (let b = 0; b < s; b++) {
          bytes.push(b < 4 ? (v >>> (8 * b)) & 0xFF : 0);
        }
      }
      addData(line, { line, size: bytes.length, bytes });
      return null;
    }
    case ".align": case ".p2align":
      if (section !== "code") {
        align(line, 2 ** constant(tokenize(args()[0] ?? "2"), unit, line));
      }
      return null;
    case ".balign":
      if (section !== "code") {
        align(line, constant(tokenize(args()[0] ?? "4"), unit, line));
      }
      return null;
    case ".syntax":
      if (!/unified/i.test(rest)) {
        throw new AsmError("only `.syntax unified' is supported in the offline edition");
      }
      return null;
    case ".arm":
    case ".code":
      if (word === ".arm" || rest.trim() === "32") {
        throw new AsmError("ARM (32-bit) instructions do not exist on the Cortex-M4; use .thumb");
      }
      return null;
    case ".thumb": case ".cpu": case ".fpu": case ".arch": case ".eabi_attribute": case ".file": case ".ident":
    case ".size": case ".ltorg": case ".pool": case ".extern": case ".func": case ".endfunc": case ".cfi_startproc":
    case ".cfi_endproc": case ".end": case ".force_thumb": case ".object_arch": case ".fnstart": case ".fnend":
      return null;
    default:
      throw new AsmError(`unknown pseudo-op: \`${word}'`);
    }
  }
}

function stripBlockComments(text) {
  return text.replace(/\r\n?/g, "\n").replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
}

/** Removes an `@` comment (outside quotes) and a line that starts with `#` (a preprocessor marker). */
function stripLineComment(line) {
  if (/^\s*#(?!\s*[-+(\d])/.test(line) && !/^\s*#\s*\d/.test(line)) {
    return "";
  }
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === "\\") {
        i++;
      } else if (ch === quote) {
        quote = null;
      }
    } else if (ch === "\"") {
      quote = ch;
    } else if (ch === "@" || (ch === "/" && line[i + 1] === "/")) {
      return line.slice(0, i);
    }
  }
  return line;
}

/** `;` separates statements in GNU as for ARM. */
function splitStatements(line) {
  const out = [];
  let quote = false;
  let start = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "\"" && line[i - 1] !== "\\") {
      quote = !quote;
    } else if (line[i] === ";" && !quote) {
      out.push(line.slice(start, i));
      start = i + 1;
    }
  }
  out.push(line.slice(start));
  return out;
}

/** Splits operands at top-level commas (not inside [], {}, () or quotes). */
function splitOperands(text) {
  const out = [];
  let depth = 0;
  let quote = false;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\"" && text[i - 1] !== "\\") {
      quote = !quote;
    } else if (!quote && "[{(".includes(ch)) {
      depth++;
    } else if (!quote && "]})".includes(ch)) {
      depth--;
    } else if (!quote && ch === "," && depth === 0) {
      out.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  if (text.trim() !== "" || out.length) {
    out.push(text.slice(start).trim());
  }
  return out;
}

function stringBytes(literal) {
  const match = /^"((?:[^"\\]|\\.)*)"$/.exec(literal);
  if (!match) {
    throw new AsmError(`expected string, got \`${literal}'`);
  }
  const bytes = [];
  const body = match[1];
  for (let i = 0; i < body.length; i++) {
    let ch = body[i];
    if (ch === "\\") {
      ch = body[++i];
      const simple = { n: 10, t: 9, r: 13, "0": 0, "\\": 92, "\"": 34, "'": 39, b: 8, f: 12 }[ch];
      if (simple !== undefined && !(ch === "0" && /[0-7]/.test(body[i + 1] ?? ""))) {
        bytes.push(simple);
        continue;
      }
      if (/[0-7]/.test(ch)) {
        const oct = /^[0-7]{1,3}/.exec(body.slice(i))[0];
        bytes.push(Number.parseInt(oct, 8) & 0xFF);
        i += oct.length - 1;
        continue;
      }
      if (ch === "x") {
        const hx = /^[0-9a-fA-F]+/.exec(body.slice(i + 1))?.[0] ?? "0";
        bytes.push(Number.parseInt(hx, 16) & 0xFF);
        i += hx.length;
        continue;
      }
    }
    const code = ch.codePointAt(0);
    if (code < 0x80) {
      bytes.push(code);
    } else {
      bytes.push(...new TextEncoder().encode(String.fromCodePoint(code)));
      if (code > 0xFFFF) {
        i++;
      }
    }
  }
  return bytes;
}

// ---------------------------------------------------------------------------
// Expressions (GNU as precedence: * / % << >> before | & ^ ! before + - and comparisons)
// ---------------------------------------------------------------------------

function tokenize(text) {
  const tokens = [];
  const re = /\s*(0[xX][0-9a-fA-F]+|0[bB][01]+|\d+[bf]\b|\d+|'(?:\\.|[^'\\])'?|[A-Za-z_.$][\w.$]*|<<|>>|==|!=|<=|>=|&&|\|\||[-+*/%&|^~!()<>])/y;
  let match;
  let last = 0;
  while ((match = re.exec(text))) {
    tokens.push(match[1]);
    last = re.lastIndex;
  }
  if (text.slice(last).trim() !== "") {
    throw new AsmError(`junk at end of expression: \`${text.slice(last).trim()}'`);
  }
  return tokens;
}

/** Evaluates tokens to { value, symbol } (symbol: a label whose address is added at layout), or throws. */
function evaluate(tokens, lookup) {
  let pos = 0;
  const peek = () => tokens[pos];
  const take = () => tokens[pos++];
  const abs = (v) => ({ value: v, symbol: null });
  const need = (x, what) => {
    if (x.symbol) {
      throw new AsmError(`invalid operands for ${what}: \`${x.symbol}' is an address`);
    }
    return x.value;
  };
  const primary = () => {
    const t = take();
    if (t === undefined) {
      throw new AsmError("missing expression");
    }
    if (t === "(") {
      const v = additive();
      if (take() !== ")") {
        throw new AsmError("missing ')'");
      }
      return v;
    }
    if (t === "-") {
      return abs(-need(primary(), "-"));
    }
    if (t === "+") {
      return primary();
    }
    if (t === "~") {
      return abs(~need(primary(), "~"));
    }
    if (t === "!") {
      return abs(need(primary(), "!") ? 0 : 1);
    }
    if (/^0[xX]/.test(t)) {
      return abs(Number.parseInt(t.slice(2), 16) | 0);
    }
    if (/^0[bB]/.test(t)) {
      return abs(Number.parseInt(t.slice(2), 2) | 0);
    }
    if (/^\d+[bf]$/.test(t)) {
      return lookup(t);
    }
    if (/^0\d+$/.test(t)) {
      return abs(Number.parseInt(t, 8) | 0);
    }
    if (/^\d+$/.test(t)) {
      return abs(Number(BigInt.asIntN(32, BigInt(t))));
    }
    if (t.startsWith("'")) {
      const body = t.slice(1).replace(/'$/, "");
      return abs(body.startsWith("\\") ? stringBytes(`"${body}"`)[0] : body.codePointAt(0));
    }
    return lookup(t);
  };
  const multiplicative = () => {
    let left = primary();
    while (["*", "/", "%", "<<", ">>"].includes(peek())) {
      const op = take();
      const a = need(left, op);
      const b = need(primary(), op);
      left = abs(op === "*" ? Math.imul(a, b) : op === "/" ? (b === 0 ? 0 : (a / b) | 0) : op === "%" ? (b === 0 ? 0 : a % b) : op === "<<" ? a << b : a >> b);
    }
    return left;
  };
  const bitwise = () => {
    let left = multiplicative();
    while (["|", "&", "^", "!"].includes(peek())) {
      const op = take();
      const a = need(left, op);
      const b = need(multiplicative(), op);
      left = abs(op === "|" ? a | b : op === "&" ? a & b : op === "^" ? a ^ b : a | ~b);
    }
    return left;
  };
  const additive = () => {
    let left = bitwise();
    while (["+", "-", "==", "!=", "<", ">", "<=", ">="].includes(peek())) {
      const op = take();
      const right = bitwise();
      if (op === "+") {
        if (left.symbol && right.symbol) {
          throw new AsmError("invalid operands for +: two addresses");
        }
        left = { value: (left.value + right.value) | 0, symbol: left.symbol ?? right.symbol };
      } else if (op === "-") {
        if (right.symbol && left.symbol) {
          left = { value: (left.value - right.value) | 0, symbol: null, difference: [left.symbol, right.symbol] };
        } else if (right.symbol) {
          throw new AsmError("invalid operands for -: an address cannot be subtracted from a number");
        } else {
          left = { value: (left.value - right.value) | 0, symbol: left.symbol };
        }
      } else {
        const a = need(left, op);
        const b = need(right, op);
        const result = { "==": a === b, "!=": a !== b, "<": a < b, ">": a > b, "<=": a <= b, ">=": a >= b }[op];
        left = abs(result ? -1 : 0);
      }
    }
    return left;
  };
  const result = additive();
  if (pos !== tokens.length) {
    throw new AsmError(`junk at end of expression: \`${tokens.slice(pos).join(" ")}'`);
  }
  return result;
}

/** A constant expression from the equates of the unit, evaluated now (directive arguments). */
function constant(tokens, unit, line) {
  const v = evaluate(tokens, (name) => {
    const equate = unit.equates.get(name);
    if (equate) {
      return { value: constant(equate.tokens, unit, line), symbol: null };
    }
    throw new AsmError(`non-constant expression in directive: \`${name}'`);
  });
  if (v.symbol) {
    throw new AsmError("non-constant expression in directive");
  }
  return v.value;
}

// ---------------------------------------------------------------------------
// Instructions
// ---------------------------------------------------------------------------

function parseMnemonic(word) {
  let m = word.toLowerCase();
  let width = null;
  const qualifier = /\.(w|n)$/.exec(m);
  if (qualifier) {
    width = qualifier[1];
    m = m.slice(0, -2);
  }
  const it = /^it([te]{0,3})$/.exec(m);
  if (it) {
    return { base: "it", s: false, cond: "al", pattern: it[1], width };
  }
  for (const [base, takesS] of MNEMONICS) {
    if (!m.startsWith(base)) {
      continue;
    }
    let rest = m.slice(base.length);
    let s = false;
    if (takesS && rest.startsWith("s") && (rest.length === 1 || CONDITIONS[rest.slice(1)])) {
      s = true;
      rest = rest.slice(1);
    }
    if (rest === "") {
      return { base, s, cond: "al", width };
    }
    if (CONDITIONS[rest] && rest !== "al") {
      return { base, s, cond: rest, width };
    }
    if (rest === "al") {
      return { base, s, cond: "al", width };
    }
  }
  return null;
}

function parseInstruction(statement, line) {
  const space = statement.search(/\s/);
  const word = space < 0 ? statement : statement.slice(0, space);
  const rest = space < 0 ? "" : statement.slice(space + 1).trim();
  const mnemonic = parseMnemonic(word);
  if (!mnemonic) {
    throw new AsmError(`bad instruction \`${statement}'`);
  }
  const instruction = { ...mnemonic, operands: splitOperands(rest), line, text: statement };
  if (mnemonic.base === "it") {
    const first = instruction.operands[0]?.toLowerCase();
    if (!CONDITIONS[first] || first === "al") {
      throw new AsmError(`bad instruction \`${statement}'`);
    }
    instruction.it = [first, ...[...mnemonic.pattern].map((x) => (x === "t" ? first : INVERSE[first]))];
  }
  return instruction;
}

function registerNumber(text) {
  const t = text.trim().toLowerCase();
  const m = /^r(\d{1,2})$/.exec(t);
  if (m && Number(m[1]) <= 15) {
    return Number(m[1]);
  }
  return REGISTER_ALIASES[t] ?? null;
}

const REG_JS = ["$R0", "$R1", "$R2", "$R3", "$R4", "$R5", "$R6", "$R7", "$R8", "$R9", "$R10", "$R11", "$R12", "$sp", "$LR", null];

// ---------------------------------------------------------------------------
// Linking and code generation
// ---------------------------------------------------------------------------

/**
 * Lays out the assembly units after the C program and turns them into
 * JavaScript. `context`:
 *   ramNext, rodataNext: free memory after C's data;
 *   cSymbol(name): { kind: "func", js, address, params, ret } or { kind: "var", address } for C's globals;
 *   error(file, line, message, origin): reports a problem.
 */
export class AssemblyProgram {
  constructor(units, context) {
    this.units = units;
    this.context = context;
    this.globals = new Map(); // name -> { unit, label }
    for (const unit of units) {
      for (const name of unit.globals) {
        if (!unit.labels.has(name)) {
          continue; // .global of a symbol defined elsewhere (C or another file)
        }
        if (this.globals.has(name)) {
          context.error(unit.file, unit.labels.get(name).line, `multiple definition of \`${name}'`, "linker");
          continue;
        }
        this.globals.set(name, { unit, label: unit.labels.get(name) });
      }
    }
  }

  /** The address of a global assembly symbol (null: none). */
  globalAddress(name) {
    const g = this.globals.get(name);
    return g ? this.labelAddress(g.unit, name) : null;
  }

  isCode(name) {
    return this.globals.get(name)?.label.section === "code";
  }

  /** Assigns addresses: code from ASM_BASE, then data. Returns { ramNext, rodataNext, rodata, dataInit } (bytes by address). */
  layout() {
    let { ramNext, rodataNext } = this.context;
    let index = 0;
    for (const unit of this.units) {
      unit.codeBase = ASM_BASE + 4 * index;
      index += unit.code.length;
    }
    if (ASM_BASE + 4 * index > ASM_LIMIT) {
      this.context.error(this.units[0]?.file, null, `the assembly code is too long for the offline edition (${index} instructions; at most ${(ASM_LIMIT - ASM_BASE) / 4})`, "linker");
    }
    for (const unit of this.units) {
      rodataNext = alignUp(rodataNext, 4);
      unit.rodataBase = rodataNext;
      rodataNext += unit.sizes.rodata;
    }
    for (const unit of this.units) {
      ramNext = alignUp(ramNext, 4);
      unit.dataBase = ramNext;
      ramNext += unit.sizes.data;
    }
    for (const unit of this.units) {
      ramNext = alignUp(ramNext, 4);
      unit.bssBase = ramNext;
      ramNext += unit.sizes.bss;
    }
    // Data bytes, with the addresses they refer to.
    const rodata = [];
    const dataInit = [];
    for (const unit of this.units) {
      for (const [name, base, out] of [["rodata", unit.rodataBase, rodata], ["data", unit.dataBase, dataInit]]) {
        const bytes = new Array(unit.sizes[name]).fill(0);
        for (const item of unit.sections[name]) {
          if (item.bytes) {
            item.bytes.forEach((b, k) => (bytes[item.offset + k] = b));
            continue;
          }
          let value = 0;
          try {
            const v = this.value(unit, item.expr, item.line);
            value = v;
          } catch (e) {
            if (!(e instanceof AsmError)) {
              throw e;
            }
            this.context.error(unit.file, item.line, e.message, "assembler");
          }
          for (let k = 0; k < item.size; k++) {
            bytes[item.offset + k] = (value >>> (8 * k)) & 0xFF;
          }
        }
        if (bytes.length) {
          out.push({ address: base, bytes });
        }
      }
    }
    return { ramNext, rodataNext, rodata, dataInit };
  }

  labelAddress(unit, name) {
    const label = unit.labels.get(name);
    if (!label) {
      return null;
    }
    switch (label.section) {
    case "code": return (unit.codeBase + 4 * label.offset + (unit.thumbFunctions.has(name) ? 1 : 0)) >>> 0;
    case "rodata": return unit.rodataBase + label.offset;
    case "data": return unit.dataBase + label.offset;
    default: return unit.bssBase + label.offset;
    }
  }

  /** Resolves a name for an expression of `unit`: equate, local label, global label, C symbol. */
  lookup(unit, name, line, at) {
    const numeric = /^(\d+)([bf])$/.exec(name);
    if (numeric && at) {
      const candidates = unit.numeric.filter((n) => n.name === numeric[1] && n.section === "code");
      const found = numeric[2] === "b"
        ? candidates.filter((n) => n.offset <= at.index).at(-1)
        : candidates.find((n) => n.offset > at.index);
      if (!found) {
        throw new AsmError(`local label \`${name}' is not defined`);
      }
      return { value: unit.codeBase + 4 * found.offset, symbol: null, code: true };
    }
    const equate = unit.equates.get(name);
    if (equate) {
      if (equate.evaluating) {
        throw new AsmError(`symbol \`${name}' is defined in terms of itself`);
      }
      equate.evaluating = true;
      try {
        return evaluate(equate.tokens, (n) => this.lookup(unit, n, line, at));
      } finally {
        equate.evaluating = false;
      }
    }
    const local = this.labelAddress(unit, name);
    if (local !== null) {
      return { value: local, symbol: null, code: unit.labels.get(name).section === "code" };
    }
    const global = this.globals.get(name);
    if (global) {
      return { value: this.labelAddress(global.unit, name), symbol: null, code: global.label.section === "code" };
    }
    const c = this.context.cSymbol(name);
    if (c) {
      return { value: c.address, symbol: null, c };
    }
    throw new AsmError(`undefined reference to \`${name}'`);
  }

  value(unit, tokens, line, at) {
    const v = evaluate(tokens, (name) => this.lookup(unit, name, line, at));
    return v.value >>> 0;
  }

  // --- JavaScript -------------------------------------------------------------

  /** The JavaScript of every unit: one dispatcher over all instructions. */
  code() {
    const out = [];
    out.push("let $R0 = 0, $R1 = 0, $R2 = 0, $R3 = 0, $R4 = 0, $R5 = 0, $R6 = 0, $R7 = 0, $R8 = 0, $R9 = 0, $R10 = 0, $R11 = 0, $R12 = 0, $LR = 0xFFFFFFFF;");
    out.push("let $N = 0, $Z = 0, $C = 0, $V = 0;");
    out.push("function $nz(r) { $N = r >>> 31; $Z = r === 0 ? 1 : 0; return r; }");
    out.push("function $add(a, b, c) { const s = a + b + c; const r = s >>> 0; $C = s > 0xFFFFFFFF ? 1 : 0; $V = ((~(a ^ b) & (a ^ r)) >>> 31); return $nz(r); }");
    out.push("function $lslc(v, n) { if (n === 0) { return v; } $C = n <= 32 ? (v >>> (32 - n)) & 1 : 0; return n >= 32 ? 0 : (v << n) >>> 0; }");
    out.push("function $lsrc(v, n) { if (n === 0) { return v; } $C = n <= 32 ? (v >>> (n - 1)) & 1 : 0; return n >= 32 ? 0 : v >>> n; }");
    out.push("function $asrc(v, n) { if (n === 0) { return v; } if (n >= 32) { $C = v >>> 31; return (v >> 31) >>> 0; } $C = (v >>> (n - 1)) & 1; return (v >> n) >>> 0; }");
    out.push("function $rorc(v, n) { if (n === 0) { return v; } n &= 31; const r = n === 0 ? v : ((v >>> n) | (v << (32 - n))) >>> 0; $C = r >>> 31; return r; }");
    out.push("function $rrxc(v) { const r = ((v >>> 1) | ($C << 31)) >>> 0; $C = v & 1; return r; }");
    out.push("function $ror(v, n) { n &= 31; return n === 0 ? v : ((v >>> n) | (v << (32 - n))) >>> 0; }");
    out.push("function $lslv(v, n) { n &= 255; return n >= 32 ? 0 : (v << n) >>> 0; }");
    out.push("function $lsrv(v, n) { n &= 255; return n >= 32 ? 0 : v >>> n; }");
    out.push("function $asrv(v, n) { n &= 255; return (v >> Math.min(n, 31)) >>> 0; }");
    out.push("function $rbit(v) { let r = 0; for (let i = 0; i < 32; i++) { r = (r << 1) | ((v >>> i) & 1); } return r >>> 0; }");
    out.push("function $rev(v) { return (((v & 0xFF) << 24) | ((v & 0xFF00) << 8) | ((v >>> 8) & 0xFF00) | (v >>> 24)) >>> 0; }");
    out.push("function $flags() { return $N | ($Z << 1) | ($C << 2) | ($V << 3); }");
    out.push("function $setFlags(f) { $N = f & 1; $Z = (f >>> 1) & 1; $C = (f >>> 2) & 1; $V = (f >>> 3) & 1; }");
    out.push("function* $asm(pc) {");
    out.push("  for (;;) {");
    out.push("    switch (pc) {");
    for (const unit of this.units) {
      for (const instruction of unit.code) {
        const address = unit.codeBase + 4 * instruction.index;
        out.push(`    case ${hex(address)}: // ${unit.file}:${instruction.line}: ${instruction.text.replace(/[\r\n]/g, " ").replace(/\*\//g, "* /")}`);
        try {
          for (const line of this.instructionCode(unit, instruction, address)) {
            out.push(`      ${line}`);
          }
        } catch (e) {
          if (!(e instanceof AsmError)) {
            throw e;
          }
          this.context.error(unit.file, instruction.line, e.message, /undefined reference/.test(e.message) ? "linker" : "assembler");
        }
      }
      // Running off the end of a unit's code: what follows in flash is not code.
      out.push(`    case ${hex(unit.codeBase + 4 * unit.code.length)}:`);
      out.push(`      $rt.badCall(${hex(unit.codeBase + 4 * unit.code.length)});`);
    }
    out.push("    default: {");
    out.push("      if (pc >= 0xFFFFFFE0) { return; } // lr from C (0xFFFFFFFF) or an exception (0xFFFFFFF9): back to JavaScript");
    out.push("      const f = $functions.get((pc | 1) >>> 0);");
    out.push("      if (f) { const $ret = $LR; $R0 = $toRegister(yield* f($R0, $R1, $R2, $R3)); pc = ($ret & ~1) >>> 0; continue; }");
    out.push("      $rt.badCall(pc);");
    out.push("      return;");
    out.push("    }");
    out.push("    }");
    out.push("  }");
    out.push("}");
    out.push("function $toRegister(v) { return typeof v === \"number\" ? v >>> 0 : typeof v === \"bigint\" ? Number(BigInt.asUintN(32, v)) : 0; }");
    return out.join("\n");
  }

  instructionCode(unit, ins, address) {
    const next = address + 4;
    const ops = ins.operands;
    const reg = (n, write = false) => {
      const r = registerNumber(ops[n] ?? "");
      if (r === null) {
        throw new AsmError(`ARM register expected -- \`${ins.text}'`);
      }
      if (r === 15) {
        if (write) {
          return null; // writes to pc are jumps, handled by the caller
        }
        return hex(address + 4);
      }
      return REG_JS[r];
    };
    const isReg = (n) => ops[n] !== undefined && registerNumber(ops[n]) !== null;
    const imm = (n) => {
      const text = ops[n];
      if (text === undefined) {
        throw new AsmError(`missing operand -- \`${ins.text}'`);
      }
      return this.value(unit, tokenize(text.replace(/^#/, "")), ins.line, ins) >>> 0;
    };
    const lines = ["$c += 1;"];
    const body = [];
    const cond = CONDITIONS[ins.cond];
    const branch = (targetJs) => [`pc = (${targetJs}) >>> 0;`, "if ($c >= $lim) { yield* $poll(); }", "continue;"];
    /** Operand 2 from operand n on: { js, carry: JS that sets C for a flag-setting logical op, or "" }. */
    const operand2 = (n, flags) => {
      if (!isReg(n)) {
        const v = imm(n);
        return { js: hex(v), value: v, carry: "" };
      }
      const rm = reg(n);
      const shift = ops[n + 1];
      if (shift === undefined) {
        return { js: rm, carry: "" };
      }
      const m = /^(lsl|lsr|asr|ror|rrx)\s*(.*)$/i.exec(shift.trim());
      if (!m) {
        throw new AsmError(`shift expression expected -- \`${ins.text}'`);
      }
      const kind = m[1].toLowerCase();
      if (kind === "rrx") {
        return flags ? { js: `$rrxc(${rm})`, carry: "" } : { js: `((${rm} >>> 1) | ($C << 31)) >>> 0`, carry: "" };
      }
      const amountText = m[2].trim();
      if (registerNumber(amountText) !== null) {
        throw new AsmError(`shift by register is not allowed here in Thumb-2 -- \`${ins.text}'`);
      }
      const amount = this.value(unit, tokenize(amountText.replace(/^#/, "")), ins.line, ins);
      if (amount < 0 || amount > 32) {
        throw new AsmError(`shift out of range -- \`${ins.text}'`);
      }
      if (flags) {
        return { js: `$${kind}c(${rm}, ${amount})`, carry: "" };
      }
      return { js: { lsl: `((${rm} << ${amount}) >>> 0)`, lsr: `$lsrv(${rm}, ${amount})`, asr: `$asrv(${rm}, ${amount})`, ror: `$ror(${rm}, ${amount})` }[kind], carry: "" };
    };
    const writeRd = (r, js) => {
      if (r === 15) {
        return [`{ const $t = ${js}; ${branch("$t & ~1").join(" ")} }`];
      }
      return [`${REG_JS[r]} = ${js};`];
    };
    const rdNumber = () => {
      const r = registerNumber(ops[0] ?? "");
      if (r === null) {
        throw new AsmError(`ARM register expected -- \`${ins.text}'`);
      }
      return r;
    };
    const checkImmediate = (op, value) => {
      if (!fitsThumb(op, value)) {
        throw new AsmError(`invalid constant (${(value >>> 0).toString(16)}) after fixup`);
      }
    };

    switch (ins.base) {
    case "it":
    case "nop": case "sev": case "yield": case "dsb": case "dmb": case "isb":
      break;
    case "wfi": case "wfe":
      body.push("yield* $wfi();");
      break;
    case "cpsie": case "cpsid": {
      const what = (ops[0] ?? "").toLowerCase();
      if (what.includes("i")) {
        body.push(`$cpu.primask = ${ins.base === "cpsid" ? 1 : 0};`);
      }
      if (what.includes("f")) {
        body.push(`$cpu.faultmask = ${ins.base === "cpsid" ? 1 : 0};`);
      }
      break;
    }
    case "mrs": {
      const special = (ops[1] ?? "").toLowerCase();
      const value = { primask: "$cpu.primask", basepri: "$cpu.basepri", faultmask: "$cpu.faultmask", apsr: "(($N << 31) | ($Z << 30) | ($C << 29) | ($V << 28)) >>> 0", msp: "$sp", psp: "$sp", control: "0" }[special];
      if (value === undefined) {
        throw new AsmError(`unsupported special register \`${ops[1]}' -- \`${ins.text}'`);
      }
      body.push(`${reg(0, true)} = ${value} >>> 0;`);
      break;
    }
    case "msr": {
      const special = (ops[0] ?? "").toLowerCase().replace(/_nzcvq?$/, "");
      const target = { primask: "$cpu.primask", basepri: "$cpu.basepri", faultmask: "$cpu.faultmask", msp: "$sp" }[special];
      if (special === "apsr") {
        body.push(`{ const v = ${reg(1)}; $N = v >>> 31; $Z = (v >>> 30) & 1; $C = (v >>> 29) & 1; $V = (v >>> 28) & 1; }`);
      } else if (target) {
        body.push(`${target} = ${reg(1)};`);
      } else {
        throw new AsmError(`unsupported special register \`${ops[0]}' -- \`${ins.text}'`);
      }
      break;
    }
    case "bkpt": case "udf": case "svc":
      throw new AsmError(`${ins.base.toUpperCase()} is not supported in the offline edition`);

    // --- Moves and data processing ---
    case "mov": case "mvn": {
      const rd = rdNumber();
      if (!isReg(1)) {
        const v = imm(1);
        checkImmediate(ins.base, v);
      }
      const op = operand2(1, ins.s);
      let js = ins.base === "mvn" ? `(~${op.js}) >>> 0` : op.js;
      if (ins.s) {
        js = `$nz(${js})`;
      }
      body.push(...writeRd(rd, js));
      break;
    }
    case "movw":
      body.push(...writeRd(rdNumber(), hex(imm(1) & 0xFFFF)));
      break;
    case "movt":
      body.push(`${reg(0)} = ((${reg(0)} & 0xFFFF) | ${hex((imm(1) & 0xFFFF) << 16)}) >>> 0;`);
      break;
    case "add": case "adc": case "sub": case "sbc": case "rsb":
    case "and": case "orr": case "eor": case "bic": case "orn": {
      const rd = rdNumber();
      const three = ops.length >= 3 && (isReg(1) || registerNumber(ops[1]) !== null) && !/^(lsl|lsr|asr|ror|rrx)/i.test(ops[2]);
      const rn = three ? reg(1) : reg(0);
      const first = three ? 2 : 1;
      if (!isReg(first)) {
        checkImmediate(ins.base, imm(first));
      }
      const op = operand2(first, ins.s && ["and", "orr", "eor", "bic", "orn"].includes(ins.base));
      const b = op.js;
      let js;
      if (ins.s) {
        js = {
          add: `$add(${rn}, ${b}, 0)`, adc: `$add(${rn}, ${b}, $C)`, sub: `$add(${rn}, (~${b}) >>> 0, 1)`, sbc: `$add(${rn}, (~${b}) >>> 0, $C)`,
          rsb: `$add(${b}, (~${rn}) >>> 0, 1)`, and: `$nz((${rn} & ${b}) >>> 0)`, orr: `$nz((${rn} | ${b}) >>> 0)`, eor: `$nz((${rn} ^ ${b}) >>> 0)`,
          bic: `$nz((${rn} & ~${b}) >>> 0)`, orn: `$nz((${rn} | ~${b}) >>> 0)`,
        }[ins.base];
      } else {
        js = {
          add: `(${rn} + ${b}) >>> 0`, adc: `(${rn} + ${b} + $C) >>> 0`, sub: `(${rn} - ${b}) >>> 0`, sbc: `(${rn} - ${b} - 1 + $C) >>> 0`,
          rsb: `(${b} - ${rn}) >>> 0`, and: `(${rn} & ${b}) >>> 0`, orr: `(${rn} | ${b}) >>> 0`, eor: `(${rn} ^ ${b}) >>> 0`,
          bic: `(${rn} & ~${b}) >>> 0`, orn: `(${rn} | ~${b}) >>> 0`,
        }[ins.base];
      }
      body.push(...writeRd(rd, js));
      break;
    }
    case "neg":
      body.push(...writeRd(rdNumber(), ins.s ? `$add(0, (~${reg(ops.length > 1 ? 1 : 0)}) >>> 0, 1)` : `(0 - ${reg(ops.length > 1 ? 1 : 0)}) >>> 0`));
      break;
    case "cmp": case "cmn": case "tst": case "teq": {
      const rn = reg(0);
      if (!isReg(1)) {
        checkImmediate(ins.base, imm(1));
      }
      const op = operand2(1, ins.base === "tst" || ins.base === "teq");
      body.push({
        cmp: `$add(${rn}, (~${op.js}) >>> 0, 1);`, cmn: `$add(${rn}, ${op.js}, 0);`,
        tst: `$nz((${rn} & ${op.js}) >>> 0);`, teq: `$nz((${rn} ^ ${op.js}) >>> 0);`,
      }[ins.base]);
      break;
    }
    case "lsl": case "lsr": case "asr": case "ror": {
      const rd = rdNumber();
      const rm = ops.length >= 3 ? reg(1) : reg(0);
      const amountOperand = ops.length >= 3 ? 2 : 1;
      let js;
      if (isReg(amountOperand)) {
        const rs = reg(amountOperand);
        js = ins.s
          ? { lsl: `$lslc(${rm}, ${rs} & 255)`, lsr: `$lsrc(${rm}, ${rs} & 255)`, asr: `$asrc(${rm}, ${rs} & 255)`, ror: `$rorc(${rm}, ${rs} & 255)` }[ins.base]
          : { lsl: `$lslv(${rm}, ${rs})`, lsr: `$lsrv(${rm}, ${rs})`, asr: `$asrv(${rm}, ${rs})`, ror: `$ror(${rm}, ${rs})` }[ins.base];
      } else {
        const n = imm(amountOperand);
        if (n > 32 || (ins.base === "lsl" && n > 31)) {
          throw new AsmError(`shift out of range -- \`${ins.text}'`);
        }
        js = ins.s
          ? `$${ins.base}c(${rm}, ${n})`
          : { lsl: `((${rm} << ${n}) >>> 0)`, lsr: `$lsrv(${rm}, ${n})`, asr: `$asrv(${rm}, ${n})`, ror: `$ror(${rm}, ${n})` }[ins.base];
      }
      body.push(...writeRd(rd, ins.s ? `$nz(${js})` : js));
      break;
    }
    case "rrx":
      body.push(...writeRd(rdNumber(), ins.s ? `$nz($rrxc(${reg(1)}))` : `((${reg(1)} >>> 1) | ($C << 31)) >>> 0`));
      break;
    case "mul": {
      const a = ops.length >= 3 ? reg(1) : reg(0);
      const b = ops.length >= 3 ? reg(2) : reg(1);
      body.push(...writeRd(rdNumber(), ins.s ? `$nz(Math.imul(${a}, ${b}) >>> 0)` : `Math.imul(${a}, ${b}) >>> 0`));
      break;
    }
    case "mla":
      body.push(`${reg(0)} = (Math.imul(${reg(1)}, ${reg(2)}) + ${reg(3)}) >>> 0;`);
      break;
    case "mls":
      body.push(`${reg(0)} = (${reg(3)} - Math.imul(${reg(1)}, ${reg(2)})) >>> 0;`);
      break;
    case "udiv": case "sdiv": {
      const a = ops.length >= 3 ? reg(1) : reg(0);
      const b = ops.length >= 3 ? reg(2) : reg(1);
      body.push(`${reg(0)} = ${ins.base === "udiv" ? `$divu(${a}, ${b})` : `$divs(${a} | 0, ${b} | 0) >>> 0`};`);
      break;
    }
    case "umull": case "smull": case "umlal": case "smlal": {
      const signed = ins.base.startsWith("s");
      const product = signed ? `BigInt(${reg(2)} | 0) * BigInt(${reg(3)} | 0)` : `BigInt(${reg(2)}) * BigInt(${reg(3)})`;
      const accumulate = ins.base.endsWith("lal") ? ` + ((BigInt(${reg(1)}) << 32n) | BigInt(${reg(0)}))` : "";
      body.push(`{ const p = BigInt.asUintN(64, ${product}${accumulate}); ${reg(0)} = Number(p & 0xFFFFFFFFn); ${reg(1)} = Number(p >> 32n); }`);
      break;
    }
    case "sxtb": body.push(`${reg(0)} = ((${reg(1)} << 24) >> 24) >>> 0;`); break;
    case "sxth": body.push(`${reg(0)} = ((${reg(1)} << 16) >> 16) >>> 0;`); break;
    case "uxtb": body.push(`${reg(0)} = ${reg(1)} & 0xFF;`); break;
    case "uxth": body.push(`${reg(0)} = ${reg(1)} & 0xFFFF;`); break;
    case "clz": body.push(`${reg(0)} = Math.clz32(${reg(1)});`); break;
    case "rbit": body.push(`${reg(0)} = $rbit(${reg(1)});`); break;
    case "rev": body.push(`${reg(0)} = $rev(${reg(1)});`); break;
    case "rev16": body.push(`{ const v = ${reg(1)}; ${reg(0)} = (((v & 0x00FF00FF) << 8) | ((v >>> 8) & 0x00FF00FF)) >>> 0; }`); break;
    case "revsh": body.push(`{ const v = ${reg(1)}; ${reg(0)} = ((((v & 0xFF) << 24) >> 16) | ((v >>> 8) & 0xFF)) >>> 0; }`); break;
    case "bfc": {
      const lsb = imm(1);
      const width = imm(2);
      const mask = width >= 32 ? 0xFFFFFFFF : ((2 ** width - 1) * 2 ** lsb) >>> 0;
      body.push(`${reg(0)} = (${reg(0)} & ${hex(~mask >>> 0)}) >>> 0;`);
      break;
    }
    case "bfi": {
      const lsb = imm(2);
      const width = imm(3);
      const mask = width >= 32 ? 0xFFFFFFFF : ((2 ** width - 1) * 2 ** lsb) >>> 0;
      body.push(`${reg(0)} = ((${reg(0)} & ${hex(~mask >>> 0)}) | ((${reg(1)} << ${lsb}) & ${hex(mask)})) >>> 0;`);
      break;
    }
    case "ubfx": case "sbfx": {
      const lsb = imm(2);
      const width = imm(3);
      if (width < 1 || lsb + width > 32) {
        throw new AsmError(`bit-field extends past end of register -- \`${ins.text}'`);
      }
      body.push(ins.base === "ubfx"
        ? `${reg(0)} = ${width === 32 ? reg(1) : `(${reg(1)} >>> ${lsb}) & ${hex(2 ** width - 1)}`};`
        : `${reg(0)} = ((${reg(1)} << ${32 - lsb - width}) >> ${32 - width}) >>> 0;`);
      break;
    }

    // --- Loads and stores ---
    case "adr": {
      const target = this.value(unit, tokenize(ops[1] ?? ""), ins.line, ins);
      body.push(`${reg(0)} = ${hex(target)};`);
      break;
    }
    case "ldr": case "ldrb": case "ldrh": case "ldrsb": case "ldrsh":
    case "str": case "strb": case "strh": {
      const load = ins.base.startsWith("ldr");
      const kind = ins.base.slice(3) || "";
      const read = { "": "$r32", b: "$r8", h: "$r16", sb: "$rs8", sh: "$rs16" }[kind];
      const write = { "": "$w32", b: "$w8", h: "$w16" }[kind];
      const rt = registerNumber(ops[0] ?? "");
      if (rt === null) {
        throw new AsmError(`ARM register expected -- \`${ins.text}'`);
      }
      const second = ops[1] ?? "";
      if (load && second.startsWith("=")) {
        const v = this.value(unit, tokenize(second.slice(1)), ins.line, ins);
        body.push(...writeRd(rt, hex(v)));
        break;
      }
      if (!second.startsWith("[")) {
        if (!load) {
          throw new AsmError(`invalid addressing mode -- \`${ins.text}'`);
        }
        const target = this.value(unit, tokenize(second), ins.line, ins);
        body.push(...writeRd(rt, `${read}(${hex(target)}) >>> 0`));
        break;
      }
      const { setup, address, after } = this.memoryOperand(ops, 1, ins, unit);
      const place = this.context.position(unit.file, ins.line);
      body.push(...setup);
      if (load) {
        body.push(...(rt === 15 ? [`{ const $t = ${read}(${address}, ${place}); ${after.join(" ")} ${branch("$t & ~1").join(" ")} }`] : [`${REG_JS[rt]} = ${read}(${address}, ${place}) >>> 0;`, ...after]));
      } else {
        body.push(`${write}(${address}, ${rt === 15 ? hex(address + 4) : REG_JS[rt]}, ${place});`, ...after);
      }
      break;
    }
    case "ldrd": case "strd": {
      const r1 = reg(0);
      const r2 = reg(1);
      const { setup, address, after } = this.memoryOperand(ops, 2, ins, unit);
      body.push(...setup, `{ const $a = ${address};`);
      body.push(ins.base === "ldrd" ? `${r1} = $r32($a); ${r2} = $r32(($a + 4) >>> 0); }` : `$w32($a, ${r1}); $w32(($a + 4) >>> 0, ${r2}); }`, ...after);
      break;
    }
    case "push": case "pop":
    case "ldm": case "ldmia": case "ldmfd": case "ldmdb": case "ldmea":
    case "stm": case "stmia": case "stmea": case "stmdb": case "stmfd": {
      const stack = ins.base === "push" || ins.base === "pop";
      const list = registerList(stack ? ops[0] : ops[1], ins);
      const baseText = stack ? "sp!" : ops[0] ?? "";
      const writeback = baseText.trim().endsWith("!");
      const base = registerNumber(baseText.replace("!", ""));
      if (base === null) {
        throw new AsmError(`ARM register expected -- \`${ins.text}'`);
      }
      const load = ins.base === "pop" || ins.base.startsWith("ldm");
      const before = ins.base === "push" || ins.base === "stmdb" || ins.base === "stmfd" || ins.base === "ldmdb" || ins.base === "ldmea";
      const n = list.length;
      const b = REG_JS[base];
      body.push(`{ const $a = (${b} ${before ? "-" : "+"} ${before ? 4 * n : 0}) >>> 0;`);
      list.forEach((r, k) => {
        const at = `($a + ${4 * k}) >>> 0`;
        if (load) {
          body.push(r === 15 ? `  const $pcv = $r32(${at});` : `  ${REG_JS[r]} = $r32(${at});`);
        } else {
          body.push(`  $w32(${at}, ${r === 15 ? hex(address + 4) : REG_JS[r]});`);
        }
      });
      if (writeback && !(load && list.includes(base))) {
        body.push(`  ${b} = (${b} ${before ? "-" : "+"} ${4 * n}) >>> 0;`);
      }
      if (base === 13 && !load) {
        body.push("  if ($sp < $stackLimit) { $rt.stackOverflow($sp); }");
      }
      if (load && list.includes(15)) {
        body.push(`  ${branch("$pcv & ~1").join(" ")}`);
      }
      body.push("}");
      break;
    }

    // --- Branches ---
    case "b": {
      const target = this.branchTarget(unit, ops[0], ins);
      if (target.c) {
        // A tail call into C: it returns to lr.
        body.push(`{ const $ret = $LR; ${this.cCall(target.c).join(" ")} pc = ($ret & ~1) >>> 0; continue; }`);
      } else {
        body.push(...branch(hex(target.address & ~1)));
      }
      break;
    }
    case "bl": {
      const target = this.branchTarget(unit, ops[0], ins);
      if (target.c) {
        body.push(`$LR = ${hex(next | 1)};`, ...this.cCall(target.c));
      } else {
        body.push(`$LR = ${hex(next | 1)};`, ...branch(hex(target.address & ~1)));
      }
      break;
    }
    case "bx":
      body.push(...branch(`${reg(0)} & ~1`));
      break;
    case "blx": {
      if (!isReg(0)) {
        const target = this.branchTarget(unit, ops[0], ins);
        body.push(`$LR = ${hex(next | 1)};`, ...(target.c ? this.cCall(target.c) : branch(hex(target.address & ~1))));
        break;
      }
      const rm = reg(0);
      body.push(`{ const $t = ${rm}; $LR = ${hex(next | 1)};`);
      body.push(`  ${branch("$t & ~1").join(" ")}`);
      body.push("}");
      break;
    }
    case "cbz": case "cbnz": {
      const target = this.branchTarget(unit, ops[1], ins);
      if (target.c || target.address < address) {
        throw new AsmError(`branch out of range -- \`${ins.text}'`);
      }
      body.push(`if (${reg(0)} ${ins.base === "cbz" ? "===" : "!=="} 0) { ${branch(hex(target.address & ~1)).join(" ")} }`);
      break;
    }
    default:
      throw new AsmError(`bad instruction \`${ins.text}'`);
    }
    if (ins.cond !== "al" && ins.base !== "it") {
      return [...lines, `if (${cond}) {`, ...body.map((l) => `  ${l}`), "}"];
    }
    return [...lines, ...body];
  }

  /** `[Rn]`, `[Rn, #off]`, `[Rn, #off]!`, `[Rn, Rm{, LSL #n}]`, and post-index `[Rn], #off`. */
  memoryOperand(ops, n, ins, unit) {
    const text = ops[n].trim();
    const m = /^\[([^\]]*)\](!?)$/.exec(text);
    if (!m) {
      throw new AsmError(`invalid addressing mode -- \`${ins.text}'`);
    }
    const parts = splitOperands(m[1]);
    const base = registerNumber(parts[0]);
    if (base === null) {
      throw new AsmError(`ARM register expected -- \`${ins.text}'`);
    }
    const rn = base === 15 ? null : REG_JS[base];
    if (rn === null) {
      throw new AsmError(`PC-relative addressing is not supported in the offline edition; use a label -- \`${ins.text}'`);
    }
    let offset = "0";
    if (parts.length >= 2) {
      const rm = registerNumber(parts[1].replace(/^[+-]/, ""));
      if (rm !== null) {
        let shift = 0;
        if (parts[2]) {
          const s = /^lsl\s*#?\s*(.+)$/i.exec(parts[2]);
          if (!s) {
            throw new AsmError(`invalid shift -- \`${ins.text}'`);
          }
          shift = this.value(unit, tokenize(s[1]), ins.line, ins);
          if (shift > 3) {
            throw new AsmError(`shift out of range -- \`${ins.text}'`);
          }
        }
        offset = `(${REG_JS[rm]} << ${shift})`;
      } else {
        const v = this.value(unit, tokenize(parts[1].replace(/^#/, "")), ins.line, ins) | 0;
        offset = String(v);
      }
    }
    const post = ops[n + 1];
    if (post !== undefined) {
      const v = this.value(unit, tokenize(post.replace(/^#/, "")), ins.line, ins) | 0;
      return { setup: [], address: rn, after: [`${rn} = (${rn} + ${v}) >>> 0;`] };
    }
    if (m[2] === "!") {
      return { setup: [`${rn} = (${rn} + ${offset}) >>> 0;`], address: rn, after: [] };
    }
    return { setup: [], address: offset === "0" ? rn : `(${rn} + ${offset}) >>> 0`, after: [] };
  }

  branchTarget(unit, text, ins) {
    if (text === undefined) {
      throw new AsmError(`missing operand -- \`${ins.text}'`);
    }
    const tokens = tokenize(text.trim());
    if (tokens.length === 1 && !/^\d+[bf]$/.test(tokens[0])) {
      const name = tokens[0];
      if (!unit.equates.has(name) && unit.labels.get(name)?.section !== "code" && !this.isCode(name)) {
        const c = this.context.cSymbol(name);
        if (c?.kind === "func") {
          return { c };
        }
      }
    }
    const v = evaluate(tokens, (name) => this.lookup(unit, name, ins.line, ins));
    return { address: v.value >>> 0 };
  }

  /** r0-r3 as the arguments of a C function, converted to its parameter types. */
  cArguments(c) {
    if (c.params.length > 4 || c.variadic) {
      throw new AsmError(`calling ${c.name}() from assembly: functions with more than 4 or variable arguments are not supported in the offline edition`);
    }
    return c.params.map((type, k) => {
      const r = `$R${k}`;
      if (type.k === "float" || type.size === 8 || type.k === "struct" || type.k === "union") {
        throw new AsmError(`calling ${c.name}() from assembly: ${type.k === "float" ? "floating-point" : "64-bit or struct"} arguments are not supported in the offline edition`);
      }
      if (type.k === "int" && type.size < 4) {
        return type.signed ? `((${r} << ${32 - 8 * type.size}) >> ${32 - 8 * type.size})` : `(${r} & ${hex(2 ** (8 * type.size) - 1)})`;
      }
      return type.k === "int" && type.signed ? `(${r} | 0)` : r;
    }).join(", ");
  }

  cCall(c) {
    const call = `yield* ${c.js}(${this.cArguments(c)})`;
    if (c.ret.k === "void") {
      return [`${call};`];
    }
    if (c.ret.k === "float" || c.ret.size === 8) {
      throw new AsmError(`calling ${c.name}() from assembly: its ${c.ret.k === "float" ? "floating-point" : "64-bit"} result is not supported in the offline edition`);
    }
    return [`$R0 = $toRegister(${call});`];
  }
}

function registerList(text, ins) {
  const m = /^\{(.*)\}$/.exec((text ?? "").trim());
  if (!m) {
    throw new AsmError(`expected { -- \`${ins.text}'`);
  }
  const list = new Set();
  for (const part of m[1].split(",")) {
    const range = part.split("-").map((x) => registerNumber(x));
    if (range.some((r) => r === null)) {
      throw new AsmError(`ARM register expected -- \`${ins.text}'`);
    }
    for (let r = range[0]; r <= (range[1] ?? range[0]); r++) {
      list.add(r);
    }
  }
  return [...list].sort((a, b) => a - b);
}

/** Can GNU as encode this constant for this instruction (Thumb-2 modified immediate, or what it converts to)? */
function fitsThumb(op, value) {
  const v = value >>> 0;
  const neg = (-value) >>> 0;
  const inv = (~value) >>> 0;
  switch (op) {
  case "mov": return modifiedImmediate(v) || v <= 0xFFFF || modifiedImmediate(inv);
  case "mvn": return modifiedImmediate(v) || modifiedImmediate(inv);
  case "add": case "sub": return modifiedImmediate(v) || modifiedImmediate(neg) || v <= 0xFFF || neg <= 0xFFF;
  case "cmp": case "cmn": case "adc": case "sbc": return modifiedImmediate(v) || modifiedImmediate(neg) || (op.length === 3 && modifiedImmediate(inv));
  case "and": case "bic": case "orr": case "orn": return modifiedImmediate(v) || modifiedImmediate(inv);
  default: return modifiedImmediate(v);
  }
}

function modifiedImmediate(v) {
  if (v <= 0xFF) {
    return true;
  }
  const b = v & 0xFF;
  if (v === ((b << 16) | b) >>> 0 || v === (((b << 24) | (b << 8)) >>> 0 && (v & 0xFF) === 0 && ((v >>> 8) & 0xFF) === ((v >>> 24) & 0xFF) && ((v >>> 16) & 0xFF) === 0) || v === ((b * 0x01010101) >>> 0)) {
    return true;
  }
  if (((v >>> 8) & 0xFF) === ((v >>> 24) & 0xFF) && (v & 0xFF) === 0 && ((v >>> 16) & 0xFF) === 0) {
    return true;
  }
  for (let rot = 8; rot < 32; rot++) {
    const unrotated = ((v << rot) | (v >>> (32 - rot))) >>> 0;
    if (unrotated <= 0xFF && unrotated >= 0x80) {
      return true;
    }
  }
  return false;
}

function alignUp(value, n) {
  return Math.ceil(value / n) * n;
}

export { AsmError };
