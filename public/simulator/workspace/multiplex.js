/*
 * What the eye sees of a multiplexed display (D-046, D-049).
 *
 * A four-digit display's digits share their segment lines, so the firmware
 * lights them one at a time: one digit's segments for a few milliseconds, then
 * the next. An LED matrix is lit the same way, one column (or row) at a time.
 * The eye takes in light over about 1/50 s, so all of it looks lit when each
 * part is lit often enough, and a display switched too slowly flickers.
 *
 * The page learns of every pin change with its virtual time. For each part
 * marked `multiplexed`, this keeps when each of its lights was lit over the
 * last SEEN_WINDOW_NS of virtual time (lit by the netlist's rule, compileLights()),
 * and a light is seen while it was lit for at least SEEN_SHARE of that window.
 * The time is the simulator's, so a slow run (the server edition) shows what
 * the eye would see at full speed. Other parts show their lights as they are now.
 *
 * Pure module — no DOM access.
 */

/** How long the eye takes in light: 20 ms of virtual time. */
export const SEEN_WINDOW_NS = 20_000_000;

/**
 * A light lit for this share of the window or more is seen: 0.5 ms of the 20. A column
 * of eight, on for 1 ms at a time, is lit two or three times in a window. When its
 * pattern changes, the old and the new one may be there once each, just under 1/20 of
 * the window: both must still be seen, as a real display shows both, faintly.
 */
export const SEEN_SHARE = 0.025;

/** Whether light `i` is lit in a part's masks (compileLights().lit()): 32 lights a mask. */
export const isLit = (masks, i) => ((masks[i >> 5] >>> (i & 31)) & 1) === 1;

const same = (a, b) => a.length === b.length && a.every((mask, i) => mask === b[i]);

export class Persistence {
  /** compileLights() of the circuit followed now, or null. */
  #lights = null;
  /** partId -> { names, times: [ns], masks: [the lit lights' bit masks from that time on] } */
  #parts = new Map();
  #now = 0;

  /** The latest virtual time seen, in ns. */
  get now() {
    return this.#now;
  }

  /**
   * Follows the parts of `lights` (compileLights() of the circuit as it is now),
   * lit by `pinStates` from `nowNs` on. Their earlier lighting is kept while the
   * same part has the same lights.
   */
  follow(lights, nowNs, pinStates) {
    this.#lights = lights;
    const kept = new Map();
    for (const { id, names } of lights.parts) {
      const before = this.#parts.get(id);
      kept.set(id, before && before.names.join() === names.join() ? before : { names, times: [], masks: [] });
    }
    this.#parts = kept;
    this.changed(nowNs, pinStates);
  }

  /** Forgets all lighting: a new run starts. */
  reset() {
    for (const part of this.#parts.values()) {
      part.times.length = 0;
      part.masks.length = 0;
    }
    this.#now = 0;
  }

  /** The pins changed at `nowNs` (virtual ns, as a number); `pinStates` hold from then on. */
  changed(nowNs, pinStates) {
    if (!this.#lights) {
      return;
    }
    if (nowNs < this.#now - SEEN_WINDOW_NS) {
      this.reset(); // virtual time went back: another run
    }
    // A change reported a little late (after a status that was further on) counts from now.
    nowNs = Math.max(nowNs, this.#now);
    this.#now = nowNs;
    const masks = this.#lights.lit(pinStates);
    for (const [id, part] of this.#parts) {
      const mask = masks[id] ?? [];
      const last = part.masks.length - 1;
      if (last >= 0 && part.times[last] === nowNs) {
        part.masks[last] = mask; // several pins of one write change at one time
        if (last > 0 && same(part.masks[last - 1], mask)) {
          part.times.pop();
          part.masks.pop();
        }
      } else if (last < 0 || !same(part.masks[last], mask)) {
        part.times.push(nowNs);
        part.masks.push(mask);
      }
      this.#trim(part);
    }
  }

  /** Virtual time reached `nowNs` with no pin change. */
  advance(nowNs) {
    if (nowNs > this.#now) {
      this.#now = nowNs;
      for (const part of this.#parts.values()) {
        this.#trim(part);
      }
    }
  }

  /** Each light's share (0-1) of the window ending now: { partId: { name: share } }. */
  shares() {
    const result = {};
    const start = this.#now - SEEN_WINDOW_NS;
    for (const [id, { names, times, masks }] of this.#parts) {
      const lit = new Array(names.length).fill(0);
      for (let i = 0; i < times.length; i++) {
        const from = Math.max(times[i], start);
        const to = i + 1 < times.length ? times[i + 1] : this.#now;
        if (to <= from || masks[i].every((mask) => mask === 0)) {
          continue;
        }
        for (let bit = 0; bit < names.length; bit++) {
          if (isLit(masks[i], bit)) {
            lit[bit] += to - from;
          }
        }
      }
      // Before a window's worth of time has passed (a run just started), the time so far is the window.
      const span = Math.min(SEEN_WINDOW_NS, this.#now - (times[0] ?? this.#now));
      result[id] = Object.fromEntries(names.map((name, bit) => [name, span > 0 ? lit[bit] / span : isLit(masks.at(-1) ?? [], bit) ? 1 : 0]));
    }
    return result;
  }

  /** The lights seen now: { partId: { name: true|false } }. */
  seen() {
    return Object.fromEntries(Object.entries(this.shares()).map(([id, shares]) =>
      [id, Object.fromEntries(Object.entries(shares).map(([name, share]) => [name, share >= SEEN_SHARE]))]));
  }

  /** Drops what ended before the window, keeping the state at its start. */
  #trim(part) {
    const start = this.#now - SEEN_WINDOW_NS;
    let drop = 0;
    while (drop + 1 < part.times.length && part.times[drop + 1] <= start) {
      drop++;
    }
    if (drop) {
      part.times.splice(0, drop);
      part.masks.splice(0, drop);
    }
  }
}
