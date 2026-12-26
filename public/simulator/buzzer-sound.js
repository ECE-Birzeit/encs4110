/*
 * Plays the buzzers' tones on this computer (decision D-054).
 *
 * BuzzerTones (workspace/buzzer.js) says when a tone begins, changes and ends, in
 * the simulator's time. That arrives in bursts, a little after it happened, so it
 * is played LATENCY_S later: then a note's length and the rests between notes are
 * those of the program, not those of the bursts. A burst that comes later still
 * moves the sound back by as much, and it stays there. A simulation slower than real
 * time plays at its own pace, with the right pitch.
 *
 * Browsers start sound only after a click or a key press on the page: call
 * unlock() from Run. Without Web Audio everything here does nothing.
 */

/** From an event in the simulation to its sound. */
const LATENCY_S = 0.1;
/** The sound may fall behind by this much more before it catches up: a late burst must not make the next note short. */
const LATE_S = 0.25;
/** The gain of one buzzer at full volume: a square wave is loud. */
const LOUDEST = 0.2;
/** How fast a tone starts and stops (a time constant): without it each would click. */
const EDGE_S = 0.002;
/** With nothing to play for this long the sound output is released. */
const IDLE_MS = 2_000;
/**
 * The first sound output of a page starts the browser's audio service, and the page stands still until it answers. It
 * is opened this long after the click, so that what the click changed is on the screen by then, and before the program
 * runs. Short enough to count as part of the click in every browser.
 */
const OPEN_MS = 30;

/** The volume's default, in percent. */
export const DEFAULT_VOLUME = 50;

/** The gain at a volume of 0 to 100 percent: loudness is heard in proportion to about the square of it. */
export function gainOf(volume) {
  const share = Math.min(100, Math.max(0, volume)) / 100;
  return LOUDEST * share * share;
}

export class BuzzerSound {
  #create;
  #context = null;
  #output = null;
  /** id -> { oscillator, gain, untilS: the time of its last scheduled change } */
  #voices = new Map();
  /** The same moment on both clocks: { ns (simulation), s (sound) }, or null before the first event. */
  #moment = null;
  #volume;
  #idle = null;
  #opening = null;

  /** `create` makes an AudioContext, or is null where there is none. */
  constructor(create, volume = DEFAULT_VOLUME) {
    this.#create = create;
    this.#volume = volume;
  }

  /** "none" (no Web Audio), "off" (nothing played yet), or the AudioContext's state: "running", "suspended". */
  get state() {
    return this.#create ? this.#context?.state ?? "off" : "none";
  }

  get volume() {
    return this.#volume;
  }

  set volume(percent) {
    this.#volume = Math.min(100, Math.max(0, percent));
    this.#output?.gain.setTargetAtTime(gainOf(this.#volume), this.#context.currentTime, 0.01);
  }

  /** Makes the sound output ready, a moment later the first time; browsers allow it from a click or a key press. */
  unlock() {
    if (this.#context) {
      this.#resume();
    } else if (this.#create) {
      this.#opening ??= setTimeout(() => this.#open(), OPEN_MS);
    }
  }

  #open() {
    clearTimeout(this.#opening);
    this.#opening = null;
    if (this.#context || !this.#create) {
      return;
    }
    try {
      this.#context = this.#create();
    } catch {
      this.#create = null; // no sound device, or not allowed here: the buzzer is still drawn and described
      return;
    }
    this.#output = this.#context.createGain();
    this.#output.gain.value = gainOf(this.#volume);
    // A small buzzer does not reproduce the highest overtones of a square wave; without them it is also easier on the ears.
    const soft = this.#context.createBiquadFilter();
    soft.type = "lowpass";
    soft.frequency.value = 6_000;
    soft.connect(this.#output).connect(this.#context.destination);
    this.#output.input = soft;
    this.#resume();
  }

  /** The output runs, for as long as something plays: unless play() follows, it is released again. */
  #resume() {
    if (this.#context.state !== "running") {
      this.#context.resume?.()?.catch?.(() => {});
    }
    this.#release();
  }

  #release() {
    clearTimeout(this.#idle);
    this.#idle = setTimeout(() => this.#context?.suspend?.()?.catch?.(() => {}), IDLE_MS);
  }

  /**
   * Plays the changes of BuzzerTones.take(), oldest first for each buzzer. `rate` is the
   * speed of the simulation, as a share of real time.
   */
  play(changes, rate = 1) {
    if (!changes.length) {
      return;
    }
    this.#open();
    if (!this.#context) {
      return;
    }
    this.#resume();
    clearTimeout(this.#idle);
    for (const { id, ns, hz } of [...changes].sort((a, b) => a.ns - b.ns)) {
      const voice = this.#voices.get(id) ?? this.#voice(id);
      const at = Math.max(this.#soundTime(ns, rate), voice.untilS);
      voice.untilS = at;
      if (hz !== null) {
        voice.oscillator.frequency.setValueAtTime(hz, at);
      }
      voice.gain.gain.setTargetAtTime(hz === null ? 0 : 1, at, EDGE_S);
    }
  }

  /** The time to play what happened at `ns`. */
  #soundTime(ns, rate) {
    const now = this.#context.currentTime;
    const planned = this.#moment ? this.#moment.s + (ns - this.#moment.ns) / 1e9 / Math.min(1, Math.max(0.001, rate)) : -Infinity;
    // Too late (the simulation fell behind) or too far ahead (it was slower than thought): set the clocks to each other anew.
    const s = planned < now || planned > now + LATENCY_S + LATE_S ? now + LATENCY_S : planned;
    this.#moment = { ns, s };
    return s;
  }

  #voice(id) {
    const oscillator = this.#context.createOscillator();
    oscillator.type = "square";
    const gain = this.#context.createGain();
    gain.gain.value = 0;
    oscillator.connect(gain).connect(this.#output.input);
    oscillator.start();
    const voice = { oscillator, gain, untilS: 0 };
    this.#voices.set(id, voice);
    return voice;
  }

  /** Silence at once, and nothing of what was still to come: the simulation was paused or stopped. */
  hush() {
    this.#moment = null;
    if (!this.#context) {
      return;
    }
    const now = this.#context.currentTime;
    for (const { oscillator, gain } of this.#voices.values()) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, EDGE_S);
      oscillator.stop(now + 0.05);
    }
    this.#voices.clear();
    this.#release();
  }
}
