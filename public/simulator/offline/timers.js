/*
 * TM4C123 Simulator — offline edition: 16/32-bit general-purpose timers.
 *
 * Original project code. A JavaScript port of
 * simulator/renode/peripherals/TM4C123GeneralPurposeTimer.cs (TIMER0-5),
 * with the same registers, simplifications and events: 32-bit (GPTMCFG 0)
 * and 16-bit split (GPTMCFG 4) modes, one-shot and periodic, up and down
 * counting, the 16-bit prescaler as a clock divider, timeout interrupts on
 * separate lines for A and B, clock gating, counting at the live system
 * clock, the ADC trigger output, and PWM mode with its output on the CCP pins.
 * Renode's LimitTimer is replaced by a counter computed from virtual time with
 * one scheduled event per timeout, and one more per match in PWM mode.
 */

const CTL_TAEN = 1 << 0;
const CTL_TAEVENT = 3 << 2;
const CTL_RTCEN = 1 << 4;
const CTL_TAOTE = 1 << 5;
const CTL_TAPWML = 1 << 6;
const CTL_TBEN = 1 << 8;
const CTL_TBEVENT = 3 << 10;
const CTL_TBOTE = 1 << 13;
const CTL_TBPWML = 1 << 14;
const IMR_TATOIM = 1 << 0;
const IMR_CAEIM = 1 << 2;
const IMR_TBTOIM = 1 << 8;
const IMR_CBEIM = 1 << 10;
const IMR_IMPLEMENTED = 0x00010F1F;
const RIS_TATORIS = 1 << 0;
const RIS_CAERIS = 1 << 2;
const RIS_TBTORIS = 1 << 8;
const RIS_CBERIS = 1 << 10;
const MODE_CMR = 1 << 2;
const MODE_AMS = 1 << 3;
const MODE_CDIR = 1 << 4;
const MODE_MIE = 1 << 5;
const MODE_WOT = 1 << 6;
const MODE_ILD = 1 << 8;
const MODE_PWMIE = 1 << 9;
const MODE_MRSU = 1 << 10;
const MODE_PLO = 1 << 11;

/** NVIC lines of timer A and B (tm4c123gh6pm.repl). */
const IRQS = [[19, 20], [21, 22], [23, 24], [35, 36], [70, 71], [92, 93]];

const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, "0")}`;

export class GeneralPurposeTimer {
  constructor(machine, index) {
    this.machine = machine;
    this.index = index;
    this.name = `TIMER${index}`;
    this.base = 0x40030000 + 0x1000 * index;
    this.halves = [new Half(this, "A"), new Half(this, "B")];
    this.irq = [false, false];
    this.reset();
  }

  reset() {
    this.config = 0;
    this.ctl = 0;
    this.imr = 0;
    this.ris = 0;
    for (const half of this.halves) {
      half.reset();
    }
    this.updateInterrupts();
  }

  get is32Bit() {
    return this.config === 0;
  }

  read(offset) {
    this.requireClock(offset, "read", 0);
    const [a, b] = this.halves;
    switch (offset) {
    case 0x000: return this.config;
    case 0x004: return a.mode;
    case 0x008: return b.mode;
    case 0x00C: return this.ctl;
    case 0x018: return this.imr;
    case 0x01C: return this.ris;
    case 0x020: return this.ris & this.imr;
    case 0x028: return a.interval;
    case 0x02C: return b.interval;
    case 0x030: return a.match;
    case 0x034: return b.match;
    case 0x038: return a.prescale;
    case 0x03C: return b.prescale;
    case 0x040: return a.prescaleMatch;
    case 0x044: return b.prescaleMatch;
    case 0x048: case 0x050: return a.counterValue();
    case 0x04C: case 0x054: return b.counterValue();
    case 0x064: case 0x068: return 0;
    case 0xFC0: return 0; // GPTMPP: 16/32-bit timer
    case 0x024:
      this.reportUnsupported(offset, "read", 0, "GPTMICR is write-only");
      return 0;
    default:
      this.reportUnsupported(offset, "read", 0, "register not modeled");
      return 0;
    }
  }

  write(offset, value) {
    this.requireClock(offset, "write", value);
    const [a, b] = this.halves;
    switch (offset) {
    case 0x000:
      if (this.ctl & (CTL_TAEN | CTL_TBEN)) {
        this.reportUnsupportedFeature("cfg-while-enabled", "GPTMCFG written while a timer is enabled; the datasheet requires disabling first (ignored)");
        return;
      }
      this.config = value & 0x7;
      if (this.config !== 0 && this.config !== 4) {
        this.reportUnsupportedFeature("rtc-or-reserved-config", `GPTMCFG=0x${this.config.toString(16).toUpperCase()} (RTC or reserved) is not modeled`);
      }
      a.outputChanged();
      b.outputChanged();
      return;
    case 0x004: a.setMode(value); return;
    case 0x008: b.setMode(value); return;
    case 0x00C: this.setControl(value); return;
    case 0x018: {
      this.imr = value & IMR_IMPLEMENTED;
      const unsupported = this.imr & ~(IMR_TATOIM | IMR_TBTOIM | IMR_CAEIM | IMR_CBEIM);
      if (unsupported) {
        this.reportUnsupportedFeature("interrupt-source", `GPTMIMR bits 0x${unsupported.toString(16).toUpperCase()} (capture/match/RTC/write-update) are not modeled; only timeout and PWM edge interrupts fire`);
      }
      this.updateInterrupts();
      return;
    }
    case 0x024:
      this.ris &= ~value;
      this.updateInterrupts();
      return;
    case 0x028: a.setInterval(value); return;
    case 0x02C: b.setInterval(value); return;
    case 0x030: a.setMatch(value >>> 0, a.prescaleMatch); return;
    case 0x034: b.setMatch(value >>> 0, b.prescaleMatch); return;
    case 0x038: a.setPrescale(value & 0xFF); return;
    case 0x03C: b.setPrescale(value & 0xFF); return;
    case 0x040: a.setMatch(a.match, value & 0xFF); return;
    case 0x044: b.setMatch(b.match, value & 0xFF); return;
    case 0x050: a.setCounter(value); return;
    case 0x054: b.setCounter(value); return;
    case 0x010:
      this.reportUnsupportedFeature("synchronized-start", "GPTMSYNC is not modeled");
      return;
    case 0x01C: case 0x020: case 0x048: case 0x04C:
      this.reportUnsupported(offset, "write", value, "register is read-only");
      return;
    default:
      this.reportUnsupported(offset, "write", value, "register not modeled");
    }
  }

  setControl(value) {
    const previous = this.ctl;
    this.ctl = value & 0x00007F7F;
    if (this.ctl & CTL_RTCEN) {
      this.reportUnsupportedFeature("control-bits", `GPTMCTL bits 0x${CTL_RTCEN.toString(16).toUpperCase()} (RTC) are not modeled`);
    }
    this.halves[0].setEnabled((this.ctl & CTL_TAEN) !== 0, (previous & CTL_TAEN) === 0);
    this.halves[1].setEnabled(!this.is32Bit && (this.ctl & CTL_TBEN) !== 0, (previous & CTL_TBEN) === 0);
    if ((previous ^ this.ctl) & CTL_TAPWML) {
      this.halves[0].outputChanged();
    }
    if ((previous ^ this.ctl) & CTL_TBPWML) {
      this.halves[1].outputChanged();
    }
  }

  onTimeout(half) {
    this.ris |= half.name === "A" ? RIS_TATORIS : RIS_TBTORIS;
    if (half.oneShot) {
      this.ctl &= half.name === "A" ? ~CTL_TAEN : ~CTL_TBEN;
      half.enabled = false;
    }
    this.updateInterrupts();
    if (this.ctl & (half.name === "A" ? CTL_TAOTE : CTL_TBOTE)) {
      this.machine.timerAdcTrigger();
    }
  }

  /** An edge of a half's PWM signal that GPTMCTL's TnEVENT asks for: the capture event interrupt. */
  onPwmEdge(half) {
    this.ris |= half.name === "A" ? RIS_CAERIS : RIS_CBERIS;
    this.updateInterrupts();
  }

  updateInterrupts() {
    const masked = this.ris & this.imr;
    this.setLine(0, (masked & 0x00FF) !== 0, "A", masked);
    this.setLine(1, (masked & 0xFF00) !== 0, "B", masked);
  }

  setLine(n, asserted, half, masked) {
    if (asserted === this.irq[n]) {
      return;
    }
    this.irq[n] = asserted;
    this.machine.core.setLine(IRQS[this.index][n], asserted);
    this.machine.emit("interrupt-line-changed", { peripheral: this.name + half, asserted, mis: hex(masked) });
  }

  clockChanged() {
    for (const half of this.halves) {
      half.clockChanged();
    }
  }

  requireClock(offset, access, value) {
    if (this.machine.sysctl.timerClocks & (1 << this.index)) {
      return;
    }
    this.machine.busFault(this.name, this.base + offset, access, value, "timer clock is disabled (SYSCTL RCGCTIMER)");
  }

  reportUnsupported(offset, access, value, reason) {
    this.machine.emit("unsupported-register-access", { peripheral: this.name, address: hex(this.base + offset), offset: hex(offset), access, value: hex(value), reason });
  }

  reportUnsupportedFeature(feature, detail) {
    this.machine.emit("unsupported-feature", { peripheral: this.name, feature, detail });
  }
}

/**
 * Timer A or B. Like Renode's LimitTimer: `limit` = ILR + 1 ticks per period,
 * one tick every `divider` system clocks; counting down it runs limit … 1
 * (read back as ILR … 0), counting up 0 … limit - 1; a timeout every time the
 * count completes.
 *
 * PWM mode (datasheet 11.3.2.5): the half counts down from a 24-bit start value
 * whose bits 23:16 are the prescaler, one tick a clock. Its signal is asserted at
 * the start value and deasserted when the count equals the match value; TnPWML
 * inverts it on the pin. `load` and `compare` are the start and match values in
 * use: a write replaces them at once (TnILD, TnMRSU = 0) or at the next reload.
 */
class Half {
  constructor(owner, name) {
    this.owner = owner;
    this.machine = owner.machine;
    this.name = name;
    this.enabled = false;
    this.nextNs = Infinity;
    this.machine.timed.push(this);
  }

  get oneShot() {
    return (this.mode & 0x3) === 1;
  }

  get countUp() {
    return (this.mode & MODE_CDIR) !== 0;
  }

  get wide() {
    return this.name === "A" && this.owner.is32Bit;
  }

  /** PWM mode: TnAMS = 1, TnCMR = 0 and TnMR = 1 or 2, in a 16-bit half. */
  get pwm() {
    return this.owner.config === 4 && (this.mode & (MODE_AMS | MODE_CMR)) === MODE_AMS && [1, 2].includes(this.mode & 0x3);
  }

  get mask() {
    return this.wide ? 0xFFFFFFFF : this.pwm ? 0xFFFFFF : 0xFFFF;
  }

  /** The start value in the registers. */
  get start() {
    return this.pwm ? (this.prescale << 16) | (this.interval & 0xFFFF) : (this.interval & this.mask) >>> 0;
  }

  get limit() {
    return (this.pwm ? this.load : this.start) + 1;
  }

  get divider() {
    return this.wide || this.pwm ? 1 : this.prescale + 1;
  }

  /** The level that PWM mode gives the half's CCP pins, true for HIGH; null in the other modes, which do not drive them. */
  get output() {
    const inverted = (this.owner.ctl & (this.name === "A" ? CTL_TAPWML : CTL_TBPWML)) !== 0;
    return this.pwm ? this.asserted !== inverted : null;
  }

  /**
   * Its PWM signal on the pin, by the values in use: { duty (the share of each period that the pin is HIGH), periodNs }.
   * Null while the timer is off and in one-shot mode: nothing repeats.
   */
  get signal() {
    if (!this.enabled || this.oneShot) {
      return null;
    }
    const counts = this.load + 1;
    const asserted = this.compare < this.load ? this.load - this.compare : this.compare === this.load && this.mode & MODE_PLO ? 0 : counts;
    const inverted = (this.owner.ctl & (this.name === "A" ? CTL_TAPWML : CTL_TBPWML)) !== 0;
    return { duty: Number(((inverted ? counts - asserted : asserted) / counts).toFixed(6)), periodNs: Math.round((counts * 1e9) / this.hz) };
  }

  reset() {
    this.enabled = false;
    this.mode = 0;
    this.interval = this.name === "A" ? 0xFFFFFFFF : 0xFFFF;
    this.match = this.name === "A" ? 0xFFFFFFFF : 0xFFFF;
    this.prescale = 0;
    this.prescaleMatch = 0;
    this.load = this.start;
    this.compare = this.match & 0xFFFF;
    this.asserted = false; // the PWM signal before TnPWML
    this.atMatch = false; // whether the next event is the match
    this.seenSetup = this.checkedSetup = -1; // machine.pinSetups as the last period ended, and as the pins were checked
    this.reportedPins = new Set();
    this.startNs = 0;
    this.startRemaining = this.limit; // ticks to the next timeout, at startNs
    this.timeouts = 0;
    this.hz = this.machine.systemClockHz();
    this.schedule();
  }

  /** Now: the exact time of the event that is firing, since the program may be a few instructions past it. */
  get now() {
    return this.machine.firingNs ?? this.machine.nowNs();
  }

  /** Ticks since startNs. */
  ticks(ns) {
    return Math.floor(((ns - this.startNs) * this.hz) / (1e9 * this.divider) + 1e-6);
  }

  /** Ticks to the next timeout at `ns`. */
  remaining(ns) {
    const t = this.ticks(ns);
    if (t < this.startRemaining) {
      return this.startRemaining - t;
    }
    return this.limit - ((t - this.startRemaining) % this.limit);
  }

  schedule() {
    this.nextNs = Infinity;
    this.atMatch = false;
    if (this.enabled) {
      const at = (ticks) => this.startNs + (ticks * this.divider * 1e9) / this.hz;
      const timeout = this.startRemaining + this.timeouts * this.limit;
      this.nextNs = at(timeout);
      if (this.pwm && this.asserted && this.compare < this.load) {
        // The count equals the match value `compare` + 1 ticks before the reload; once past it, not in this period.
        const match = timeout - (this.compare + 1);
        if (match >= this.ticks(this.now)) {
          this.nextNs = at(match);
          this.atMatch = true;
        }
      }
    }
    this.machine.reschedule();
  }

  restart(remaining) {
    this.startNs = this.now;
    this.startRemaining = Math.max(1, Math.min(remaining, this.limit));
    this.timeouts = 0;
    this.schedule();
  }

  fire() {
    if (this.pwm) {
      if (this.atMatch) {
        this.setSignal(false);
        this.schedule();
      } else if (this.oneShot) {
        this.owner.ctl &= this.name === "A" ? ~CTL_TAEN : ~CTL_TBEN;
        this.stop();
      } else {
        this.startPeriod(true);
        this.checkPins();
      }
      return; // no timeout interrupt and no ADC trigger in PWM mode
    }
    this.timeouts += 1;
    this.owner.onTimeout(this);
    this.schedule();
  }

  /** PWM mode: the counter takes the start value and the signal is asserted. `reloaded`: at the end of a period, or as TnEN is set. */
  startPeriod(reloaded) {
    this.load = this.start;
    if (reloaded || !(this.mode & MODE_MRSU)) {
      this.compare = (this.prescaleMatch << 16) | (this.match & 0xFFFF);
    }
    // At the same value the match is ignored and the signal stays asserted; with TnPLO = 1 it is not asserted at all.
    this.setSignal(!(this.compare === this.load && this.mode & MODE_PLO));
    this.restart(this.limit);
  }

  setSignal(asserted) {
    if (asserted === this.asserted) {
      return;
    }
    this.asserted = asserted;
    this.outputChanged();
    // TnEVENT names the edge (0 positive, 1 negative, 3 both) of the signal before TnPWML.
    const event = (this.owner.ctl & (this.name === "A" ? CTL_TAEVENT : CTL_TBEVENT)) >>> (this.name === "A" ? 2 : 10);
    if (this.mode & MODE_PWMIE && (event === 3 || event === (asserted ? 0 : 1))) {
      this.owner.onPwmEdge(this);
    }
  }

  /**
   * PWM mode, at the end of a period: says which setting is missing on a pin that is handed to a peripheral and does not carry
   * the signal. The program may be between two of its writes, so the setup must have stood for a whole period.
   */
  checkPins() {
    const setup = this.machine.pinSetups;
    if (setup === this.seenSetup && setup !== this.checkedSetup) {
      this.checkedSetup = setup;
      for (const { pinId, problem } of this.machine.timerPinProblems(this.owner.index, this.name)) {
        if (!this.reportedPins.has(pinId)) {
          this.reportedPins.add(pinId);
          const peripheral = this.owner.name + this.name;
          this.machine.emit("timer-warning", { peripheral, warning: "pin", pinId, detail: `${pinId} does not carry ${peripheral}'s PWM signal: ${problem}` });
        }
      }
    }
    this.seenSetup = setup;
  }

  /** The level for the CCP pins may have changed. */
  outputChanged() {
    this.machine.timerOutputChanged(this.owner.index, this.name);
  }

  /** The timer is off; the PWM signal rests deasserted. */
  stop() {
    this.enabled = false;
    if (this.asserted) {
      this.asserted = false;
      this.outputChanged();
    }
    this.schedule();
  }

  clockChanged() {
    const hz = this.machine.systemClockHz();
    if (hz === this.hz) {
      return;
    }
    if (this.enabled) {
      const remaining = this.remaining(this.machine.nowNs());
      this.hz = hz;
      this.restart(remaining);
    } else {
      this.hz = hz;
    }
  }

  counterValue() {
    if (!this.enabled) {
      return this.start;
    }
    const remaining = this.remaining(this.machine.nowNs());
    const value = this.countUp && !this.pwm ? this.limit - remaining : remaining - 1; // PWM mode only counts down
    return (value & this.mask) >>> 0;
  }

  setMode(value) {
    const counting = this.enabled;
    if (counting && this.pwm !== this.pwmWith(value)) {
      this.stop(); // the datasheet has the timer disabled for this: it starts its new mode from the start value
    }
    this.mode = value & 0xFFF;
    this.outputChanged();
    const mode = this.mode & 0x3;
    if (mode === 3 || mode === 0) {
      this.owner.reportUnsupportedFeature("capture-mode", `GPTMT${this.name}MR mode ${mode} (capture/reserved) is not modeled`);
    }
    const extras = this.mode & (MODE_MIE | MODE_WOT | MODE_CMR);
    if (extras) {
      this.owner.reportUnsupportedFeature("mode-bits", `GPTMT${this.name}MR bits 0x${extras.toString(16).toUpperCase()} (match interrupt, wait-on-trigger, capture) are not modeled`);
    }
    if (counting && !this.enabled) {
      this.enabled = true;
      this.begin();
    } else if (this.enabled) {
      this.restart(this.remaining(this.machine.nowNs()));
    }
  }

  /** Whether `mode` in GPTMTnMR would be PWM mode. */
  pwmWith(mode) {
    return this.owner.config === 4 && (mode & (MODE_AMS | MODE_CMR)) === MODE_AMS && [1, 2].includes(mode & 0x3);
  }

  /** Counts from the start value. */
  begin() {
    if (this.pwm) {
      this.startPeriod(true);
    } else {
      this.restart(this.limit);
    }
  }

  setInterval(value) {
    this.interval = (value & (this.name === "A" ? 0xFFFFFFFF : 0xFFFF)) >>> 0;
    if (this.enabled) {
      this.startChanged(() => this.restart(this.limit)); // reload immediately (TnILD = 0 behavior)
    }
  }

  setPrescale(value) {
    const remaining = this.enabled ? this.remaining(this.machine.nowNs()) : 0;
    this.prescale = value;
    if (this.enabled) {
      this.startChanged(() => this.restart(remaining));
    }
  }

  /** The start value was written while counting: PWM mode takes it at once, or with TnILD = 1 at the next reload. */
  startChanged(otherModes) {
    if (!this.pwm) {
      otherModes();
    } else if (!(this.mode & MODE_ILD)) {
      this.startPeriod(false);
    }
  }

  /** GPTMTnMATCHR or GPTMTnPMR was written. PWM mode compares with it at once, or with TnMRSU = 1 from the next reload on. */
  setMatch(match, prescaleMatch) {
    this.match = match;
    this.prescaleMatch = prescaleMatch;
    if (this.enabled && this.pwm && !(this.mode & MODE_MRSU)) {
      this.compare = (prescaleMatch << 16) | (match & 0xFFFF);
      this.schedule();
    }
  }

  setCounter(value) {
    const counts = Math.min((value & this.mask) + 1, this.limit);
    if (this.enabled) {
      this.restart(counts);
    } else {
      this.startRemaining = counts;
    }
  }

  setEnabled(enabled, rising) {
    if (enabled && (rising || !this.enabled)) {
      this.hz = this.machine.systemClockHz();
      this.enabled = true;
      this.begin();
      const periodClocks = this.limit * this.divider;
      this.machine.emit("timer-started", {
        peripheral: this.owner.name + this.name,
        width: this.wide ? 32 : 16,
        mode: `${this.pwm ? "pwm " : ""}${this.oneShot ? "one-shot" : "periodic"}`,
        direction: this.countUp && !this.pwm ? "up" : "down",
        intervalLoad: this.start,
        prescale: this.divider - 1,
        periodClocks,
        clockHz: this.hz,
      });
      if (this.mode & MODE_AMS && !this.pwm) {
        const wrong = this.owner.config !== 4 ? `GPTMCFG is ${this.owner.config}, not 4 (PWM needs the 16-bit halves)`
          : this.mode & MODE_CMR ? `its bit 2 (T${this.name}CMR) is 1, not 0` : `its bits 1:0 (T${this.name}MR) are ${this.mode & 0x3}, not 2`;
        this.owner.reportUnsupportedFeature("pwm-setup", `GPTMT${this.name}MR selects PWM (T${this.name}AMS = 1), but ${wrong}: ${this.owner.name}${this.name} makes no PWM signal`);
      }
    } else if (!enabled && this.enabled) {
      this.stop();
    }
  }
}
