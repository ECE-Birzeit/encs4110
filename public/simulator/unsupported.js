/*
 * What the page says when a program uses hardware that the simulator does not
 * have: one plain sentence for each piece of hardware, with the line of code
 * that used it first. Every single access stays in the row's details and in
 * the Events tab.
 *
 * The events (`unsupported-feature`, `unsupported-register-access`,
 * `unimplemented-peripheral-access`; docs/RUNTIME_EVENTS.md) come from both
 * editions with the same fields. A name that the device header does not declare
 * for the same reason fails the build: explainUndeclared() says so there.
 *
 * Pure module — no DOM access.
 */

export const UNSUPPORTED_EVENTS = new Set(["unsupported-feature", "unsupported-register-access", "unimplemented-peripheral-access"]);

/** What a module is, for the names that do not say it. */
const KNOWN_AS = Object.freeze({
  SSI: "SPI", WDT: "the watchdog timer", COMP: "the analog comparators", HIB: "the hibernation module", UDMA: "the DMA controller",
  FLASHCTL: "writing the flash memory", SYSEXC: "floating-point exceptions", WTIMER: "a 64-bit timer", QEI: "the quadrature encoder interface",
});
/** Names of the vendor's TM4C123GH6PM.h that this project's header leaves out, and the module each one is. */
const UNDECLARED = /^(?:(PWM[01]|SSI[0-3]|QEI[01]|CAN[01]|USB0|COMP|EEPROM|HIB|UDMA|SYSEXC)|WATCHDOG([01])|(FLASH_CTRL))$/;
/**
 * SYSCTL's registers with one bit for each module (RCGCx, PRx, …), by the last byte of the offset: the name's ending, then
 * the module's name, or `many`: the same name with a number.
 */
const FAMILIES = Object.freeze({
  0x00: { ending: "WD", many: "WDT" }, 0x04: { ending: "TIMER" }, 0x08: { ending: "GPIO" }, 0x0C: { ending: "DMA", one: "UDMA" }, 0x14: { ending: "HIB", one: "HIB" },
  0x18: { ending: "UART", many: "UART" }, 0x1C: { ending: "SSI", many: "SSI" }, 0x20: { ending: "I2C", many: "I2C" }, 0x28: { ending: "USB", one: "USB0" },
  0x34: { ending: "CAN", many: "CAN" }, 0x38: { ending: "ADC" }, 0x3C: { ending: "ACMP", one: "COMP" }, 0x40: { ending: "PWM", many: "PWM" }, 0x44: { ending: "QEI", many: "QEI" },
  0x58: { ending: "EEPROM", one: "EEPROM" }, 0x5C: { ending: "WTIMER", many: "WTIMER" },
});
const [RESET, CLOCK, SLEEP, DEEP_SLEEP, READY] = [0x5, 0x6, 0x7, 0x8, 0xA];

const familyOf = (name) => name.replace(/\d+$/, "");
const NOT_YET = "is not supported by the simulator yet";
/** "SSI0 (SPI)", "PWM0". */
const titled = (name) => (KNOWN_AS[familyOf(name)] ? `${name} (${KNOWN_AS[familyOf(name)]})` : name);
const hex = (value) => `0x${value.toString(16).toUpperCase().padStart(3, "0")}`;
const warning = (key, message) => ({ key, level: "warning", message });
const module = (name) => ({ key: name, level: "error", message: `${titled(name)} ${NOT_YET}.`, module: name });

/** What one event is about, as { key, level, message }: `key` puts the events of one piece of hardware in one row. */
function explain(event) {
  const { peripheral, feature, detail = "", reason = "", access } = event;
  const offset = Number(event.offset ?? NaN);
  if (feature === "module") {
    return { ...module(peripheral), ready: /\((PR\w+)\)/.exec(detail)?.[1] ?? null };
  }
  if (event.type === "unsupported-feature") {
    return setting(peripheral, feature, detail);
  }
  if (event.type === "unsupported-register-access") {
    return (peripheral === "SYSCTL" && systemControl(offset, reason)) || register(peripheral, offset, access, reason);
  }
  if (peripheral === "unmapped") {
    return warning("unmapped", `There is nothing at address ${event.address}: reading it gives 0, and writing it does nothing.`);
  }
  const port = /^(GPIO[A-F])_AHB$/.exec(peripheral)?.[1];
  return port ? { ...module(peripheral), message: `${port} on the AHB bus ${NOT_YET}: use ${port} and not ${peripheral}.` } : module(peripheral);
}

function systemControl(offset, reason) {
  const block = offset >> 8;
  const { ending, one, many } = FAMILIES[offset & 0xFF] ?? {};
  if (offset === 0x06C) {
    return warning("GPIOHBCTL", `Moving the GPIO ports to the AHB bus (GPIOHBCTL) ${NOT_YET}.`);
  }
  if (!ending || /read-only/.test(reason)) {
    return null;
  }
  switch (block) {
  case CLOCK:
  case READY:
    // With `many`, the event that names the module comes with the same write of the clock bits.
    return { ...(one ? module(one) : { ...module(many ?? ending), waits: many ?? ending }), ready: block === READY ? `PR${ending}` : null };
  case RESET:
    return warning(`SR${ending}`, `Resetting a module by software (SR${ending}) ${NOT_YET}: the module keeps its settings.`);
  case SLEEP:
  case DEEP_SLEEP:
    return warning("sleep-clocks", `A clock of its own for sleep mode (${block === SLEEP ? "SCGC" : "DCGC"}${ending}) ${NOT_YET}: the module keeps its normal clock.`);
  default:
    return null;
  }
}

/** A register of a module that the simulator has. */
function register(peripheral, offset, access, reason) {
  const name = `${peripheral}'s register at offset ${hex(offset)}`;
  if (/read-only/.test(reason)) {
    return warning(`${peripheral}:${offset}:write`, `${name} can only be read, so writing it does nothing.`);
  }
  if (/write-only/.test(reason)) {
    return warning(`${peripheral}:${offset}:read`, `${name} can only be written, so reading it gives 0.`);
  }
  return reason === "register not modeled"
    ? warning(`${peripheral}:${offset}`, `${name} ${NOT_YET}: ${access === "read" ? "reading it gives 0" : "writing it does nothing"}.`)
    : warning(`${peripheral}:${offset}`, `${peripheral}: ${plain(reason)}.`);
}

/** A setting of a module that the simulator has. */
function setting(peripheral, feature, detail) {
  const one = (message) => warning(`${peripheral}:${feature}`, message);
  const bitsOf = (pattern) => Number(pattern.exec(detail)?.[1] ?? 0);
  switch (feature) {
  case "alternate-function": {
    const pins = [0, 1, 2, 3, 4, 5, 6, 7].filter((bit) => bitsOf(/on pins (0x[0-9A-F]+)/) & (1 << bit)).map((bit) => `P${peripheral.at(-1)}${bit}`);
    return one(`The function that AFSEL gives to ${pins.join(", ")} ${NOT_YET}, so nothing drives ${pins.length > 1 ? "these pins" : "this pin"}.`);
  }
  case "capture-mode":
    return one(`The capture mode of ${peripheral} ${NOT_YET}: it counts time, not the edges on a pin.`);
  case "mode-bits": {
    const bits = bitsOf(/bits (0x[0-9A-F]+)/);
    if (bits === 0x04) {
      return setting(peripheral, "capture-mode", detail); // the choice between edge count and edge time
    }
    const parts = [[0x08, "PWM output"], [0x04, "edge capture"], [0x20, "match interrupt"], [0x40, "wait for a trigger"], [0x200, "PWM interrupt"]].filter(([bit]) => bits & bit).map(([, text]) => text);
    return one(`The ${parts.join(" with ") || "mode"} of ${peripheral} ${NOT_YET}.`);
  }
  case "rtc-or-reserved-config":
    return one(`The real-time-clock mode of ${peripheral} ${NOT_YET}.`);
  case "system-reset-request":
    return one(`A reset by the program ${NOT_YET}: use the Reset button.`);
  default:
    return one(`${peripheral}: ${plain(detail)}.`);
  }
}

/** The models' own words, for what has no sentence of its own. */
const plain = (text) => text.replace(/\b(is|are) not modeled( yet)?/g, "$1 not supported by the simulator yet").replace(/\.$/, "");

const inDetail = (event) => `${event.line ? `${event.file}:${event.line}  ` : ""}${event.type === "unsupported-feature"
  ? `${event.peripheral} ${event.feature}: ${event.detail}` : `${event.access} ${event.peripheral} ${event.address}: ${event.reason}`}`;

/** The rows of one run, one for each piece of hardware. */
export class UnsupportedHardware {
  #rows = new Map();
  #early = []; // clock bits of a family (RCGCPWM), before an event names the module (PWM0)
  #inBrowser;

  /** `browserHas(module)`: whether only the browser edition has a model of it. */
  constructor({ browserHas = () => false } = {}) {
    this.#inBrowser = browserHas;
  }

  reset() {
    this.#rows.clear();
    this.#early = [];
  }

  /**
   * The row that an event belongs to, new or longer than before: { key, level, message, file, line, accesses, details }.
   * The place is that of its first access; `details` has a line for each different access, with how often it happened, since
   * a loop can repeat one without end. Null for an event that says nothing before the next one.
   */
  add(event) {
    const { waits = null, ready = null, ...about } = explain(event);
    let row = waits ? [...this.#rows.values()].filter(({ key }) => familyOf(key) === waits).at(-1) : this.#rows.get(about.key);
    if (!row && waits && !ready) {
      this.#early.push({ family: waits, event });
      return null;
    }
    if (!row) {
      const before = this.#early.filter(({ family }) => family === familyOf(about.key)).map((early) => early.event);
      this.#early = this.#early.filter(({ family }) => family !== familyOf(about.key));
      const { file = null, line = null } = [...before, event].find((one) => one.line) ?? {};
      row = { ...about, file, line, accesses: 0, details: new Map() };
      before.forEach((early) => count(row, early));
      if (about.module && this.#inBrowser(about.module)) {
        row.message = `${about.message} The browser edition has it.`;
      }
      this.#rows.set(about.key, row);
    }
    count(row, event);
    if (ready && !row.ready) {
      row.ready = ready;
      row.message += ` A program that waits for its ready bit (${ready}) does not get any further.`;
    }
    const { key, level, message, file, line, accesses } = row;
    return { key, level, message, file, line, accesses, details: [...row.details].map(([text, times]) => (times > 1 ? `${text} (×${times})` : text)) };
  }
}

function count(row, event) {
  const text = inDetail(event);
  row.accesses += 1;
  row.details.set(text, (row.details.get(text) ?? 0) + 1);
}

/** The diagnostics of a build, with a note after each error about a module that the device header leaves out. */
export function explainUndeclared(diagnostics) {
  return diagnostics.flatMap((diagnostic) => {
    const [name, same, watchdog, flash] = UNDECLARED.exec(/^['‘](\w+)['’] undeclared/.exec(diagnostic.message)?.[1] ?? "") ?? [];
    const what = same ?? (watchdog ? `WDT${watchdog}` : flash && "FLASHCTL");
    return diagnostic.severity === "error" && what
      ? [diagnostic, { ...diagnostic, severity: "note", message: `${name}${KNOWN_AS[familyOf(what)] ? ` (${KNOWN_AS[familyOf(what)]})` : ""} ${NOT_YET}, so its TM4C123.h does not have it.` }]
      : [diagnostic];
  });
}
