/*
 * TM4C123 Simulator — browser edition: UART0 and its serial link to the terminal.
 *
 * Original project code, written from the TM4C123GH6PM data sheet (SPMS376E,
 * chapter 14): the data, status, flag, baud-rate, line-control, control,
 * FIFO-level and interrupt registers of UART0, its 16-character transmit and
 * receive FIFOs, and its interrupt (IRQ 5). A character takes its real time
 * on the wire: a frame of a start bit, 5 to 8 data bits, an optional parity
 * bit and 1 or 2 stop bits, at the baud rate that IBRD and FBRD give from the
 * UART clock (BRD = clock / (16 × baud), or 8 × with HSE).
 *
 * The terminal is a second UART on the same two wires, the LaunchPad's USB
 * link on PA0 (U0Rx) and PA1 (U0Tx). Each direction is a SerialLine: the
 * frames its sender put on the wire, in virtual time. A Receiver samples a
 * line in the middle of each of its own bit times, as a UART does, so when the
 * board and the terminal disagree on the baud rate or the frame format, the
 * characters come out wrong, as they would on the real link.
 */

/** NVIC line of UART0 (tm4c123gh6pm.repl, data sheet table 2-9). */
export const UART0_IRQ = 5;

const FIFO_DEPTH = 16;
/** UARTIFLS trigger levels, in characters: 1/8, 1/4, 1/2, 3/4 and 7/8 of 16. */
const FIFO_LEVELS = [2, 4, 8, 12, 14];
/** The receive time-out: 32 bit periods with characters in the FIFO and none arriving. */
const RECEIVE_TIMEOUT_BITS = 32;

const FR_BUSY = 1 << 3;
const FR_RXFE = 1 << 4;
const FR_TXFF = 1 << 5;
const FR_RXFF = 1 << 6;
const FR_TXFE = 1 << 7;

const LCRH_BRK = 1 << 0;
const LCRH_PEN = 1 << 1;
const LCRH_EPS = 1 << 2;
const LCRH_STP2 = 1 << 3;
const LCRH_FEN = 1 << 4;
const LCRH_SPS = 1 << 7;

const CTL_UARTEN = 1 << 0;
const CTL_SIREN = 1 << 1;
const CTL_SMART = 1 << 3;
const CTL_EOT = 1 << 4;
const CTL_HSE = 1 << 5;
const CTL_LBE = 1 << 7;
const CTL_TXE = 1 << 8;
const CTL_RXE = 1 << 9;
const CTL_RTSEN = 1 << 14;
const CTL_CTSEN = 1 << 15;
const CTL_IMPLEMENTED = 0xCBBF;
const CTL_RESET = CTL_TXE | CTL_RXE;

const INT_RX = 1 << 4;
const INT_TX = 1 << 5;
const INT_RT = 1 << 6;
const INT_FE = 1 << 7;
const INT_PE = 1 << 8;
const INT_BE = 1 << 9;
const INT_OE = 1 << 10;
const INT_IMPLEMENTED = 0x17F2; // CTS, RX, TX, RT, FE, PE, BE, OE, 9BIT

/** Error bits of a received character, as UARTDR returns them (bits 8-11) and UARTRSR (bits 0-3). */
const ERR_FE = 1 << 0;
const ERR_PE = 1 << 1;
const ERR_BE = 1 << 2;
const ERR_OE = 1 << 3;

/** UARTPeriphID4-7, 0-3 and UARTPCellID0-3 (0xFD0-0xFFC). */
const IDENTIFICATION = [0x00, 0x00, 0x00, 0x00, 0x60, 0x00, 0x18, 0x01, 0x0D, 0xF0, 0x05, 0xB1];

const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, "0")}`;

/** The terminal's settings when nobody changed them: the lab's PuTTY session, 115200 8N1. */
export const TERMINAL_DEFAULTS = Object.freeze({ baud: 115_200, dataBits: 8, parity: "none", stopBits: 1 });

/** "8N1", "7E2", ... */
export function formatName({ dataBits, parity, stopBits }) {
  return `${dataBits}${{ none: "N", even: "E", odd: "O", mark: "M", space: "S" }[parity]}${stopBits}`;
}

function parityBit(parity, ones) {
  switch (parity) {
  case "even": return ones & 1;
  case "odd": return (ones & 1) ^ 1;
  case "mark": return 1;
  default: return 0; // space
  }
}

/** The bits of one frame on the wire, first to last: start (0), data (least significant first), parity, stop (1). */
export function frameBits(value, { dataBits, parity, stopBits }) {
  const bits = [0];
  let ones = 0;
  for (let n = 0; n < dataBits; n++) {
    const bit = (value >>> n) & 1;
    bits.push(bit);
    ones += bit;
  }
  if (parity !== "none") {
    bits.push(parityBit(parity, ones));
  }
  for (let n = 0; n < stopBits; n++) {
    bits.push(1);
  }
  return bits;
}

/**
 * One direction of the serial link: the frames on the wire, in time order,
 * none overlapping. Between frames, and after the last, the line idles high.
 */
export class SerialLine {
  constructor() {
    this.frames = [];
  }

  /** When the last frame ends (-Infinity: none sent yet). */
  get endNs() {
    return this.frames.length ? this.frames[this.frames.length - 1].end : -Infinity;
  }

  /** Puts a frame on the wire at `startNs`, or when the frame before it ends. Returns the frame. */
  send(startNs, value, format) {
    const bits = frameBits(value, format);
    const bitNs = 1e9 / format.baud;
    const start = Math.max(startNs, this.endNs);
    const frame = { start, bitNs, bits, end: start + bits.length * bitNs };
    this.frames.push(frame);
    return frame;
  }

  /** Index of the last frame that starts at or before `t` (-1: none). */
  indexAt(t) {
    let lo = 0;
    let hi = this.frames.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.frames[mid].start <= t) {
        found = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return found;
  }

  /** The level at `t`: 1 (idle, a mark) or 0 (a space). */
  levelAt(t) {
    const frame = this.frames[this.indexAt(t)];
    if (!frame || t >= frame.end) {
      return 1;
    }
    return frame.bits[Math.min(frame.bits.length - 1, Math.floor((t - frame.start) / frame.bitNs))];
  }

  /** The first instant at or after `t` at which the line is low; null while it idles as far as it is known. */
  nextLow(t) {
    for (let n = Math.max(0, this.indexAt(t)); n < this.frames.length; n++) {
      const frame = this.frames[n];
      if (frame.end <= t) {
        continue;
      }
      const first = Math.max(0, Math.floor((t - frame.start) / frame.bitNs));
      for (let k = first; k < frame.bits.length; k++) {
        if (frame.bits[k] === 0) {
          return Math.max(t, frame.start + k * frame.bitNs);
        }
      }
    }
    return null;
  }

  /** The first instant at or after `t` at which the line is high. */
  nextHigh(t) {
    const frame = this.frames[this.indexAt(t)];
    if (!frame || t >= frame.end) {
      return t;
    }
    for (let k = Math.floor((t - frame.start) / frame.bitNs); k < frame.bits.length; k++) {
      if (frame.bits[k] === 1) {
        return Math.max(t, frame.start + k * frame.bitNs);
      }
    }
    return frame.end;
  }

  /** The sender stops at `t` (an MCU reset): a frame still on the wire is cut there, and later ones are dropped. */
  cut(t) {
    this.frames = this.frames.filter((frame) => frame.start < t);
    const last = this.frames[this.frames.length - 1];
    if (last && last.end > t) {
      last.bits = last.bits.slice(0, Math.ceil((t - last.start) / last.bitNs));
      last.end = t;
    }
  }

  /** Forgets the frames that ended before `t`. */
  prune(t) {
    let n = 0;
    while (n < this.frames.length && this.frames[n].end < t) {
      n++;
    }
    if (n) {
      this.frames.splice(0, n);
    }
  }
}

/**
 * A UART receiver: looks for a start bit (the line low), checks it half a bit
 * later, then samples each data bit, the parity bit and the stop bit in the
 * middle of its bit time, at its own baud rate.
 */
export class Receiver {
  constructor(format) {
    this.format = format;
    this.resumeNs = 0; // where to look for the next start bit
    this.afterBreak = false; // a break: the line must go high before the next start bit counts
  }

  /** Bits sampled after the start bit: the data bits and the parity bit. */
  get sampledBits() {
    return this.format.dataBits + (this.format.parity === "none" ? 0 : 1);
  }

  /** When the next character on `line` will have been sampled (Infinity: no start bit on the wire yet). */
  nextDoneNs(line) {
    if (!(this.format.baud > 0)) {
      return Infinity;
    }
    const from = this.afterBreak ? line.nextHigh(this.resumeNs) : this.resumeNs;
    const start = line.nextLow(from);
    return start === null ? Infinity : start + (this.sampledBits + 1.5) * (1e9 / this.format.baud);
  }

  /**
   * The next character whose stop bit is sampled at or before `untilNs`:
   * { value, framing, parity, brk, start, done }; null if there is none yet.
   */
  next(line, untilNs) {
    const { format } = this;
    if (!(format.baud > 0)) {
      return null;
    }
    const bitNs = 1e9 / format.baud;
    for (;;) {
      if (this.afterBreak) {
        const high = line.nextHigh(this.resumeNs);
        if (high > untilNs) {
          return null;
        }
        this.afterBreak = false;
        this.resumeNs = high;
      }
      const start = line.nextLow(this.resumeNs);
      if (start === null || start + bitNs / 2 > untilNs) {
        return null;
      }
      if (line.levelAt(start + bitNs / 2) !== 0) {
        this.resumeNs = start + bitNs / 2; // a glitch, not a start bit
        continue;
      }
      const done = start + (this.sampledBits + 1.5) * bitNs;
      if (done > untilNs) {
        return null;
      }
      let value = 0;
      let ones = 0;
      for (let n = 0; n < format.dataBits; n++) {
        const bit = line.levelAt(start + (n + 1.5) * bitNs);
        value |= bit << n;
        ones += bit;
      }
      let parity = false;
      if (format.parity !== "none") {
        const bit = line.levelAt(start + (format.dataBits + 1.5) * bitNs);
        parity = bit !== parityBit(format.parity, ones);
        ones += bit;
      }
      const stop = line.levelAt(done);
      const brk = stop === 0 && ones === 0; // every bit low, the stop bit too: a break
      this.resumeNs = done;
      this.afterBreak = brk;
      return { value, framing: stop === 0, parity: parity && !brk, brk, start, done };
    }
  }
}

/**
 * The link between UART0 and the terminal, kept by the session through MCU
 * resets: the terminal's settings, and the two lines with the receiver at the
 * terminal's end.
 */
export class SerialPort {
  constructor(terminal = TERMINAL_DEFAULTS) {
    this.terminal = { ...terminal };
    this.toTerminal = new SerialLine();
    this.toBoard = new SerialLine();
    this.terminalReceiver = new Receiver(this.terminal);
  }

  /** New terminal settings ({ baud }); characters already on the wire are read with them from now on. */
  configure(settings) {
    Object.assign(this.terminal, settings);
    this.terminalReceiver.format = this.terminal;
  }

  /** The terminal sends `bytes` at `nowNs`, after what it is still sending. Returns when the last one has left. */
  send(nowNs, bytes) {
    let end = nowNs;
    for (const byte of bytes) {
      end = this.toBoard.send(nowNs, byte, this.terminal).end;
    }
    return end;
  }

  /** What the terminal has received by `nowNs`: { bytes, errors } (errors: characters with a framing or parity error). */
  receive(nowNs) {
    const bytes = [];
    let errors = 0;
    for (let c = this.terminalReceiver.next(this.toTerminal, nowNs); c; c = this.terminalReceiver.next(this.toTerminal, nowNs)) {
      bytes.push(c.value);
      errors += c.framing || c.parity ? 1 : 0;
    }
    this.toTerminal.prune(this.terminalReceiver.resumeNs);
    return { bytes, errors };
  }

  /** The board stops sending at `nowNs` (an MCU reset). */
  boardReset(nowNs) {
    this.toTerminal.cut(nowNs);
  }
}

/** UART0 (data sheet chapter 14). Other UARTs stay placeholders. */
export class Uart {
  constructor(machine) {
    this.machine = machine;
    this.name = "UART0";
    this.base = 0x4000C000;
    this.loopback = new SerialLine();
    this.receiver = new Receiver({ ...TERMINAL_DEFAULTS, baud: 0 });
    this.nextNs = Infinity;
    machine.timed.push(this);
    this.reset();
  }

  reset() {
    this.ibrd = 0;
    this.fbrd = 0;
    this.lcrh = 0;
    this.ctl = CTL_RESET;
    this.ifls = 0x12;
    this.im = 0;
    this.ris = 0;
    this.ilpr = 0;
    this.cc = 0;
    this.dmactl = 0;
    this.bitAddress = 0;
    this.bitMask = 0xFF;
    this.rsr = 0;
    this.latched = { ibrd: 0, fbrd: 0 }; // the divisor in use: IBRD and FBRD as of the last LCRH write (data sheet 14.3.2)
    this.txFifo = [];
    this.rxFifo = []; // value | error bits << 8
    this.overrun = false; // the next character into the FIFO carries OE
    this.shifting = null; // the character being sent: { done }
    this.receiveTimeoutNs = Infinity;
    this.irqAsserted = false;
    this.reported = new Set();
    this.announced = null; // the last configuration reported (JSON)
    const now = this.machine.nowNs();
    this.loopback = new SerialLine();
    this.receiver.resumeNs = now;
    this.receiver.afterBreak = false;
    this.receiver.format = this.format;
    this.machine.core?.setLine(UART0_IRQ, false);
    this.schedule();
  }

  // --- Configuration ------------------------------------------------------------

  get clock() {
    return this.machine.sysctl.uartClockEnabled(0);
  }

  get enabled() {
    return (this.ctl & CTL_UARTEN) !== 0;
  }

  get depth() {
    return this.lcrh & LCRH_FEN ? FIFO_DEPTH : 1;
  }

  get clockHz() {
    return (this.cc & 0xF) === 0x5 ? 16_000_000 : this.machine.systemClockHz();
  }

  /** The baud rate the generator gives now (0: none; IBRD = 0 stops it). */
  get baud() {
    const { ibrd, fbrd } = this.latched;
    if (ibrd === 0) {
      return 0;
    }
    return this.clockHz / ((this.ctl & CTL_HSE ? 8 : 16) * (ibrd + fbrd / 64));
  }

  /** The receiver takes characters: the UART and its receiver on, with a baud clock. */
  get receiving() {
    return this.enabled && (this.ctl & CTL_RXE) !== 0 && this.baud > 0;
  }

  /** After a configuration change: a receiver that just came on listens from now, not to what was sent before. */
  receiverChanged(wasReceiving) {
    this.receiver.format = this.format;
    if (!wasReceiving && this.receiving) {
      this.receiver.resumeNs = Math.max(this.receiver.resumeNs, this.now());
      this.receiver.afterBreak = false;
    }
  }

  get format() {
    const lcrh = this.lcrh;
    let parity = "none";
    if (lcrh & LCRH_PEN) {
      parity = lcrh & LCRH_SPS ? (lcrh & LCRH_EPS ? "space" : "mark") : (lcrh & LCRH_EPS ? "even" : "odd");
    }
    return { baud: this.baud, dataBits: 5 + ((lcrh >>> 5) & 3), parity, stopBits: lcrh & LCRH_STP2 ? 2 : 1 };
  }

  /** PA0 or PA1 is set up as U0Rx or U0Tx: AFSEL = 1, its PCTL field = 1 and DEN = 1, with the GPIOA clock on. */
  routed(pin) {
    const port = this.machine.gpio[0];
    const bit = 1 << pin;
    return port.clock && (port.afsel & bit) !== 0 && ((port.pctl >>> (4 * pin)) & 0xF) === 1 && (port.den & bit) !== 0;
  }

  /** Which of AFSEL, PCTL and DEN keep a pin from its UART function. */
  routingProblem(pin) {
    const port = this.machine.gpio[0];
    const bit = 1 << pin;
    const missing = [];
    if (!(port.afsel & bit)) {
      missing.push(`GPIOA AFSEL bit ${pin} is 0`);
    }
    if (((port.pctl >>> (4 * pin)) & 0xF) !== 1) {
      missing.push(`its GPIOA PCTL field (bits ${4 * pin + 3}:${4 * pin}) is ${(port.pctl >>> (4 * pin)) & 0xF}, not 1`);
    }
    if (!(port.den & bit)) {
      missing.push(`GPIOA DEN bit ${pin} is 0`);
    }
    return missing.join(", ");
  }

  /** Reports the configuration when the UART is on and it changed (the terminal shows it). */
  announce() {
    const format = this.format;
    const config = {
      enabled: this.enabled,
      transmit: (this.ctl & CTL_TXE) !== 0,
      receive: (this.ctl & CTL_RXE) !== 0,
      baud: Math.round(format.baud * 10) / 10,
      ibrd: this.latched.ibrd,
      fbrd: this.latched.fbrd,
      clockHz: this.clockHz,
      dataBits: format.dataBits,
      parity: format.parity,
      stopBits: format.stopBits,
      format: formatName(format),
      fifos: (this.lcrh & LCRH_FEN) !== 0,
      loopback: (this.ctl & CTL_LBE) !== 0,
    };
    const key = JSON.stringify(config);
    if (key === this.announced || (!config.enabled && this.announced === null)) {
      return;
    }
    this.announced = key;
    this.machine.emit("uart-configured", { peripheral: this.name, ...config });
    if (config.enabled && !config.baud) {
      this.warn("no-baud", "UART0 is enabled, but its baud-rate divisor is 0 (IBRD = 0 when LCRH was last written), so it sends and receives nothing. Write IBRD and FBRD, then LCRH.");
    }
  }

  warn(key, detail) {
    if (this.reported.has(key)) {
      return;
    }
    this.reported.add(key);
    this.machine.emit("uart-warning", { peripheral: this.name, warning: key, detail });
  }

  unsupported(key, detail) {
    if (this.reported.has(key)) {
      return;
    }
    this.reported.add(key);
    this.machine.emit("unsupported-feature", { peripheral: this.name, feature: key, detail });
  }

  clockChanged(wasReceiving = this.receiving) {
    this.receiverChanged(wasReceiving);
    if (this.enabled) {
      this.announce();
    }
    this.schedule();
  }

  // --- Registers ----------------------------------------------------------------

  read(offset) {
    this.requireClock(offset, "read", 0);
    switch (offset) {
    case 0x000: return this.readData();
    case 0x004: return this.rsr;
    case 0x018: return this.flags();
    case 0x020: return this.ilpr;
    case 0x024: return this.ibrd;
    case 0x028: return this.fbrd;
    case 0x02C: return this.lcrh;
    case 0x030: return this.ctl;
    case 0x034: return this.ifls;
    case 0x038: return this.im;
    case 0x03C: return this.ris;
    case 0x040: return this.ris & this.im;
    case 0x048: return this.dmactl;
    case 0x0A4: return this.bitAddress;
    case 0x0A8: return this.bitMask;
    case 0xFC0: return 0x3; // UARTPP: smart card and 9-bit support (UART0)
    case 0xFC8: return this.cc;
    case 0x044:
      this.reportAccess(offset, "read", 0, "UARTICR is write-only");
      return 0;
    default:
      if (offset >= 0xFD0 && offset <= 0xFFC) {
        return IDENTIFICATION[(offset - 0xFD0) >>> 2];
      }
      this.reportAccess(offset, "read", 0, "register not modeled");
      return 0;
    }
  }

  write(offset, value) {
    this.requireClock(offset, "write", value);
    switch (offset) {
    case 0x000: this.writeData(value & 0xFF); return;
    case 0x004: this.rsr = 0; return; // UARTECR: any write clears the errors
    case 0x020: this.ilpr = value & 0xFF; return;
    case 0x024:
      this.ibrd = value & 0xFFFF;
      this.changedWhileEnabled("IBRD");
      return;
    case 0x028:
      this.fbrd = value & 0x3F;
      this.changedWhileEnabled("FBRD");
      return;
    case 0x02C: this.writeLineControl(value & 0xFF); return;
    case 0x030: this.writeControl(value & CTL_IMPLEMENTED); return;
    case 0x034: this.ifls = value & 0x3F; return;
    case 0x038:
      this.im = value & INT_IMPLEMENTED;
      if (this.im & ~(INT_RX | INT_TX | INT_RT | INT_FE | INT_PE | INT_BE | INT_OE)) {
        this.unsupported("interrupt-source", `UARTIM bits ${hex(this.im & ~(INT_RX | INT_TX | INT_RT | INT_FE | INT_PE | INT_BE | INT_OE))} (CTS, 9-bit address) are not modeled; those interrupts never fire`);
      }
      this.updateInterrupt();
      return;
    case 0x044:
      this.ris &= ~value;
      this.updateInterrupt();
      return;
    case 0x048:
      this.dmactl = value & 0x7;
      if (this.dmactl) {
        this.unsupported("dma", "UARTDMACTL: uDMA transfers are not modeled");
      }
      return;
    case 0x0A4:
      this.bitAddress = value & 0x80FF;
      if (value & 0x8000) {
        this.unsupported("9-bit", "UART9BITADDR 9BITEN: 9-bit mode is not modeled");
      }
      return;
    case 0x0A8: this.bitMask = value & 0xFF; return;
    case 0xFC8: {
      const wasReceiving = this.receiving;
      this.cc = value & 0xF;
      if (this.cc !== 0 && this.cc !== 5) {
        this.reportAccess(offset, "write", value, "UARTCC: only 0 (system clock) and 5 (PIOSC) are valid clock sources");
      }
      this.clockChanged(wasReceiving);
      return;
    }
    case 0x018: case 0x03C: case 0x040: case 0xFC0:
      this.reportAccess(offset, "write", value, "register is read-only");
      return;
    default:
      this.reportAccess(offset, "write", value, "register not modeled");
    }
  }

  /** Only UARTEN, TXE and RXE may change while the UART is on (data sheet: UARTCTL, IBRD, FBRD, LCRH). */
  changedWhileEnabled(register) {
    if (this.enabled) {
      this.warn("changed-while-enabled", `UART0 ${register} was written while the UART is enabled; the data sheet says to clear UARTEN in UARTCTL first, as results are unpredictable on the chip.`);
    }
  }

  writeLineControl(value) {
    this.changedWhileEnabled("LCRH");
    const wasReceiving = this.receiving;
    this.lcrh = value;
    this.latched = { ibrd: this.ibrd, fbrd: this.fbrd };
    if (value & LCRH_BRK) {
      this.unsupported("send-break", "UARTLCRH BRK (send a break) is not modeled");
    }
    this.receiverChanged(wasReceiving);
    this.announce();
    this.schedule();
  }

  writeControl(value) {
    const before = this.ctl;
    if ((before & CTL_UARTEN) && ((before ^ value) & ~(CTL_UARTEN | CTL_TXE | CTL_RXE))) {
      this.changedWhileEnabled("CTL");
    }
    const wasReceiving = this.receiving;
    this.ctl = value;
    if (value & CTL_SIREN) {
      this.unsupported("irda", "UARTCTL SIREN: the IrDA SIR encoder is not modeled");
    }
    if (value & CTL_SMART) {
      this.unsupported("smart-card", "UARTCTL SMART: ISO 7816 smart-card mode is not modeled");
    }
    if (value & (CTL_RTSEN | CTL_CTSEN)) {
      this.unsupported("flow-control", "UARTCTL RTSEN/CTSEN: UART0 has no RTS and CTS pins; hardware flow control is not modeled");
    }
    if ((value & CTL_UARTEN) && !(before & CTL_UARTEN) && (this.ibrd !== this.latched.ibrd || this.fbrd !== this.latched.fbrd)) {
      this.warn("divisor-not-latched", `UART0 is enabled with IBRD = ${this.ibrd} and FBRD = ${this.fbrd}, but they take effect only when LCRH is written after them (data sheet 14.3.2). The UART uses IBRD = ${this.latched.ibrd} and FBRD = ${this.latched.fbrd}.`);
    }
    this.receiverChanged(wasReceiving);
    this.announce();
    this.startSending();
    this.schedule();
  }

  flags() {
    let fr = 0;
    if (this.shifting || this.txFifo.length) {
      fr |= FR_BUSY;
    }
    if (this.rxFifo.length === 0) {
      fr |= FR_RXFE;
    }
    if (this.txFifo.length >= this.depth) {
      fr |= FR_TXFF;
    }
    if (this.rxFifo.length >= this.depth) {
      fr |= FR_RXFF;
    }
    if (this.txFifo.length === 0) {
      fr |= FR_TXFE;
    }
    return fr;
  }

  // --- Sending ------------------------------------------------------------------

  now() {
    return this.machine.firingNs ?? this.machine.nowNs();
  }

  writeData(value) {
    if (this.txFifo.length >= this.depth) {
      this.warn("transmit-overflow", `UART0 DR was written while the transmit FIFO was full (FR bit 5, TXFF = 1): that character was lost. Wait while TXFF is 1 before writing DR.`);
      return;
    }
    this.txFifo.push(value);
    if (!(this.lcrh & LCRH_FEN) || this.txFifo.length > this.txLevel()) {
      this.ris &= ~INT_TX; // written past the trigger level
    }
    this.startSending();
    this.updateInterrupt();
    this.schedule();
  }

  txLevel() {
    return FIFO_LEVELS[Math.min(4, this.ifls & 0x7)];
  }

  rxLevel() {
    return FIFO_LEVELS[Math.min(4, (this.ifls >>> 3) & 0x7)];
  }

  /** The transmitter takes the next character from the FIFO, if it is free, on, and has a baud clock. */
  startSending() {
    if (this.shifting || this.txFifo.length === 0 || !this.enabled || !(this.ctl & CTL_TXE)) {
      return;
    }
    const format = this.format;
    if (!format.baud) {
      return; // no baud clock (announce() said so when the UART was enabled)
    }
    const before = this.txFifo.length;
    const value = this.txFifo.shift() & ((1 << format.dataBits) - 1);
    const start = this.now();
    let frame;
    if (this.ctl & CTL_LBE) {
      frame = this.loopback.send(start, value, format);
    } else if (this.routed(1)) {
      frame = this.machine.serialPort.toTerminal.send(start, value, format);
    } else {
      frame = { end: start + frameBits(value, format).length * (1e9 / format.baud) };
      this.warn("tx-pin", `UART0 sends, but PA1 is not set up as U0Tx (${this.routingProblem(1)}), so nothing reaches the terminal.`);
    }
    this.shifting = { done: frame.end };
    if (this.lcrh & LCRH_FEN ? before > this.txLevel() && this.txFifo.length <= this.txLevel() : true) {
      if (!(this.ctl & CTL_EOT)) {
        this.ris |= INT_TX; // through the trigger level (or the holding register emptied)
      }
    }
    this.updateInterrupt();
  }

  // --- Receiving ----------------------------------------------------------------

  /** The wire the receiver listens to: the terminal's, or its own transmitter's in loopback. */
  get receiveLine() {
    return this.ctl & CTL_LBE ? this.loopback : this.machine.serialPort.toBoard;
  }

  /** The terminal sent characters: look for them on the line. */
  lineChanged() {
    this.schedule();
  }

  receive(now) {
    const line = this.receiveLine;
    if (!this.receiving) {
      this.receiver.resumeNs = now; // characters on the wire meanwhile are lost
      line.prune(now);
      return;
    }
    this.receiver.format = this.format;
    for (let c = this.receiver.next(line, now); c; c = this.receiver.next(line, now)) {
      this.deliver(c);
    }
    line.prune(this.receiver.resumeNs);
  }

  deliver(c) {
    if (!(this.ctl & CTL_LBE) && !this.routed(0)) {
      this.warn("rx-pin", `The terminal sends, but PA0 is not set up as U0Rx (${this.routingProblem(0)}), so nothing reaches UART0.`);
      return;
    }
    const errors = (c.framing ? ERR_FE : 0) | (c.parity ? ERR_PE : 0) | (c.brk ? ERR_BE : 0);
    if (this.rxFifo.length >= this.depth) {
      this.overrun = true;
      this.rsr |= ERR_OE;
      this.ris |= INT_OE;
      this.warn("overrun", "UART0 receive overrun: a character arrived while the receive FIFO was full (FR bit 6, RXFF = 1), and it was lost. Read DR more often, or use the receive interrupt.");
    } else {
      this.rxFifo.push(c.value | ((errors | (this.overrun ? ERR_OE : 0)) << 8));
      this.overrun = false;
      if (!(this.lcrh & LCRH_FEN) || this.rxFifo.length >= this.rxLevel()) {
        this.ris |= INT_RX;
      }
    }
    this.ris |= (c.framing ? INT_FE : 0) | (c.parity ? INT_PE : 0) | (c.brk ? INT_BE : 0);
    this.receiveTimeoutNs = c.done + RECEIVE_TIMEOUT_BITS * (1e9 / this.receiver.format.baud);
    this.updateInterrupt();
  }

  readData() {
    if (this.machine.peeking) {
      return this.rxFifo.length ? this.rxFifo[0] : 0;
    }
    if (this.rxFifo.length === 0) {
      this.warn("read-empty", "UART0 DR was read while the receive FIFO was empty (FR bit 4, RXFE = 1): the value read is not a received character. Wait while RXFE is 1 before reading DR.");
      return 0;
    }
    const entry = this.rxFifo.shift();
    this.rsr = (this.rsr & ERR_OE) | ((entry >>> 8) & (ERR_FE | ERR_PE | ERR_BE));
    if (!(this.lcrh & LCRH_FEN) || this.rxFifo.length < this.rxLevel()) {
      this.ris &= ~INT_RX;
    }
    if (this.rxFifo.length === 0) {
      this.ris &= ~INT_RT;
      this.receiveTimeoutNs = Infinity;
    }
    this.updateInterrupt();
    this.schedule();
    return entry;
  }

  // --- Time ---------------------------------------------------------------------

  schedule() {
    const receiveDone = this.receiving ? this.receiver.nextDoneNs(this.receiveLine) : Infinity;
    this.nextNs = Math.min(this.shifting ? this.shifting.done : Infinity, receiveDone, this.receiveTimeoutNs);
    this.machine.reschedule();
  }

  fire() {
    const now = this.now();
    if (this.shifting && this.shifting.done <= now) {
      this.shifting = null;
      if ((this.ctl & CTL_EOT) && this.txFifo.length === 0) {
        this.ris |= INT_TX; // the last bit has left
      }
      this.startSending();
    }
    this.receive(now);
    if (this.receiveTimeoutNs <= now) {
      this.receiveTimeoutNs = Infinity;
      if (this.rxFifo.length) {
        this.ris |= INT_RT;
      }
    }
    this.updateInterrupt();
    this.schedule();
  }

  /** At the end of each run slice: what the terminal received meanwhile. */
  paused() {
    const port = this.machine.serialPort;
    const { bytes, errors } = port.receive(this.machine.nowNs());
    if (bytes.length) {
      this.machine.emit("uart-output", { peripheral: this.name, bytes, errors });
    }
  }

  updateInterrupt() {
    const asserted = (this.ris & this.im) !== 0;
    if (asserted === this.irqAsserted) {
      return;
    }
    this.irqAsserted = asserted;
    this.machine.core?.setLine(UART0_IRQ, asserted);
    this.machine.emit("interrupt-line-changed", { peripheral: this.name, asserted, mis: hex(this.ris & this.im) });
  }

  requireClock(offset, access, value) {
    if (this.clock) {
      return;
    }
    this.machine.busFault(this.name, this.base + offset, access, value, "UART0 clock is disabled (SYSCTL RCGCUART)");
  }

  reportAccess(offset, access, value, reason) {
    const key = `access:${offset}:${access}`;
    if (this.reported.has(key)) {
      return;
    }
    this.reported.add(key);
    this.machine.emit("unsupported-register-access", { peripheral: this.name, address: hex(this.base + offset), offset: hex(offset), access, value: hex(value), reason });
  }
}
