/*
 * TM4C123 Simulator — offline edition: ADC0 and ADC1.
 *
 * Original project code. A JavaScript port of
 * simulator/renode/peripherals/TM4C123ADC.cs, with the same registers,
 * simplifications and events: sample sequencers SS0-SS3 with their FIFOs,
 * processor, timer and continuous triggers, conversion time from ADCPC and
 * ADCSAC in virtual time, RIS/IM/ISC interrupts on one NVIC line per
 * sequencer, 12-bit codes from the analog inputs (which must be set up as
 * analog pins in their GPIO port), and the temperature sensor.
 */

const REPEAT_REPORT_NS = 5_000_000;
const CHANNELS = 12;
const REFERENCE_VOLTS = 3.3;
const TRIGGER_PROCESSOR = 0x0;
const TRIGGER_TIMER = 0x5;
const TRIGGER_ALWAYS = 0xF;
const CTL_DIFFERENTIAL = 1 << 0;
const CTL_END = 1 << 1;
const CTL_INTERRUPT = 1 << 2;
const CTL_TEMPERATURE = 1 << 3;
const PSSI_GSYNC = 1 << 31;
const PSSI_SYNCWAIT = 1 << 27;
/** AIN0-AIN11 pins (SPMS376E Table 13-1): [GPIO port index, pin]. */
const CHANNEL_PINS = [[4, 3], [4, 2], [4, 1], [4, 0], [3, 3], [3, 2], [3, 1], [3, 0], [4, 5], [4, 4], [1, 4], [1, 5]];
/** NVIC lines of SS0-SS3 (tm4c123gh6pm.repl). */
const IRQS = [[14, 15, 16, 17], [48, 49, 50, 51]];

const INPUT_NAMES = Array.from({ length: 16 }, (_, n) => `AIN${n}`);
const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, "0")}`;
const clamp = (code) => Math.max(0, Math.min(4095, code));
/** C#'s Math.Round(x, MidpointRounding.AwayFromZero) for x ≥ 0. */
const roundAway = (x) => Math.sign(x) * Math.round(Math.abs(x));

export class Adc {
  constructor(machine, index) {
    this.machine = machine;
    this.index = index;
    this.name = `ADC${index}`;
    this.base = 0x40038000 + 0x1000 * index;
    this.inputMillivolts = new Array(CHANNELS).fill(-1); // kept through an MCU reset
    this.dieMillidegrees = 25000;
    this.warnedInputs = new Set();
    this.lineStates = [false, false, false, false];
    this.lineReported = [false, false, false, false];
    this.lineReportedAtNs = [null, null, null, null];
    this.sequencers = [new Sequencer(this, 0, 8), new Sequencer(this, 1, 4), new Sequencer(this, 2, 4), new Sequencer(this, 3, 1)];
    this.reset();
  }

  reset() {
    this.actss = 0;
    this.ris = 0;
    this.im = 0;
    this.ostat = 0;
    this.ustat = 0;
    this.emux = 0;
    this.tssel = 0;
    this.sspri = 0x3210;
    this.spc = 0;
    this.sac = 0;
    this.ctl = 0;
    this.pc = 0x7;
    this.cc = 0;
    for (const sequencer of this.sequencers) {
      sequencer.reset();
    }
    this.updateInterrupts();
  }

  setAnalogInputMillivolts(channel, millivolts) {
    this.inputMillivolts[channel] = millivolts;
    this.warnedInputs.delete(`AIN${channel}`);
  }

  setDieTemperatureMillidegrees(millidegrees) {
    this.dieMillidegrees = millidegrees;
  }

  read(offset) {
    this.requireClock(offset, "read", 0);
    if (offset >= 0x040 && offset < 0x0C0) {
      const sequencer = this.sequencers[(offset - 0x040) >>> 5];
      switch ((offset - 0x040) & 0x1F) {
      case 0x00: return sequencer.mux;
      case 0x04: return sequencer.control;
      case 0x08: return this.machine.peeking ? sequencer.peek() : sequencer.pop();
      case 0x0C: return sequencer.fifoStatus();
      case 0x10: return sequencer.operation;
      case 0x14: return sequencer.comparatorSelect;
      default:
      }
    }
    switch (offset) {
    case 0x000: return (this.actss | (this.sequencers.some((s) => s.busy) ? 1 << 16 : 0)) >>> 0;
    case 0x004: return this.ris;
    case 0x008: return this.im;
    case 0x00C: return this.ris & this.im & 0xF;
    case 0x010: return this.ostat;
    case 0x014: return this.emux;
    case 0x018: return this.ustat;
    case 0x01C: return this.tssel;
    case 0x020: return this.sspri;
    case 0x024: return this.spc;
    case 0x028: return 0;
    case 0x030: return this.sac;
    case 0x034: return 0;
    case 0x038: return this.ctl;
    case 0xFC4: return this.pc;
    case 0xFC8: return this.cc;
    default:
      this.reportUnsupported(offset, "read", 0, "register not modeled");
      return 0;
    }
  }

  write(offset, value) {
    this.requireClock(offset, "write", value);
    if (offset >= 0x040 && offset < 0x0C0) {
      const sequencer = this.sequencers[(offset - 0x040) >>> 5];
      switch ((offset - 0x040) & 0x1F) {
      case 0x00: sequencer.mux = value >>> 0; return;
      case 0x04: sequencer.setControl(value >>> 0); return;
      case 0x08: case 0x0C:
        this.reportUnsupported(offset, "write", value, "register is read-only");
        return;
      case 0x10:
        sequencer.operation = value >>> 0;
        if (value !== 0) {
          this.reportUnsupportedFeature("digital-comparator", `ADCSSOP${sequencer.index}=0x${(value >>> 0).toString(16).toUpperCase()}: digital comparators are not modeled; samples still go to the FIFO`);
        }
        return;
      case 0x14: sequencer.comparatorSelect = value >>> 0; return;
      default:
      }
    }
    switch (offset) {
    case 0x000:
      this.setActive(value & 0xF);
      if (value & ~0xF) {
        this.reportUnsupportedFeature("dma", `ADCACTSS bits 0x${(value & ~0xF).toString(16).toUpperCase()} (uDMA) are not modeled`);
      }
      return;
    case 0x008:
      this.im = value & 0xF;
      if (value & ~0xF) {
        this.reportUnsupportedFeature("digital-comparator", "ADCIM digital-comparator interrupt bits are not modeled");
      }
      this.updateInterrupts();
      return;
    case 0x00C:
      this.ris &= ~(value & 0xF);
      this.updateInterrupts();
      return;
    case 0x010:
      this.ostat &= ~(value & 0xF);
      return;
    case 0x018:
      this.ustat &= ~(value & 0xF);
      return;
    case 0x014:
      this.emux = value & 0xFFFF;
      this.checkTriggers();
      for (const sequencer of this.sequencers) {
        sequencer.continueIfAlways();
      }
      return;
    case 0x01C:
      this.tssel = value >>> 0;
      if (value !== 0) {
        this.reportUnsupportedFeature("pwm-trigger", "ADCTSSEL (PWM trigger source) is not modeled");
      }
      return;
    case 0x020:
      this.sspri = value & 0x3333;
      return;
    case 0x024:
      this.spc = value & 0xF;
      if (this.spc !== 0) {
        this.reportUnsupportedFeature("phase-delay", "ADCSPC sample phase delay is not modeled");
      }
      return;
    case 0x028:
      if (value & (PSSI_GSYNC | PSSI_SYNCWAIT)) {
        this.reportUnsupportedFeature("synchronized-sampling", "ADCPSSI GSYNC/SYNCWAIT is not modeled");
      }
      for (let index = 0; index < 4; index++) {
        if (value & (1 << index)) {
          this.sequencers[index].trigger("processor");
        }
      }
      return;
    case 0x030:
      this.sac = Math.min(value & 0x7, 6);
      return;
    case 0x038:
      this.ctl = value & 0x41;
      if (this.ctl & 0x1) {
        this.reportUnsupportedFeature("external-reference", "ADCCTL.VREF = 1 (external 3.0 V reference) is not modeled; conversions use 3.3 V");
      }
      return;
    case 0xFC4:
      this.pc = value & 0xF;
      if (![0x1, 0x3, 0x5, 0x7].includes(this.pc)) {
        this.reportUnsupported(offset, "write", value, "reserved ADCPC sample rate; 1 Msps is used");
      }
      return;
    case 0xFC8:
      this.cc = value & 0x3F;
      return;
    default:
      this.reportUnsupported(offset, "write", value, "register not modeled");
    }
  }

  get samplePeriodNs() {
    switch (this.pc) {
    case 0x1: return 8000;
    case 0x3: return 4000;
    case 0x5: return 2000;
    default: return 1000;
    }
  }

  get averaging() {
    return 1 << this.sac;
  }

  setActive(value) {
    const previous = this.actss;
    this.actss = value;
    for (let index = 0; index < 4; index++) {
      const bit = 1 << index;
      if (previous & bit && !(value & bit)) {
        this.sequencers[index].cancel();
      } else if (!(previous & bit) && value & bit) {
        this.checkTrigger(index);
        this.sequencers[index].continueIfAlways();
      }
    }
  }

  triggerOf(index) {
    return (this.emux >>> (4 * index)) & 0xF;
  }

  onTimerTrigger() {
    for (const sequencer of this.sequencers) {
      if (this.actss & (1 << sequencer.index) && this.triggerOf(sequencer.index) === TRIGGER_TIMER) {
        sequencer.trigger("timer");
      }
    }
  }

  checkTriggers() {
    for (let index = 0; index < 4; index++) {
      this.checkTrigger(index);
    }
  }

  checkTrigger(index) {
    const trigger = this.triggerOf(index);
    if (this.actss & (1 << index) && trigger !== TRIGGER_PROCESSOR && trigger !== TRIGGER_TIMER && trigger !== TRIGGER_ALWAYS) {
      this.reportUnsupportedFeature("trigger", `ADCEMUX trigger 0x${trigger.toString(16).toUpperCase()} for SS${index} (comparator, GPIO, or PWM) is not modeled; use the processor (PSSI), timer, or always trigger`);
    }
  }

  /** One sample: its 12-bit code; the voltage it represents is left in `sampledVolts`. */
  sample(channel, temperature) {
    if (temperature) {
      const celsius = this.dieMillidegrees / 1000;
      const code = clamp(roundAway(((147.5 - celsius) * 4096) / (75 * REFERENCE_VOLTS)));
      this.sampledVolts = (code * REFERENCE_VOLTS) / 4095;
      return code;
    }
    this.sampledVolts = 0;
    const [port, pin] = CHANNEL_PINS[channel];
    const problem = this.machine.gpio[port].analogInputProblem(pin);
    if (problem) {
      this.warnInput(`AIN${channel}`, `AIN${channel} (P${"ABCDEF"[port]}${pin}) sampled but not set up as an analog input: ${problem}. The sample reads 0.`, "not-analog");
      return 0;
    }
    const millivolts = this.inputMillivolts[channel];
    if (millivolts < 0) {
      this.warnInput(`AIN${channel}`, `AIN${channel} (P${"ABCDEF"[port]}${pin}) is not connected to anything; on hardware the reading is undefined. The sample reads 0.`, "unconnected");
      return 0;
    }
    const volts = millivolts / 1000;
    if (volts > REFERENCE_VOLTS) {
      this.warnInput(`AIN${channel}`, `AIN${channel} is at ${volts.toFixed(3)} V, above VDDA (3.3 V); the code saturates at 4095 and real hardware may be damaged.`, "over-range");
    }
    this.sampledVolts = volts;
    return clamp(roundAway((volts / REFERENCE_VOLTS) * 4095));
  }

  warnInput(input, detail, kind) {
    if (this.warnedInputs.size !== 0 && this.warnedInputs.has(input)) {
      return;
    }
    this.warnedInputs.add(input);
    this.machine.emit("adc-input-warning", { peripheral: this.name, input, kind, detail });
  }

  isDue(reportedAtNs) {
    return reportedAtNs === null || this.machine.nowNs() - reportedAtNs >= REPEAT_REPORT_NS;
  }

  /** `result`: the steps' inputs and codes as one string, to see whether the result changed. */
  onSequenceComplete(sequencer, result, trigger, interrupt) {
    if (interrupt) {
      this.ris |= 1 << sequencer.index;
      this.updateInterrupts();
    }
    if (trigger !== "always" ? result !== sequencer.reportedResult || this.isDue(sequencer.reportedAtNs) : !sequencer.reportedAlways) {
      sequencer.reportedAlways ||= trigger === "always";
      sequencer.reportedResult = result;
      sequencer.reportedAtNs = this.machine.nowNs();
      this.machine.emit("adc-sequence-complete", { peripheral: this.name, sequencer: sequencer.index, trigger, samples: sequencer.samples() });
    }
  }

  updateInterrupts() {
    const masked = this.ris & this.im & 0xF;
    for (let index = 0; index < 4; index++) {
      const asserted = (masked & (1 << index)) !== 0;
      if (asserted === this.lineStates[index]) {
        continue;
      }
      this.lineStates[index] = asserted;
      this.machine.core.setLine(IRQS[this.index][index], asserted);
      if (asserted) {
        this.lineReported[index] = this.isDue(this.lineReportedAtNs[index]);
        if (this.lineReported[index]) {
          this.lineReportedAtNs[index] = this.machine.nowNs();
        }
      }
      if (!this.lineReported[index]) {
        continue;
      }
      this.machine.emit("interrupt-line-changed", { peripheral: `${this.name}SS${index}`, asserted, mis: hex(masked) });
    }
  }

  requireClock(offset, access, value) {
    if (this.machine.sysctl.adcClocks & (1 << this.index)) {
      return;
    }
    this.machine.busFault(this.name, this.base + offset, access, value, "ADC clock is disabled (SYSCTL RCGCADC)");
  }

  reportUnsupported(offset, access, value, reason) {
    this.machine.emit("unsupported-register-access", { peripheral: this.name, address: hex(this.base + offset), offset: hex(offset), access, value: hex(value), reason });
  }

  reportUnsupportedFeature(feature, detail) {
    this.machine.emit("unsupported-feature", { peripheral: this.name, feature, detail });
  }
}

/** One sample sequencer: step configuration, FIFO, and conversion time. */
class Sequencer {
  constructor(owner, index, depth) {
    this.owner = owner;
    this.machine = owner.machine;
    this.index = index;
    this.depth = depth;
    this.fifo = [];
    this.lastInputs = [];
    this.lastVolts = new Array(depth).fill(0);
    this.lastCodes = new Array(depth).fill(0);
    this.nextNs = Infinity;
    this.machine.timed.push(this);
  }

  reset() {
    this.mux = 0;
    this.control = 0;
    this.operation = 0;
    this.comparatorSelect = 0;
    this.busy = false;
    this.pendingTrigger = null;
    this.reportedAlways = false;
    this.reportedResult = null;
    this.reportedAtNs = null;
    this.fifo.length = 0;
    this.head = 0;
    this.tail = 0;
    this.lastRead = 0;
    this.source = "processor";
    this.nextNs = Infinity;
    this.machine.reschedule();
  }

  fifoStatus() {
    let status = 0;
    if (this.fifo.length === 0) {
      status |= 1 << 8;
    }
    if (this.fifo.length >= this.depth) {
      status |= 1 << 12;
    }
    return (status | ((this.head & 0xF) << 4) | (this.tail & 0xF)) >>> 0;
  }

  setControl(value) {
    this.control = value;
    for (let step = 0; step < this.depth; step++) {
      if ((value >>> (4 * step)) & CTL_DIFFERENTIAL) {
        this.owner.reportUnsupportedFeature("differential", `ADCSSCTL${this.index} step ${step}: differential sampling is not modeled; the step samples AIN${(this.mux >>> (4 * step)) & 0xF} single-ended`);
      }
    }
  }

  trigger(source) {
    if (!(this.owner.actss & (1 << this.index))) {
      return; // Renode logs a warning only
    }
    if (this.busy) {
      this.pendingTrigger = source;
      return;
    }
    this.busy = true;
    this.source = source;
    this.nextNs = (this.machine.firingNs ?? this.machine.nowNs()) + this.stepCount() * this.owner.averaging * this.owner.samplePeriodNs;
    this.machine.reschedule();
  }

  continueIfAlways() {
    if (!this.busy && this.owner.actss & (1 << this.index) && this.owner.triggerOf(this.index) === TRIGGER_ALWAYS) {
      this.trigger("always");
    }
  }

  cancel() {
    this.busy = false;
    this.pendingTrigger = null;
    this.nextNs = Infinity;
    this.machine.reschedule();
  }

  pop() {
    if (this.fifo.length === 0) {
      this.owner.ustat |= 1 << this.index;
      return this.lastRead;
    }
    this.lastRead = this.fifo.shift();
    this.tail = (this.tail + 1) % this.depth;
    return this.lastRead;
  }

  peek() {
    return this.fifo.length ? this.fifo[0] : this.lastRead;
  }

  /** Steps up to and including the first END step (all of them without one). */
  stepCount() {
    for (let step = 0; step < this.depth; step++) {
      if ((this.control >>> (4 * step)) & CTL_END) {
        return step + 1;
      }
    }
    return this.depth;
  }

  hasEnd() {
    return this.stepCount() < this.depth || ((this.control >>> (4 * (this.depth - 1))) & CTL_END) !== 0;
  }

  /** The last sequence's samples, as the event reports them. */
  samples() {
    return this.lastInputs.map((input, step) => ({ step, input, volts: Number(this.lastVolts[step].toFixed(3)), code: this.lastCodes[step] }));
  }

  fire() {
    this.busy = false;
    this.nextNs = Infinity;
    const steps = this.stepCount();
    if (!this.hasEnd()) {
      this.owner.reportUnsupportedFeature("missing-end", `ADCSSCTL${this.index} has no END bit; the data sheet requires one. All ${this.depth} steps were sampled.`);
    }
    let interrupt = false;
    let result = "";
    this.lastInputs.length = steps;
    for (let step = 0; step < steps; step++) {
      const nibble = (this.control >>> (4 * step)) & 0xF;
      const channel = (this.mux >>> (4 * step)) & 0xF;
      const temperature = (nibble & CTL_TEMPERATURE) !== 0;
      if (!temperature && channel >= CHANNELS) {
        this.owner.reportUnsupportedFeature("channel", `ADCSSMUX${this.index} step ${step} selects AIN${channel}, which does not exist on TM4C123GH6PM; the sample reads 0`);
      }
      const code = channel < CHANNELS || temperature ? this.owner.sample(channel, temperature) : 0;
      const input = temperature ? "TS" : INPUT_NAMES[channel];
      this.lastInputs[step] = input;
      this.lastVolts[step] = channel < CHANNELS || temperature ? this.owner.sampledVolts : 0;
      this.lastCodes[step] = code;
      result += `${input}=${code};`;
      if (this.fifo.length >= this.depth) {
        this.owner.ostat |= 1 << this.index;
      } else {
        this.fifo.push(code);
        this.head = (this.head + 1) % this.depth;
      }
      if (nibble & CTL_INTERRUPT) {
        interrupt = true;
      }
    }
    this.owner.onSequenceComplete(this, result, this.source, interrupt);
    if (this.pendingTrigger !== null) {
      const next = this.pendingTrigger;
      this.pendingTrigger = null;
      this.trigger(next);
    } else {
      this.continueIfAlways();
    }
  }
}
