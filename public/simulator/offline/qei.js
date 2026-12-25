/*
 * TM4C123 Simulator — offline edition: quadrature encoder interfaces (QEI0, QEI1).
 *
 * Original project code, after chapter 21 of the TM4C123GH6PM data sheet
 * (SPMS376E); the same model, with the same events, as
 * simulator/renode/peripherals/TM4C123QuadratureEncoder.cs (decision D-057).
 *
 * Modeled: the pins (AFSEL, DEN, 6 in PCTL), inversion and swap, the noise
 * filter, the position in both capture modes, its wrap at QEIMAXPOS or its
 * reset by the index pulse, the direction, the error flag, the velocity timer
 * with its predivider, the four interrupts, clock gating and the software
 * reset. Not modeled, and reported: the clock/direction signal mode (SIGMODE).
 *
 * Nothing is computed while the inputs rest: a level that changes on a pin
 * schedules the moment it passes the filter, and the velocity timer the end of
 * its window.
 */

/** 6 in a pin's PCTL field is its QEI signal. */
export const QEI_PCTL = 6;

/** The pins that carry the signals (data sheet table 21-1): pin index (port * 8 + pin) → [module, signal]. */
export const QEI_PINS = new Map(Object.entries({
  PF0: "0A", PD6: "0A", PF1: "0B", PD7: "0B", PF4: "0I", PD3: "0I", PC5: "1A", PC6: "1B", PC4: "1I",
}).map(([pin, signal]) => ["ABCDEF".indexOf(pin[1]) * 8 + Number(pin[2]), [Number(signal[0]), signal[1]]]));

const CTL_ENABLE = 1 << 0;
const CTL_SWAP = 1 << 1;
const CTL_SIGMODE = 1 << 2;
const CTL_CAPMODE = 1 << 3;
const CTL_RESMODE = 1 << 4;
const CTL_VELEN = 1 << 5;
const CTL_VELDIV_SHIFT = 6;
const CTL_INV_SHIFT = 9; // INVA, INVB and INVI: bits 9, 10 and 11
const CTL_FILTEN = 1 << 13;
const CTL_FILTCNT_SHIFT = 16;
const CTL_MASK = 0x000F3FFF;

/** The bits of QEIINTEN, QEIRIS and QEIISC. */
const INT_INDEX = 1 << 0;
const INT_TIMER = 1 << 1;
const INT_DIR = 1 << 2;
const INT_ERROR = 1 << 3;
const INT_MASK = 0xF;

/** NVIC lines of QEI0 and QEI1 (data sheet table 2-9). */
const IRQS = [13, 38];

/** The pins' setup must have stood this long before the console says what is missing in it: a program sets them up in any order. */
const SETUP_NS = 1_000_000;

const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, "0")}`;

/** "PF0", from port * 8 + pin. */
const pinName = (pin) => `P${"ABCDEF"[pin >>> 3]}${pin & 7}`;

export class QuadratureEncoderInterface {
  constructor(machine, index) {
    this.machine = machine;
    this.index = index;
    this.name = `QEI${index}`;
    this.base = 0x4002C000 + 0x1000 * index;
    /** PhA, PhB and IDX: `carrier` is the pin that carries it, `raw` the level there, `level` what has passed the filter, `dueNs` when `raw` does. */
    this.inputs = ["A", "B", "I"].map((signal) => ({
      name: `${signal === "I" ? "IDX" : `Ph${signal}`}${index}`,
      pins: [...QEI_PINS].filter(([, [module, of]]) => module === index && of === signal).map(([pin]) => pin),
      carrier: null,
      raw: false,
      level: false,
      dueNs: Infinity,
    }));
    /** The filter's next event. */
    this.nextNs = Infinity;
    /** The velocity timer: `nextNs` is the end of its window. */
    this.window = { nextNs: Infinity, fire: () => this.windowEnded() };
    machine.timed.push(this, this.window);
    this.irqAsserted = false;
    this.reset();
  }

  get clock() {
    return (this.machine.sysctl.qeiClocks & (1 << this.index)) !== 0;
  }

  get enabled() {
    return (this.ctl & CTL_ENABLE) !== 0;
  }

  reset() {
    this.ctl = 0;
    this.reverse = false;
    this.error = false;
    this.position = 0;
    this.maxPosition = 0;
    this.load = 0;
    this.timeLeft = 0; // QEITIME while the timer rests
    this.count = 0;
    this.divided = 0; // edges the predivider has taken since its last pulse
    this.speed = 0;
    this.inten = 0;
    this.ris = 0;
    this.setupNs = 0; // when the module was enabled, or its signals came to other pins
    this.pinsChecked = false;
    this.told = new Set(); // what the console has said since this reset
    this.hz = this.machine.systemClockHz();
    this.window.nextNs = Infinity;
    this.settle();
    this.updateInterrupts();
  }

  // --- Registers ------------------------------------------------------------------

  read(offset) {
    this.requireClock(offset, "read", 0);
    if (offset === 0x004 || offset === 0x008 || offset === 0x01C) {
      this.checkPins(); // the program uses what the module counts
    }
    switch (offset) {
    case 0x000: return this.ctl;
    case 0x004: return (this.error ? 1 : 0) | (this.reverse ? 2 : 0);
    case 0x008: return this.position;
    case 0x00C: return this.maxPosition;
    case 0x010: return this.load;
    case 0x014: return this.time();
    case 0x018: return this.count;
    case 0x01C: return this.speed;
    case 0x020: return this.inten;
    case 0x024: return this.ris;
    case 0x028: return this.ris & this.inten;
    default:
      this.reportUnsupported(offset, "read", 0, "register not modeled");
      return 0;
    }
  }

  write(offset, value) {
    this.requireClock(offset, "write", value);
    if (this.machine.sysctl.srqei & (1 << this.index)) {
      return; // in reset until the program clears its bit in SRQEI
    }
    switch (offset) {
    case 0x000: this.setControl(value); return;
    case 0x008:
      if (this.enabled) {
        this.position = value >>> 0;
      } else if ((value >>> 0) !== this.position) {
        this.warn("position", `${this.name}'s POS was written before the module was enabled, so it stays ${this.position}: set ENABLE (bit 0 of CTL) first`);
      }
      return;
    case 0x00C:
      this.maxPosition = value >>> 0;
      this.tellSetup();
      return;
    case 0x010:
      this.load = value >>> 0;
      this.runTimer(); // a timer that rests at 0 takes it at once, a running one at the end of its window
      return;
    case 0x020:
      this.inten = value & INT_MASK;
      this.updateInterrupts();
      return;
    case 0x028:
      this.ris &= ~value;
      this.updateInterrupts();
      return;
    case 0x004: case 0x014: case 0x018: case 0x01C: case 0x024:
      this.reportUnsupported(offset, "write", value, "register is read-only");
      return;
    default:
      this.reportUnsupported(offset, "write", value, "register not modeled");
    }
  }

  setControl(value) {
    const before = this.ctl;
    this.ctl = (value & CTL_MASK) | (before & CTL_ENABLE); // only SRQEI clears ENABLE
    if (this.ctl & ~before & CTL_SIGMODE) {
      this.machine.emit("unsupported-feature", { peripheral: this.name, feature: "signal-mode", detail: "SIGMODE = 1 (clock and direction signals) is not modeled; the position does not change" });
    }
    if (this.ctl & ~before & CTL_ENABLE) {
      this.settle(); // the edges are counted from here on
      this.setupChanged();
    } else if (this.ctl & CTL_FILTEN) {
      this.follow(); // an inversion or a swap changes what the decoder sees
    } else {
      this.pass();
    }
    this.tellSetup();
    this.runTimer();
  }

  // --- The inputs ------------------------------------------------------------------

  /** Now: the exact time of the event that is firing, since the program may be a few instructions past it. */
  get now() {
    return this.machine.firingNs ?? this.machine.nowNs();
  }

  /** Finds the pin that carries an input now, if one does: the first of its pins with AFSEL, DEN and 6 in PCTL. Returns its level (LOW without one). */
  sample(input) {
    const at = input.pins.find((pin) => this.machine.gpio[pin >>> 3].qeiLevel(pin & 7) !== null) ?? null;
    if (at !== input.carrier) {
      input.carrier = at;
      this.setupChanged();
    }
    return at !== null && this.machine.gpio[at >>> 3].qeiLevel(at & 7);
  }

  /** How long a new level must stand to pass the filter: 3 samples, FILTCNT + 2 clocks apart. */
  get filterNs() {
    return (3 * (((this.ctl >>> CTL_FILTCNT_SHIFT) & 0xF) + 2) * 1e9) / this.machine.systemClockHz();
  }

  /** The levels as they are now, without an edge: the state the module starts from. */
  settle() {
    for (const input of this.inputs) {
      input.raw = this.sample(input);
      input.level = input.raw;
      input.dueNs = Infinity;
    }
    this.seen = this.signals();
    this.schedule();
  }

  /** From a GPIO port: a level on a pin that carries a signal, or which pins do, changed. */
  inputsChanged() {
    if (!this.clock || !this.enabled) {
      return;
    }
    const dueNs = this.now + this.filterNs;
    for (const input of this.inputs) {
      const raw = this.sample(input);
      if (raw !== input.raw) {
        input.raw = raw;
        input.dueNs = raw === input.level ? Infinity : dueNs; // back before it passed: the filter took it for noise
      }
    }
    if (this.ctl & CTL_FILTEN) {
      this.schedule();
    } else {
      this.pass();
    }
  }

  schedule() {
    this.nextNs = Math.min(...this.inputs.map((input) => input.dueNs));
    this.machine.reschedule();
  }

  /** The filter passes the levels that have stood long enough. */
  fire() {
    this.pass(this.nextNs);
  }

  /** The levels due by `ns` reach the decoder; all of them without the filter. */
  pass(ns = Infinity) {
    for (const input of this.inputs) {
      if (input.dueNs <= ns) {
        input.level = input.raw;
        input.dueNs = Infinity;
      }
    }
    this.follow();
    this.schedule();
  }

  /** PhA, PhB and IDX as the decoder sees them: each inverted if INVA, INVB or INVI says so, then PhA and PhB swapped (figure 21-2). */
  signals() {
    const [a, b, index] = this.inputs.map((input, n) => input.level !== ((this.ctl & (1 << (CTL_INV_SHIFT + n))) !== 0));
    return this.ctl & CTL_SWAP ? { a: b, b: a, index } : { a, b, index };
  }

  // --- The decoder -------------------------------------------------------------------

  /** Compares the signals with the last ones: an edge counts, two at once are an error. */
  follow() {
    const before = this.seen;
    this.seen = this.signals();
    if (!this.enabled || this.ctl & CTL_SIGMODE) {
      return;
    }
    const { a, b, index } = this.seen;
    const onA = a !== before.a;
    const onB = b !== before.b;
    if (onA && onB) {
      this.error = true; // which way it turned cannot be told
      this.raise(INT_ERROR);
    } else if (onA || onB) {
      this.error = false;
      // Forward: PhA leads. After an edge on PhA the two signals differ, after one on PhB they are the same.
      const reverse = onA ? a === b : a !== b;
      if (reverse !== this.reverse) {
        this.reverse = reverse;
        this.raise(INT_DIR);
      }
      if (onA || this.ctl & CTL_CAPMODE) {
        this.step();
      }
    }
    if (index && !before.index) {
      if (this.ctl & CTL_RESMODE) {
        this.position = 0;
      }
      this.raise(INT_INDEX);
    }
  }

  /** One counted edge: the position moves by one, and the velocity counter by one every 2^VELDIV edges. */
  step() {
    if (this.reverse) {
      this.position = this.position === 0 ? this.maxPosition : this.position - 1;
    } else {
      const wraps = !(this.ctl & CTL_RESMODE) && this.position >= this.maxPosition;
      this.position = wraps ? 0 : (this.position + 1) >>> 0;
    }
    if (this.ctl & CTL_VELEN) {
      this.divided += 1;
      if (this.divided >= this.predivider) {
        this.divided = 0;
        this.count = (this.count + 1) >>> 0;
      }
    }
  }

  // --- The velocity timer ---------------------------------------------------------------

  get predivider() {
    return 1 << ((this.ctl >>> CTL_VELDIV_SHIFT) & 0x7);
  }

  /** QEITIME: LOAD at the start of a window, 0 in its last clock. */
  time() {
    if (this.window.nextNs === Infinity) {
      return this.timeLeft;
    }
    const clocks = Math.ceil(((this.window.nextNs - this.now) * this.hz) / 1e9 - 1e-6);
    return Math.max(0, clocks - 1) >>> 0;
  }

  /** Lets the timer count on from where it rests, or stops it there, as the clock, ENABLE and VELEN say. With LOAD 0 it stays at 0. */
  runTimer() {
    const running = this.window.nextNs !== Infinity;
    const run = this.clock && this.enabled && (this.ctl & CTL_VELEN) !== 0 && (running || this.timeLeft !== 0 || this.load !== 0);
    if (run && !running) {
      this.hz = this.machine.systemClockHz();
      this.window.nextNs = this.now + (((this.timeLeft || this.load) + 1) * 1e9) / this.hz;
    } else if (running && !run) {
      this.timeLeft = this.time();
      this.window.nextNs = Infinity;
    }
    this.machine.reschedule();
    if (run) {
      this.tellWindow();
    }
  }

  /** The window's edges become the speed, and the next window starts. */
  windowEnded() {
    this.speed = this.count;
    this.count = 0;
    this.timeLeft = 0;
    this.window.nextNs = this.load === 0 ? Infinity : this.window.nextNs + ((this.load + 1) * 1e9) / this.hz;
    this.checkPins();
    this.raise(INT_TIMER);
  }

  clockChanged() {
    const hz = this.machine.systemClockHz();
    if (this.window.nextNs !== Infinity) {
      const clocks = this.time() + 1;
      this.window.nextNs = this.now + (clocks * 1e9) / hz;
    }
    this.hz = hz;
  }

  // --- Interrupts and messages -------------------------------------------------------------

  raise(interrupt) {
    this.ris |= interrupt;
    this.updateInterrupts();
  }

  updateInterrupts() {
    const masked = this.ris & this.inten;
    const asserted = masked !== 0;
    if (asserted === this.irqAsserted) {
      return;
    }
    this.irqAsserted = asserted;
    this.machine.core.setLine(IRQS[this.index], asserted);
    this.machine.emit("interrupt-line-changed", { peripheral: this.name, asserted, mis: hex(masked) });
  }

  requireClock(offset, access, value) {
    if (this.clock) {
      return;
    }
    this.machine.busFault(this.name, this.base + offset, access, value, "QEI clock is disabled (SYSCTL RCGCQEI)");
  }

  reportUnsupported(offset, access, value, reason) {
    this.machine.emit("unsupported-register-access", { peripheral: this.name, address: hex(this.base + offset), offset: hex(offset), access, value: hex(value), reason });
  }

  /** Emits an event once since the reset for each `key`. */
  tell(key, type, fields) {
    if (!this.told.has(key)) {
      this.told.add(key);
      this.machine.emit(type, { peripheral: this.name, ...fields });
    }
  }

  /** What the module counts, once it is enabled. */
  tellSetup() {
    if (this.enabled) {
      const fields = { maxPosition: this.maxPosition, bothPhases: (this.ctl & CTL_CAPMODE) !== 0, indexReset: (this.ctl & CTL_RESMODE) !== 0 };
      this.tell(`setup ${Object.values(fields)}`, "qei-configured", fields);
    }
  }

  /** The windows that the speed is counted in. */
  tellWindow() {
    if (this.load !== 0) {
      const fields = { load: this.load, periodNs: Math.round(((this.load + 1) * 1e9) / this.hz), clockHz: this.hz, predivider: this.predivider };
      this.tell(`window ${Object.values(fields)}`, "qei-velocity-configured", fields);
    }
  }

  warn(warning, detail, pinId) {
    this.tell(`${warning} ${pinId}`, "qei-warning", { warning, ...(pinId && { pinId }), detail });
  }

  setupChanged() {
    this.setupNs = this.now;
    this.pinsChecked = false;
  }

  /**
   * While the program uses what the module counts: says once what keeps PhA or PhB (or the index pulse, if it is used)
   * from reaching it, as soon as the setup has stood for a moment.
   */
  checkPins() {
    if (this.pinsChecked || this.machine.peeking || !this.enabled || this.now - this.setupNs < SETUP_NS) {
      return;
    }
    this.pinsChecked = true;
    const indexUsed = (this.ctl & CTL_RESMODE) !== 0 || (this.inten & INT_INDEX) !== 0;
    for (const { name, pins, carrier } of this.inputs.slice(0, indexUsed ? 3 : 2)) {
      if (carrier !== null) {
        if (this.machine.gpio[carrier >>> 3].floatingPins & (1 << (carrier & 7))) {
          this.warn("floating", `${pinName(carrier)} (${name}) is not connected to anything and has no pull-up resistor: ${this.name} reads it as LOW`, pinName(carrier));
        }
        continue;
      }
      const started = pins.map((pin) => [pin, this.machine.gpio[pin >>> 3].qeiPinProblem(pin & 7)]).find(([, problem]) => problem);
      this.warn("pin", started
        ? `${pinName(started[0])} does not carry ${name}: ${started[1]}`
        : `No pin carries ${name}: ${pins.map(pinName).join(" or ")} needs its bits in AFSEL and DEN, and ${QEI_PCTL} in its PCTL field`, pinName((started ?? pins)[0]));
    }
  }
}
