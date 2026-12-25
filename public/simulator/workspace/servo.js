/*
 * How a hobby servo turns (decision D-056).
 *
 * The netlist says what is wired to it (compileServos()): whether it has power, and
 * the level on its PWM wire after every pin change. The page learns of every pin
 * change with its virtual time, and this measures the pulses and turns the arm. How
 * often they come is measured from start to start, unless a timer sends them: it states
 * its period, and the start of its pulse may move when the length changes.
 *
 *   - the length of a pulse sets the angle, from 0° to 180° with a stop at each end:
 *     1 ms is 0°, 1.5 ms is 90°, the middle, and 2 ms is 180°, and in proportion
 *     between them. These are the pulses of the SG90's data sheet, which counts the
 *     same turn from the middle (−90° to 90°). A pulse that is a little shorter or
 *     longer leaves the arm at its end;
 *   - a pulse has to come about every 20 ms. The first one alone does not count;
 *   - the arm turns 60° in 0.1 s, so a new angle takes a moment. A servo turns only
 *     while pulses come: when they stop, or the power goes, the arm stays where it is.
 *
 * It is an ideal servo: no load, no dead band, no overshoot, no current. The time is
 * the simulator's, so the arm stands still while the CPU is halted.
 *
 * Pure module — no DOM access. describeServo() puts into words what a servo does and why.
 */

/** The data sheet's pulses for the two ends: 0° and SERVO_REACH. */
export const SERVO_PULSE = Object.freeze({ minNs: 1_000_000, maxNs: 2_000_000 });
/** From end to end, in degrees. */
export const SERVO_REACH = 180;
/** 0.1 s for 60°. */
export const SERVO_DEGREES_PER_NS = 60 / 100_000_000;
/** A pulse every 20 ms, give or take half of it. */
const PERIOD = Object.freeze({ minNs: 10_000_000, maxNs: 30_000_000 });
/** Pulses that are no angle at all: the arm does not follow them. */
const WIDTH = Object.freeze({ minNs: 500_000, maxNs: 2_500_000 });
/** Without a change for this long (and for one and a half cycles of a slow signal), the wire is steady. */
const STEADY_NS = 60_000_000;
/** Pulses further apart than this are not of one signal. */
const FORGOTTEN_NS = 1_000_000_000;
/** The angle in words follows once it is this far off, so that a pulse measured a microsecond apart does not make it flicker. */
const SHOWN_STEP = 0.8;

/** The angle that a pulse of `widthNs` asks for, in degrees from 0 to 180. */
export function servoAngle(widthNs) {
  const angle = ((widthNs - SERVO_PULSE.minNs) / (SERVO_PULSE.maxNs - SERVO_PULSE.minNs)) * SERVO_REACH;
  return Math.max(0, Math.min(SERVO_REACH, angle));
}

/** Whether pulses this far apart come about every 20 ms. */
const paced = (periodNs) => periodNs >= PERIOD.minNs && periodNs <= PERIOD.maxNs;
/** Whether pulses this long and this far apart turn a servo. */
const follows = ({ widthNs, periodNs }) => paced(periodNs) && widthNs >= WIDTH.minNs && widthNs <= WIDTH.maxNs;

/** The servo at `nowNs`, with its wire unchanged until then. */
function turned(servo, nowNs, untilNs = servo.drivenUntilNs) {
  if (nowNs <= servo.atNs) {
    return servo;
  }
  const reach = Math.max(0, Math.min(nowNs, untilNs) - servo.atNs) * SERVO_DEGREES_PER_NS;
  const rest = servo.target === null ? 0 : servo.target - servo.angle;
  const angle = Math.abs(rest) <= reach ? servo.angle + rest : servo.angle + Math.sign(rest) * reach;
  return { ...servo, angle, atNs: nowNs };
}

const newServo = (nowNs) => ({
  angle: 0, target: null, atNs: nowNs, drivenUntilNs: -Infinity, // the arm: where it is, where it turns to, and until when a pulse turns it
  sinceNs: nowNs, problem: null, level: 0, // its wires, unchanged since then, and the level on PWM
  timerNs: null, // how often the timer behind the wire sends a pulse, or null: the program makes them itself
  roseNs: null, changedNs: null, periodNs: null, pulse: null, // the last pulse: { widthNs, periodNs }
});

/** The servo as its wires are from now on: `problem` (why it cannot turn, or null), the level on PWM and the period of its timer. */
function wired(servo, nowNs, { problem, level, timerNs }) {
  if (problem) {
    // No power, or no signal: the pulses start over once it is mended.
    return { ...newServo(nowNs), angle: servo.angle, problem, sinceNs: servo.problem ? servo.sinceNs : nowNs };
  }
  if (servo.problem) {
    servo = { ...servo, problem: null, sinceNs: nowNs };
  }
  if (timerNs !== servo.timerNs) {
    // Another signal begins: its pulses start over.
    servo = { ...servo, timerNs, roseNs: null, periodNs: null, pulse: null };
  }
  const high = level === 1 ? 1 : 0;
  if (high === servo.level) {
    return servo;
  }
  if (high) {
    const sinceNs = servo.roseNs === null ? Infinity : nowNs - servo.roseNs;
    return { ...servo, level: 1, roseNs: nowNs, changedNs: nowNs, periodNs: sinceNs <= FORGOTTEN_NS ? timerNs ?? sinceNs : null };
  }
  if (servo.periodNs === null) {
    return { ...servo, level: 0, changedNs: nowNs };
  }
  const pulse = { widthNs: nowNs - servo.roseNs, periodNs: servo.periodNs };
  return follows(pulse)
    ? { ...servo, level: 0, changedNs: nowNs, pulse, target: servoAngle(pulse.widthNs), drivenUntilNs: servo.roseNs + PERIOD.maxNs }
    : { ...servo, level: 0, changedNs: nowNs, pulse, target: null };
}

export class ServoMotion {
  /** compileServos() of the circuit followed now, or null. */
  #circuit = null;
  /** id -> as newServo() */
  #servos = new Map();
  /** id -> the angle in words last. */
  #shown = new Map();
  #now = 0;

  /** Whether an arm is on its way: its drawing changes with time alone. */
  get turning() {
    return [...this.#servos.values()].some(({ angle, target, drivenUntilNs }) => target !== null && angle !== target && this.#now <= drivenUntilNs);
  }

  /** Follows the servos of `circuit` (compileServos()) from `nowNs` on; an arm that stays is where it was. */
  follow(circuit, nowNs, pinStates) {
    this.advance(nowNs);
    this.#circuit = circuit;
    this.#servos = new Map(circuit.servos.map((id) => [id, this.#servos.get(id) ?? newServo(this.#now)]));
    this.changed(nowNs, pinStates);
  }

  /** Forgets every servo: a new run starts, with the arms at 0°. */
  reset() {
    this.#circuit = null;
    this.#servos.clear();
    this.#shown.clear();
    this.#now = 0;
  }

  /** The pins are as `pinStates` says from `nowNs` (virtual ns, as a number) on. */
  changed(nowNs, pinStates) {
    this.advance(nowNs); // a change reported a little late counts from now
    if (!this.#servos.size) {
      return;
    }
    const now = this.#circuit.read(pinStates);
    for (const [id, servo] of this.#servos) {
      this.#servos.set(id, wired(servo, this.#now, now[id]));
    }
  }

  /** Virtual time reached `nowNs` with no pin change. */
  advance(nowNs) {
    if (nowNs > this.#now) {
      this.#now = nowNs;
      for (const [id, servo] of this.#servos) {
        this.#servos.set(id, turned(servo, nowNs));
      }
    }
  }

  /**
   * A servo at `nowNs`, which may be a little ahead of the last report: an arm on its way then goes on.
   *
   * { mode, angle (where the arm is), target (where the pulse turns it, or null), shown (the target in whole degrees),
   *   widthNs, periodNs, level, problem, at (the GPIO pins on its PWM wire) }, where `mode` is
   *   "wiring"  something is missing or wrong at a wire: `problem`
   *   "waiting" too early to say
   *   "steady"  no pulses: the wire stays at `level`
   *   "period"  the pulses come too often or too seldom
   *   "width"   the pulses are far too short or too long
   *   "follow"  the pulse sets the angle
   */
  at(id, nowNs = this.#now) {
    const servo = this.#servos.get(id) ?? newServo(this.#now);
    const driven = this.#now <= servo.drivenUntilNs;
    const { angle } = turned(servo, nowNs, driven ? Infinity : servo.drivenUntilNs);
    const { pulse, problem, target, level, timerNs } = servo;
    const quietNs = this.#now - (servo.changedNs ?? servo.sinceNs);
    const mode = problem ? "wiring"
      : timerNs !== null && !paced(timerNs) ? "period" // the timer says so; not every edge of a fast signal is reported
      : quietNs > Math.max(STEADY_NS, 1.5 * (servo.periodNs ?? 0)) ? "steady"
      : !pulse ? "waiting"
      : !paced(pulse.periodNs) ? "period"
      : target === null ? "width" : "follow";
    if (mode === "follow" && !(Math.abs(target - this.#shown.get(id)) < SHOWN_STEP)) {
      this.#shown.set(id, Math.round(target));
    }
    return { mode, angle, target: mode === "follow" ? target : null, shown: mode === "follow" ? this.#shown.get(id) : null, widthNs: pulse?.widthNs ?? null, periodNs: timerNs ?? pulse?.periodNs ?? null, level, problem, at: this.#circuit?.gpios[id] ?? [] };
  }
}

/** "1.75 ms", "500 µs". */
export function formatPulse(ns) {
  return ns < 1_000_000 ? `${Number((ns / 1000).toPrecision(3))} µs` : `${Number((ns / 1_000_000).toFixed(2))} ms`;
}

/** "45°". */
export const formatAngle = (degrees) => `${Math.round(degrees)}°`;

const PULSES = "A servo needs a pulse of 1 ms to 2 ms every 20 ms (50 Hz).";
const WIRES = Object.freeze({ PWM: "PWM (orange)", VCC: "VCC (red)", GND: "GND (brown)" });

/** What is wrong at a servo's wire: [over the drawing, why, what to do next]. */
function wireProblem({ pin, why, at }) {
  const wire = WIRES[pin];
  if (why === "swapped") {
    return ["VCC and GND swapped", "VCC (red) is on GND and GND (brown) is on a supply", "Swap the two wires: red to 5V, brown to GND."];
  }
  if (pin === "PWM") {
    switch (why) {
    case "open": return ["PWM not wired", `${wire} is not wired`, "Wire PWM to the pin that gives the pulses."];
    case "supply": return [`PWM on ${at}`, `${wire} is wired to ${at}, which gives no pulses`, "Move the wire to the pin that gives the pulses."];
    case "short": return ["short circuit", `${wire} is driven HIGH and LOW at once (short circuit)`, "Remove one of the wires at PWM."];
    case "off": return [`${at} is off`, `${wire} is wired to ${at}, and that output is off`, "Turn that output on."];
    default: return [`${at} is not an output`, `${wire} is wired to ${at}, which is not an output`, `Set the bit of ${at} in DEN, and in DIR or, for a timer's signal, in AFSEL.`];
    }
  }
  const [target, next] = pin === "VCC" ? ["5V", "Wire VCC to 5V."] : ["GND", "Wire GND to a GND pin."];
  switch (why) {
  case "open": return [`${pin} not wired`, `${wire} is not wired`, next];
  case "supply": return [`${pin} on ${at}`, `${wire} is wired to ${at}${pin === "VCC" && at !== "GND" ? ", and an SG90 needs about 5 V" : ""}`, `Move the wire to ${target}.`];
  case "short": return ["short circuit", `${wire} is wired to two different voltages (short circuit)`, `Keep only the wire to ${target}.`];
  case "resistor": return [`${pin} behind a resistor`, `${wire} is behind a resistor, which passes too little current for a motor`, `Wire ${pin} straight to ${target}.`];
  default: return [`${pin} on ${at}`, `${wire} is wired to ${at}, ${pin === "VCC" ? "which gives far too little current for a motor" : "which is not ground"}`, `Move the wire to ${target}.`];
  }
}

/**
 * What a servo does and why, in words. `now` is what ServoMotion.at() says, or null while no simulation runs.
 *
 * @returns {{ mode: string, text: string, lines: string[] }}
 *   `text` is short, for the drawing; `lines` are for the inspector: what the arm does, then why or what to do.
 */
export function describeServo(now) {
  if (!now) {
    return { mode: "idle", text: "", lines: ["Run the simulation to see it turn."] };
  }
  const stays = `The arm stays at ${formatAngle(now.angle)}`;
  const still = (text, why, next) => ({ mode: now.mode, text, lines: [`${stays}: ${why}.`, next] });
  switch (now.mode) {
  case "wiring":
    return still(...wireProblem(now.problem));
  case "waiting":
    return { mode: now.mode, text: "", lines: ["Waiting for the first pulses."] };
  case "steady":
    return still("no pulses", `PWM stays ${now.level ? "HIGH" : "LOW"}, without pulses`, PULSES);
  case "period": {
    const often = now.periodNs < PERIOD.minNs;
    return still(`a pulse every ${formatPulse(now.periodNs)}`, `a pulse comes every ${formatPulse(now.periodNs)}, too ${often ? "often" : "seldom"} for a servo`, PULSES);
  }
  case "width":
    return still(`pulse ${formatPulse(now.widthNs)}`, `the pulse is ${formatPulse(now.widthNs)} long, too ${now.widthNs < WIDTH.minNs ? "short" : "long"} for a servo`, PULSES);
  default: {
    const { widthNs, periodNs, shown, at } = now;
    const beyond = widthNs < SERVO_PULSE.minNs - 5_000 ? " It is shorter than 1 ms: the arm is at its end." : widthNs > SERVO_PULSE.maxNs + 5_000 ? " It is longer than 2 ms: the arm is at its end." : "";
    return {
      mode: now.mode,
      text: `${formatAngle(shown)} · ${formatPulse(widthNs)}`,
      lines: [`The arm turns to ${formatAngle(shown)}.`, `Pulse: ${formatPulse(widthNs)}, every ${formatPulse(periodNs)}${at.length ? `, from ${at.join(" and ")}` : ""}.${beyond}`],
    };
  }
  }
}
