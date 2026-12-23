/*
 * How a DC motor turns (decision D-051).
 *
 * The netlist gives the voltage on each motor after every pin change
 * (compileDrives()): a share of the rated voltage from -1 to 1, 0 for a fast stop
 * (both terminals at one voltage) and null for a free-running stop (a terminal is
 * open). The page learns of every pin change with its virtual time, and this
 * follows the motor's speed from one change to the next:
 *
 *   - driven or fast stopped, the speed approaches the drive with the time
 *     constant DRIVE_TAU_NS, so PWM settles at its average: 60% of 5 V is 60%;
 *   - open for longer than PWM_GAP_NS, the motor runs out more slowly, with
 *     COAST_TAU_NS. A shorter gap is the off time of a PWM signal on the driver's
 *     enable and counts as 0 V;
 *   - without a drive for longer than that, it stands still once it is slower
 *     than STILL, so a motor that reads "Stopped" does not creep on.
 *
 * It is a simple motor: speed in proportion to the average voltage, no load, no
 * starting voltage, no current and no voltage drop in the driver. The time is the
 * simulator's, so the wheel stands still while the CPU is halted.
 *
 * Pure module — no DOM access.
 */

/** Time constants: a driven or braked motor, and one that runs out. */
export const DRIVE_TAU_NS = 200_000_000;
export const COAST_TAU_NS = 800_000_000;

/** An open motor counts as in the off time of a PWM signal for this long (PWM of 50 Hz or more). */
export const PWM_GAP_NS = 20_000_000;

/** The wheel as drawn: one turn a second at full speed, slow enough to follow. */
export const DEGREES_PER_SECOND = 360;

/** A speed below this share is standing still. */
const STILL = 0.005;
/** The percentage shown follows the speed once it is this far off, so that PWM ripple does not make it flicker. */
const SHOWN_STEP = 0.8;

/** Follows one on/off signal: how long it is on in each cycle, once it repeats. */
class Pulse {
  #high = false;
  #roseNs = null;
  #fellNs = null;
  #cycle = null;

  changed(nowNs, high) {
    if (high === this.#high) {
      return;
    }
    this.#high = high;
    if (!high) {
      this.#fellNs = nowNs;
      return;
    }
    if (this.#roseNs !== null && nowNs > this.#roseNs) {
      this.#cycle = { periodNs: nowNs - this.#roseNs, duty: (this.#fellNs - this.#roseNs) / (nowNs - this.#roseNs) };
    }
    this.#roseNs = nowNs;
  }

  /** { duty, periodNs } while the signal repeats at 50 Hz or more, else null (steady, or a single change). */
  at(nowNs) {
    const last = Math.max(this.#roseNs ?? -Infinity, this.#fellNs ?? -Infinity);
    return this.#cycle && this.#cycle.periodNs <= PWM_GAP_NS && nowNs - last <= PWM_GAP_NS ? this.#cycle : null;
  }
}

/** The average drive of a motor on PWM (its duty cycle, signed), or null while its drive is steady. */
function averageDrive({ pulse, on }, nowNs) {
  const pwm = pulse.at(nowNs);
  return pwm ? pwm.duty * on : null;
}

/** Speed and angle after `ns` on the way to `target` with time constant `tau`. */
function approach({ speed, angle }, target, tau, ns) {
  const rest = Math.exp(-ns / tau);
  const turned = target * ns + (speed - target) * tau * (1 - rest); // the integral of the speed
  return { speed: target + (speed - target) * rest, angle: angle + (turned / 1e9) * DEGREES_PER_SECOND };
}

/** Speed and angle after `ns` of slowing down to a stand: at STILL the wheel stops. */
function runOut({ speed, angle }, tau, ns) {
  if (ns <= 0) {
    return { speed, angle };
  }
  const untilStill = Math.max(0, tau * Math.log(Math.abs(speed) / STILL));
  const slowed = approach({ speed, angle }, 0, tau, Math.min(ns, untilStill));
  return ns < untilStill ? slowed : { ...slowed, speed: 0 };
}

/** The motor at `nowNs`, with its drive unchanged until then. */
function turned(motor, nowNs) {
  const ns = nowNs - motor.atNs;
  if (ns <= 0) {
    return motor;
  }
  if (motor.drive) {
    return { ...motor, atNs: nowNs, ...approach(motor, motor.drive, DRIVE_TAU_NS, ns) };
  }
  const within = (sinceNs) => Math.min(ns, Math.max(0, sinceNs + PWM_GAP_NS - motor.atNs));
  const pulse = within(motor.offNs); // may still be the off time of a PWM signal
  const braked = motor.drive === 0 ? ns : within(motor.openedNs);
  const slowed = runOut(approach(motor, 0, DRIVE_TAU_NS, pulse), DRIVE_TAU_NS, braked - pulse);
  return { ...motor, atNs: nowNs, ...runOut(slowed, COAST_TAU_NS, ns - braked) };
}

export class MotorMotion {
  /** compileDrives() of the circuit followed now, or null. */
  #circuit = null;
  /** id -> { speed (-1 to 1), angle (degrees), drive, on (its last drive that was not 0), offNs (without a drive since), openedNs (open since), atNs, pulse } */
  #motors = new Map();
  /** "drv1:1,2EN" -> Pulse, for the H-bridges' pins. */
  #pulses = new Map();
  /** id -> the percentage shown last. */
  #shown = new Map();
  #now = 0;

  /** Whether a motor turns or is about to: its drawing changes with time alone. */
  get turning() {
    return [...this.#motors.values()].some(({ speed, drive }) => Math.abs(speed) >= STILL || Boolean(drive));
  }

  /** Follows the motors of `circuit` (compileDrives()) from `nowNs` on; a motor that stays keeps turning. */
  follow(circuit, nowNs, pinStates) {
    this.#circuit = circuit;
    this.#motors = new Map(circuit.motors.map((id) => [id, this.#motors.get(id) ?? { speed: 0, angle: 0, drive: null, on: 0, offNs: -Infinity, openedNs: -Infinity, atNs: nowNs, pulse: new Pulse() }]));
    this.#pulses = new Map(circuit.pins.map((name) => [name, this.#pulses.get(name) ?? new Pulse()]));
    this.changed(nowNs, pinStates);
  }

  /** A new run starts: every motor stands still. */
  reset() {
    this.#motors.clear();
    this.#pulses.clear();
    this.#shown.clear();
    this.#circuit = null;
    this.#now = 0;
  }

  /** The pins changed at `nowNs` (virtual ns, as a number); `pinStates` hold from then on. */
  changed(nowNs, pinStates) {
    if (!this.#circuit || !(this.#motors.size || this.#pulses.size)) {
      return;
    }
    nowNs = Math.max(nowNs, this.#now); // a change reported a little late counts from now
    this.#now = nowNs;
    const { motors, bridges } = this.#circuit.read(pinStates);
    for (const [id, { drive }] of Object.entries(motors)) {
      const motor = turned(this.#motors.get(id), nowNs);
      motor.pulse.changed(nowNs, Boolean(drive));
      this.#motors.set(id, { ...motor, atNs: nowNs, drive, on: drive || motor.on, offNs: drive || motor.drive ? nowNs : motor.offNs, openedNs: drive !== null ? nowNs : motor.drive !== null ? nowNs : motor.openedNs });
    }
    for (const [id, { levels }] of Object.entries(bridges)) {
      for (const [pin, level] of Object.entries(levels)) {
        this.#pulses.get(`${id}:${pin}`).changed(nowNs, level === 1);
      }
    }
  }

  /** Virtual time reached `nowNs` with no pin change. */
  advance(nowNs) {
    if (nowNs > this.#now) {
      this.#now = nowNs;
      for (const [id, motor] of this.#motors) {
        this.#motors.set(id, turned(motor, nowNs));
      }
    }
  }

  /**
   * A motor at `nowNs`. That may be a little ahead of the last report: a motor that
   * was on PWM then goes on with the average drive, not with the half of the cycle it was in.
   * { percent (-100 to 100, negative in reverse), angle, drive, pwm: { duty, periodNs } | null }.
   */
  at(id, nowNs = this.#now) {
    const motor = this.#motors.get(id);
    if (!motor) {
      return { percent: 0, angle: 0, drive: null, pwm: null };
    }
    const { drive, pulse, atNs } = motor;
    const average = averageDrive(motor, this.#now);
    const { speed, angle } = average !== null && nowNs > atNs ? approach(motor, average, DRIVE_TAU_NS, nowNs - atNs) : turned(motor, nowNs);
    const percent = Math.abs(speed) < STILL ? 0 : speed * 100;
    const shown = this.#shown.get(id) ?? 0;
    if (percent === 0 || Math.abs(percent - shown) >= SHOWN_STEP) {
      this.#shown.set(id, Math.round(percent) || 0);
    }
    return { percent: this.#shown.get(id) ?? 0, angle: ((angle % 360) + 360) % 360, drive, pwm: pulse.at(this.#now) };
  }

  /** { duty, periodNs } of an H-bridge pin ("drv1:1,2EN") that carries PWM, else null. */
  pwmOn(name) {
    return this.#pulses.get(name)?.at(this.#now) ?? null;
  }
}
