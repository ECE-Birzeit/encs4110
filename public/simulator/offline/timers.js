/*
 * TM4C123 Simulator — offline edition: 16/32-bit general-purpose timers.
 *
 * Original project code. A JavaScript port of
 * simulator/renode/peripherals/TM4C123GeneralPurposeTimer.cs (TIMER0-5),
 * with the same registers, simplifications and events: 32-bit (GPTMCFG 0)
 * and 16-bit split (GPTMCFG 4) modes, one-shot and periodic, up and down
 * counting, the 16-bit prescaler as a clock divider, timeout interrupts on
 * separate lines for A and B, clock gating, counting at the live system
 * clock, and the ADC trigger output. Renode's LimitTimer is replaced by a
 * counter computed from virtual time with one scheduled event per timeout.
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
const IMR_TBTOIM = 1 << 8;
const IMR_IMPLEMENTED = 0x00010F1F;
const RIS_TATORIS = 1 << 0;
const RIS_TBTORIS = 1 << 8;
const MODE_CMR = 1 << 2;
const MODE_AMS = 1 << 3;
const MODE_CDIR = 1 << 4;
const MODE_MIE = 1 << 5;
const MODE_WOT = 1 << 6;
const MODE_PWMIE = 1 << 9;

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
      return;
    case 0x004: a.setMode(value); return;
    case 0x008: b.setMode(value); return;
    case 0x00C: this.setControl(value); return;
    case 0x018: {
      this.imr = value & IMR_IMPLEMENTED;
      const unsupported = this.imr & ~(IMR_TATOIM | IMR_TBTOIM);
      if (unsupported) {
        this.reportUnsupportedFeature("interrupt-source", `GPTMIMR bits 0x${unsupported.toString(16).toUpperCase()} (capture/match/RTC/write-update) are not modeled; only timeout interrupts fire`);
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
    case 0x030: a.match = value >>> 0; return;
    case 0x034: b.match = value >>> 0; return;
    case 0x038: a.setPrescale(value & 0xFF); return;
    case 0x03C: b.setPrescale(value & 0xFF); return;
    case 0x040: a.prescaleMatch = value & 0xFF; return;
    case 0x044: b.prescaleMatch = value & 0xFF; return;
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
    const unsupported = this.ctl & (CTL_RTCEN | CTL_TAPWML | CTL_TBPWML | CTL_TAEVENT | CTL_TBEVENT);
    if (unsupported) {
      this.reportUnsupportedFeature("control-bits", `GPTMCTL bits 0x${unsupported.toString(16).toUpperCase()} (RTC, PWM, capture events) are not modeled`);
    }
    this.halves[0].setEnabled((this.ctl & CTL_TAEN) !== 0, (previous & CTL_TAEN) === 0);
    this.halves[1].setEnabled(!this.is32Bit && (this.ctl & CTL_TBEN) !== 0, (previous & CTL_TBEN) === 0);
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

  get mask() {
    return this.wide ? 0xFFFFFFFF : 0xFFFF;
  }

  get limit() {
    return (this.interval & this.mask) + 1;
  }

  get divider() {
    return this.wide ? 1 : this.prescale + 1;
  }

  reset() {
    this.enabled = false;
    this.mode = 0;
    this.interval = this.name === "A" ? 0xFFFFFFFF : 0xFFFF;
    this.match = this.name === "A" ? 0xFFFFFFFF : 0xFFFF;
    this.prescale = 0;
    this.prescaleMatch = 0;
    this.startNs = 0;
    this.startRemaining = this.limit; // ticks to the next timeout, at startNs
    this.timeouts = 0;
    this.hz = this.machine.systemClockHz();
    this.schedule();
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
    this.nextNs = this.enabled ? this.startNs + ((this.startRemaining + this.timeouts * this.limit) * this.divider * 1e9) / this.hz : Infinity;
    this.machine.reschedule();
  }

  restart(remaining) {
    this.startNs = this.machine.nowNs();
    this.startRemaining = Math.max(1, Math.min(remaining, this.limit));
    this.timeouts = 0;
    this.schedule();
  }

  fire() {
    this.timeouts += 1;
    this.owner.onTimeout(this);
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
      return (this.interval & this.mask) >>> 0;
    }
    const remaining = this.remaining(this.machine.nowNs());
    const value = this.countUp ? this.limit - remaining : remaining - 1;
    return (value & this.mask) >>> 0;
  }

  setMode(value) {
    this.mode = value & 0xFFF;
    const mode = this.mode & 0x3;
    if (mode === 3 || mode === 0) {
      this.owner.reportUnsupportedFeature("capture-mode", `GPTMT${this.name}MR mode ${mode} (capture/reserved) is not modeled`);
    }
    const extras = this.mode & (MODE_AMS | MODE_MIE | MODE_WOT | MODE_PWMIE | MODE_CMR);
    if (extras) {
      this.owner.reportUnsupportedFeature("mode-bits", `GPTMT${this.name}MR bits 0x${extras.toString(16).toUpperCase()} (PWM, match interrupt, wait-on-trigger, capture) are not modeled`);
    }
    if (this.enabled) {
      this.restart(this.remaining(this.machine.nowNs()));
    }
  }

  setInterval(value) {
    this.interval = (value & (this.name === "A" ? 0xFFFFFFFF : 0xFFFF)) >>> 0;
    if (this.enabled) {
      this.restart(this.limit); // reload immediately (TnILD = 0 behavior)
    }
  }

  setPrescale(value) {
    const remaining = this.enabled ? this.remaining(this.machine.nowNs()) : 0;
    this.prescale = value;
    if (this.enabled) {
      this.restart(remaining);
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
      this.restart(this.limit);
      const periodClocks = this.limit * this.divider;
      this.machine.emit("timer-started", {
        peripheral: this.owner.name + this.name,
        width: this.wide ? 32 : 16,
        mode: this.oneShot ? "one-shot" : "periodic",
        direction: this.countUp ? "up" : "down",
        intervalLoad: (this.interval & this.mask) >>> 0,
        prescale: this.divider - 1,
        periodClocks,
        clockHz: this.hz,
      });
    } else if (!enabled && this.enabled) {
      this.enabled = false;
      this.schedule();
    }
  }
}
