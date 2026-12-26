/*
 * What a logic analyzer in the circuit records (D-060): when each of its
 * channels was HIGH, LOW or at no logic level, in the simulator's own time.
 *
 * The page learns of every pin change with its virtual time, and passes the
 * channels' levels on (compileChannels() in netlist.js), as for a multiplexed
 * display. A slow run (the server edition) so records the same times as a fast
 * one. The models leave changes out when a pin changes more than 500 times in
 * 5 ms (docs/RUNTIME_EVENTS.md): that stretch is kept as "too fast", never as
 * edges that did not happen.
 *
 * Pure module — no DOM access.
 */

/** Changes kept for each channel: the oldest go first. At the models' limit this is 1 s of one pin; of a 1 kHz square wave, 50 s. */
export const MAX_CHANGES = 100_000;

/** A change may be reported this much after a status that was further on. */
const LATE_NS = 20_000_000;

/** One channel's changes: from times[i] on, its level is levels[i] (1, 0, or null: none); skipped[i] changes before it are not known. */
class Trace {
  times = [];
  levels = [];
  skipped = new Map(); // time -> changes left out before it

  get length() {
    return this.times.length;
  }

  set(now, level, skipped = 0) {
    const last = this.times.length - 1;
    if (skipped) {
      this.skipped.set(now, (this.skipped.get(now) ?? 0) + skipped);
    }
    if (last >= 0 && this.times[last] >= now) {
      // Several pins of one write change at one time: only the level after them all counts.
      this.levels[last] = level;
      if (last > 0 && this.levels[last - 1] === level && !this.skipped.has(this.times[last])) {
        this.times.pop();
        this.levels.pop();
      }
    } else if (last < 0 || this.levels[last] !== level || skipped) {
      this.times.push(now);
      this.levels.push(level);
    }
  }

  /** Drops the oldest changes beyond the limit, a tenth at a time. Returns the time from which on it is complete, or null. */
  trim(limit) {
    if (this.times.length <= limit) {
      return null;
    }
    const drop = this.times.length - Math.floor(limit * 0.9);
    this.times.splice(0, drop);
    this.levels.splice(0, drop);
    for (const time of this.skipped.keys()) {
      if (time > this.times[0]) {
        break;
      }
      this.skipped.delete(time);
    }
    return this.times[0];
  }

  /** The index of the change that holds at `time`: -1 before the first. */
  indexAt(time) {
    let [low, high] = [0, this.times.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.times[middle] <= time) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    return low - 1;
  }

  copy() {
    const other = new Trace();
    other.times = this.times.slice();
    other.levels = this.levels.slice();
    other.skipped = new Map(this.skipped);
    return other;
  }
}

export class LogicCapture {
  /** compileChannels() of the circuit followed now, or null. */
  #channels = null;
  #traces = new Map(); // "la1:D0" -> Trace
  #now = 0;
  #from = 0;
  #limit;

  constructor({ limit = MAX_CHANGES } = {}) {
    this.#limit = limit;
  }

  /** The latest virtual time seen, and the time from which on everything is kept, in ns. */
  get now() {
    return this.#now;
  }

  get from() {
    return this.#from;
  }

  /** The wired channels: [{ id: "la1:D0", part, name, pins: ["PF1"] }]. */
  get channels() {
    return this.#channels?.list ?? [];
  }

  /**
   * Follows the analyzers' channels as the circuit is now, from `nowNs` on. What a channel recorded before is
   * kept: its wire may have moved to another pin during the run, as on the bench. `pinStates` null: no run, nothing is added.
   */
  follow(channels, nowNs, pinStates) {
    this.#channels = channels;
    const kept = new Map();
    for (const { id } of channels.list) {
      kept.set(id, this.#traces.get(id) ?? new Trace());
    }
    this.#traces = kept;
    if (pinStates) {
      this.changed(nowNs, pinStates);
    }
  }

  /** Forgets everything: a new run starts. */
  reset() {
    for (const id of this.#traces.keys()) {
      this.#traces.set(id, new Trace());
    }
    this.#now = 0;
    this.#from = 0;
  }

  /** Forgets what was recorded until now; the channels go on from their present levels. */
  clear() {
    for (const [id, trace] of this.#traces) {
      const next = new Trace();
      if (trace.length) {
        next.set(this.#now, trace.levels.at(-1));
      }
      this.#traces.set(id, next);
    }
    this.#from = this.#now;
  }

  /** The pins changed at `nowNs`; `skipped`: { pin, count } changes of that pin that the models left out before this one. */
  changed(nowNs, pinStates, skipped = null) {
    if (!this.#channels?.list.length) {
      return;
    }
    if (nowNs < this.#now - LATE_NS) {
      this.reset(); // virtual time went back: another run
    }
    nowNs = Math.max(nowNs, this.#now); // a change reported a little late counts from now
    this.#now = nowNs;
    const levels = this.#channels.levels(pinStates);
    this.#channels.list.forEach(({ id, pins }, i) => {
      const trace = this.#traces.get(id);
      trace.set(nowNs, levels[i], skipped && pins.includes(skipped.pin) ? skipped.count : 0);
      this.#from = Math.max(this.#from, trace.trim(this.#limit) ?? 0);
    });
  }

  /** Virtual time reached `nowNs` with no pin change. */
  advance(nowNs) {
    this.#now = Math.max(this.#now, nowNs);
  }

  /** What is recorded, for the picture: { from, now, channels: [{ id, part, name, pins, trace }] }. `frozen`: a copy that the run does not change. */
  view({ frozen = false } = {}) {
    return {
      from: this.#from,
      now: this.#now,
      channels: this.channels.map((channel) => ({ ...channel, trace: frozen ? this.#traces.get(channel.id).copy() : this.#traces.get(channel.id) })),
    };
  }
}

/**
 * The part of a trace between two times, as stretches to draw: [{ start, end, level, fast }], `level` 1, 0 or null (none), in
 * which `fast` marks one where the pin changed too fast to record, or (with `least`, the time of a pixel) too close to draw.
 */
export function stretches(trace, start, end, least = 0) {
  const result = [];
  let i = trace.indexAt(start);
  if (i < 0) {
    if (!trace.length || trace.times[0] >= end) {
      return result;
    }
    i = 0;
  }
  for (; i < trace.length && trace.times[i] < end; i++) {
    const from = Math.max(trace.times[i], start);
    const to = Math.min(i + 1 < trace.length ? trace.times[i + 1] : end, end);
    const skippedNext = i + 1 < trace.length && trace.skipped.has(trace.times[i + 1]);
    const fast = skippedNext || (to - from < least && to < end && from > start);
    const last = result.at(-1);
    if (last && last.fast && fast) {
      last.end = to;
    } else {
      result.push({ start: from, end: to, level: trace.levels[i], fast });
    }
  }
  return result;
}

/**
 * What the reader of the picture wants to know at a time: { level, start, width } of the stretch there (`width` null: it is
 * not over yet, or its start is not known), and for a repeating signal { period, duty } of the wave it is part of, from
 * rising edge to rising edge. Null where nothing is recorded.
 */
export function measure(trace, time) {
  const i = trace.indexAt(time);
  if (i < 0) {
    return null;
  }
  const { times, levels, skipped } = trace;
  const known = (n) => n > 0 && n < times.length && !skipped.has(times[n]); // the edge at n is a real one, seen at its own time
  const level = levels[i];
  const next = i + 1 < times.length;
  if (next && skipped.has(times[i + 1])) {
    return { level, start: times[i], width: null, fast: true, changes: skipped.get(times[i + 1]) + 1, over: times[i + 1] - times[i] };
  }
  const result = { level, start: times[i], width: next && known(i) ? times[i + 1] - times[i] : null, fast: false };
  const rise = level === 1 ? i : i - 1; // the wave that this stretch belongs to: HIGH, then LOW
  if (rise >= 0 && levels[rise] === 1 && levels[rise + 1] === 0 && levels[rise + 2] === 1 && known(rise) && known(rise + 1) && known(rise + 2)) {
    result.period = times[rise + 2] - times[rise];
    result.duty = (times[rise + 1] - times[rise]) / result.period;
  }
  return result;
}
