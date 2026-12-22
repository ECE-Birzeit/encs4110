/*
 * The watch panel: shows variables of the running firmware without changing
 * its code. The orchestrator reads their memory between two simulation
 * steps (the CPU is stopped), as aligned 32-bit words; this module says
 * which words cover a variable and turns them back into its value.
 *
 * Variables come from the build (apps/orchestrator/src/variables.js):
 * { key, name, file, function, address, size, type, kind, unsigned?, watchable, reason }.
 *
 * Pure module, shared by the page and the orchestrator; no DOM access.
 */

/** At most this many variables are watched at once. */
export const MAX_WATCHED = 8;

/** The aligned word addresses that cover a variable's bytes. */
export function wordsOf(variable) {
  const words = [];
  for (let address = variable.address & ~3; address < variable.address + variable.size; address += 4) {
    words.push(address >>> 0);
  }
  return words;
}

/**
 * A variable's value from the words read (`words` maps each word address to
 * its value), as { value, text }. Little-endian, as on the Cortex-M4.
 */
export function decodeVariable(variable, words) {
  const bytes = new Uint8Array(variable.size);
  for (let i = 0; i < variable.size; i++) {
    const address = variable.address + i;
    const word = words[(address & ~3) >>> 0];
    if (!Number.isInteger(word)) {
      return null;
    }
    bytes[i] = (word >>> (8 * (address & 3))) & 0xff;
  }
  const view = new DataView(bytes.buffer);
  const hex = (value, digits) => `0x${value.toString(16).toUpperCase().padStart(digits, "0")}`;
  const unsigned = () => (variable.size === 8 ? view.getBigUint64(0, true) : variable.size === 4 ? view.getUint32(0, true) : variable.size === 2 ? view.getUint16(0, true) : view.getUint8(0));
  const signed = () => (variable.size === 8 ? view.getBigInt64(0, true) : variable.size === 4 ? view.getInt32(0, true) : variable.size === 2 ? view.getInt16(0, true) : view.getInt8(0));
  switch (variable.kind) {
  case "float": {
    const value = variable.size === 8 ? view.getFloat64(0, true) : view.getFloat32(0, true);
    return { value, text: Number.isFinite(value) ? String(Number(value.toPrecision(variable.size === 8 ? 12 : 7))) : String(value) };
  }
  case "bool": {
    const value = unsigned();
    return { value: Number(value), text: Number(value) ? "true" : "false" };
  }
  case "char": {
    // Use the original encoding when available. Older metadata only has a type name.
    const isUnsigned = variable.unsigned ?? /\b(?:unsigned|uint8_t)\b/.test(variable.type);
    const value = isUnsigned ? unsigned() : signed();
    const code = Number(value) & 0xff;
    return { value: Number(value), text: code >= 0x20 && code < 0x7f ? `${value} '${String.fromCharCode(code)}'` : String(value) };
  }
  case "pointer": {
    const value = unsigned();
    return { value: Number(value), text: hex(Number(value), 8) };
  }
  case "signed":
  case "enum": {
    const value = signed();
    return { value: typeof value === "bigint" ? value.toString() : value, text: value.toString() };
  }
  default: {
    const value = unsigned();
    return { value: typeof value === "bigint" ? value.toString() : value, text: `${value} (${hex(value, variable.size * 2)})` };
  }
  }
}

/**
 * What the panel shows for a watched key when it has no value: why it cannot
 * be read, or why not now.
 */
export function watchStatus(variable, { running }) {
  if (!variable) {
    return "Can't be read: it is not in this build (renamed or removed?). Compile again or remove it.";
  }
  if (!variable.watchable) {
    return `Can't be read: ${variable.reason}`;
  }
  return running ? "Reading…" : "Run the firmware to read it.";
}
