/*
 * What a run showed about the pins a program uses, for "Check wiring"
 * (check-wiring.js): the analog inputs it converted, an I2C address that nobody
 * answered, and the GPIO pin it uses for each line of an LCD.
 *
 * The LCD's lines come from the usual way to start an HD44780 in 4-bit
 * mode: 0x3 up to three times, 0x2, then "function set" and the other start-up commands, a
 * nibble with each falling edge of E. Only one choice of pins makes the first
 * falling edges read like that, whatever is wired to them. With no such choice,
 * or more than one, nothing is claimed.
 *
 * Pure module — no DOM access. It only reads events and changes nothing.
 */

/** Register writes kept from the start of a run: an LCD's start-up takes about 100. */
const MAX_WRITES = 1000;
/** Falling edges of E looked at, and the fewest that show a start-up. */
const EDGES = 26;
const MIN_EDGES = 8;
/** More changing pins than this are not only an LCD's. */
const MAX_PINS = 9;

/** The commands a program sends while it starts an LCD. */
const isStartCommand = (byte) => byte === 0x01 || byte === 0x02 || (byte >= 0x04 && byte <= 0x1F) || (byte & 0xF3) === 0x20 || byte === 0x80;

/** How many of these nibbles are an LCD's start in 4-bit mode (up to "display on"), or 0. */
function startLength(nibbles) {
  for (let skip = 0; skip <= 6 && nibbles.slice(0, skip).every((n) => n === 0 || n === 2 || n === 3); skip++) {
    let functionSet = false;
    let on = false;
    for (let n = skip; n + 1 < nibbles.length && n < skip + 18; n += 2) {
      const byte = nibbles[n] * 16 + nibbles[n + 1];
      if (!isStartCommand(byte) || (n === skip && (byte & 0xF3) !== 0x20)) {
        break;
      }
      functionSet ||= (byte & 0xFB) === 0x28;
      on ||= byte >= 0x0C && byte <= 0x0F;
      if (functionSet && on) {
        return n + 2;
      }
    }
  }
  return 0;
}

/** Every { lines: { E, D4, D5, D6, D7, RS }, final } that makes `writes` (the output levels after each register write) an LCD's start. */
function lcdStarts(writes) {
  const pins = [...new Set(writes.flatMap((levels) => Object.keys(levels)))];
  const found = [];
  for (const E of pins) {
    const falls = writes.filter((levels, n) => n > 0 && writes[n - 1][E] === 1 && levels[E] === 0).slice(0, EDGES);
    const others = pins.filter((pin) => pin !== E && falls.some((levels) => levels[pin] === 1) && falls.some((levels) => levels[pin] === 0));
    if (falls.length < MIN_EDGES || others.length < 4 || others.length > MAX_PINS) {
      continue;
    }
    const choose = (data) => {
      if (data.length < 4) {
        others.filter((pin) => !data.includes(pin)).forEach((pin) => choose([...data, pin]));
        return;
      }
      const length = startLength(falls.map((levels) => data.reduce((nibble, pin, bit) => nibble | ((levels[pin] === 1 ? 1 : 0) << bit), 0)));
      // RS is LOW for all of these commands, and HIGH for the characters after them.
      const RS = length ? others.filter((pin) => !data.includes(pin) && falls.slice(0, length).every((levels) => levels[pin] !== 1)) : [];
      if (RS.length) {
        found.push({ lines: { E, D4: data[0], D5: data[1], D6: data[2], D7: data[3], RS: RS.length === 1 ? RS[0] : null }, final: falls.length === EDGES });
      }
    };
    choose([]);
  }
  return found;
}

export class RunEvidence {
  constructor() {
    this.reset();
  }

  /** A new run, or a reset of the MCU: the program starts again. */
  reset() {
    /** "AIN0" -> { volts, code } of the last conversion. */
    this.adc = new Map();
    /** "AIN0" -> { kind, detail } of the ADC model's warning. */
    this.adcWarnings = new Map();
    /** { address, detail } of the last I2C address without an answer; null once a device took a byte. */
    this.i2cNoAnswer = null;
    this.writes = [];
    this.levels = {};
    this.update = null;
    this.solved = { writes: 0, lines: null, final: false };
  }

  handleEvent(event) {
    switch (event.type) {
    case "digital-pin-changed": {
      if (this.writes.length >= MAX_WRITES) {
        return;
      }
      // The changes of one register write count together (`update`).
      const { pinId } = event.pin;
      const update = `${pinId.slice(0, 2)}:${event.update}:${event.virtualTimeNs}`;
      if (update !== this.update) {
        this.update = update;
        this.writes.push(this.levels = { ...this.levels });
      }
      if (event.drive === "output") {
        this.levels[pinId] = event.level;
      } else {
        delete this.levels[pinId];
      }
      break;
    }
    case "adc-sequence-complete":
      event.samples.forEach(({ input, volts, code }) => this.adc.set(input, { volts, code }));
      break;
    case "adc-input-warning":
      this.adcWarnings.set(event.input, { kind: event.kind, detail: event.detail });
      break;
    case "i2c-warning":
      if (event.warning === "no-answer") {
        this.i2cNoAnswer = { address: event.address, detail: event.detail };
      }
      break;
    case "i2c-transfer":
      this.i2cNoAnswer = null;
      break;
    default:
    }
  }

  /** The GPIO pin the program uses for each line of an LCD, { E, RS (null: not clear), D4, D5, D6, D7 }, or null when it does not show. */
  get lcdLines() {
    if (!this.solved.final && this.solved.writes !== this.writes.length) {
      const starts = lcdStarts(this.writes);
      this.solved = { lines: null, final: false, ...(starts.length === 1 && starts[0]), writes: this.writes.length };
    }
    return this.solved.lines;
  }
}
