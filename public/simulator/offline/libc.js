/*
 * TM4C123 Simulator — offline edition: the C library functions that the
 * browser compiler provides itself, declared in include/stdio.h: snprintf and
 * sprintf, which ENCS4110 Experiment 10 uses to put numbers into UART text.
 *
 * Original project code. The output follows newlib's vfprintf, the C library
 * of arm-none-eabi-gcc: tests/fixtures/libc/newlib-snprintf.json holds what
 * newlib itself prints for the test formats (a program built with GCC 15.2
 * and newlib, run in Renode: scripts/newlib-reference/). Floating-point
 * conversions print the exact value of the double, rounded half to even, as
 * newlib's dtoa does.
 *
 * Arguments are read as va_arg reads them on the Cortex-M4 (AAPCS): from the
 * argument words r0-r3 and then the stack, a 64-bit value from an even word.
 * So a format that does not match its arguments prints what the board would
 * (the compiler warns about it, as GCC's -Wformat does).
 */

/** The library functions: their named parameters come first in the argument words. */
export const LIBRARY = Object.freeze({
  snprintf: Object.freeze({ named: 3 }),
  sprintf: Object.freeze({ named: 2 }),
});

/**
 * Functions declared in <stdio.h> that need a console the board does not have:
 * a call is a link error that says what to do instead.
 */
export const NO_CONSOLE = Object.freeze(["printf", "puts", "putchar", "getchar", "scanf"]);

const INT_MAX = 0x7FFF_FFFF;

/** The 64 bits of a double, as an unsigned BigInt. */
function doubleBits(value) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value, true);
  return view.getBigUint64(0, true);
}

function bitsDouble(bits) {
  const view = new DataView(new ArrayBuffer(8));
  view.setBigUint64(0, BigInt.asUintN(64, bits), true);
  return view.getFloat64(0, true);
}

/**
 * The argument words of a call, as the caller leaves them for va_arg: tags
 * say each argument's kind ("i" a 32-bit integer or pointer, "l" a 64-bit
 * integer as a BigInt, "d" a double), in order, named parameters included.
 */
export function argumentWords(tags, values) {
  const words = [];
  [...tags].forEach((tag, n) => {
    const value = values[n];
    if (tag === "i") {
      words.push(Number(value) >>> 0);
      return;
    }
    if (words.length % 2) {
      words.push(0); // a doubleword starts in an even register, or 8-byte aligned on the stack (AAPCS C.3, C.6)
    }
    const bits = tag === "d" ? doubleBits(value) : BigInt.asUintN(64, BigInt(value));
    words.push(Number(bits & 0xFFFF_FFFFn), Number(bits >> 32n));
  });
  return words;
}

/** va_arg over argument words; past the last word, it reads 0 (the board would read whatever is on its stack). */
class VaList {
  constructor(words, next) {
    this.words = words;
    this.next = next;
  }

  word() {
    return this.words[this.next++] ?? 0;
  }

  uint32() {
    return this.word() >>> 0;
  }

  int32() {
    return this.word() | 0;
  }

  uint64() {
    this.next += this.next % 2;
    const low = BigInt(this.word());
    return (BigInt(this.word()) << 32n) | low;
  }

  int64() {
    return BigInt.asIntN(64, this.uint64());
  }

  double() {
    return bitsDouble(this.uint64());
  }
}

// --- Exact decimal digits of a double -------------------------------------------------------------

/** |value| = digits × 10^-scale exactly (digits a BigInt), for a finite double. */
function exactDecimal(value) {
  const bits = doubleBits(Math.abs(value));
  const exponentField = Number(bits >> 52n);
  let mantissa = bits & ((1n << 52n) - 1n);
  let exponent;
  if (exponentField === 0) {
    exponent = -1074; // subnormal
  } else {
    mantissa |= 1n << 52n;
    exponent = exponentField - 1075;
  }
  if (exponent >= 0) {
    return { digits: mantissa << BigInt(exponent), scale: 0 };
  }
  return { digits: mantissa * 5n ** BigInt(-exponent), scale: -exponent };
}

/** digits × 10^shift, rounded half to even when shift is negative. */
function shiftRound(digits, shift) {
  if (shift >= 0) {
    return digits * 10n ** BigInt(shift);
  }
  const divisor = 10n ** BigInt(-shift);
  let quotient = digits / divisor;
  const remainder = digits % divisor;
  const half = divisor / 2n;
  if (remainder > half || (remainder === half && quotient % 2n === 1n)) {
    quotient += 1n;
  }
  return quotient;
}

/** The %f digits of |value| with `precision` decimals: [integer part, fraction]. */
function fixedDigits(value, precision) {
  const { digits, scale } = exactDecimal(value);
  const text = shiftRound(digits, precision - scale).toString().padStart(precision + 1, "0");
  return [text.slice(0, text.length - precision), text.slice(text.length - precision)];
}

/** The %e digits of |value|: `precision` + 1 significant digits and the decimal exponent. */
function scientificDigits(value, precision) {
  if (value === 0) {
    return { digits: "0".repeat(precision + 1), exponent: 0 };
  }
  const { digits, scale } = exactDecimal(value);
  let exponent = digits.toString().length - 1 - scale;
  let rounded = shiftRound(digits, precision - exponent - scale).toString();
  if (rounded.length > precision + 1) {
    exponent += 1; // 9.99… rounded up to 10.0…
    rounded = rounded.slice(0, precision + 1);
  }
  return { digits: rounded, exponent };
}

function exponentText(exponent, letter) {
  return `${letter}${exponent < 0 ? "-" : "+"}${String(Math.abs(exponent)).padStart(2, "0")}`;
}

/**
 * %a: the double in hexadecimal, 0x1.hhhp±d (rounded half to even to
 * `precision` hex digits when given); newlib normalizes subnormals too.
 */
function hexFloat(value, precision, upper) {
  const bits = doubleBits(Math.abs(value));
  const exponentField = Number(bits >> 52n);
  let fraction = bits & ((1n << 52n) - 1n);
  let lead = value === 0 ? 0n : 1n;
  let exponent = value === 0 ? 0 : exponentField - 1023;
  if (exponentField === 0 && fraction !== 0n) {
    exponent = -1022;
    while (!(fraction & (1n << 52n))) {
      fraction <<= 1n;
      exponent -= 1;
    }
    fraction &= (1n << 52n) - 1n;
  }
  let digits;
  if (precision < 0) {
    digits = fraction.toString(16).padStart(13, "0").replace(/0+$/, "");
  } else {
    if (precision < 13) {
      const drop = BigInt(4 * (13 - precision));
      const half = 1n << (drop - 1n);
      const remainder = fraction & ((1n << drop) - 1n);
      fraction >>= drop;
      if (remainder > half || (remainder === half && (fraction & 1n) === 1n)) {
        fraction += 1n;
        if (fraction >> BigInt(4 * precision) !== 0n) {
          fraction &= (1n << BigInt(4 * precision)) - 1n;
          lead += 1n;
        }
      }
      digits = precision ? fraction.toString(16).padStart(precision, "0") : "";
    } else {
      digits = fraction.toString(16).padStart(13, "0") + "0".repeat(precision - 13);
    }
  }
  const body = `${lead}${digits || precision > 0 ? "." : ""}${digits}`;
  return {
    prefix: upper ? "0X" : "0x",
    body: upper ? body.toUpperCase() : body,
    suffix: `${upper ? "P" : "p"}${exponent < 0 ? "-" : "+"}${Math.abs(exponent)}`,
  };
}

// --- The formatter ---------------------------------------------------------------------------------

const encoder = new TextEncoder();
const ascii = (text) => [...encoder.encode(text)];

/**
 * Formats as vfprintf: `memory` reads the format and %s strings (r8) and
 * writes %n counts (w8, w16, w32); `va` reads the arguments. Returns the
 * bytes, and `conversions` for the time estimate.
 */
function format(memory, formatAddress, va) {
  const out = [];
  const kinds = { integer: 0, float: 0, other: 0 };
  let at = formatAddress >>> 0;
  const nextByte = () => memory.r8(at++);
  for (let ch = nextByte(); ch !== 0; ch = nextByte()) {
    if (ch !== 0x25) { // '%'
      out.push(ch);
      continue;
    }
    let leftAlign = false;
    let plus = false;
    let space = false;
    let alternate = false;
    let zeroPad = false;
    let width = 0;
    let precision = -1;
    let length = "";
    ch = nextByte();
    for (;; ch = nextByte()) {
      if (ch === 0x2D) leftAlign = true;
      else if (ch === 0x2B) plus = true;
      else if (ch === 0x20) space = true;
      else if (ch === 0x23) alternate = true;
      else if (ch === 0x30) zeroPad = true;
      else break;
    }
    if (ch === 0x2A) { // '*'
      width = va.int32();
      if (width < 0) {
        leftAlign = true;
        width = -width;
      }
      ch = nextByte();
    } else {
      while (ch >= 0x30 && ch <= 0x39) {
        width = width * 10 + (ch - 0x30);
        ch = nextByte();
      }
    }
    if (ch === 0x2E) { // '.'
      ch = nextByte();
      if (ch === 0x2A) {
        precision = va.int32();
        if (precision < 0) {
          precision = -1;
        }
        ch = nextByte();
      } else {
        precision = 0;
        while (ch >= 0x30 && ch <= 0x39) {
          precision = precision * 10 + (ch - 0x30);
          ch = nextByte();
        }
      }
    }
    for (;;) {
      const c = String.fromCharCode(ch);
      if ((c === "h" || c === "l") && (length === "" || length === c)) {
        length += c;
      } else if ("jztLq".includes(c) && ch !== 0 && length === "") {
        length = c;
      } else {
        break;
      }
      ch = nextByte();
    }
    if (ch === 0) {
      break; // a '%' at the end of the format prints nothing
    }
    // The pieces newlib prints: sign, prefix (0x), zeros to the precision, the body.
    let sign = "";
    let prefix = "";
    let body = [];
    let minDigits = 0;
    const wide = length === "ll" || length === "q" || length === "j";
    const conversion = String.fromCharCode(ch);
    kinds["diouxXp".includes(conversion) ? "integer" : "fFeEgGaA".includes(conversion) ? "float" : "other"] += 1;
    switch (conversion) {
    case "d":
    case "i":
    case "u":
    case "o":
    case "x":
    case "X":
    case "p": {
      const signed = conversion === "d" || conversion === "i";
      let value;
      if (conversion === "p") {
        value = BigInt(va.uint32());
      } else if (wide) {
        value = signed ? va.int64() : va.uint64();
      } else {
        const word = va.word();
        if (length === "hh") {
          value = BigInt(signed ? (word << 24) >> 24 : word & 0xFF);
        } else if (length === "h") {
          value = BigInt(signed ? (word << 16) >> 16 : word & 0xFFFF);
        } else {
          value = BigInt(signed ? word | 0 : word >>> 0);
        }
      }
      if (signed) {
        if (value < 0n) {
          sign = "-";
          value = -value;
        } else if (plus) {
          sign = "+";
        } else if (space) {
          sign = " ";
        }
      }
      const base = conversion === "o" ? 8 : conversion === "x" || conversion === "X" || conversion === "p" ? 16 : 10;
      let digits = precision === 0 && value === 0n ? "" : value.toString(base);
      if (conversion === "X") {
        digits = digits.toUpperCase();
      }
      if (conversion === "p" || (alternate && value !== 0n && base === 16)) {
        prefix = conversion === "X" ? "0X" : "0x";
      }
      if (alternate && conversion === "o" && !digits.startsWith("0")) {
        digits = `0${digits}`;
      }
      if (precision >= 0) {
        zeroPad = false;
        minDigits = precision;
      }
      body = ascii(digits);
      break;
    }
    case "c":
      body = [va.word() & 0xFF];
      break;
    case "s": {
      const address = va.uint32();
      if (address === 0) {
        body = ascii("(null)".slice(0, precision >= 0 && precision < 6 ? precision : 6));
        break;
      }
      for (let n = 0; precision < 0 || n < precision; n++) {
        const byte = memory.r8(address + n);
        if (byte === 0) {
          break;
        }
        body.push(byte);
      }
      break;
    }
    case "n": {
      const address = va.uint32();
      const count = out.length;
      if (length === "hh") memory.w8(address, count & 0xFF);
      else if (length === "h") memory.w16(address, count & 0xFFFF);
      else if (wide) {
        memory.w32(address, count);
        memory.w32(address + 4, 0);
      } else memory.w32(address, count);
      continue;
    }
    case "f":
    case "F":
    case "e":
    case "E":
    case "g":
    case "G":
    case "a":
    case "A": {
      const value = va.double();
      const upper = conversion === conversion.toUpperCase();
      if (value < 0 || Object.is(value, -0) || (Number.isNaN(value) && doubleBits(value) >> 63n)) {
        sign = "-";
      } else if (plus) {
        sign = "+";
      } else if (space) {
        sign = " ";
      }
      if (!Number.isFinite(value)) {
        body = ascii(Number.isNaN(value) ? (upper ? "NAN" : "nan") : (upper ? "INF" : "inf"));
        zeroPad = false;
        break;
      }
      const magnitude = Math.abs(value);
      let text;
      if (conversion === "a" || conversion === "A") {
        const hex = hexFloat(magnitude, precision, upper);
        prefix = hex.prefix;
        text = hex.body + hex.suffix;
        if (alternate && !hex.body.includes(".")) {
          text = `${hex.body}.${hex.suffix}`;
        }
      } else {
        const p = precision < 0 ? 6 : precision;
        let style = conversion.toLowerCase();
        let fractionDigits = p;
        if (style === "g") {
          const significant = p === 0 ? 1 : p;
          const { exponent } = scientificDigits(magnitude, significant - 1);
          if (exponent < significant && exponent >= -4) {
            style = "f";
            fractionDigits = significant - 1 - exponent;
          } else {
            style = "e";
            fractionDigits = significant - 1;
          }
        }
        if (style === "f") {
          const [whole, fraction] = fixedDigits(magnitude, fractionDigits);
          text = whole + (fraction || alternate ? "." : "") + fraction;
        } else {
          const { digits, exponent } = scientificDigits(magnitude, fractionDigits);
          text = digits[0] + (fractionDigits || alternate ? "." : "") + digits.slice(1) + exponentText(exponent, upper ? "E" : "e");
        }
        if ((conversion === "g" || conversion === "G") && !alternate && text.includes(".")) {
          const at = text.search(/[eE]/);
          const mantissa = (at < 0 ? text : text.slice(0, at)).replace(/0+$/, "").replace(/\.$/, "");
          text = mantissa + (at < 0 ? "" : text.slice(at));
        }
      }
      body = ascii(text);
      break;
    }
    default:
      body = [ch]; // newlib prints an unknown conversion's character
      sign = "";
      break;
    }
    const digitsOf = Math.max(minDigits, body.length);
    const total = digitsOf + sign.length + prefix.length;
    const pad = Math.max(0, width - total);
    if (!leftAlign && !zeroPad) {
      out.push(...Array(pad).fill(0x20));
    }
    out.push(...ascii(sign + prefix));
    if (!leftAlign && zeroPad) {
      out.push(...Array(pad).fill(0x30));
    }
    out.push(...Array(digitsOf - body.length).fill(0x30), ...body);
    if (leftAlign) {
      out.push(...Array(pad).fill(0x20));
    }
  }
  return { bytes: out, kinds };
}

/**
 * The library for one program run: snprintf and sprintf over the machine's
 * memory. After each call, `cost` holds its instruction estimate.
 */
export function createLibrary(memory) {
  const library = {
    cost: 0,
    /** snprintf(char *buf, size_t n, const char *format, ...) */
    snprintf(tags, ...values) {
      const words = argumentWords(tags, values);
      const [buffer, size, formatAddress] = words;
      if (size > INT_MAX) {
        library.cost = 20;
        return -1; // newlib: EOVERFLOW, nothing written
      }
      const { bytes, kinds } = format(memory, formatAddress, new VaList(words, LIBRARY.snprintf.named));
      if (size > 0) {
        const kept = Math.min(bytes.length, size - 1);
        for (let n = 0; n < kept; n++) {
          memory.w8(buffer + n, bytes[n]);
        }
        memory.w8(buffer + kept, 0);
      }
      library.cost = estimate(bytes.length, kinds);
      return bytes.length;
    },
    /** sprintf(char *buf, const char *format, ...): no limit, as on the board */
    sprintf(tags, ...values) {
      const words = argumentWords(tags, values);
      const [buffer, formatAddress] = words;
      const { bytes, kinds } = format(memory, formatAddress, new VaList(words, LIBRARY.sprintf.named));
      bytes.forEach((byte, n) => memory.w8(buffer + n, byte));
      memory.w8(buffer + bytes.length, 0);
      library.cost = estimate(bytes.length, kinds);
      return bytes.length;
    },
  };
  return library;
}

/**
 * Instructions for one call, fitted to newlib's own counts in Renode (the
 * fixture's "instructions"; within about 20% of each): a fixed part, more for
 * each integer conversion (its division loop), less for %s and %c, much more
 * for a floating-point one, and a few instructions per character.
 */
function estimate(characters, kinds) {
  return 700 + 300 * kinds.integer + 130 * kinds.other + 1900 * kinds.float + 6 * characters;
}

/** For the tests: formats from a format string and arguments in a scratch memory. */
export const internals = Object.freeze({ format, VaList, exactDecimal });
