/*
 * What a passive piezo buzzer sounds like, and why it is silent (decision D-054).
 *
 * The netlist gives the voltage across each buzzer after every pin change
 * (compileBuzzers()): 1, 0 or -1 from + to −, and null while a pin of it is not
 * driven. A passive buzzer turns a voltage that repeats into a tone of the same
 * frequency; a steady voltage, HIGH or LOW, is silent. The page learns of every
 * pin change with its virtual time, and BuzzerTones follows the signal's cycles:
 *
 *   - a cycle starts each time the voltage becomes 1 (or -1, for a buzzer wired
 *     the other way round, or between two pins). Two starts make a tone, dated
 *     back to the first;
 *   - the frequency is the average of the last cycles, so that an interrupt that
 *     comes a little late does not bend it. A cycle that is clearly longer or
 *     shorter begins another tone, once the next cycle agrees;
 *   - a cycle that does not come ends the tone where it was due.
 *
 * The time is the simulator's, so the pitch is right at any speed of the
 * simulation. buzzer-sound.js plays the changes that take() hands out, and
 * describeBuzzer() puts into words what a buzzer does and why.
 *
 * Pure module — no DOM access, no audio.
 */

/** What people hear, in Hz. */
export const AUDIBLE_HZ = Object.freeze({ min: 20, max: 20_000 });

const LONGEST_CYCLE_NS = 1e9 / AUDIBLE_HZ.min;
/** Cycles averaged for the frequency. */
const AVERAGED = 16;
/** A cycle this far from the average is not of the same tone. Half of a semitone's step is 3%. */
const SAME_TONE = 0.03;
/** A cycle is missing once this many cycles went by without it, and at least REST_NS: an octave down is a tone, not a rest. */
const MISSING = 1.6;
const REST_NS = 4_000_000;
/** Cycles that all differ (a fast glide): the tone follows the newest after this many. */
const GLIDE = 3;
/** The frequency handed out changes in steps of this share (about 5 cents, too small to hear). */
const STEP = 0.003;
/** Cycles that start less than this apart, and too far apart for a tone, are a signal that is too slow to hear. */
const SLOW_NS = 3_000_000_000;

const NOTES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

/** The note nearest to a frequency ("A4" for 440 Hz), or "" when it is more than a third of a semitone off or not on a piano. */
export function noteName(hz) {
  const key = 69 + 12 * Math.log2(hz / 440); // MIDI numbers: A4 is 69
  const nearest = Math.round(key);
  if (!(nearest >= 21 && nearest <= 108) || Math.abs(key - nearest) > 1 / 3) {
    return "";
  }
  return `${NOTES[nearest % 12]}${Math.floor(nearest / 12) - 1}`;
}

/** "440 Hz", "2.35 kHz". */
export function formatHz(hz) {
  return hz >= 1000 ? `${Number((hz / 1000).toFixed(2))} kHz` : `${hz < 100 ? Number(hz.toFixed(1)) : Math.round(hz)} Hz`;
}

/** "440 Hz · A4", or "453 Hz" between two notes. */
export function toneText(hz) {
  const note = noteName(hz);
  return `${formatHz(hz)}${note ? ` · ${note}` : ""}`;
}

const PASSIVE = "A passive buzzer needs a signal that switches at the tone's frequency, such as 440 times a second.";

/**
 * What a buzzer does and why, in words.
 *
 * `run` is "running", "paused" or "stopped"; `reading` the buzzer's entry of
 * compileBuzzers().read(); `tone` what BuzzerTones.at() says; `sound` how this computer
 * plays it: { available, muted, volume }.
 *
 * @returns {{ mode: "idle"|"silent"|"high"|"tone", text: string, lines: string[] }}
 *   `text` is short, for the drawing; `lines` are for the inspector: what it does, then what to do.
 */
export function describeBuzzer({ run, reading, tone, sound }) {
  const silent = (short, why, next, mode = "silent") => ({ mode, text: `Silent: ${short}`, lines: [`Silent: ${why}.`, ...(next ? [next] : [])] });
  if (run === "stopped") {
    return silent("not running", "no program is running", "Press ▶ Run to hear it.", "idle");
  }
  if (run === "paused") {
    return silent("paused", "the simulation is paused", "Press ▶ Run to go on.");
  }
  const fault = reading?.fault;
  if (fault) {
    const { pin, why, at } = fault;
    switch (why) {
    case "open":
      return pin === "+"
        ? silent("+ not wired", "+ is not wired to a GPIO pin", "Wire + to the pin that makes the signal.")
        : silent("− not wired", "− is not wired to GND", "Wire − to a GND pin.");
    case "short":
      return silent("short circuit", `${pin} is driven HIGH and LOW at once (short circuit)`, `Remove one of the wires at ${pin}.`);
    case "off":
      return silent(`${at} is off`, `${pin} is wired to ${at}, and that output is off`);
    default:
      return silent(`${at} is not an output`, `${pin} is wired to ${at}, which is not an output`, `Set the bit of ${at} in DIR and in DEN.`);
    }
  }
  if (tone.tooFast || (tone.hz !== null && !tone.audible)) {
    return { mode: "high", text: "Too high to hear", lines: ["Silent: the signal is above 20 kHz, higher than people hear.", "Switch the pin more slowly: twice in each period of the tone."] };
  }
  if (tone.hz !== null) {
    const off = !sound.available ? "This browser cannot play it." : sound.muted ? "Muted on this computer." : sound.volume === 0 ? "The volume is 0." : null;
    return { mode: "tone", text: toneText(tone.hz), lines: [`Sounding: ${toneText(tone.hz)}.`, ...(off ? [off] : [])] };
  }
  if (tone.slow) {
    return silent("too slow to hear", "the signal repeats less than 20 times a second", PASSIVE);
  }
  const level = reading?.signal === 1 ? "HIGH" : "LOW";
  return silent(`steady ${level}`, reading?.drive === 0 && level === "HIGH" ? "+ and − are both HIGH" : `+ stays ${level}`, PASSIVE);
}

/** Follows the times at which one signal's cycles start. */
class Cycles {
  #starts = [];
  /** Cycles in a row that agreed with none before them. */
  #odd = 0;
  /** Whether the starts since the last tone began are one tone. */
  tone = false;

  get lastNs() {
    return this.#starts.at(-1) ?? null;
  }

  get firstNs() {
    return this.#starts[0] ?? null;
  }

  get periodNs() {
    return this.#starts.length > 1 ? (this.#starts.at(-1) - this.#starts[0]) / (this.#starts.length - 1) : null;
  }

  start(nowNs) {
    const last = this.lastNs;
    if (last !== null && nowNs <= last) {
      return;
    }
    if (last === null || nowNs - last > LONGEST_CYCLE_NS) {
      this.clear();
      this.#starts = [nowNs];
      return;
    }
    const period = this.periodNs;
    if (period === null || Math.abs(nowNs - last - period) <= SAME_TONE * period) {
      this.#starts.push(nowNs);
      this.#odd = 0;
      this.tone = true;
      if (this.#starts.length > AVERAGED + 1) {
        this.#starts.shift();
      }
      return;
    }
    // Another length: perhaps the next tone. It counts once the cycle after it agrees, or when all of them differ.
    this.#starts = [last, nowNs];
    this.#odd++;
    this.tone = this.#odd >= GLIDE;
  }

  clear() {
    this.#starts = [];
    this.#odd = 0;
    this.tone = false;
  }

  /** Whether the next cycle should have started long before `nowNs`. */
  missing(nowNs) {
    const period = this.periodNs;
    return this.lastNs !== null && nowNs - this.lastNs > (period === null ? LONGEST_CYCLE_NS : Math.max(MISSING * period, period + REST_NS));
  }
}

export class BuzzerTones {
  /** compileBuzzers() of the circuit followed now, or null. */
  #circuit = null;
  /** id -> { drive, cycles: { 1: Cycles, "-1": Cycles }, hz (the tone handed out last, null: silent), sinceNs, meanHz, lone, loneNs } */
  #buzzers = new Map();
  /** Tones that began, changed or ended since the last take(). */
  #changes = [];
  /** GPIOs whose changes the simulator reports only in part, since they are too many: "PB6". */
  #partial = new Set();
  #now = 0;

  /** Whether the circuit has a buzzer. */
  get any() {
    return this.#buzzers.size > 0;
  }

  /** Whether a buzzer sounds now. */
  get sounding() {
    return [...this.#buzzers.values()].some(({ hz }) => hz !== null);
  }

  /** Follows the buzzers of `circuit` (compileBuzzers()) from `nowNs` on; one that stays keeps its tone. */
  follow(circuit, nowNs, pinStates) {
    this.#circuit = circuit;
    for (const [id, buzzer] of this.#buzzers) {
      if (!circuit.buzzers.includes(id)) {
        this.#sound(id, buzzer, Math.max(nowNs, this.#now), null);
        this.#buzzers.delete(id);
      }
    }
    for (const id of circuit.buzzers) {
      if (!this.#buzzers.has(id)) {
        // `lone`: cycles in a row that started too long after the one before for a tone; `loneNs`: the last of them.
        this.#buzzers.set(id, { drive: null, cycles: { 1: new Cycles(), "-1": new Cycles() }, hz: null, sinceNs: 0, meanHz: 0, lone: 0, loneNs: 0 });
      }
    }
    this.changed(nowNs, pinStates);
  }

  /** A new run starts, or the MCU was reset: every buzzer is silent. */
  reset() {
    this.#buzzers.clear();
    this.#changes = [];
    this.#partial.clear();
    this.#circuit = null;
    this.#now = 0;
  }

  /**
   * `gpio` ("PB6") changes so often (above 50 kHz) that only some of its changes are
   * reported from now on. What is left of them would sound like a tone that is not
   * there, so its buzzers stay silent until the next reset.
   */
  reportedInPart(gpio) {
    this.#partial.add(gpio);
    for (const [id, buzzer] of this.#buzzers) {
      if (this.#tooFast(id)) {
        this.#silence(id, buzzer, this.#now);
      }
    }
  }

  /** The MCU was reset: its pins are reported in full again. */
  reportedInFull() {
    this.#partial.clear();
  }

  #tooFast(id) {
    return this.#partial.size > 0 && (this.#circuit?.gpios[id] ?? []).some((gpio) => this.#partial.has(gpio));
  }

  /** The pins changed at `nowNs` (virtual ns, as a number); `pinStates` hold from then on. */
  changed(nowNs, pinStates) {
    if (!this.#circuit || !this.#buzzers.size) {
      return;
    }
    this.advance(nowNs);
    const readings = this.#circuit.read(pinStates);
    for (const [id, buzzer] of this.#buzzers) {
      const { drive } = readings[id];
      if (drive === buzzer.drive) {
        continue;
      }
      buzzer.drive = drive;
      if (drive === null || this.#tooFast(id)) {
        this.#silence(id, buzzer, this.#now);
      } else if (drive !== 0) {
        const cycles = buzzer.cycles[drive];
        if (cycles.lastNs === null) {
          buzzer.lone = this.#now - buzzer.loneNs < SLOW_NS ? buzzer.lone + 1 : 1;
          buzzer.loneNs = this.#now;
        }
        cycles.start(this.#now);
        if (cycles.tone) {
          buzzer.lone = 0;
        }
        // Between two pins both directions repeat, with the same tone: the first one that did is followed.
        if (cycles.tone && !(drive === -1 && buzzer.cycles[1].tone)) {
          buzzer.meanHz = 1e9 / cycles.periodNs;
          this.#sound(id, buzzer, buzzer.hz === null || cycles.firstNs > buzzer.sinceNs ? cycles.firstNs : this.#now, buzzer.meanHz);
        }
      }
    }
  }

  /** Virtual time reached `nowNs`: a tone whose next cycle did not come has ended. */
  advance(nowNs) {
    this.#now = Math.max(nowNs, this.#now); // a change reported a little late counts from now
    this.expire(this.#now);
  }

  /** As advance(), for a time that is only estimated: nothing else counts from it. */
  expire(nowNs) {
    for (const [id, buzzer] of this.#buzzers) {
      for (const cycles of Object.values(buzzer.cycles)) {
        if (!cycles.missing(nowNs)) {
          continue;
        }
        const endNs = cycles.lastNs + (cycles.periodNs ?? 0);
        cycles.clear();
        if (Object.values(buzzer.cycles).every((other) => other.lastNs === null)) {
          this.#sound(id, buzzer, endNs, null);
        }
      }
    }
  }

  #silence(id, buzzer, nowNs) {
    for (const cycles of Object.values(buzzer.cycles)) {
      cycles.clear();
    }
    this.#sound(id, buzzer, nowNs, null);
  }

  /** From `ns` on a buzzer sounds at `hz`, or is silent (null). */
  #sound(id, buzzer, ns, hz) {
    if (hz === buzzer.hz || (hz !== null && buzzer.hz !== null && Math.abs(hz - buzzer.hz) < STEP * buzzer.hz)) {
      return;
    }
    buzzer.hz = hz;
    buzzer.sinceNs = ns;
    this.#changes.push({ id, ns, hz: hz !== null && hz <= AUDIBLE_HZ.max ? hz : null });
  }

  /** The changes since the last call, oldest first for each buzzer: [{ id, ns, hz }], hz null for silence. */
  take() {
    return this.#changes.splice(0);
  }

  /** Every buzzer as it sounds now, as changes: to play from here on. */
  current() {
    return [...this.#buzzers].map(([id, { hz }]) => ({ id, ns: this.#now, hz: hz !== null && hz <= AUDIBLE_HZ.max ? hz : null }));
  }

  /** A buzzer now: { hz (null: no tone), audible, tooFast, slow (it switches, but too slowly for a tone) }. */
  at(id) {
    const buzzer = this.#buzzers.get(id);
    const hz = buzzer && buzzer.hz !== null ? buzzer.meanHz : null;
    const slow = hz === null && buzzer !== undefined && buzzer.lone >= 2 && this.#now - buzzer.loneNs < SLOW_NS;
    return { hz, audible: hz !== null && hz <= AUDIBLE_HZ.max, tooFast: this.#tooFast(id), slow };
  }
}
