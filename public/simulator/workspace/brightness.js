/*
 * How bright the LEDs look (decision D-055).
 *
 * An LED on a timer's PWM signal is fully on for a part of each period and off for the rest.
 * At 50 Hz or more nobody sees it blink: it looks steady, and dimmer. Its share of the
 * time comes from the pins' duty cycles (timer-signals.js) and the circuit as it is wired now.
 *
 * The eye does not follow that share evenly: an LED that is on for 22% of the time looks
 * half as bright as one that is always on. The course's PWM page uses the power 2.2 for
 * this in its gamma table (high time = 50000 * (level / 100)^2.2), and so does this module,
 * the other way round: with the table, equal steps in level are equal steps on the drawing.
 *
 * Pure module — no DOM access.
 */
import { isLit } from "./multiplex.js";

/** The power between the share of the time that an LED is on and how bright it looks. */
export const GAMMA = 2.2;

/** Pins on PWM that are varied for one light: 64 combinations. Any more are taken at their present level. */
const MOST_PINS = 6;

/** How bright an LED looks that is on for `share` of the time: 0 (off) to 1, in hundredths. Less than one is not seen. */
export const seenBrightness = (share) => Math.floor(Math.min(1, Math.max(0, share)) ** (1 / GAMMA) * 100 + 0.05) / 100;

/**
 * The lights that hang on a pin with PWM: { partId: { name: { share, bare, pins } } }, for `lights` = compileLights() and
 * `pwm` = TimerSignals.now(). `share` is how much of the time the light is lit; on several such pins that is worked out as
 * if they were independent of each other. `bare`: while lit, it has no series resistor. `pins`: the pins with PWM.
 */
export function litShares(lights, pinStates, pwm) {
  const result = {};
  const groups = new Map(); // the pins with PWM that a light hangs on -> the lights that hang on just these
  for (const { id, names } of lights.parts) {
    names.forEach((name, i) => {
      const on = lights.pins[id][i].filter((pin) => pwm[pin]).slice(0, MOST_PINS);
      if (on.length) {
        const light = { share: 0, bare: false, pins: on };
        (result[id] ??= {})[name] = light;
        const key = on.join();
        if (!groups.has(key)) {
          groups.set(key, { on, members: [] });
        }
        groups.get(key).members.push({ id, i, light });
      }
    });
  }
  for (const { on, members } of groups.values()) {
    for (let levels = 0; levels < 1 << on.length; levels++) {
      const states = { ...pinStates };
      let share = 1;
      on.forEach((pin, bit) => {
        const high = (levels >> bit) & 1;
        states[pin] = high ? pwm[pin].high : pwm[pin].low;
        share *= high ? pwm[pin].duty : 1 - pwm[pin].duty;
      });
      const masks = lights.lit(states);
      const bare = lights.lit(states, { bare: true });
      for (const { id, i, light } of members) {
        if (isLit(masks[id], i)) {
          light.share += share;
          light.bare ||= isLit(bare[id], i);
        }
      }
    }
  }
  return result;
}
