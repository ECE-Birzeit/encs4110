/*
 * The live register panel: a small set of registers the labs use, read while
 * the firmware runs, and how to read them without changing what it does.
 *
 * The orchestrator reads them between two simulation steps, while the CPU is
 * stopped, through the same bus as the firmware (Renode "sysbus
 * ReadDoubleWord"). A read of a peripheral register is not always free of
 * effects, so the set and the order of reading follow the models:
 *   - A register of a peripheral whose clock is off is not read: the model
 *     would report a bus fault (SYSCTL PRGPIO/PRTIMER/PRADC say which clocks
 *     are on, and reading those has no effect).
 *   - GPIO DATA is read through its masked alias, only for the pins that are
 *     outputs or have a pull resistor: reading an input that nothing drives
 *     is reported once as a "floating input read" of the firmware.
 *   - SysTick CTRL is left out: reading it clears COUNTFLAG. ADC SSFIFO is
 *     left out: reading it takes a sample out of the FIFO. Write-only and
 *     clear-on-write registers (GPIOICR, GPTMICR, ADCISC) are left out too.
 * The panel never writes a register.
 *
 * Pure module, shared by the page and the orchestrator; no DOM access.
 */

/** Clock gates (SYSCTL), always readable: read first. */
export const GATES = Object.freeze({
  PRGPIO: 0x400fea08,
  PRTIMER: 0x400fea04,
  PRADC: 0x400fea38,
});

/** A GPIO port's registers used to choose which DATA bits can be read. */
const GPIO_BASES = Object.freeze({ F: 0x40025000, B: 0x40005000 });
const GPIO_GATE_BIT = Object.freeze({ B: 1, F: 5 });
const GPIO = Object.freeze({ DATA: 0x3fc, DIR: 0x400, IM: 0x410, RIS: 0x414, PUR: 0x510, PDR: 0x514, DEN: 0x51c });

/**
 * The registers shown, in display order.
 * `gate`: [PR register, bit] that must be set before the register is read.
 * `data`: a GPIO DATA register, read only on its safe pins (see above).
 */
export const REGISTERS = Object.freeze([
  { group: "Clocks", name: "SYSCTL->RCGCGPIO", address: 0x400fe608, about: "GPIO clocks: bit 5 = Port F, bit 1 = Port B" },
  { group: "Clocks", name: "SYSCTL->RCGCTIMER", address: 0x400fe604, about: "Timer clocks: bit 1 = TIMER1" },
  { group: "Clocks", name: "SYSCTL->RCGCADC", address: 0x400fe638, about: "ADC clocks: bit 0 = ADC0" },
  { group: "GPIO Port F", name: "GPIOF->DATA", address: GPIO_BASES.F + GPIO.DATA, gate: ["PRGPIO", 5], data: "F", about: "Pin levels: PF1 red, PF2 blue, PF3 green, PF4 SW1, PF0 SW2" },
  { group: "GPIO Port F", name: "GPIOF->DIR", address: GPIO_BASES.F + GPIO.DIR, gate: ["PRGPIO", 5], about: "1 = output" },
  { group: "GPIO Port F", name: "GPIOF->DEN", address: GPIO_BASES.F + GPIO.DEN, gate: ["PRGPIO", 5], about: "1 = digital pin enabled" },
  { group: "GPIO Port F", name: "GPIOF->PUR", address: GPIO_BASES.F + GPIO.PUR, gate: ["PRGPIO", 5], about: "1 = pull-up on" },
  { group: "GPIO Port F", name: "GPIOF->RIS", address: GPIO_BASES.F + GPIO.RIS, gate: ["PRGPIO", 5], about: "Interrupt flags, before the mask" },
  { group: "GPIO Port B", name: "GPIOB->DATA", address: GPIO_BASES.B + GPIO.DATA, gate: ["PRGPIO", 1], data: "B", about: "Pin levels: the Lab 8 LCD's RS, RW, E and D4–D7" },
  { group: "GPIO Port B", name: "GPIOB->DIR", address: GPIO_BASES.B + GPIO.DIR, gate: ["PRGPIO", 1], about: "1 = output" },
  { group: "GPIO Port B", name: "GPIOB->DEN", address: GPIO_BASES.B + GPIO.DEN, gate: ["PRGPIO", 1], about: "1 = digital pin enabled" },
  { group: "SysTick", name: "SysTick->LOAD", address: 0xe000e014, about: "Reload value" },
  { group: "SysTick", name: "SysTick->VAL", address: 0xe000e018, about: "Current count, down to 0" },
  { group: "TIMER1", name: "TIMER1->CTL", address: 0x4003100c, gate: ["PRTIMER", 1], about: "Bit 0 = Timer A enabled" },
  { group: "TIMER1", name: "TIMER1->TAILR", address: 0x40031028, gate: ["PRTIMER", 1], about: "Timer A interval (reload)" },
  { group: "TIMER1", name: "TIMER1->TAV", address: 0x40031050, gate: ["PRTIMER", 1], about: "Timer A current count" },
  { group: "TIMER1", name: "TIMER1->RIS", address: 0x4003101c, gate: ["PRTIMER", 1], about: "Bit 0 = Timer A timed out" },
  { group: "ADC0", name: "ADC0->ACTSS", address: 0x40038000, gate: ["PRADC", 0], about: "Bit 3 = sample sequencer 3 on" },
  { group: "ADC0", name: "ADC0->SSMUX3", address: 0x400380a0, gate: ["PRADC", 0], about: "Input channel of sequencer 3" },
  { group: "ADC0", name: "ADC0->RIS", address: 0x40038004, gate: ["PRADC", 0], about: "Bit 3 = a sequencer 3 result is ready" },
  { group: "NVIC", name: "NVIC->ISER[0]", address: 0xe000e100, about: "Enabled IRQs 0–31: 30 = Port F, 21 = TIMER1A, 17 = ADC0 SS3" },
]);

const hex = (value) => `0x${(value >>> 0).toString(16).toUpperCase().padStart(8, "0")}`;

/**
 * The GPIO registers to read once the gates (GATES, read first) are known:
 * DIR, DEN, PUR and PDR of each port whose clock is on, which say which DATA
 * pins are safe to read.
 */
export function gpioSetupReads(gates) {
  const reads = [];
  for (const [port, base] of Object.entries(GPIO_BASES)) {
    if (isOn(gates, ["PRGPIO", GPIO_GATE_BIT[port]])) {
      reads.push(base + GPIO.DIR, base + GPIO.DEN, base + GPIO.PUR, base + GPIO.PDR);
    }
  }
  return reads;
}

function isOn(gates, gate) {
  if (!gate) {
    return true;
  }
  const [register, bit] = gate;
  const value = gates[register];
  return Number.isInteger(value) && (value & (1 << bit)) !== 0;
}

/**
 * The last round: every register of REGISTERS that is safe to read now, as
 * { index, address, mask? }. `gates` maps PRGPIO/PRTIMER/PRADC to their
 * values; `setup` maps the addresses of gpioSetupReads() to theirs.
 */
export function registerReads(gates, setup) {
  const reads = [];
  REGISTERS.forEach((register, index) => {
    if (!isOn(gates, register.gate)) {
      return;
    }
    if (register.data) {
      const base = GPIO_BASES[register.data];
      const [dir, den, pur, pdr] = [GPIO.DIR, GPIO.DEN, GPIO.PUR, GPIO.PDR].map((offset) => setup[base + offset]);
      if (![dir, den, pur, pdr].every(Number.isInteger)) {
        return;
      }
      const mask = den & (dir | pur | pdr) & 0xff;
      // The masked alias: address bits 9:2 select the pins that are read.
      reads.push({ index, address: base + (mask << 2), mask });
      return;
    }
    reads.push({ index, address: register.address });
  });
  return reads;
}

/**
 * What the panel shows for each register, from the values of the three
 * rounds: { name, group, address, about, value, text, known?, reason? }.
 * `values` maps each read's address to its value (null when the read failed).
 */
export function registerRows(gates, reads, values) {
  const byIndex = new Map(reads.map((read) => [read.index, read]));
  return REGISTERS.map((register, index) => {
    const row = { name: register.name, group: register.group, address: hex(register.address), about: register.about, value: null, text: "" };
    if (!isOn(gates, register.gate)) {
      row.reason = `not read: its clock is off (SYSCTL->${register.gate[0].replace("PR", "RCGC")} bit ${register.gate[1]})`;
      row.text = "clock off";
      return row;
    }
    const read = byIndex.get(index);
    const value = read ? values[read.address] : null;
    if (!Number.isInteger(value)) {
      row.reason = "could not be read";
      row.text = "—";
      return row;
    }
    row.value = value >>> 0;
    if (read.mask !== undefined) {
      row.known = read.mask;
      row.text = dataBits(row.value, read.mask);
      if (read.mask !== 0xff) {
        row.reason = "x: not read, a digital input with no pull resistor (or a pin not enabled with DEN)";
      }
      return row;
    }
    row.text = hex(row.value);
    return row;
  });
}

/** GPIO DATA as 8 bits, pin 7 first; "x" for a pin that was not read. */
export function dataBits(value, mask) {
  let bits = "";
  for (let pin = 7; pin >= 0; pin--) {
    bits += mask & (1 << pin) ? (value & (1 << pin) ? "1" : "0") : "x";
  }
  return `${bits.slice(0, 4)} ${bits.slice(4)}`;
}
