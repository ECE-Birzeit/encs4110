/*
 * TM4C123 Simulator — offline edition: compile a firmware project.
 *
 * Original project code. Preprocesses and parses every .c file of the
 * project, links them by name (external linkage), and generates the
 * JavaScript program (codegen.js). Like the online build, a project that
 * includes the device header ("TM4C123.h" or "TM4C123GH6PM.h") also gets
 * simulator/firmware/system_TM4C123.c, and SystemInit() runs before main().
 * Interrupt handlers are found by name, as the weak symbols of the vector
 * table in simulator/firmware/startup.s are. Assembly files (.s, GNU syntax)
 * are read by asm.js and linked with the C code by name; as online, a
 * project with assembly also gets system_TM4C123.c.
 */
import { keilAssemblyLine } from "../../project-files.js";
import { AssemblyProgram, parseAssembly } from "./asm.js";
import { generate } from "./codegen.js";
import { Parser } from "./parser.js";
import { Preprocessor } from "./preprocessor.js";

/** Same rule as apps/orchestrator/src/compiler.js. */
const DEVICE_HEADER_INCLUDE = /^[ \t]*#[ \t]*include[ \t]*[<"](?:TM4C123|TM4C123GH6PM)\.h[>"]/m;

/**
 * `files`: [{ name, text }]; `headers`: bundled headers by name;
 * `deviceSources`: { "system_TM4C123.c": text }.
 * Returns { ok, diagnostics, log, error?, program? }.
 */
export function compileProject(files, { headers, deviceSources }) {
  const diagnostics = [];
  const assembly = files.filter((f) => /\.s$/i.test(f.name));
  const asmUnits = [];
  for (const file of assembly) {
    const own = [];
    const unit = parseAssembly(file.name, file.text, own);
    asmUnits.push(unit);
    diagnostics.push(...explainKeil(own, file));
  }
  const units = files.filter((f) => /\.c$/i.test(f.name));
  const all = [...files];
  if (assembly.length > 0 || files.some((f) => /\.[ch]$/i.test(f.name) && DEVICE_HEADER_INCLUDE.test(f.text))) {
    const name = "system_TM4C123.c";
    if (!all.some((f) => f.name === name)) {
      all.push({ name, text: deviceSources[name] });
      units.push({ name, text: deviceSources[name] });
    }
  }
  if (units.length === 0 && assembly.length === 0) {
    diagnostics.push({ file: null, line: null, column: null, severity: "error", origin: "compiler", message: "the project has no .c file" });
  }
  const linkage = new Map();
  const functions = [];
  const globals = [];
  const strings = [];
  for (const unit of units) {
    const preprocessor = new Preprocessor(all, headers, diagnostics);
    const tokens = preprocessor.run(unit.name);
    if (diagnostics.some((d) => d.severity === "error")) {
      continue; // parsing after a preprocessor error mostly repeats it
    }
    const parser = new Parser(tokens, linkage, diagnostics, unit.name);
    parser.parseUnit();
    functions.push(...parser.functions);
    globals.push(...parser.globals.filter((g) => !globals.includes(g)));
    strings.push(...parser.strings);
  }
  const failed = () => diagnostics.some((d) => d.severity === "error");
  const linkError = (file, line, message) => diagnostics.push({ file, line, column: null, severity: "error", origin: "linker", message });
  const asm = asmUnits.length ? new AssemblyProgram(asmUnits, { error: (file, line, message, origin) => diagnostics.push({ file, line, column: null, severity: "error", origin, message }) }) : null;
  if (asm && !failed()) {
    for (const [name, { unit, label }] of asm.globals) {
      const sym = linkage.get(name);
      if (sym?.defined) {
        linkError(unit.file, label.line, `multiple definition of \`${name}'`);
      }
    }
  }
  if (!failed()) {
    const main = linkage.get("main");
    if ((!main?.defined || main.kind !== "func") && !asm?.isCode("main")) {
      linkError(null, null, "undefined reference to `main'");
    }
  }
  if (failed()) {
    return { ok: false, diagnostics, log: formatLog(diagnostics), error: "Compilation failed." };
  }
  const systemInit = linkage.get("SystemInit");
  const defined = (name) => {
    const sym = linkage.get(name);
    return sym?.kind === "func" && sym.defined ? sym : null;
  };
  const handler = (name) => defined(name) ?? (asm?.isCode(name) ? { asm: name } : null);
  const program = {
    functions,
    globals,
    strings,
    main: linkage.get("main")?.defined ? linkage.get("main") : { asm: "main" },
    systemInit: systemInit?.kind === "func" && systemInit.defined ? systemInit : null,
    vectors: vectorTable(deviceSources["startup.s"]).map((name) => (name && name !== "Default_Handler" ? handler(name) : null)),
    resolve: (sym) => sym,
    assembly: asm,
    linkage,
  };
  const generated = generate(program, diagnostics);
  if (failed()) {
    return { ok: false, diagnostics, log: formatLog(diagnostics), error: "Compilation failed." };
  }
  generated.variables = listVariables(units.map((u) => u.name), globals, functions);
  return { ok: true, diagnostics, log: formatLog(diagnostics), program: generated };
}

/**
 * GNU as gives Keil code an error on nearly every line; as online
 * (compiler.js explainKeilAssembly), one error that says what is wrong
 * replaces them.
 */
function explainKeil(own, file) {
  const line = own.length ? keilAssemblyLine(file.text) : null;
  if (line === null) {
    return own;
  }
  return [{
    file: file.name,
    line,
    column: null,
    severity: "error",
    message: "This is Keil assembly (AREA, EXPORT, PROC, EQU). The simulator reads GNU assembler syntax, as GCC does, not Keil's directives; the instructions are the same. Examples P and Q are the Lab 5 programs already converted, and Help (?) lists what to change.",
    origin: "assembler",
  }];
}

/** Memory the watch panel reads (apps/orchestrator/src/variables.js WATCHABLE_MEMORY). */
const WATCHABLE_MEMORY = [
  { start: 0x20000000, end: 0x20008000 },
  { start: 0x00000000, end: 0x00040000 },
];

/** GCC's DWARF names of the base types (DW_AT_name). */
const DWARF_NAMES = {
  short: "short int",
  "unsigned short": "short unsigned int",
  long: "long int",
  "unsigned long": "long unsigned int",
  "long long": "long long int",
  "unsigned long long": "long long unsigned int",
};

/** A type as the watch panel names and shows it (variables.js describeType): { name, kind, size }. */
function describeType(t) {
  const qualify = (name) => `${t.const ? "const " : ""}${t.volatile ? "volatile " : ""}${name}`;
  switch (t.k) {
  case "int": {
    const kind = t.bool ? "bool" : t.size === 1 ? "char" : t.signed ? "signed" : "unsigned";
    return {
      name: qualify(t.typedefName ?? DWARF_NAMES[t.name] ?? t.name),
      kind,
      size: t.size,
      ...(kind === "char" ? { unsigned: !t.signed } : {}),
    };
  }
  case "float":
    return { name: qualify(t.typedefName ?? t.name), kind: "float", size: t.size };
  case "ptr":
    return { name: `${describeType(t.to).name} *`, kind: "pointer", size: 4 };
  case "array": {
    const inner = describeType(t.of);
    return { name: `${inner.name}[${t.len ?? ""}]`, kind: "array", size: t.size };
  }
  case "struct":
  case "union":
    return { name: qualify(t.typedefName ?? `${t.k} ${t.tag ?? ""}`.trim()), kind: t.k, size: t.size };
  default:
    return { name: "?", kind: "unknown", size: t.size ?? 0 };
  }
}

/**
 * The variables of a build, in the form the watch panel takes from GCC's
 * DWARF (apps/orchestrator/src/variables.js listVariables): globals and
 * static variables with their addresses, and the local variables, which
 * cannot be watched.
 */
function listVariables(unitNames, globals, functions) {
  const variables = [];
  // GCC -O0 emits every function except an inline one that nothing emitted uses (the
  // device header's static inline helpers): only emitted functions have DWARF locals.
  const emitted = new Set();
  const visit = (fn) => {
    if (!emitted.has(fn)) {
      emitted.add(fn);
      for (const callee of fn.refs ?? []) {
        if (callee.defined) {
          visit(callee);
        }
      }
    }
  };
  for (const fn of functions) {
    if (!fn.inline || fn.namedAtFileScope) {
      visit(fn);
    }
  }
  const add = (sym, fn, address) => {
    const type = describeType(sym.type);
    const variable = {
      key: [sym.unit, fn, sym.name].filter(Boolean).join(":"),
      name: sym.name,
      file: sym.unit,
      function: fn,
      address,
      size: type.size,
      type: type.name,
      kind: type.kind,
      ...(type.kind === "char" ? { unsigned: type.unsigned } : {}),
      watchable: false,
      reason: null,
    };
    if (address === null) {
      variable.reason = fn
        ? `a local variable of ${fn}(): it has no fixed address, it lives on the stack only while ${fn}() runs. Make it global (outside every function) or static to watch it.`
        : "it has no address in this build (the compiler left it out).";
    } else if (["array", "struct", "union"].includes(type.kind)) {
      variable.reason = `${type.kind === "array" ? "an array" : `a ${type.kind}`}: the panel shows single values only (numbers, characters, pointers).`;
    } else if (!["unsigned", "signed", "float", "bool", "char", "enum", "pointer"].includes(type.kind) || ![1, 2, 4, 8].includes(type.size)) {
      variable.reason = `its type (${type.name}) cannot be shown as one value.`;
    } else if (!WATCHABLE_MEMORY.some((memory) => address >= memory.start && address + type.size <= memory.end)) {
      variable.reason = `it is at 0x${address.toString(16).toUpperCase()}, outside SRAM and flash.`;
    } else {
      variable.watchable = true;
    }
    variables.push(variable);
  };
  for (const unit of unitNames) {
    for (const sym of globals) {
      if (sym.unit === unit && sym.storage !== "static" && sym.defined !== false && Number.isInteger(sym.address)) {
        add(sym, null, sym.address);
      }
    }
    // GCC -O0 lists a file's functions in DWARF in the reverse order of their definitions
    // (checked against GCC 15.2.1; `functions` is in definition order).
    for (const fn of functions.filter((f) => f.unit === unit && emitted.has(f)).reverse()) {
      for (const sym of globals) {
        if (sym.storage === "static" && sym.function === fn.name && sym.unit === unit && Number.isInteger(sym.address)) {
          add(sym, fn.name, sym.address);
        }
      }
      for (const sym of fn.locals) {
        if (sym.storage === "local") {
          add(sym, fn.name, null);
        }
      }
    }
  }
  const seen = new Set();
  return variables.filter((variable) => !seen.has(variable.key) && seen.add(variable.key));
}

/**
 * Handler names by exception number, from the `.word` lines of
 * g_vector_table in startup.s (with its `.rept` blocks).
 */
export function vectorTable(startup) {
  const names = [];
  const start = startup.indexOf("g_vector_table:");
  const end = startup.indexOf(".size g_vector_table");
  if (start < 0 || end < start) {
    throw new Error("startup.s: vector table not found");
  }
  let repeat = null;
  for (const raw of startup.slice(start, end).split("\n")) {
    const line = raw.replace(/\/\*.*?\*\//g, "").replace(/@.*$/, "").trim();
    const rept = /^\.rept\s+(\d+)$/.exec(line);
    const word = /^\.word\s+(\w+)$/.exec(line);
    if (rept) {
      repeat = { count: Number(rept[1]), words: [] };
    } else if (line === ".endr" && repeat) {
      for (let n = 0; n < repeat.count; n++) {
        names.push(...repeat.words);
      }
      repeat = null;
    } else if (word) {
      const name = /^\d+$/.test(word[1]) ? null : word[1];
      (repeat ? repeat.words : names).push(name);
    }
  }
  names[0] = null; // the initial stack pointer
  names[1] = null; // Reset_Handler
  return names;
}

/** The diagnostics as GCC prints them (`main.c:12:5: error: …`). */
function formatLog(diagnostics) {
  return diagnostics.map((d) => {
    const where = d.file ? `${d.file}:${d.line ?? 0}:${d.column ? `${d.column}:` : ""}` : d.origin === "linker" ? "ld:" : "";
    const severity = d.origin === "assembler" ? d.severity[0].toUpperCase() + d.severity.slice(1) : d.severity;
    return `${where} ${severity}: ${d.message}`.trim();
  }).join("\n");
}
