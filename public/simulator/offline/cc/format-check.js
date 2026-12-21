/*
 * TM4C123 Simulator — offline edition: GCC's -Wformat warnings for the
 * <stdio.h> functions (printf, sprintf, snprintf), when the format is a
 * string literal.
 *
 * Original project code. Checks each conversion against its argument as GCC
 * 15 does under -Wall, with GCC's wording: the argument types after the
 * default promotions, signedness not checked (no -Wformat-signedness), any
 * object pointer for %p, any char pointer for %s. On arm-none-eabi int and
 * long are both 32 bits but different types, so "%u" with a uint32_t
 * argument (long unsigned int) gets GCC's warning too, though it prints
 * correctly.
 */
import { typeName } from "./types.js";

/** Where the format is among each function's arguments. */
export const FORMAT_ARGUMENT = Object.freeze({ printf: 0, sprintf: 1, snprintf: 2 });

/** GCC's spelling of an integer type in format warnings. */
const GCC_NAMES = Object.freeze({
  long: "long int",
  "unsigned long": "long unsigned int",
  "long long": "long long int",
  "unsigned long long": "long long unsigned int",
  short: "short int",
  "unsigned short": "short unsigned int",
});

function gccName(type) {
  if (type.k === "int") {
    const base = GCC_NAMES[type.name] ?? type.name;
    return type.typedefName && type.typedefName !== base ? `'${type.typedefName}' {aka '${base}'}` : `'${base}'`;
  }
  if (type.k === "ptr" && type.to.k === "int") {
    const pointee = `${type.to.const ? "const " : ""}${type.to.volatile ? "volatile " : ""}${GCC_NAMES[type.to.name] ?? type.to.name}`;
    return type.to.typedefName ? `'${typeName(type)}' {aka '${pointee} *'}` : `'${pointee} *'`;
  }
  return `'${typeName(type)}'`;
}

/** The integer kind GCC compares, signedness aside: int, long or long long (char and short arrive promoted to int). */
function integerKind(type) {
  if (type.k !== "int") {
    return null;
  }
  if (type.size === 8) {
    return "long long";
  }
  return type.name === "long" || type.name === "unsigned long" ? "long" : "int";
}

/** What a conversion with a length modifier expects: [kind for the check, GCC's name of the type]. */
function expectation(conversion, length) {
  const signed = conversion === "d" || conversion === "i";
  switch (conversion) {
  case "d":
  case "i":
  case "u":
  case "o":
  case "x":
  case "X": {
    switch (length) {
    case "l": return ["long", signed ? "long int" : "long unsigned int"];
    case "ll":
    case "q": return ["long long", signed ? "long long int" : "long long unsigned int"];
    case "j": return ["long long", signed ? "intmax_t" : "uintmax_t"];
    case "z": return ["int", signed ? "signed size_t" : "size_t"];
    case "t": return ["int", signed ? "ptrdiff_t" : "unsigned ptrdiff_t"];
    default: return ["int", signed ? "int" : "unsigned int"];
    }
  }
  case "c": return ["int", "int"];
  case "s": return ["string", "char *"];
  case "p": return ["pointer", "void *"];
  case "n": return ["count", length === "hh" ? "signed char *" : length === "h" ? "short int *" : length === "l" ? "long int *" : length === "ll" ? "long long int *" : "int *"];
  default: return ["double", length === "L" ? "long double" : "double"];
  }
}

function matches(kind, type) {
  switch (kind) {
  case "double": return type.k === "float";
  case "string": return type.k === "ptr" && type.to.k === "int" && type.to.size === 1;
  case "pointer": return type.k === "ptr";
  case "count": return type.k === "ptr" && type.to.k === "int";
  default: return integerKind(type) === kind;
  }
}

/**
 * Checks a call's literal format. `raw` are the arguments as written (the
 * format among them), `args` the same after the default promotions, `report`
 * takes (token, message) for each warning.
 */
export function checkFormat(name, raw, args, callToken, report) {
  const at = FORMAT_ARGUMENT[name];
  const literal = raw[at];
  if (literal?.op !== "str") {
    return;
  }
  const end = literal.bytes.indexOf(0);
  const text = String.fromCharCode(...literal.bytes.slice(0, end < 0 ? literal.bytes.length : end));
  const token = literal.token ?? callToken;
  let next = at + 1;
  /** The next argument, for what `label` names: false (and a warning) when there is none. */
  const take = (label, kind, wanted) => {
    if (next >= args.length) {
      report(token, `${label} expects a matching '${wanted}' argument [-Wformat=]`);
      return false;
    }
    const arg = args[next];
    if (!matches(kind, arg.type)) {
      report(raw[next]?.token ?? token, `${label} expects argument of type '${wanted}', but argument ${next + 1} has type ${gccName(arg.type)} [-Wformat=]`);
    }
    next += 1;
    return true;
  };
  for (let n = 0; n < text.length; n++) {
    if (text[n] !== "%") {
      continue;
    }
    const start = n;
    n += 1;
    if (text[n] === "%") {
      continue;
    }
    while ("-+ #0".includes(text[n]) && n < text.length) {
      n += 1;
    }
    let starWidth = false;
    if (text[n] === "*") {
      starWidth = true;
      n += 1;
    } else {
      while (/[0-9]/.test(text[n] ?? "")) {
        n += 1;
      }
    }
    let starPrecision = false;
    if (text[n] === ".") {
      n += 1;
      if (text[n] === "*") {
        starPrecision = true;
        n += 1;
      } else {
        while (/[0-9]/.test(text[n] ?? "")) {
          n += 1;
        }
      }
    }
    let length = "";
    if (text.startsWith("hh", n) || text.startsWith("ll", n)) {
      length = text.slice(n, n + 2);
      n += 2;
    } else if ("hljztLq".includes(text[n] ?? "#")) {
      length = text[n];
      n += 1;
    }
    if (n >= text.length) {
      report(token, "spurious trailing '%' in format [-Wformat=]");
      return;
    }
    const conversion = text[n];
    const directive = text.slice(start, n + 1);
    if (!"diouxXcspnfFeEgGaA".includes(conversion)) {
      report(token, `unknown conversion type character '${conversion}' in format [-Wformat=]`);
      continue;
    }
    if (starWidth && !take("field width specifier '*'", "int", "int")) {
      return;
    }
    if (starPrecision && !take("field precision specifier '.*'", "int", "int")) {
      return;
    }
    const [kind, wanted] = expectation(conversion, length);
    if (!take(`format '${directive}'`, kind, wanted)) {
      return;
    }
  }
  if (next < args.length) {
    report(token, "too many arguments for format [-Wformat-extra-args]");
  }
}
