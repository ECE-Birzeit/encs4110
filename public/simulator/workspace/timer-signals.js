/*
 * The pins that a timer drives in PWM mode (decision D-055).
 *
 * A timer states its signal with each event of its pin (RUNTIME_EVENTS.md): how much of
 * the time the pin is HIGH, and the period. TimerSignals keeps what was said last. A pin
 * that the program switches itself is not among them: its LED is on or off at each moment.
 *
 * Pure module — no DOM access.
 */

/** Nobody sees a light blink at 50 Hz or more. A slower signal, or one whose last change is longer ago, is not PWM here. */
export const PWM_GAP_NS = 20_000_000;

export class TimerSignals {
  /** "PF2" -> { source, pwm, high, low, atNs } */
  #pins = new Map();
  #now = 0;

  /** Forgets every pin: a new run starts. */
  reset() {
    this.#pins.clear();
    this.#now = 0;
  }

  /** A pin is as its event says from `nowNs` (virtual ns, as a number) on. */
  changed(pinId, { level, state, drive, source = null, pwm = null }, nowNs) {
    this.advance(nowNs);
    if (!source) {
      this.#pins.delete(pinId);
      return;
    }
    const before = this.#pins.get(pinId);
    const pin = before?.source === source ? before : { source, high: null, low: null };
    pin[level === 0 ? "low" : "high"] = { level, state, drive }; // an open drain pin is not driven while it is not LOW
    pin.pwm = pwm;
    pin.atNs = this.#now;
    this.#pins.set(pinId, pin);
  }

  /** The pins of a port start over, as a reset leaves them: the `pins` of its snapshot event. */
  restart(pins, nowNs) {
    for (const { pinId, ...pin } of pins) {
      this.#pins.delete(pinId);
      this.changed(pinId, pin, nowNs);
    }
  }

  /** Virtual time reached `nowNs`. */
  advance(nowNs) {
    this.#now = Math.max(nowNs, this.#now);
  }

  /**
   * The pins on PWM now: { PF2: { duty, periodNs, source, high, low } }. `source` is the timer half ("TIMER1A"); `high`
   * and `low` are the pin's states at the two levels. A pin that is always HIGH or LOW (0% or 100%) is not on PWM.
   */
  now() {
    const found = {};
    for (const [pinId, { source, pwm, high, low, atNs }] of this.#pins) {
      if (pwm && pwm.duty > 0 && pwm.duty < 1 && pwm.periodNs <= PWM_GAP_NS && this.#now - atNs <= PWM_GAP_NS) {
        found[pinId] = { ...pwm, source, high: high ?? { ...low, level: 1, state: "high" }, low: low ?? { ...high, level: 0, state: "low" } };
      }
    }
    return found;
  }
}
