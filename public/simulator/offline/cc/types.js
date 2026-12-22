/*
 * TM4C123 Simulator — offline edition: C types for the ARM EABI.
 *
 * Original project code. Sizes and alignments are those of
 * arm-none-eabi-gcc for a Cortex-M4: int, long and pointers are 32 bits,
 * long long and double are 64 bits (8-byte aligned), and plain char is
 * unsigned.
 */

export const T = Object.freeze({
  void: Object.freeze({ k: "void", size: 1, align: 1 }),
  bool: Object.freeze({ k: "int", size: 1, align: 1, signed: false, bool: true, name: "_Bool" }),
  char: Object.freeze({ k: "int", size: 1, align: 1, signed: false, name: "char" }),
  schar: Object.freeze({ k: "int", size: 1, align: 1, signed: true, name: "signed char" }),
  uchar: Object.freeze({ k: "int", size: 1, align: 1, signed: false, name: "unsigned char" }),
  short: Object.freeze({ k: "int", size: 2, align: 2, signed: true, name: "short" }),
  ushort: Object.freeze({ k: "int", size: 2, align: 2, signed: false, name: "unsigned short" }),
  int: Object.freeze({ k: "int", size: 4, align: 4, signed: true, name: "int" }),
  uint: Object.freeze({ k: "int", size: 4, align: 4, signed: false, name: "unsigned int" }),
  long: Object.freeze({ k: "int", size: 4, align: 4, signed: true, name: "long" }),
  ulong: Object.freeze({ k: "int", size: 4, align: 4, signed: false, name: "unsigned long" }),
  llong: Object.freeze({ k: "int", size: 8, align: 8, signed: true, name: "long long" }),
  ullong: Object.freeze({ k: "int", size: 8, align: 8, signed: false, name: "unsigned long long" }),
  float: Object.freeze({ k: "float", size: 4, align: 4, name: "float" }),
  double: Object.freeze({ k: "float", size: 8, align: 8, name: "double" }),
});

export const ptr = (to) => ({ k: "ptr", to, size: 4, align: 4 });
export const array = (of, len) => ({ k: "array", of, len, size: len === null ? 0 : of.size * len, align: of.align });
export const func = (ret, params, variadic = false, unspecified = false) => ({ k: "func", ret, params, variadic, unspecified, size: 1, align: 1 });
export const qualified = (type, quals) => (quals.const || quals.volatile ? { ...type, const: type.const || quals.const, volatile: type.volatile || quals.volatile } : type);

export const isInteger = (t) => t.k === "int";
export const isFloat = (t) => t.k === "float";
export const isArithmetic = (t) => t.k === "int" || t.k === "float";
export const isPointer = (t) => t.k === "ptr";
export const isScalar = (t) => isArithmetic(t) || isPointer(t);
export const isAggregate = (t) => t.k === "struct" || t.k === "union" || t.k === "array";
export const isVoid = (t) => t.k === "void";
export const isFunction = (t) => t.k === "func";
export const is64 = (t) => t.k === "int" && t.size === 8;

/** The type without qualifiers, for comparisons. */
export function unqualified(t) {
  if (!t.const && !t.volatile) {
    return t;
  }
  const { const: _c, volatile: _v, ...rest } = t;
  return rest;
}

/** Integer promotion: types narrower than int become int (all their values fit). */
export function promote(t) {
  if (t.k === "int" && t.size < 4) {
    return T.int;
  }
  if (t.k === "int") {
    return t.signed ? (t.size === 8 ? T.llong : T.int) : (t.size === 8 ? T.ullong : T.uint);
  }
  return t;
}

/** Usual arithmetic conversions (C11 6.3.1.8). */
export function common(a, b) {
  if (a.k === "float" || b.k === "float") {
    return (a.k === "float" && a.size === 8) || (b.k === "float" && b.size === 8) ? T.double : T.float;
  }
  const x = promote(a);
  const y = promote(b);
  if (x.size === y.size) {
    return x.signed && y.signed ? x : (x.size === 8 ? T.ullong : T.uint);
  }
  const wide = x.size > y.size ? x : y;
  return wide; // the 64-bit type holds every 32-bit value, signed or not
}

export function sameType(a, b) {
  a = unqualified(a);
  b = unqualified(b);
  if (a === b) {
    return true;
  }
  if (a.k !== b.k) {
    return false;
  }
  switch (a.k) {
  case "int": return a.size === b.size && a.signed === b.signed && !!a.bool === !!b.bool;
  case "float": return a.size === b.size;
  case "void": return true;
  case "ptr": return sameType(a.to, b.to);
  case "array": return sameType(a.of, b.of) && (a.len === b.len || a.len === null || b.len === null);
  case "func": return sameType(a.ret, b.ret) && (a.unspecified || b.unspecified || (a.params.length === b.params.length && a.params.every((p, i) => sameType(p, b.params[i]))));
  default: return a.id === b.id;
  }
}

/** Type name as GCC prints it, for diagnostics. */
export function typeName(t) {
  const q = `${t.const ? "const " : ""}${t.volatile ? "volatile " : ""}`;
  switch (t.k) {
  case "void": return `${q}void`;
  case "int": return `${q}${t.typedefName ?? t.name}`;
  case "float": return `${q}${t.name}`;
  case "ptr": return t.to.k === "func" ? `${typeName(t.to.ret)} (*)(${funcParams(t.to)})` : `${typeName(t.to)} *${t.const ? "const" : ""}`.trim();
  case "array": return `${typeName(t.of)}[${t.len ?? ""}]`;
  case "func": return `${typeName(t.ret)} (${funcParams(t)})`;
  case "struct":
  case "union": return `${q}${t.typedefName ?? `${t.k} ${t.tag ?? "<anonymous>"}`}`;
  default: return t.k;
  }
}

function funcParams(t) {
  if (t.unspecified) {
    return "";
  }
  const list = t.params.map(typeName);
  if (t.variadic) {
    list.push("...");
  }
  return list.length ? list.join(", ") : "void";
}
