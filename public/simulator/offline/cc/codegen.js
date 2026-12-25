/*
 * TM4C123 Simulator — offline edition: JavaScript code generation.
 *
 * Original project code. Turns the typed syntax tree into one JavaScript
 * function body. Every C function becomes a generator. At every loop head
 * the program checks its instruction count against a limit the machine sets
 * (the end of the time slice, the next timer event, or 0 when an interrupt
 * can be taken); past it, `$poll` lets the machine fire due events, runs
 * interrupt handlers by priority, and yields to the page when the slice is
 * used up, so a firmware `while (1)` never blocks the page.
 *
 * Memory is the simulated address space: globals in SRAM (0x20000000),
 * string literals and const data in flash, the stack below 0x20008000, and
 * every access to a register address goes to the peripheral models.
 * Scalar locals whose address is never taken live in JavaScript variables.
 *
 * An access through a pointer also passes the place in the source it is
 * written at (an index into `positions`), so that the machine can say which
 * line used a register it does not model. It costs no simulated time.
 *
 * Timing: `$c` counts instructions, estimated per C construct from what
 * arm-none-eabi-gcc -O0 emits for a Cortex-M4 (a load or store per variable
 * access, one instruction per operator, compare and branch per condition,
 * prologue and epilogue per call). Virtual time = instructions / MIPS, the
 * same rate the Renode model uses (1.5 clocks per instruction). This is an
 * estimate, not a cycle count.
 */
import { LIBRARY, NO_CONSOLE } from "../libc.js";
import { ASM_BASE, ASM_LIMIT } from "./asm.js";
import { flattenMembers } from "./parser.js";
import { T, isFloat, isInteger, isPointer, typeName } from "./types.js";

export const RAM_BASE = 0x20000000;
export const RAM_SIZE = 0x8000;
export const STACK_TOP = RAM_BASE + RAM_SIZE;
export const FLASH_SIZE = 0x40000;
const FUNCTION_BASE = 0x00000400;
const RODATA_BASE = 0x00010000;

const COMPARISONS = new Set(["<", ">", "<=", ">=", "==", "!="]);
/** The type of a JavaScript number that may be outside every C integer range (a sum before wrapping). */
const UNNORMALIZED = Object.freeze({ k: "int", size: 6, signed: true });

export function generate(program, diagnostics) {
  return new Generator(program, diagnostics).run();
}

class Generator {
  constructor(program, diagnostics) {
    this.program = program;
    this.diagnostics = diagnostics;
    this.lines = [];
    this.rodata = []; // { address, bytes }
    this.stringAddresses = new Map();
    this.rodataNext = RODATA_BASE;
    this.ramNext = RAM_BASE;
    this.functionAddresses = new Map();
    this.positions = [null]; // { file, line } of each place that can reach a register; 0 is "none"
    this.positionNumbers = new Map();
  }

  /** The number of a place in the source, for the machine's messages. */
  position(file, line) {
    const key = `${file}:${line}`;
    if (!this.positionNumbers.has(key)) {
      this.positionNumbers.set(key, this.positions.push({ file, line }) - 1);
    }
    return this.positionNumbers.get(key);
  }

  /** The place of a dereference that may be a register's; 0 for the program's own variables and strings. */
  placeOf(lv) {
    let p = lv.op === "deref" ? lv.ptr : null;
    while (p && ["ptradd", "offset", "cast"].includes(p.op)) {
      p = p.op === "ptradd" ? p.p : p.op === "offset" ? p.base : p.arg;
    }
    return p && p.op !== "addr" && p.op !== "str" && lv.token?.line ? this.position(lv.token.file, lv.token.line) : 0;
  }

  error(token, message) {
    this.diagnostics.push({ file: token?.file ?? null, line: token?.line ?? null, column: token?.column ?? null, severity: "error", message, origin: "compiler" });
  }

  run() {
    const { functions, globals, strings } = this.program;
    functions.forEach((fn, n) => this.functionAddresses.set(fn, (FUNCTION_BASE + n * 0x40) | 1));
    for (const node of strings) {
      this.stringAddress(node);
    }
    const dataInit = [];
    for (const sym of globals) {
      const size = Math.max(1, sym.type.size);
      const inFlash = sym.type.const && sym.init;
      if (inFlash) {
        this.rodataNext = align(this.rodataNext, Math.max(4, sym.type.align));
        sym.address = this.rodataNext;
        this.rodataNext += size;
      } else {
        this.ramNext = align(this.ramNext, Math.max(4, sym.type.align));
        sym.address = this.ramNext;
        this.ramNext += size;
      }
      if (sym.init) {
        dataInit.push(sym);
      }
    }
    const asm = this.program.assembly;
    if (asm) {
      this.layOutAssembly(asm);
    }
    this.dataEnd = this.ramNext;
    this.stackLimit = align(this.ramNext, 8);
    if (this.dataEnd > STACK_TOP - 1024) {
      this.error(globals[globals.length - 1]?.token, `region 'SRAM' overflowed: global variables need ${this.dataEnd - RAM_BASE} bytes of the 32 KB`);
    }

    const out = this.lines;
    out.push("\"use strict\";");
    out.push("const { r8: $r8, rs8: $rs8, r16: $r16, rs16: $rs16, r32: $r32, rs32: $rs32, r64: $r64, rs64: $rs64, rf32: $rf32, rf64: $rf64, w8: $w8, w16: $w16, w32: $w32, w64: $w64, wf32: $wf32, wf64: $wf64, copy: $copy, fill: $fill } = $rt.memory;");
    out.push("const { divs: $divs, divu: $divu, rems: $rems, remu: $remu, shl: $shl, sar: $sar, shr: $shr, f2i: $f2i, f2l: $f2l, div64: $div64, rem64: $rem64, shl64: $shl64, shr64: $shr64 } = $rt.ops;");
    out.push("const $cpu = $rt.cpu;");
    out.push("const $lib = $rt.lib;"); // the C library functions the compiler provides (libc.js)
    out.push(`let $c = 0, $lim = 0, $sp = ${hex(STACK_TOP)};`);
    out.push(`const $stackLimit = ${hex(this.stackLimit)};`);
    for (const fn of functions) {
      this.functionCode(fn);
    }
    out.push(`const $functions = new Map([${functions.map((fn) => `[${hex(this.functionAddresses.get(fn))}, ${fname(fn)}]`).join(", ")}]);`);
    if (asm) {
      out.push(asm.code());
      // A C call into assembly (AAPCS): arguments in r0-r3, the result in r0; lr 0xFFFFFFFF marks the return to C.
      out.push("function* $asmCall(a, a0 = 0, a1 = 0, a2 = 0, a3 = 0) { $R0 = $toRegister(a0); $R1 = $toRegister(a1); $R2 = $toRegister(a2); $R3 = $toRegister(a3); $LR = 0xFFFFFFFF; yield* $asm((a & ~1) >>> 0); return $R0; }");
      out.push(`function $call(a) { const f = $functions.get((a | 1) >>> 0); if (f) { return f; } if (a >= ${hex(ASM_BASE)} && a < ${hex(ASM_LIMIT)}) { return (...args) => $asmCall(a, ...args); } $rt.badCall(a >>> 0); }`);
    } else {
      out.push("function $call(a) { const f = $functions.get((a | 1) >>> 0); if (!f) { $rt.badCall(a >>> 0); } return f; }");
    }
    // Interrupts: the machine says which exception to take (ARMv7-M priorities); entry and
    // return cost about 12 clocks each, and stack 8 words.
    const vectors = (this.program.vectors ?? []).map((sym, n) => {
      if (!sym) {
        return null;
      }
      // An assembly handler returns with `bx lr`, lr holding EXC_RETURN (0xFFFFFFF9).
      return sym.asm ? `${n}: function* () { $LR = 0xFFFFFFF9; yield* $asm(${hex(asm.globalAddress(sym.asm) & ~1)}); }` : `${n}: ${fname(sym)}`;
    }).filter(Boolean);
    out.push(`const $vectors = { ${vectors.join(", ")} };`);
    out.push("function* $poll() { for (;;) { const n = $rt.service(); if (n !== 0) { yield* $exception(n); continue; } if ($c < $lim) { return; } yield; } }");
    // Exception entry stacks r0-r3, r12, lr and the flags, and return restores them; only assembly code uses them here.
    const save = asm ? " const $saved = [$R0, $R1, $R2, $R3, $R12, $LR, $flags()];" : "";
    const restore = asm ? " [$R0, $R1, $R2, $R3, $R12, $LR] = $saved; $setFlags($saved[6]);" : "";
    out.push(`function* $exception(n) { const h = $vectors[n]; $c += 8; $sp = ($sp - 32) >>> 0; if ($sp < $stackLimit) { $rt.stackOverflow($sp); }${save} $rt.enter(n); if (h) { yield* h(); } else { yield* $hang(); } $c += 8; $sp = ($sp + 32) >>> 0;${restore} $rt.leave(n); }`);
    // Default_Handler: `b Default_Handler`, forever (higher-priority interrupts still run).
    out.push("function* $hang() { for (;;) { $c += 1; if ($c >= $lim) { yield* $poll(); } } }");
    // WFI: sleep until an enabled exception is pending; time jumps to the next event.
    out.push("function* $wfi() { $c += 1; for (;;) { const n = $rt.service(); if (n !== 0) { yield* $exception(n); return; } if ($rt.wakes()) { return; } if ($c < $lim) { $c = $lim; } if ($rt.sliceDone()) { yield; } } }");
    out.push("function* $start() {");
    out.push(`  $c += ${20 + dataInit.length * 4};`); // Reset_Handler: copy .data, zero .bss
    for (const sym of dataInit) {
      this.initializerCode(sym.address, sym.init, "  ", null);
    }
    const { systemInit, main } = this.program;
    if (systemInit) {
      out.push(`  $c += 2; yield* ${fname(systemInit)}();`);
    }
    out.push(main.asm ? `  $c += 2; yield* $asmCall(${hex(asm.globalAddress("main"))});` : `  $c += 2; yield* ${fname(main)}();`);
    out.push("  for (;;) { yield* $wfi(); $c += 1; }"); // main returned: startup.s parks the core (wfi; b 5b)
    out.push("}");
    out.push("return { start: $start, get count() { return $c; }, set count(v) { $c = v; }, set limit(v) { $lim = v; }, get limit() { return $lim; }, get sp() { return $sp; } };");
    return {
      code: out.join("\n"),
      rodata: this.rodata,
      positions: this.positions,
      entry: main.asm ? asm.globalAddress("main") : this.functionAddresses.get(main),
      dataEnd: this.dataEnd,
      stackLimit: this.stackLimit,
      functions: functions.map((fn) => ({ name: fn.name, address: this.functionAddresses.get(fn) })),
      globals: globals.map((g) => ({ name: g.name, address: g.address, size: g.type.size, type: typeName(g.type) })),
    };
  }

  /**
   * Places the assembly data after C's (flash and SRAM), gives C's extern
   * declarations the addresses of assembly symbols, and lets the assembly
   * find C's functions and variables.
   */
  layOutAssembly(asm) {
    const { linkage } = this.program;
    asm.context.cSymbol = (name) => {
      const sym = linkage.get(name);
      if (!sym?.defined) {
        return null;
      }
      if (sym.kind === "func") {
        const fn = sym.type;
        return { kind: "func", name, js: fname(sym), address: this.functionAddresses.get(sym), params: fn.params, ret: fn.ret, variadic: fn.variadic };
      }
      return sym.kind === "var" && Number.isInteger(sym.address) ? { kind: "var", name, address: sym.address } : null;
    };
    asm.context.position = (file, line) => this.position(file, line);
    asm.context.ramNext = this.ramNext;
    asm.context.rodataNext = this.rodataNext;
    const laid = asm.layout();
    this.ramNext = laid.ramNext;
    this.rodataNext = laid.rodataNext;
    this.rodata.push(...laid.rodata, ...laid.dataInit);
    for (const [name, sym] of linkage) {
      if (sym.kind === "var" && !sym.defined && asm.globals.has(name)) {
        sym.address = asm.globalAddress(name);
      }
    }
  }

  stringAddress(node) {
    const key = node.bytes.join(",");
    let address = this.stringAddresses.get(key);
    if (address === undefined) {
      address = this.rodataNext;
      this.rodata.push({ address, bytes: node.bytes });
      this.rodataNext = align(address + node.bytes.length, 4);
      this.stringAddresses.set(key, address);
    }
    return address;
  }

  // --- Functions --------------------------------------------------------------

  functionCode(fn) {
    this.fn = fn;
    this.temps = 0;
    this.frame = 0;
    for (const local of fn.locals) {
      local.memory = local.addrTaken || local.type.k === "array" || local.type.k === "struct" || local.type.k === "union";
      if (local.memory) {
        this.frame = align(this.frame, Math.max(4, local.type.align)) + Math.max(4, local.type.size);
        local.frameOffset = this.frame; // the variable is at $fp + frameSize - frameOffset
      }
    }
    this.frame = align(this.frame, 8);
    for (const local of fn.locals) {
      if (local.memory) {
        local.frameOffset = this.frame - local.frameOffset;
      }
    }
    const body = [];
    const savedLines = this.lines;
    this.lines = body;
    const params = fn.params.map((p) => (p.memory ? `p${p.id}` : vname(p)));
    if (this.frame) {
      body.push(`  const $fp = $sp = ($sp - ${this.frame}) >>> 0;`);
      body.push(`  if ($sp < $stackLimit) { $rt.stackOverflow($sp); }`);
    }
    for (const p of fn.params) {
      if (p.memory) {
        body.push(`  ${store(p.type, this.localAddress(p), `p${p.id}`)};`);
      }
    }
    this.block(fn.body.body, "  ");
    const last = fn.body.body[fn.body.body.length - 1];
    if (last?.s !== "return") {
      body.push(`  $c += 5;${this.frame ? ` $sp = ($fp + ${this.frame}) >>> 0;` : ""}`);
      if (fn.type.ret.k !== "void") {
        body.push(`  return ${isFloat(fn.type.ret) ? "0" : fn.type.ret.size === 8 ? "0n" : "0"};`);
      }
    }
    this.lines = savedLines;
    const temps = Array.from({ length: this.temps }, (_, n) => `$t${n}`);
    this.lines.push(`function* ${fname(fn)}(${params.join(", ")}) {`);
    this.lines.push(`  $c += ${3 + fn.params.length};`);
    if (temps.length) {
      this.lines.push(`  let ${temps.join(", ")};`);
    }
    this.lines.push(...body);
    this.lines.push("}");
    this.fn = null;
  }

  temp() {
    return `$t${this.temps++}`;
  }

  localAddress(sym) {
    return `($fp + ${sym.frameOffset})`;
  }

  // --- Statements -------------------------------------------------------------

  block(statements, indent) {
    for (const s of statements) {
      this.statement(s, indent);
    }
  }

  statement(s, indent) {
    const out = this.lines;
    switch (s.s) {
    case "block":
      if (s.inline) {
        this.block(s.body, indent);
      } else {
        out.push(`${indent}{`);
        this.block(s.body, `${indent}  `);
        out.push(`${indent}}`);
      }
      return;
    case "empty":
      return;
    case "expr":
      out.push(`${indent}$c += ${this.cost(s.e, true)}; ${this.expr(s.e, true)};`);
      return;
    case "decl":
      this.declaration(s, indent);
      return;
    case "if":
      out.push(`${indent}$c += ${this.condCost(s.c) + (s.otherwise ? 1 : 0)};`);
      out.push(`${indent}if (${this.cond(s.c)}) {`);
      this.statement(s.then, `${indent}  `);
      if (s.otherwise) {
        out.push(`${indent}} else {`);
        this.statement(s.otherwise, `${indent}  `);
      }
      out.push(`${indent}}`);
      return;
    case "while": {
      const constant = s.c.op === "num";
      if (constant && Number(s.c.value) === 0) {
        return;
      }
      out.push(`${indent}$c += 1;`); // branch to the loop test
      out.push(`${indent}while ((${constant ? "$c += 1, true" : `$c += ${this.condCost(s.c)}, ${this.cond(s.c)}`})) {`);
      out.push(`${indent}  if ($c >= $lim) { yield* $poll(); }`);
      this.statement(s.body, `${indent}  `);
      out.push(`${indent}}`);
      return;
    }
    case "do": {
      out.push(`${indent}do {`);
      out.push(`${indent}  if ($c >= $lim) { yield* $poll(); }`);
      this.statement(s.body, `${indent}  `);
      out.push(`${indent}} while ((${s.c.op === "num" ? `$c += 1, ${Number(s.c.value) !== 0}` : `$c += ${this.condCost(s.c)}, ${this.cond(s.c)}`}));`);
      return;
    }
    case "for": {
      out.push(`${indent}{`);
      const inner = `${indent}  `;
      if (s.init) {
        this.statement(s.init, inner);
      }
      out.push(`${inner}$c += 1;`);
      const test = s.c === null || s.c.op === "num" ? `$c += 1, ${s.c === null || Number(s.c.value) !== 0}` : `$c += ${this.condCost(s.c)}, ${this.cond(s.c)}`;
      const step = s.step ? `$c += ${this.cost(s.step, true)}, ${this.expr(s.step, true)}` : "";
      out.push(`${inner}for (; (${test}); ${step}) {`);
      out.push(`${inner}  if ($c >= $lim) { yield* $poll(); }`);
      this.statement(s.body, `${inner}  `);
      out.push(`${inner}}`);
      out.push(`${indent}}`);
      return;
    }
    case "switch": {
      const body = s.body.s === "block" ? s.body.body : [s.body];
      this.checkCases(s.body, body);
      const cases = body.filter((item) => item.s === "case").length;
      out.push(`${indent}$c += ${this.cost(s.e) + 2 + Math.min(cases, 8) * 2};`);
      out.push(`${indent}switch (${this.expr(s.e)}) {`);
      for (const item of body) {
        this.switchItem(item, `${indent}  `);
      }
      out.push(`${indent}}`);
      return;
    }
    case "case":
    case "default":
      this.error(s.token, `${s.s === "case" ? "case" : "default"} label inside a nested block of a switch is not supported in the offline edition`);
      return;
    case "break":
      out.push(`${indent}$c += 1; break;`);
      return;
    case "continue":
      out.push(`${indent}$c += 1; continue;`);
      return;
    case "return": {
      const restore = this.frame ? ` $sp = ($fp + ${this.frame}) >>> 0;` : "";
      if (s.e && !s.discard) {
        const t = this.temp();
        out.push(`${indent}$c += ${this.cost(s.e) + 5}; ${t} = ${this.expr(s.e)};${restore} return ${t};`);
      } else if (s.e) {
        out.push(`${indent}$c += ${this.cost(s.e, true) + 5}; ${this.expr(s.e, true)};${restore} return;`);
      } else {
        out.push(`${indent}$c += 5;${restore} return;`);
      }
      return;
    }
    case "asm":
      this.asm(s, indent);
      return;
    default:
      throw new Error(`unknown statement ${s.s}`);
    }
  }

  /** Case labels must be at the top level of the switch body (JavaScript's switch has no other form). */
  checkCases(body, items) {
    const walk = (node, top) => {
      if (!node || typeof node !== "object") {
        return;
      }
      if ((node.s === "case" || node.s === "default") && !top) {
        this.error(node.token, `${node.s} label inside a nested block of a switch is not supported in the offline edition`);
      }
      if (node.s === "switch") {
        return; // its own labels
      }
      for (const child of [node.then, node.otherwise, node.body, ...(Array.isArray(node.body) ? node.body : [])]) {
        if (child && !Array.isArray(child)) {
          walk(child, false);
        }
      }
      if (node.stmt) {
        walk(node.stmt, top && (node.stmt.s === "case" || node.stmt.s === "default"));
      }
    };
    for (const item of items) {
      if (item.s === "case" || item.s === "default") {
        walk(item.stmt, item.stmt?.s === "case" || item.stmt?.s === "default");
      } else {
        walk(item, false);
      }
    }
    void body;
  }

  switchItem(item, indent) {
    if (item.s === "case" || item.s === "default") {
      this.lines.push(`${indent}${item.s === "case" ? `case ${literal(item.value)}` : "default"}:`);
      this.switchItem(item.stmt, indent);
      return;
    }
    this.statement(item, `${indent}  `);
  }

  declaration(s, indent) {
    const { sym, init } = s;
    if (!sym.memory) {
      if (init?.length) {
        const store = init[0];
        this.lines.push(`${indent}$c += ${this.cost(store.expr) + 1}; let ${vname(sym)} = ${this.expr(store.expr)};`);
      } else {
        this.lines.push(`${indent}let ${vname(sym)} = ${sym.type.size === 8 && isInteger(sym.type) ? "0n" : "0"};`);
      }
      return;
    }
    if (init) {
      const address = this.localAddress(sym);
      // An initializer list sets every element it does not name to zero.
      this.lines.push(`${indent}$c += ${Math.ceil(sym.type.size / 4) + 2}; $fill(${address}, 0, ${sym.type.size});`);
      this.initializerCode(address, init, indent, sym);
    }
  }

  initializerCode(base, init, indent, sym) {
    for (const item of init) {
      const address = typeof base === "number" ? hex(base + item.offset) : `(${base} + ${item.offset})`;
      if (item.bytes) {
        const words = item.bytes.length;
        this.lines.push(`${indent}$c += ${Math.ceil(words / 4) * 2};`);
        item.bytes.forEach((b, n) => {
          if (b !== 0 || !sym) {
            this.lines.push(`${indent}$w8(${typeof base === "number" ? hex(base + item.offset + n) : `(${base} + ${item.offset + n})`}, ${b});`);
          }
        });
      } else if (item.type.k === "struct" || item.type.k === "union") {
        this.lines.push(`${indent}$c += ${Math.ceil(item.type.size / 4) * 2 + 2}; $copy(${address}, ${this.address(item.expr)}, ${item.type.size});`);
      } else {
        this.lines.push(`${indent}$c += ${this.cost(item.expr) + 1}; ${store(item.type, address, this.expr(item.expr))};`);
      }
    }
  }

  asm(s, indent) {
    const t = s.template;
    const out = this.lines;
    const simple = {
      "cpsie i": "$cpu.primask = 0;",
      "cpsid i": "$cpu.primask = 1;",
      "cpsie f": "$cpu.faultmask = 0;",
      "cpsid f": "$cpu.faultmask = 1;",
    };
    if (simple[t]) {
      out.push(`${indent}$c += 1; ${simple[t]}`);
      return;
    }
    if (/^(nop|sev|yield|isb( (0xf|sy))?|dsb( (0xf|sy))?|dmb( (0xf|sy))?)$/.test(t) || t === "") {
      out.push(`${indent}$c += 1;`);
      return;
    }
    if (t === "wfi" || t === "wfe") {
      out.push(`${indent}yield* $wfi();`);
      return;
    }
    const read = /^mrs %0, (primask|basepri|faultmask)$/.exec(t);
    if (read && s.outputs.length === 1) {
      out.push(`${indent}$c += 2; ${this.assignJs(s.outputs[0].e, `$cpu.${read[1]}`, T.uint)};`);
      return;
    }
    const write = /^msr (primask|basepri|faultmask), %0$/.exec(t);
    if (write && s.inputs.length === 1) {
      out.push(`${indent}$c += 2; $cpu.${write[1]} = (${this.expr(s.inputs[0].e)}) >>> 0;`);
      return;
    }
    this.error(s.token, `inline assembly "${s.template}" is not supported in the offline edition`);
  }

  /** JavaScript that stores the value `js` (of type `from`) into the lvalue `lv`. */
  assignJs(lv, js, from) {
    const value = convert(js, from, lv.type);
    if (lv.op === "var" && !lv.sym.memory && !isGlobal(lv.sym)) {
      return `${vname(lv.sym)} = ${value}`;
    }
    return store(lv.type, this.address(lv), value, this.placeOf(lv));
  }

  // --- Expressions ------------------------------------------------------------

  /** JavaScript for the value of `e`; `discard` when the value is not used. */
  expr(e, discard = false) {
    switch (e.op) {
    case "num":
      return literal(e.value);
    case "fnum":
      return floatLiteral(e.value);
    case "var":
      if (!e.sym.memory && !isGlobal(e.sym)) {
        return vname(e.sym);
      }
      return load(e.type, this.address(e));
    case "deref":
      if (e.type.k === "struct" || e.type.k === "union" || e.type.k === "array") {
        return this.expr(e.ptr);
      }
      return load(e.type, this.expr(e.ptr), this.placeOf(e));
    case "addr":
      return this.address(e.lv);
    case "offset":
      return `((${this.expr(e.base)} + ${e.offset}) >>> 0)`;
    case "fnaddr":
      return hex(this.functionAddress(e.sym, e.token));
    case "cast":
      if (e.type.k === "void") {
        return this.expr(e.arg, true);
      }
      return convert(this.expr(e.arg), e.arg.type, e.type);
    case "unary":
      return this.unary(e);
    case "binary":
      return this.binary(e);
    case "ptradd": {
      const index = e.size === 1 ? this.expr(e.i) : `Math.imul(${this.expr(e.i)}, ${e.size})`;
      return `((${this.expr(e.p)} + ${index}) >>> 0)`;
    }
    case "ptrdiff":
      return `$divs((${this.expr(e.l)} - ${this.expr(e.r)}) | 0, ${e.size})`;
    case "and":
    case "or":
      return `(${this.cond(e)} ? 1 : 0)`;
    case "cond":
      return `(${this.cond(e.c)} ? ${this.expr(e.a, discard)} : ${this.expr(e.b, discard)})`;
    case "comma":
      return `(${this.expr(e.l, true)}, ${this.expr(e.r, discard)})`;
    case "assign":
      return this.assignJs(e.lv, this.expr(e.value), e.value.type);
    case "copy":
      return `$copy(${this.address(e.lv)}, ${this.address(e.src)}, ${e.type.size})`;
    case "opassign":
      return this.opAssign(e);
    case "incdec":
      return this.incDec(e, discard);
    case "call":
      return this.call(e);
    case "str":
      return hex(this.stringAddress(e));
    default:
      throw new Error(`cannot generate ${e.op}`);
    }
  }

  /** JavaScript for a condition (any truthy JavaScript value means true). */
  cond(e) {
    switch (e.op) {
    case "num":
      return truthyLiteral(e.value) ? "true" : "false";
    case "fnum":
      return e.value !== 0 ? "true" : "false";
    case "binary":
      if (COMPARISONS.has(e.o)) {
        return `(${this.expr(e.l)} ${jsComparison(e.o)} ${this.expr(e.r)})`;
      }
      break;
    case "and":
      return `(${this.cond(e.l)} && ${this.cond(e.r)})`;
    case "or":
      return `(${this.cond(e.l)} || ${this.cond(e.r)})`;
    case "unary":
      if (e.o === "!") {
        return `!${this.cond(e.arg)}`;
      }
      break;
    default:
      break;
    }
    return `(${this.expr(e)} !== ${e.type.size === 8 && isInteger(e.type) ? "0n" : "0"})`;
  }

  /** Address (JavaScript number) of an lvalue in simulated memory. */
  address(lv) {
    switch (lv.op) {
    case "var": {
      const sym = lv.sym;
      if (isGlobal(sym)) {
        if (sym.address === undefined) {
          this.error(lv.token, `undefined reference to \`${sym.name}'`);
          return "0";
        }
        return hex(sym.address);
      }
      if (!sym.memory) {
        throw new Error(`variable ${sym.name} is not in memory`);
      }
      return this.localAddress(sym);
    }
    case "deref":
      return this.expr(lv.ptr);
    case "str":
      return hex(this.stringAddress(lv));
    default:
      return this.expr(lv);
    }
  }

  functionAddress(sym, token) {
    const address = this.functionAddresses.get(this.program.resolve(sym)) ?? this.program.assembly?.globalAddress(sym.name) ?? undefined;
    if (address === undefined) {
      this.error(token, `undefined reference to \`${sym.name}'`);
      return 0;
    }
    return address;
  }

  /** An address expression that can be evaluated twice: a constant, or a temporary holding it. */
  stableAddress(lv) {
    const js = this.address(lv);
    if (/^(0x[0-9a-f]+|\(\$fp \+ \d+\)|\d+)$/i.test(js)) {
      return { setup: "", js };
    }
    const t = this.temp();
    return { setup: `${t} = ${js}, `, js: t };
  }

  unary(e) {
    const a = this.expr(e.arg);
    const t = e.type;
    if (e.o === "!") {
      return `(${this.cond(e.arg)} ? 0 : 1)`;
    }
    if (isFloat(t)) {
      return t.size === 4 ? `Math.fround(-${a})` : `(-${a})`;
    }
    if (t.size === 8) {
      return `BigInt.as${t.signed ? "Int" : "Uint"}N(64, ${e.o}${a})`;
    }
    if (e.o === "-") {
      return t.signed ? `((-${a}) | 0)` : `((-${a}) >>> 0)`;
    }
    return t.signed ? `(~${a})` : `((~${a}) >>> 0)`;
  }

  binary(e) {
    const o = e.o;
    const operand = e.l.type;
    const a = this.expr(e.l);
    const b = this.expr(e.r);
    if (COMPARISONS.has(o)) {
      return `(${a} ${jsComparison(o)} ${b} ? 1 : 0)`;
    }
    return arithmetic(o, a, b, e.type, operand, e.r);
  }

  opAssign(e) {
    const { lv, value } = e;
    const local = lv.op === "var" && !lv.sym.memory && !isGlobal(lv.sym);
    const where = local ? { setup: "", js: null } : this.stableAddress(lv);
    const place = this.placeOf(lv);
    const current = local ? vname(lv.sym) : load(lv.type, where.js, place);
    let result;
    if (e.o === "ptr+") {
      const index = e.size === 1 ? this.expr(value) : `Math.imul(${this.expr(value)}, ${e.size})`;
      result = `((${current} + ${index}) >>> 0)`;
    } else {
      const left = convert(current, lv.type, e.ctype);
      result = convert(arithmetic(e.o, left, this.expr(value), e.ctype, e.ctype, value), e.ctype, lv.type);
    }
    if (local) {
      return `(${vname(lv.sym)} = ${result})`;
    }
    return `(${where.setup}${store(lv.type, where.js, result, place)})`;
  }

  incDec(e, discard) {
    const { lv, delta } = e;
    const type = lv.type;
    const local = lv.op === "var" && !lv.sym.memory && !isGlobal(lv.sym);
    const where = local ? { setup: "", js: null } : this.stableAddress(lv);
    const place = this.placeOf(lv);
    const current = local ? vname(lv.sym) : load(type, where.js, place);
    const step = (js) => {
      if (isPointer(type)) {
        return `((${js} + ${delta * e.size}) >>> 0)`;
      }
      if (isFloat(type)) {
        return type.size === 4 ? `Math.fround(${js} + ${delta})` : `(${js} + ${delta})`;
      }
      if (type.size === 8) {
        return `BigInt.as${type.signed ? "Int" : "Uint"}N(64, ${js} + ${delta}n)`;
      }
      return convert(`(${js} + ${delta})`, UNNORMALIZED, type);
    };
    const set = (js) => (local ? `${vname(lv.sym)} = ${js}` : store(type, where.js, js, place));
    if (!e.post || discard) {
      return `(${where.setup}${set(step(current))})`;
    }
    const t = this.temp();
    return `(${where.setup}${t} = ${current}, ${set(step(t))}, ${t})`;
  }

  call(e) {
    const args = e.args.map((a) => this.expr(a)).join(", ");
    if (e.direct) {
      const target = this.program.resolve(e.direct);
      const asm = this.program.assembly;
      if (!target?.defined && asm?.isCode(e.direct.name)) {
        return this.asmCall(e, asm.globalAddress(e.direct.name), target.type);
      }
      if (!target?.defined && Object.hasOwn(LIBRARY, e.direct.name)) {
        return this.libraryCall(e, e.direct.name);
      }
      if (!target?.defined && NO_CONSOLE.includes(e.direct.name)) {
        this.error(e.token, `undefined reference to \`${e.direct.name}': the board has no console; format the text with snprintf and send it through the UART, as UART0_WriteString in Experiment 10`);
        return "0";
      }
      if (!target?.defined || !this.functionAddresses.has(target)) {
        this.error(e.token, `undefined reference to \`${e.direct.name}'`);
        return "0";
      }
      return `(yield* ${fname(target)}(${args}))`;
    }
    return `(yield* $call(${this.expr(e.pointer)})(${args}))`;
  }

  /**
   * A call to a C library function that the compiler provides (snprintf,
   * sprintf: libc.js), as the linker takes it from newlib when the program
   * does not define it. Each argument goes with its kind, for va_arg: "i" a
   * 32-bit word, "l" a 64-bit integer, "d" a double. Its time is the
   * library's estimate for the call.
   */
  libraryCall(e, name) {
    const tags = e.args.map((a) => (isFloat(a.type) ? "d" : a.type.size === 8 ? "l" : "i")).join("");
    const args = e.args.map((a) => this.expr(a));
    const t = this.temp();
    return `(${t} = $lib.${name}("${tags}"${args.map((a) => `, ${a}`).join("")}), $c += $lib.cost, ${t})`;
  }

  /** A call from C to an assembly function: up to four integer or pointer arguments, in r0-r3. */
  asmCall(e, address, type) {
    if (e.args.length > 4 || e.args.some((a) => isFloat(a.type) || a.type.size > 4) || isFloat(type.ret) || (type.ret.k !== "void" && type.ret.size > 4)) {
      this.error(e.token, `calling ${e.direct.name}() in assembly: the offline edition passes at most four 32-bit integer or pointer arguments, and a 32-bit result`);
      return "0";
    }
    const args = e.args.map((a) => this.expr(a)).join(", ");
    const call = `(yield* $asmCall(${hex(address)}${args ? `, ${args}` : ""}))`;
    return type.ret.k === "void" ? call : convert(call, T.uint, type.ret);
  }

  // --- Instruction estimates (arm-none-eabi-gcc -O0, Thumb-2) -----------------

  cost(e, discard = false) {
    switch (e.op) {
    case "num": return 1;
    case "fnum": return 1;
    case "var": return isGlobal(e.sym) ? 2 : 1;
    case "deref": return this.cost(e.ptr) + 1;
    case "addr": return 1;
    case "offset": return this.cost(e.base) + 1;
    case "fnaddr": return 1;
    case "str": return 1;
    case "cast": {
      const from = e.arg.type;
      const to = e.type;
      let extra = 0;
      if (isFloat(from) !== isFloat(to)) {
        extra = 2;
      } else if (to.k === "int" && from.k === "int" && to.size < from.size) {
        extra = 1;
      }
      if ((from.size === 8 || to.size === 8) && from.k !== to.k) {
        extra += 2;
      }
      return this.cost(e.arg) + extra;
    }
    case "unary": return this.cost(e.arg) + (e.o === "!" ? 3 : 1);
    case "binary": {
      const right = e.r.op === "num" && isImmediate(e.r.value) ? 0 : this.cost(e.r);
      const extra = COMPARISONS.has(e.o) ? 3 : e.type.size === 8 && isInteger(e.type) ? 3 : 1;
      return this.cost(e.l) + right + extra;
    }
    case "ptradd": return this.cost(e.p) + this.cost(e.i) + 2;
    case "ptrdiff": return this.cost(e.l) + this.cost(e.r) + 3;
    case "and":
    case "or": return this.condCost(e.l) + this.condCost(e.r) + 2;
    case "cond": return this.condCost(e.c) + Math.max(this.cost(e.a), this.cost(e.b)) + 1;
    case "comma": return this.cost(e.l, true) + this.cost(e.r, discard);
    case "assign": return this.cost(e.value) + this.storeCost(e.lv);
    case "copy": return Math.ceil(e.type.size / 4) * 2 + 4;
    case "opassign": {
      const right = e.value.op === "num" && isImmediate(e.value.value) ? 0 : this.cost(e.value);
      return this.storeCost(e.lv) * 2 + right + 1;
    }
    case "incdec": return this.storeCost(e.lv) * 2 + 1; // ldr, adds/subs into another register, str: the old value stays available
    case "call": return e.args.reduce((sum, a) => sum + this.cost(a) + 1, 0) + (e.direct ? 1 : this.cost(e.pointer) + 1);
    default: return 1;
    }
  }

  /** Load or store of an lvalue, including its address. */
  storeCost(lv) {
    if (lv.op === "var") {
      return isGlobal(lv.sym) ? 2 : 1;
    }
    if (lv.op === "deref") {
      return this.cost(lv.ptr) + 1;
    }
    return 2;
  }

  condCost(e) {
    switch (e.op) {
    case "num":
    case "fnum":
      return 0;
    case "binary":
      if (COMPARISONS.has(e.o)) {
        const right = e.r.op === "num" && isImmediate(e.r.value) ? 0 : this.cost(e.r);
        return this.cost(e.l) + right + 2;
      }
      break;
    case "and":
    case "or":
      return this.condCost(e.l) + this.condCost(e.r);
    case "unary":
      if (e.o === "!") {
        return this.condCost(e.arg);
      }
      break;
    default:
      break;
    }
    return this.cost(e) + 2;
  }
}

// --- Helpers ----------------------------------------------------------------

function isGlobal(sym) {
  return sym.storage === "global" || sym.storage === "static";
}

function fname(sym) {
  return `f${sym.id}_${sym.unit.replace(/\W/g, "_")}_${sym.name}`;
}

function vname(sym) {
  return `v${sym.id}_${sym.name}`;
}

function align(value, alignment) {
  return Math.ceil(value / alignment) * alignment;
}

function hex(n) {
  return `0x${(n >>> 0).toString(16)}`;
}

function literal(v) {
  if (typeof v === "bigint") {
    return `${v}n`;
  }
  return v < 0 ? `(${v})` : String(v);
}

function truthyLiteral(v) {
  return typeof v === "bigint" ? v !== 0n : v !== 0;
}

function floatLiteral(v) {
  if (Number.isNaN(v)) {
    return "NaN";
  }
  if (!Number.isFinite(v)) {
    return v > 0 ? "Infinity" : "(-Infinity)";
  }
  if (Object.is(v, -0)) {
    return "(-0)";
  }
  return v < 0 ? `(${v})` : String(v);
}

function isImmediate(v) {
  const n = Number(v);
  return n >= 0 && n <= 255;
}

function jsComparison(o) {
  return o === "==" ? "===" : o === "!=" ? "!==" : o;
}

function load(type, at, place = 0) {
  const address = place ? `${at}, ${place}` : at;
  if (isFloat(type)) {
    return type.size === 4 ? `$rf32(${address})` : `$rf64(${address})`;
  }
  if (type.k === "ptr") {
    return `$r32(${address})`;
  }
  switch (type.size) {
  case 1: return type.signed ? `$rs8(${address})` : `$r8(${address})`;
  case 2: return type.signed ? `$rs16(${address})` : `$r16(${address})`;
  case 8: return type.signed ? `$rs64(${address})` : `$r64(${address})`;
  default: return type.signed ? `$rs32(${address})` : `$r32(${address})`;
  }
}

function store(type, address, js, place = 0) {
  const value = place ? `${js}, ${place}` : js;
  if (isFloat(type)) {
    return type.size === 4 ? `$wf32(${address}, ${value})` : `$wf64(${address}, ${value})`;
  }
  switch (type.k === "ptr" ? 4 : type.size) {
  case 1: return `$w8(${address}, ${value})`;
  case 2: return `$w16(${address}, ${value})`;
  case 8: return `$w64(${address}, ${value})`;
  default: return `$w32(${address}, ${value})`;
  }
}

/** Converts the JavaScript value `js` of C type `from` to C type `to`. */
export function convert(js, from, to) {
  if (!from || !to || to.k === "void") {
    return js;
  }
  const f = from.k === "ptr" ? { k: "int", size: 4, signed: false } : from;
  const t = to.k === "ptr" ? { k: "int", size: 4, signed: false } : to;
  if (t.k === "int" && t.bool) {
    if (f.k === "int" && f.bool) {
      return js;
    }
    return `(${js} !== ${f.k === "int" && f.size === 8 ? "0n" : "0"} ? 1 : 0)`;
  }
  if (f.k === "float" && t.k === "float") {
    return t.size === 4 && f.size === 8 ? `Math.fround(${js})` : js;
  }
  if (f.k === "float") {
    return t.size === 8 ? `$f2l(${js}, ${t.signed})` : `$f2i(${js}, ${t.size * 8}, ${t.signed})`;
  }
  if (t.k === "float") {
    const number = f.size === 8 ? `Number(${js})` : js;
    return t.size === 4 ? `Math.fround(${number})` : number;
  }
  // integer to integer
  if (t.size === 8) {
    if (f.size === 8) {
      return f.signed === t.signed ? js : `BigInt.as${t.signed ? "Int" : "Uint"}N(64, ${js})`;
    }
    return !t.signed && f.signed ? `BigInt.asUintN(64, BigInt(${js}))` : `BigInt(${js})`;
  }
  let value = js;
  let source = f;
  if (f.size === 8) {
    value = `Number(BigInt.asUintN(32, ${js}))`;
    source = { k: "int", size: 4, signed: false };
  } else if (f.size > 4) {
    source = { k: "int", size: 8, signed: true }; // an unnormalized intermediate (see incDec)
  }
  const fits = source.size < 8 && (source.signed === t.signed ? source.size <= t.size : !source.signed && source.size < t.size);
  if (fits) {
    return value;
  }
  switch (t.size) {
  case 4: return t.signed ? `(${value} | 0)` : `(${value} >>> 0)`;
  case 2: return t.signed ? `(${value} << 16 >> 16)` : `(${value} & 65535)`;
  default: return t.signed ? `(${value} << 24 >> 24)` : `(${value} & 255)`;
  }
}

/** a OP b in type `t` (both operands already of type `t`, or for shifts, `b` an int). */
function arithmetic(o, a, b, t, operand, right) {
  if (isFloat(t)) {
    const js = `(${a} ${o} ${b})`;
    return t.size === 4 ? `Math.fround${js}` : js;
  }
  if (t.size === 8) {
    const n = `BigInt.as${t.signed ? "Int" : "Uint"}N`;
    switch (o) {
    case "/": return `$div64(${a}, ${b}, ${t.signed})`;
    case "%": return `$rem64(${a}, ${b}, ${t.signed})`;
    case "<<": return `$shl64(${a}, ${b}, ${t.signed})`;
    case ">>": return `$shr64(${a}, ${b}, ${t.signed})`;
    default: return `${n}(64, ${a} ${o} ${b})`;
    }
  }
  const constShift = right?.op === "num" && Number(right.value) >= 0 && Number(right.value) < 32;
  if (t.signed) {
    switch (o) {
    case "+": return `((${a} + ${b}) | 0)`;
    case "-": return `((${a} - ${b}) | 0)`;
    case "*": return `Math.imul(${a}, ${b})`;
    case "/": return `$divs(${a}, ${b})`;
    case "%": return `$rems(${a}, ${b})`;
    case "&": return `(${a} & ${b})`;
    case "|": return `(${a} | ${b})`;
    case "^": return `(${a} ^ ${b})`;
    case "<<": return constShift ? `(${a} << ${b})` : `$shl(${a}, ${b})`;
    case ">>": return constShift ? `(${a} >> ${b})` : `$sar(${a}, ${b})`;
    default: break;
    }
  } else {
    switch (o) {
    case "+": return `((${a} + ${b}) >>> 0)`;
    case "-": return `((${a} - ${b}) >>> 0)`;
    case "*": return `(Math.imul(${a}, ${b}) >>> 0)`;
    case "/": return `$divu(${a}, ${b})`;
    case "%": return `$remu(${a}, ${b})`;
    case "&": return `((${a} & ${b}) >>> 0)`;
    case "|": return `((${a} | ${b}) >>> 0)`;
    case "^": return `((${a} ^ ${b}) >>> 0)`;
    case "<<": return constShift ? `((${a} << ${b}) >>> 0)` : `($shl(${a}, ${b}) >>> 0)`;
    case ">>": return constShift ? `(${a} >>> ${b})` : `$shr(${a}, ${b})`;
    default: break;
    }
  }
  void operand;
  throw new Error(`unknown operator ${o}`);
}

export { flattenMembers };
