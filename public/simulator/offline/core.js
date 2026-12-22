/*
 * TM4C123 Simulator — offline edition: the Cortex-M4 core peripherals.
 *
 * Original project code. NVIC, SysTick and the system control block at
 * 0xE000E000, with the behavior the Renode platform gives them
 * (simulator/renode/platforms/tm4c123gh6pm.repl: 3 priority bits, SysTick
 * counting at the system clock): exceptions are taken by priority, a
 * peripheral's interrupt line pends its IRQ while it is asserted, and an
 * exception that returns with its line still asserted is pended again.
 *
 * Exception numbers: 11 SVCall, 14 PendSV, 15 SysTick, 16 + n for IRQ n.
 */

const PRIORITY_MASK = 0xE0; // PRIx[7:5]
const IRQ_COUNT = 139;
const SYSTICK = 15;
const PENDSV = 14;

export class CorePeripherals {
  constructor(machine) {
    this.machine = machine;
    this.lines = new Uint8Array(IRQ_COUNT); // interrupt lines from the peripherals (kept through an MCU reset by the peripherals themselves)
    this.reset();
  }

  reset() {
    this.enabled = new Uint32Array(5);
    this.pending = new Set(); // exception numbers
    this.active = []; // exception numbers, innermost last
    this.ipr = new Uint8Array(IRQ_COUNT + 1);
    this.shpr = new Uint8Array(12); // SHPR1-3, by system handler number - 4
    this.other = new Map(); // registers firmware may write and read back (CPACR, SCR, CCR, VTOR, …)
    this.aircrPrigroup = 0;
    this.icsrNmi = 0;
    if (this.systick) {
      this.systick.reset();
    } else {
      this.systick = new SysTick(this); // once: it stays in the machine's list of timed models
    }
  }

  /** Priority of an exception (lower is more urgent); fixed ones are negative. */
  priority(exception) {
    if (exception < 4) {
      return exception === 2 ? -2 : -1; // NMI, HardFault
    }
    if (exception < 16) {
      return this.shpr[exception - 4] & PRIORITY_MASK;
    }
    return this.ipr[exception - 16] & PRIORITY_MASK;
  }

  /** Priority the CPU runs at: the most urgent active exception, PRIMASK, BASEPRI. */
  executionPriority() {
    let level = 256;
    for (const exception of this.active) {
      level = Math.min(level, this.priority(exception));
    }
    const cpu = this.machine.cpu;
    if (cpu.faultmask) {
      level = Math.min(level, -1);
    }
    if (cpu.primask) {
      level = Math.min(level, 0);
    }
    if (cpu.basepri & PRIORITY_MASK) {
      level = Math.min(level, cpu.basepri & PRIORITY_MASK);
    }
    return level;
  }

  isEnabled(exception) {
    if (exception < 16) {
      return true;
    }
    const irq = exception - 16;
    return (this.enabled[irq >>> 5] & (1 << (irq & 31))) !== 0;
  }

  /** The pending exception the CPU takes now (0: none). */
  takeable() {
    if (this.pending.size === 0) {
      return 0;
    }
    const current = this.executionPriority();
    let best = 0;
    let bestPriority = current;
    for (const exception of this.pending) {
      if (!this.isEnabled(exception)) {
        continue;
      }
      const priority = this.priority(exception);
      if (priority < bestPriority || (priority === bestPriority && best !== 0 && exception < best)) {
        best = exception;
        bestPriority = priority;
      }
    }
    return best;
  }

  /** WFI wakes for any pending, enabled exception, even one PRIMASK holds off. */
  wakesFromSleep() {
    for (const exception of this.pending) {
      if (this.isEnabled(exception)) {
        return true;
      }
    }
    return false;
  }

  enter(exception) {
    this.pending.delete(exception);
    this.active.push(exception);
  }

  leave(exception) {
    const index = this.active.lastIndexOf(exception);
    if (index >= 0) {
      this.active.splice(index, 1);
    }
    if (exception >= 16 && this.lines[exception - 16]) {
      this.pending.add(exception); // level-sensitive: still asserted
    }
    this.machine.interruptsChanged();
  }

  /** A peripheral's interrupt line (IRQ number `irq`) changed. */
  setLine(irq, asserted) {
    this.lines[irq] = asserted ? 1 : 0;
    if (asserted && !this.active.includes(irq + 16)) {
      this.pending.add(irq + 16);
      this.machine.interruptsChanged();
    }
  }

  pend(exception) {
    this.pending.add(exception);
    this.machine.interruptsChanged();
  }

  // --- Registers --------------------------------------------------------------

  read(offset) {
    if (offset >= 0x010 && offset <= 0x01C) {
      return this.systick.read(offset);
    }
    if (offset >= 0x100 && offset < 0x114) {
      return this.enabled[(offset - 0x100) >>> 2];
    }
    if (offset >= 0x180 && offset < 0x194) {
      return this.enabled[(offset - 0x180) >>> 2];
    }
    if ((offset >= 0x200 && offset < 0x214) || (offset >= 0x280 && offset < 0x294)) {
      return this.irqBits((offset & 0x7F) >>> 2, (exception) => this.pending.has(exception));
    }
    if (offset >= 0x300 && offset < 0x314) {
      return this.irqBits((offset - 0x300) >>> 2, (exception) => this.active.includes(exception));
    }
    if (offset >= 0x400 && offset < 0x48C) {
      const n = offset - 0x400;
      return (this.ipr[n] | (this.ipr[n + 1] << 8) | (this.ipr[n + 2] << 16) | (this.ipr[n + 3] << 24)) >>> 0;
    }
    if (offset >= 0xD18 && offset <= 0xD20) {
      const n = offset - 0xD18;
      return (this.shpr[n] | (this.shpr[n + 1] << 8) | (this.shpr[n + 2] << 16) | (this.shpr[n + 3] << 24)) >>> 0;
    }
    switch (offset) {
    case 0x004: return 4; // ICTR: 5 × 32 interrupt lines
    case 0xD00: return 0x410FC241; // CPUID: Cortex-M4 r0p1
    case 0xD04: return this.icsr();
    case 0xD0C: return (0xFA050000 | (this.aircrPrigroup << 8)) >>> 0;
    case 0xD14: return this.other.get(0xD14) ?? 0x200;
    case 0xD24: return this.shcsr();
    case 0xD28: case 0xD2C: case 0xD34: case 0xD38: return 0; // fault status: faults stop the offline CPU instead
    default: return this.other.get(offset) ?? 0;
    }
  }

  write(offset, value) {
    if (offset >= 0x010 && offset <= 0x01C) {
      this.systick.write(offset, value);
      return;
    }
    if (offset >= 0x100 && offset < 0x114) {
      this.enabled[(offset - 0x100) >>> 2] |= value;
      this.machine.interruptsChanged();
      return;
    }
    if (offset >= 0x180 && offset < 0x194) {
      this.enabled[(offset - 0x180) >>> 2] &= ~value;
      return;
    }
    if (offset >= 0x200 && offset < 0x214) {
      this.forBits((offset - 0x200) >>> 2, value, (exception) => this.pending.add(exception));
      this.machine.interruptsChanged();
      return;
    }
    if (offset >= 0x280 && offset < 0x294) {
      this.forBits((offset - 0x280) >>> 2, value, (exception) => this.pending.delete(exception));
      return;
    }
    if (offset >= 0x400 && offset < 0x48C) {
      const n = offset - 0x400;
      for (let k = 0; k < 4; k++) {
        this.ipr[n + k] = (value >>> (8 * k)) & PRIORITY_MASK;
      }
      this.machine.interruptsChanged();
      return;
    }
    if (offset >= 0xD18 && offset <= 0xD20) {
      const n = offset - 0xD18;
      for (let k = 0; k < 4; k++) {
        this.shpr[n + k] = (value >>> (8 * k)) & PRIORITY_MASK;
      }
      this.machine.interruptsChanged();
      return;
    }
    switch (offset) {
    case 0xF00: // STIR
      if ((value & 0x1FF) < IRQ_COUNT) {
        this.pend((value & 0x1FF) + 16);
      }
      return;
    case 0xD04: // ICSR
      if (value & (1 << 28)) {
        this.pend(PENDSV);
      }
      if (value & (1 << 27)) {
        this.pending.delete(PENDSV);
      }
      if (value & (1 << 26)) {
        this.pend(SYSTICK);
      }
      if (value & (1 << 25)) {
        this.pending.delete(SYSTICK);
      }
      return;
    case 0xD0C: // AIRCR
      if ((value >>> 16) === 0x05FA) {
        this.aircrPrigroup = (value >>> 8) & 7;
        if (value & 0x4) {
          this.machine.emit("unsupported-feature", { peripheral: "SCB", feature: "system-reset-request", detail: "AIRCR.SYSRESETREQ (software reset) is not simulated in the offline edition; use Reset in the toolbar" });
        }
      }
      return;
    default:
      this.other.set(offset, value >>> 0);
    }
  }

  irqBits(word, test) {
    let bits = 0;
    for (let bit = 0; bit < 32; bit++) {
      if (test(16 + word * 32 + bit)) {
        bits |= 1 << bit;
      }
    }
    return bits >>> 0;
  }

  forBits(word, value, apply) {
    for (let bit = 0; bit < 32; bit++) {
      if (value & (1 << bit) && word * 32 + bit < IRQ_COUNT) {
        apply(16 + word * 32 + bit);
      }
    }
  }

  icsr() {
    const active = this.active.at(-1) ?? 0;
    let pendingVector = 0;
    for (const exception of this.pending) {
      if (this.isEnabled(exception) && (pendingVector === 0 || this.priority(exception) < this.priority(pendingVector))) {
        pendingVector = exception;
      }
    }
    return ((this.pending.has(PENDSV) ? 1 << 28 : 0) | (this.pending.has(SYSTICK) ? 1 << 26 : 0)
      | (pendingVector << 12) | (this.active.length > 1 ? 0 : 1 << 11) | active) >>> 0;
  }

  shcsr() {
    let bits = 0;
    if (this.active.includes(SYSTICK)) {
      bits |= 1 << 11;
    }
    if (this.active.includes(PENDSV)) {
      bits |= 1 << 10;
    }
    return bits;
  }
}

/**
 * SysTick (ARMv7-M B3.3): a 24-bit down counter at the system clock. It
 * counts LOAD … 0, sets COUNTFLAG and pends the SysTick exception (TICKINT)
 * when it reaches 0, and reloads LOAD on the next clock. Computed from
 * virtual time, with one scheduled event per wrap.
 */
class SysTick {
  constructor(core) {
    this.core = core;
    this.machine = core.machine;
    this.reset();
    this.machine.timed.push(this);
  }

  reset() {
    this.ctrl = 0;
    this.load = 0;
    this.flag = false;
    this.startNs = 0; // virtual time at which the counter held `startValue`
    // The data sheet leaves STCURRENT undefined at reset (TM4C123GH6PM, SysTick Current
    // Value Register, offset 0x018). Renode's SysTick holds 0x00FFFFFF, so a program that
    // enables SysTick without clearing VAL first waits 0xFFFFFF clocks for its first wrap.
    this.startValue = 0x00FFFFFF;
    this.wraps = 0; // wraps since startNs
    this.nextNs = Infinity;
  }

  get running() {
    return (this.ctrl & 1) !== 0;
  }

  hz() {
    return this.machine.systemClockHz();
  }

  /** System clocks elapsed since startNs. */
  clocksSince(ns) {
    return Math.floor(((ns - this.startNs) * this.hz()) / 1e9 + 1e-6);
  }

  value(ns) {
    if (!this.running) {
      return this.startValue;
    }
    const clocks = this.clocksSince(ns);
    if (clocks <= this.startValue) {
      return this.startValue - clocks;
    }
    if (this.load === 0) {
      return 0;
    }
    return this.load - ((clocks - this.startValue - 1) % (this.load + 1));
  }

  /** Clocks from startNs to the `n`th time the counter reaches 0 (n = 0, 1, …). */
  wrapClocks(n) {
    const first = this.startValue === 0 ? this.load + 1 : this.startValue;
    return first + n * (this.load + 1);
  }

  schedule() {
    this.nextNs = this.running && this.load !== 0 ? this.startNs + (this.wrapClocks(this.wraps) * 1e9) / this.hz() : Infinity;
    this.machine.reschedule();
  }

  /** Starts counting again from `value` now (enable, VAL write, LOAD change of a stopped counter, clock change). */
  restart(value) {
    this.startNs = this.machine.nowNs();
    this.startValue = value;
    this.wraps = 0;
    this.schedule();
  }

  fire() {
    this.flag = true;
    this.wraps += 1;
    if (this.ctrl & 2) {
      this.core.pend(SYSTICK);
    }
    this.schedule();
  }

  clockChanged() {
    if (this.running) {
      this.restart(this.value(this.machine.nowNs()));
    }
  }

  read(offset) {
    switch (offset) {
    case 0x010: {
      const value = (this.ctrl | (this.flag ? 1 << 16 : 0)) >>> 0;
      if (!this.machine.peeking) {
        this.flag = false;
      }
      return value;
    }
    case 0x014: return this.load;
    case 0x018: return this.value(this.machine.nowNs());
    default: return 0; // CALIB
    }
  }

  write(offset, value) {
    switch (offset) {
    case 0x010: {
      const wasRunning = this.running;
      const current = this.value(this.machine.nowNs());
      this.ctrl = value & 0x7;
      if (this.running && !wasRunning) {
        this.restart(current);
      } else if (!this.running && wasRunning) {
        this.startValue = current;
        this.schedule();
      } else {
        this.schedule();
      }
      return;
    }
    case 0x014:
      this.load = value & 0xFFFFFF;
      if (this.running) {
        // The new LOAD takes effect at the next reload: keep the current count.
        this.restart(this.value(this.machine.nowNs()));
      }
      return;
    case 0x018:
      this.flag = false;
      this.startValue = 0;
      if (this.running) {
        this.restart(0);
      }
      return;
    default:
    }
  }
}
