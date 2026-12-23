/*
 * Connects an LCD1602 part in the circuit workspace to the simulated MCU: the
 * parallel module of Lab 8, and the same module behind an I2C backpack.
 *
 * `bindLcd()` resolves, from the wired diagram, which board GPIOs and fixed
 * levels (5V/3.3V, GND) reach each LCD pin through direct connections.
 * `LcdSimulation` then consumes the GPIO model's `digital-pin-changed`
 * events in order, applies the pin changes of one register write together
 * (`update`/`updateSize`), and strobes the HD44780 controller on every
 * falling edge of E. Everything shown on the LCD therefore comes from GPIO
 * activity of the running firmware.
 *
 * Signals must be wired directly (wires, board-internal shorts such as
 * R9/R10); a resistor in a signal line is not a supported LCD connection.
 *
 * `bindI2cLcd()` and `I2cLcdSimulation` do the same for the I2C module: what its
 * four pins reach, and a PCF8574 whose outputs work the HD44780's pins. The bytes
 * come from I2C0's `i2c-transfer` events, which name the devices that answered.
 * Pure module — no DOM access.
 */
import { SUPPLY_VOLTS } from "./analog.js";
import { splitEndpoint } from "./diagram.js";
import { buildNets } from "./netlist.js";
import { Hd44780 } from "./hd44780.js";

export const LCD_SIGNALS = Object.freeze(["RS", "RW", "E", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7"]);

/**
 * Contrast of the characters (0 invisible, 1 full) for the voltage on V0, as a
 * share of the LCD's supply. The liquid crystal is driven by VDD − V0: on a
 * 5 V module the text is clear with V0 up to about 0.5 V (10 %), fades as V0
 * rises, and is gone from about 2 V (40 %). An approximate model; real modules
 * differ, and the dark boxes of too low a V0 are not drawn.
 */
export const CONTRAST_FULL_BELOW = 0.1;
export const CONTRAST_GONE_ABOVE = 0.4;

export function lcdContrast(v0Volts, supplyVolts) {
  if (!Number.isFinite(v0Volts) || !(supplyVolts > 0)) {
    return 1;
  }
  const share = v0Volts / supplyVolts;
  const level = (CONTRAST_GONE_ABOVE - share) / (CONTRAST_GONE_ABOVE - CONTRAST_FULL_BELOW);
  return Math.round(Math.min(1, Math.max(0, level)) * 1000) / 1000;
}

/**
 * The contrast an LCD shows now, from the voltage on its V0 in `analog` (an
 * evaluateAnalog() result, which follows a knob while it is dragged). With V0
 * open, the module's own resistors pull it up to VDD: no text. Null when the
 * voltage is not known (V0 on a GPIO, for example): full contrast.
 * @returns {{ level: number, volts: number, supplyVolts: number, pot: string|null, open: boolean } | null}
 */
export function contrastOf(binding, analog) {
  const supplyVolts = binding?.supplyVolts ?? null;
  const { volts: wired = null, open = false, pot = null } = analog?.v0?.[binding?.partId] ?? {};
  const volts = open ? supplyVolts : wired;
  if (!Number.isFinite(volts) || !(supplyVolts > 0)) {
    return null;
  }
  return { level: lcdContrast(volts, supplyVolts), volts, supplyVolts, pot, open };
}

/** What the pins of a part reach through direct connections. */
function pinReader(diagram, catalog, partId) {
  const nets = buildNets(diagram, catalog);
  /** The other pins on `pin`'s net, with their parts. Breadboard holes only carry the net: they are no connection of their own. */
  const others = (pin) => {
    const root = nets.strong.find(`${partId}:${pin}`);
    return nets.nodes
      .filter((member) => member !== `${partId}:${pin}` && nets.strong.find(member) === root)
      .map((member) => {
        const { partId: otherId, pin: otherPin } = splitEndpoint(member);
        return { pin: otherPin, part: diagram.parts.find((p) => p.id === otherId) };
      })
      .filter(({ part }) => catalog[part.type].kind !== "breadboard");
  };
  const describe = (pin) => {
    const result = { gpios: [], high: false, low: false, connected: false };
    for (const { part, pin: otherPin } of others(pin)) {
      result.connected = true;
      const role = catalog[part.type].role?.(otherPin);
      if (role?.kind === "gpio" && !result.gpios.includes(role.gpio)) {
        result.gpios.push(role.gpio);
      } else if (role?.kind === "power") {
        result.high = true;
      } else if (role?.kind === "ground") {
        result.low = true;
      }
    }
    return result;
  };
  const joined = (a, b) => nets.strong.find(`${partId}:${a}`) === nets.strong.find(`${partId}:${b}`);
  return { others, describe, joined };
}

/**
 * @returns {{
 *   partId: string,
 *   signals: Record<string, { gpios: string[], high: boolean, low: boolean }>,
 *   powered: boolean, backlight: boolean, contrastConnected: boolean,
 *   supplyVolts: number|null,
 *   interface: "4-bit"|"8-bit"|"incomplete", errors: string[], notes: string[],
 * }}
 */
export function bindLcd(diagram, catalog, partId) {
  const { others, describe } = pinReader(diagram, catalog, partId);
  const errors = [];
  const notes = [];
  const signals = {};
  for (const name of LCD_SIGNALS) {
    signals[name] = describe(name);
    if (signals[name].high && signals[name].low) {
      errors.push(`LCD ${name} is tied to both a supply and GND.`);
    }
  }
  const vdd = describe("VDD");
  const vss = describe("VSS");
  const powered = vdd.high && !vdd.low && vss.low && !vss.high;
  if (!powered) {
    errors.push("LCD is not powered: connect VDD to 5V (or 3.3V) and VSS to GND.");
  }
  const a = describe("A");
  const k = describe("K");
  const backlight = a.high && k.low;
  const contrastConnected = describe("V0").connected;
  if (!contrastConnected) {
    notes.push("V0 (contrast) is not connected, so the text cannot be seen: wire it to a potentiometer's wiper, or to GND.");
  }
  // The contrast (contrastOf) goes by V0's share of the supply on VDD.
  const supplies = [...new Set(others("VDD")
    .map(({ part, pin }) => catalog[part.type].role?.(pin))
    .filter((role) => role?.kind === "power" && SUPPLY_VOLTS[role.net] !== undefined)
    .map((role) => SUPPLY_VOLTS[role.net]))];
  const supplyVolts = supplies.length === 1 ? supplies[0] : null;

  const driven = (name) => signals[name].gpios.length > 0 || signals[name].high || signals[name].low;
  const dataHigh = ["D4", "D5", "D6", "D7"].every((name) => signals[name].gpios.length > 0);
  const dataLow = ["D0", "D1", "D2", "D3"].every((name) => signals[name].gpios.length > 0);
  let iface = "incomplete";
  if (dataHigh && signals.RS.gpios.length && signals.E.gpios.length && driven("RW")) {
    iface = dataLow ? "8-bit" : "4-bit";
  } else if (powered) {
    errors.push("LCD needs RS, E, and D4-D7 wired to GPIOs, and RW wired to GND or a GPIO.");
  }
  if (signals.RW.gpios.length && signals.RW.low) {
    notes.push(`RW is tied to GND and also wired to ${signals.RW.gpios.join("/")} (D-024): driving it HIGH is a short.`);
  }
  return { partId, signals, powered, backlight, contrastConnected, supplyVolts, interface: iface, errors, notes };
}

/** Resolves one LCD input from the current GPIO states. */
function signalLevel(signal, pinStates) {
  let high = signal.high;
  let low = signal.low;
  for (const gpio of signal.gpios) {
    const state = pinStates.get(gpio);
    if (state?.level === 1 && (state.drive === "output" || state.drive === "conflict")) {
      high = true;
    } else if (state?.level === 0 && (state.drive === "output" || state.drive === "conflict")) {
      low = true;
    } else if (state?.drive === "conflict") {
      high = true;
      low = true;
    }
  }
  if (high && low) {
    return null; // contention: undefined level
  }
  return high ? 1 : low ? 0 : null;
}

export class LcdSimulation {
  /**
   * @param binding  result of bindLcd()
   * @param options  { powerOnNs } virtual time at which the LCD powered up
   */
  constructor(binding, { powerOnNs = 0n } = {}) {
    this.binding = binding;
    this.controller = new Hd44780({ powerOnNs });
    this.pinStates = new Map();
    this.pending = null;
    this.e = null;
    this.edges = 0;
    this.undefinedStrobes = 0;
  }

  /** Feeds one simulator event; only digital-pin-changed events matter. */
  handleEvent(event) {
    if (event.type === "port-snapshot") {
      this.#flush();
      for (const pin of event.pins ?? []) {
        this.pinStates.set(pin.pinId, { level: pin.level, drive: pin.drive });
      }
      this.#evaluate(BigInt(event.virtualTimeNs ?? 0));
      return;
    }
    if (event.type !== "digital-pin-changed") {
      return;
    }
    const key = event.update === undefined ? null : `${event.pin.pinId.slice(0, 2)}:${event.update}`;
    if (this.pending && this.pending.key !== key) {
      this.#flush();
    }
    if (!this.pending) {
      this.pending = { key, events: [] };
    }
    this.pending.events.push(event);
    if (key === null || this.pending.events.length >= (event.updateSize ?? 1)) {
      this.#flush();
    }
  }

  #flush() {
    if (!this.pending) {
      return;
    }
    const { events } = this.pending;
    this.pending = null;
    for (const event of events) {
      this.pinStates.set(event.pin.pinId, { level: event.level, drive: event.drive });
    }
    this.#evaluate(BigInt(events.at(-1).virtualTimeNs));
  }

  #evaluate(timeNs) {
    if (!this.binding.powered || this.binding.interface === "incomplete") {
      return;
    }
    const level = (name) => signalLevel(this.binding.signals[name], this.pinStates);
    const e = level("E");
    if (this.e === 1 && e === 0) {
      this.edges++;
      let data = 0;
      let undefinedLines = false;
      const lines = this.binding.interface === "8-bit" ? ["D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7"] : ["D4", "D5", "D6", "D7"];
      for (const name of lines) {
        const value = level(name);
        if (value === null) {
          undefinedLines = true;
        }
        if (value === 1) {
          data |= 1 << Number(name.slice(1));
        }
      }
      const rs = level("RS");
      const rw = level("RW");
      if (undefinedLines || rs === null || rw === null) {
        this.undefinedStrobes++;
      }
      this.controller.latch({ rs: rs === 1 ? 1 : 0, rw: rw === 1 ? 1 : 0, data }, timeNs);
    }
    this.e = e;
  }

  /** Current display. A register write whose pin events are still arriving is not applied yet. */
  snapshot() {
    const snapshot = this.controller.snapshot();
    return {
      ...snapshot,
      powered: this.binding.powered,
      backlight: this.binding.backlight,
      interface: this.binding.interface,
      errors: this.binding.errors,
      notes: this.binding.notes,
      edges: this.edges,
      undefinedStrobes: this.undefinedStrobes,
    };
  }
}

// --- The I2C module: a PCF8574 backpack on the same LCD ------------------------------

/** I2C0's pins on the LaunchPad: the lines the module has to reach. */
const I2C_PINS = Object.freeze({ SDA: "PB3", SCL: "PB2" });

/** The addresses the choice in the inspector offers, with the chip each belongs to (A0–A2 open, as sold). */
export const I2C_LCD_ADDRESSES = Object.freeze({ "0x27": "PCF8574", "0x3F": "PCF8574A" });

/** The fastest SCL the PCF8574's data sheet allows. */
const PCF8574_MAX_HZ = 100_000;

/** The PCF8574's outputs on the LCD's pins. */
const BACKPACK = Object.freeze({ rs: 1 << 0, rw: 1 << 1, enable: 1 << 2, backlight: 1 << 3, data: 0xF0 });

/** A stored I2C address ("0x27") as a number, or null when no PCF8574 can have it (0x20–0x27, and 0x38–0x3F for the A type). */
export function parseI2cAddress(value) {
  const address = /^\s*0x[0-9a-f]{2}\s*$/i.test(String(value ?? "")) ? Number.parseInt(value, 16) : NaN;
  return (address >= 0x20 && address <= 0x27) || (address >= 0x38 && address <= 0x3F) ? address : null;
}

export const formatI2cAddress = (address) => `0x${address.toString(16).toUpperCase().padStart(2, "0")}`;

/**
 * What the four pins of an I2C LCD reach. `device` is what I2C0 finds on its bus
 * (the engine's `i2c` input, Machine.setI2cDevices); null when no device can have
 * the stored address.
 * @returns {{
 *   partId: string, address: number|null, powered: boolean, ready: boolean,
 *   device: { id: string, address: number, powered: boolean, scl: string[], sda: string[], maxHz: number, fault?: string } | null,
 *   errors: string[], notes: string[],
 * }}
 */
export function bindI2cLcd(diagram, catalog, partId) {
  const { others, describe, joined } = pinReader(diagram, catalog, partId);
  const part = diagram.parts.find((p) => p.id === partId);
  const stored = part.attrs?.address ?? catalog[part.type].defaultAttrs.address;
  const address = parseI2cAddress(stored);
  const errors = [];
  const notes = [];
  const vcc = describe("VCC");
  const gnd = describe("GND");
  const powered = vcc.high && !vcc.low && gnd.low && !gnd.high;
  if (!powered) {
    errors.push("Not powered: connect VCC to 5V (VBUS) and GND to GND.");
  } else if (others("VCC").some(({ part: other, pin }) => catalog[other.type].role?.(pin)?.net === "3.3V")) {
    notes.push("VCC is on 3.3 V: the LCD is a 5 V module, and its text can be too faint to read on the bench.");
  }
  if (address === null) {
    errors.push(`"${stored}" is not an address a PCF8574 can have: 0x20 to 0x27, or 0x38 to 0x3F for the PCF8574A.`);
  }
  const lines = { SDA: describe("SDA"), SCL: describe("SCL") };
  let fault;
  if (joined("SDA", "SCL")) {
    fault = "SDA and SCL are joined";
  } else {
    const tied = Object.keys(lines).find((name) => lines[name].high || lines[name].low);
    fault = tied && `${tied} is tied to ${lines[tied].low ? "GND" : "a supply"}`;
  }
  if (fault) {
    errors.push(`${fault}: each line goes only to its own pin (${Object.entries(I2C_PINS).map(([name, gpio]) => `${name} to ${gpio}`).join(", ")}).`);
  } else if (lines.SDA.gpios.includes(I2C_PINS.SCL) && lines.SCL.gpios.includes(I2C_PINS.SDA)) {
    errors.push("SDA and SCL are swapped: SDA goes to PB3 and SCL to PB2.");
  } else {
    for (const [name, gpio] of Object.entries(I2C_PINS)) {
      if (!lines[name].gpios.includes(gpio)) {
        const wired = lines[name].gpios.length ? `is on ${lines[name].gpios.join("/")}, not on` : "is not connected: wire it to";
        errors.push(`${name} ${wired} ${gpio} (I2C0${name}).`);
      }
    }
  }
  const device = address === null ? null : {
    id: partId, address, powered, scl: lines.SCL.gpios, sda: lines.SDA.gpios, maxHz: PCF8574_MAX_HZ, ...(fault ? { fault: `${partId}'s ${fault}` } : {}),
  };
  return { partId, address, powered, ready: errors.length === 0, device, errors, notes };
}

/**
 * The PCF8574 and the LCD behind it. A byte that reaches the chip sets its eight
 * outputs at once (P0 = RS, P1 = RW, P2 = E, P3 = backlight, P4–P7 = D4–D7), and
 * E going low latches a nibble. At power-on every output is HIGH, so the backlight
 * is on before any program runs.
 */
export class I2cLcdSimulation {
  /**
   * @param binding  result of bindI2cLcd()
   * @param options  { powerOnNs } virtual time at which the module powered up
   */
  constructor(binding, { powerOnNs = 0n } = {}) {
    this.binding = binding;
    this.controller = new Hd44780({ powerOnNs });
    this.outputs = 0xFF;
    this.bytes = 0; // received since power-on
  }

  /** Feeds one simulator event; only the bytes this module acknowledged matter. */
  handleEvent(event) {
    if (event.type !== "i2c-transfer" || !event.devices.includes(this.binding.partId)) {
      return;
    }
    const before = this.outputs;
    this.outputs = event.data;
    // The first byte ends the state after power-on (RW and E both HIGH: a read), which writes nothing.
    if (this.bytes++ > 0 && (before & BACKPACK.enable) && !(event.data & BACKPACK.enable)) {
      this.controller.latch({ rs: before & BACKPACK.rs ? 1 : 0, rw: before & BACKPACK.rw ? 1 : 0, data: before & BACKPACK.data }, BigInt(event.virtualTimeNs));
    }
  }

  /** Current display. `boxes`: the row of solid boxes on line 1 of an LCD that has power but was not started. */
  snapshot() {
    const snapshot = this.controller.snapshot();
    const { powered, errors, notes } = this.binding;
    return {
      ...snapshot,
      powered,
      backlight: powered && (this.outputs & BACKPACK.backlight) !== 0,
      boxes: powered && !snapshot.displayOn && snapshot.mode.lines === 1,
      errors,
      notes,
      bytes: this.bytes,
      outputs: this.outputs,
    };
  }
}
