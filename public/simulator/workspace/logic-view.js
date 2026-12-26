/*
 * The picture of what the logic analyzers record (D-060): a row for each
 * wired channel, HIGH above LOW, over the simulator's own time.
 *
 * It moves on with the run, the newest at the right. Pause holds it while the
 * run goes on; so does looking back by dragging. Zoom goes in steps of 1, 2
 * and 5, as the time knob of an oscilloscope, with a line every division.
 */
import { measure, stretches } from "./logic-capture.js";

/** Time of a division in ns: 1 µs to 10 s. The picture is DIVISIONS of them wide. */
export const STEPS = Object.freeze([1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9].flatMap((unit) => [unit, 2 * unit, 5 * unit]).concat(1e10));
export const DIVISIONS = 10;
const START_STEP = STEPS.indexOf(1e8);

const RULER = 18;
const MIN_ROW = 18;
const MAX_ROW = 34;
/** A picture narrower than this, in ns, runs too fast to read: it is renewed only every HOLD_MS. */
const STILL_BELOW = 5e8;
const HOLD_MS = 500;

/** "12.5 ms": three or more significant digits, without zeros at the end. */
export function formatSpan(ns) {
  const [unit, size] = ns >= 1e9 ? ["s", 1e9] : ns >= 1e6 ? ["ms", 1e6] : ns >= 1e3 ? ["µs", 1e3] : ["ns", 1];
  return `${Number((ns / size).toPrecision(4))} ${unit}`;
}

/** "1.25 kHz" of a period in ns. */
export function formatFrequency(period) {
  const hz = 1e9 / period;
  return hz >= 1e6 ? `${Number((hz / 1e6).toPrecision(4))} MHz` : hz >= 1e3 ? `${Number((hz / 1e3).toPrecision(4))} kHz` : `${Number(hz.toPrecision(4))} Hz`;
}

/** A time of the ruler, with the digits that tell one division from the next. */
export function formatMoment(ns, division) {
  const digits = Math.max(0, 9 - Math.floor(Math.log10(division) + 1e-9));
  return ns >= 1e9 || division >= 1e8 ? `${(ns / 1e9).toFixed(digits)} s` : ns >= 1e6 || division >= 1e5 ? `${(ns / 1e6).toFixed(Math.max(0, digits - 3))} ms` : `${(ns / 1e3).toFixed(Math.max(0, digits - 6))} µs`;
}

/** What the picture shows at a time of a channel, as text: "D0 PF1: HIGH for 500 ms, period 1 s (1 Hz), 50% HIGH". */
export function describe({ name, pins, trace }, time) {
  const at = measure(trace, time);
  const channel = pins.length ? `${name} ${pins.join("+")}` : name;
  if (!at) {
    return `${channel}: nothing recorded here`;
  }
  if (at.fast) {
    return `${channel}: ${at.changes} changes in ${formatSpan(at.over)}, too fast to show each one`;
  }
  const level = at.level === null ? "no level (nothing drives it)" : at.level ? "HIGH" : "LOW";
  return `${channel}: ${level}${at.width === null ? "" : ` for ${formatSpan(at.width)}`}${at.period ? `, period ${formatSpan(at.period)} (${formatFrequency(at.period)}), ${Math.round(at.duty * 100)}% HIGH` : ""}`;
}

export class LogicView {
  #canvas;
  #capture;
  #onChange;
  #step = START_STEP;
  #paused = null; // { view, end }: the frozen recording and the time at the right edge
  #shown = null; // what the last picture showed: { view, start, end, left, rows }
  #drawnAt = -Infinity;
  #pointer = null;

  /** `onChange()` is called when the zoom, the pause or what the pointer is on changes. */
  constructor(canvas, capture, onChange = () => {}) {
    this.#canvas = canvas;
    this.#capture = capture;
    this.#onChange = onChange;
    canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      this.zoom(event.deltaY > 0 ? 1 : -1, this.#fraction(event));
    }, { passive: false });
    canvas.addEventListener("keydown", (event) => {
      const zoom = { "+": -1, "=": -1, "-": 1 }[event.key];
      const shift = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if ((!zoom && !shift) || !this.#shown || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      event.preventDefault();
      if (zoom) {
        this.zoom(zoom);
      } else {
        this.pause();
        this.#moveTo(this.#paused.end + shift * this.division);
      }
    });
    canvas.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !this.#shown) {
        return;
      }
      canvas.setPointerCapture(event.pointerId);
      const [x, end] = [event.clientX, this.#shown.end];
      const move = (at) => {
        const shift = ((at.clientX - x) / this.#plotWidth()) * this.span;
        if (Math.abs(at.clientX - x) > 2 || this.#paused) {
          this.pause();
          this.#moveTo(end - shift);
        }
      };
      canvas.addEventListener("pointermove", move);
      canvas.addEventListener("lostpointercapture", () => canvas.removeEventListener("pointermove", move), { once: true });
    });
    canvas.addEventListener("pointermove", (event) => {
      const box = canvas.getBoundingClientRect();
      this.#pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
      this.draw({ now: true });
      this.#onChange();
    });
    canvas.addEventListener("pointerleave", () => {
      this.#pointer = null;
      this.draw({ now: true });
      this.#onChange();
    });
  }

  get division() {
    return STEPS[this.#step];
  }

  /** The time across the picture, in ns. */
  get span() {
    return this.division * DIVISIONS;
  }

  get paused() {
    return this.#paused !== null;
  }

  get canZoomIn() {
    return this.#step > 0;
  }

  get canZoomOut() {
    return this.#step < STEPS.length - 1;
  }

  /** Text about what the pointer is on, or null. */
  get readout() {
    const at = this.#under();
    return at ? describe(at.channel, at.time) : null;
  }

  pause() {
    if (!this.#paused) {
      const view = this.#capture.view({ frozen: true });
      this.#paused = { view, end: this.#shown?.end ?? view.now };
      this.#onChange();
    }
  }

  resume() {
    this.#paused = null;
    this.draw({ now: true });
    this.#onChange();
  }

  /** One step out (1) or in (-1), around the point at `fraction` of the width; the newest time stays while the picture runs. */
  zoom(direction, fraction = this.#paused ? 0.5 : 1) {
    const step = Math.min(STEPS.length - 1, Math.max(0, this.#step + direction));
    if (step === this.#step) {
      return;
    }
    const end = this.#shown?.end ?? 0;
    const held = end - this.span * (1 - fraction);
    this.#step = step;
    if (this.#paused) {
      this.#moveTo(held + this.span * (1 - fraction));
    }
    this.draw({ now: true });
    this.#onChange();
  }

  /** Everything recorded, in the smallest division that shows it all. */
  fit() {
    const { from, now } = this.#paused?.view ?? this.#capture.view();
    const step = STEPS.findIndex((division) => division * DIVISIONS >= now - from);
    this.#step = step < 0 ? STEPS.length - 1 : step;
    if (this.#paused) {
      this.#moveTo(now);
    }
    this.draw({ now: true });
    this.#onChange();
  }

  /** A new run: from its start, and moving. */
  restart() {
    this.#paused = null;
    this.#drawnAt = -Infinity;
    this.#onChange();
  }

  /** Moves the held picture, between the start of the recording and its end. */
  #moveTo(end) {
    const { from, now } = this.#paused.view;
    const first = from + this.span;
    this.#paused.end = Math.min(Math.max(end, first), Math.max(now, first));
    this.draw({ now: true });
  }

  #left() {
    return this.#shown?.left ?? 0;
  }

  #plotWidth() {
    return Math.max(1, this.#canvas.clientWidth - this.#left());
  }

  #fraction(event) {
    return Math.min(1, Math.max(0, (event.clientX - this.#canvas.getBoundingClientRect().left - this.#left()) / this.#plotWidth()));
  }

  /** The channel and the time under the pointer. */
  #under() {
    if (!this.#pointer || !this.#shown || this.#pointer.x < this.#left()) {
      return null;
    }
    const { view, start, end, row } = this.#shown;
    const channel = view.channels[Math.floor((this.#pointer.y - RULER) / row)];
    const time = start + ((this.#pointer.x - this.#left()) / this.#plotWidth()) * (end - start);
    return this.#pointer.y >= RULER && channel && time >= view.from && time <= view.now ? { channel, time } : null;
  }

  /** Draws the picture; `now`: at once, also when a fast one would be held. */
  draw({ now = false } = {}) {
    const canvas = this.#canvas;
    const { clientWidth: width, clientHeight: height } = canvas.parentElement;
    if (!width || !height) {
      return; // the tab is not in view
    }
    const time = performance.now();
    if (!now && (this.#paused || (this.span < STILL_BELOW && time - this.#drawnAt < HOLD_MS))) {
      return;
    }
    this.#drawnAt = time;
    const live = this.#paused?.view ?? (now && this.#shown && this.span < STILL_BELOW && time - this.#shown.at < HOLD_MS ? this.#shown.view : this.#capture.view());
    const end = this.#paused?.end ?? Math.max(live.now, live.from + this.span);
    const start = end - this.span;
    const row = Math.min(MAX_ROW, Math.max(MIN_ROW, Math.floor((height - RULER) / Math.max(1, live.channels.length))));
    const tall = RULER + row * live.channels.length;
    const scale = window.devicePixelRatio || 1;
    canvas.style.height = `${tall}px`;
    const inner = canvas.clientWidth;
    if (canvas.width !== Math.round(inner * scale) || canvas.height !== Math.round(tall * scale)) {
      [canvas.width, canvas.height] = [Math.round(inner * scale), Math.round(tall * scale)];
    }
    const g = canvas.getContext("2d");
    const style = getComputedStyle(canvas);
    const color = (name) => style.getPropertyValue(name).trim();
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, inner, tall);
    g.font = `11px ${color("--font-code")}`;
    g.textBaseline = "middle";
    const many = new Set(live.channels.map((channel) => channel.part)).size > 1;
    const labels = live.channels.map((channel) => [many ? `${channel.part} ${channel.name}` : channel.name, channel.pins.join("+")]);
    const left = Math.ceil(Math.max(60, ...labels.map(([name, pin]) => g.measureText(`${name}  ${pin}`).width + 22)));
    const plot = inner - left;
    const x = (t) => left + ((t - start) / (end - start)) * plot;
    this.#shown = { view: live, start, end, left, row, at: time };

    // The ruler: a line at every division, named where there is room
    g.strokeStyle = color("--border");
    g.fillStyle = color("--text-muted");
    g.lineWidth = 1;
    g.textAlign = "left";
    for (let t = Math.ceil(start / this.division) * this.division; t <= end; t += this.division) {
      if (t < 0) {
        continue;
      }
      const at = Math.round(x(t)) + 0.5;
      g.beginPath();
      g.moveTo(at, RULER - 5);
      g.lineTo(at, tall);
      g.stroke();
      const text = formatMoment(t, this.division);
      if (at + 4 + g.measureText(text).width < inner) {
        g.fillText(text, at + 4, RULER / 2);
      }
    }

    live.channels.forEach((channel, i) => {
      const top = RULER + i * row;
      const [high, low] = [top + 4.5, top + row - 4.5];
      g.textAlign = "left";
      g.fillStyle = color("--text");
      g.fillText(labels[i][0], 10, top + row / 2);
      g.fillStyle = color("--text-muted");
      g.fillText(labels[i][1], 10 + g.measureText(`${labels[i][0]}  `).width, top + row / 2);
      g.strokeStyle = color("--border");
      g.beginPath();
      g.moveTo(0, top + 0.5);
      g.lineTo(inner, top + 0.5);
      g.stroke();
      const ink = color("--logic-ink");
      let before = null;
      g.lineWidth = 1.5;
      for (const stretch of stretches(channel.trace, Math.max(start, live.from), Math.min(end, live.now), (end - start) / plot)) {
        const [a, b] = [x(stretch.start), x(stretch.end)];
        if (stretch.fast) {
          g.fillStyle = ink;
          g.globalAlpha = 0.45; // too close to tell apart: a band from LOW to HIGH
          g.fillRect(a, high, Math.max(1, b - a), low - high);
          g.globalAlpha = 1;
          before = null;
          continue;
        }
        const y = stretch.level === null ? (high + low) / 2 : stretch.level ? high : low;
        g.strokeStyle = stretch.level === null ? color("--text-muted") : ink;
        g.setLineDash(stretch.level === null ? [2, 3] : []);
        g.beginPath();
        if (before !== null) {
          g.moveTo(a, before);
          g.lineTo(a, y);
        } else {
          g.moveTo(a, y);
        }
        g.lineTo(b, y);
        g.stroke();
        g.setLineDash([]);
        if (stretch.level === 1) {
          g.fillStyle = ink;
          g.globalAlpha = 0.12;
          g.fillRect(a, high, b - a, low - high);
          g.globalAlpha = 1;
        }
        before = stretch.level === null ? null : y;
      }
      g.lineWidth = 1;
    });
    if (this.#pointer && this.#pointer.x >= left) {
      g.strokeStyle = color("--text-muted");
      g.beginPath();
      g.moveTo(Math.round(this.#pointer.x) + 0.5, RULER - 5);
      g.lineTo(Math.round(this.#pointer.x) + 0.5, tall);
      g.stroke();
    }
  }
}
