/*
 * Part catalog for the circuit workspace.
 *
 * Every part declares:
 *   size      local drawing size (world units; 9.6 = 0.1 in)
 *   pins      [{ name, x, y, label? }] in local coordinates, on the 0.1" grid
 *   status    "simulated"  — behavior derived from real simulator events
 *             "editor"     — can be placed and wired; no electrical behavior yet
 *   kind      used by the netlist (led, resistor, pushbutton, board, ...)
 *   category  the library group it is listed under (library parts)
 *   render()  returns SVG markup for the part body (original artwork)
 *
 * Electrical behavior lives in netlist.js; rendering here is pure strings so
 * the catalog can be imported (and validated) in Node.
 */
import { BOARD_PART } from "../board/launchpad.js";

const G = 9.6; // 0.1 inch

export const LED_COLORS = Object.freeze({
  red: { body: "#e53935", glow: "#ff5252" },
  green: { body: "#43a047", glow: "#69f0ae" },
  blue: { body: "#1e88e5", glow: "#82b1ff" },
  yellow: { body: "#fdd835", glow: "#ffff8d" },
  white: { body: "#eceff1", glow: "#ffffff" },
  orange: { body: "#fb8c00", glow: "#ffd180" },
});

export const RESISTOR_VALUES = Object.freeze(["220", "330", "470", "1k", "4.7k", "10k"]);

/** The resistor color code: a digit's color is the one at its index. */
const BAND_DIGITS = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "gray", "white"];
const BAND_HEX = Object.freeze({
  black: "#1b1b1b", brown: "#7a3e14", red: "#c62828", orange: "#f57c00", yellow: "#f7d21b", green: "#2e7d32",
  blue: "#1565c0", violet: "#7b2fa8", gray: "#7d838c", white: "#fafafa", gold: "#b8860b",
});

/** A stored resistor value ("220", "4.7k", "10k") in ohms, or null when it is not a resistance. */
export function parseOhms(value) {
  const match = /^\s*(\d+(?:\.\d+)?)\s*([kM]?)\s*(?:Ω|ohms?)?\s*$/.exec(String(value ?? ""));
  const ohms = match ? Number(match[1]) * { "": 1, k: 1e3, M: 1e6 }[match[2]] : 0;
  return ohms > 0 ? ohms : null;
}

/** A stored resistor value with its unit: "220 Ω", "4.7 kΩ", "1 MΩ". */
export function formatOhms(value) {
  const ohms = parseOhms(value);
  if (ohms === null) {
    return String(value ?? "");
  }
  const [scale, unit] = ohms >= 1e6 ? [1e6, "MΩ"] : ohms >= 1e3 ? [1e3, "kΩ"] : [1, "Ω"];
  return `${Number((ohms / scale).toPrecision(6))} ${unit}`;
}

/**
 * The colors of a 4-band resistor with this value: two digits, multiplier, and
 * gold (5 %). Null for a value that two digits cannot show.
 */
export function resistorBands(value) {
  const ohms = parseOhms(value);
  if (ohms === null) {
    return null;
  }
  const multiplier = Math.floor(Math.log10(ohms) + 1e-9) - 1;
  const digits = Math.round(ohms / 10 ** multiplier);
  const exact = Math.abs(digits * 10 ** multiplier - ohms) < ohms * 1e-6;
  if (!exact || multiplier < -1 || multiplier > 9) {
    return null;
  }
  return [BAND_DIGITS[Math.floor(digits / 10)], BAND_DIGITS[digits % 10], multiplier === -1 ? "gold" : BAND_DIGITS[multiplier], "gold"];
}

function escapeXml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

const led = {
  title: "LED (5 mm)",
  kind: "led",
  category: "Outputs",
  status: "simulated",
  idPrefix: "led",
  description: "Lights when its anode net is driven HIGH and its cathode net is LOW (logic-level model).",
  size: { width: 3 * G, height: 6 * G },
  defaultAttrs: { color: "red" },
  pins: [
    { name: "A", x: 1 * G, y: 6 * G, label: "Anode (+)" },
    { name: "C", x: 2 * G, y: 6 * G, label: "Cathode (−)" },
  ],
  render(part, state = {}) {
    const color = LED_COLORS[part.attrs?.color] ?? LED_COLORS.red;
    const lit = state.on === true;
    return `
      <g class="part-led${lit ? " lit" : ""}">
        <line x1="${G}" y1="${3.4 * G}" x2="${G}" y2="${6 * G}" class="lead" />
        <polyline points="${2 * G},${3.4 * G} ${2 * G},${4.4 * G} ${2 * G},${6 * G}" class="lead" />
        ${lit ? `<circle cx="${1.5 * G}" cy="${1.6 * G}" r="${2.4 * G}" fill="${color.glow}" class="led-glow" />` : ""}
        <path d="M${0.25 * G} ${3.3 * G} V${1.5 * G} A${1.25 * G} ${1.25 * G} 0 0 1 ${2.75 * G} ${1.5 * G} V${3.3 * G} Z"
              fill="${lit ? color.glow : color.body}" fill-opacity="${lit ? 0.95 : 0.78}" stroke="rgba(0,0,0,0.35)" stroke-width="0.6" />
        <rect x="${0.05 * G}" y="${3.15 * G}" width="${2.9 * G}" height="${0.35 * G}" rx="1" fill="${color.body}" opacity="0.9" />
        <path d="M${0.8 * G} ${1.0 * G} q ${0.3 * G} ${-0.5 * G} ${0.9 * G} ${-0.55 * G}" stroke="#fff" stroke-opacity="0.55" stroke-width="1.2" fill="none" />
      </g>`;
  },
};

const resistor = {
  title: "Resistor",
  kind: "resistor",
  category: "Passive",
  status: "simulated",
  idPrefix: "r",
  description: "Passes a logic level as a weak connection (a pull resistor loses to a direct connection).",
  size: { width: 6 * G, height: 2 * G },
  defaultAttrs: { value: "220" },
  pins: [
    { name: "1", x: 0, y: G },
    { name: "2", x: 6 * G, y: G },
  ],
  links: () => [{ a: "1", b: "2", strength: "weak" }],
  render(part) {
    const value = part.attrs?.value ?? "220";
    const colors = resistorBands(value) ?? [];
    const bands = colors.map((color, index) =>
      `<rect x="${[1.9, 2.5, 3.1, 3.9][index] * G}" y="${0.55 * G}" width="${0.28 * G}" height="${0.9 * G}" fill="${BAND_HEX[color]}" class="resistor-band" data-color="${color}" />`).join("");
    return `
      <g class="part-resistor">
        <line x1="0" y1="${G}" x2="${6 * G}" y2="${G}" class="lead" />
        <rect x="${1.4 * G}" y="${0.55 * G}" width="${3.2 * G}" height="${0.9 * G}" rx="${0.45 * G}" fill="#d7c39b" stroke="#a48b5c" stroke-width="0.6" />
        ${bands}
        <text x="${3 * G}" y="${1.95 * G}" class="part-value">${escapeXml(formatOhms(value))}</text>
      </g>`;
  },
};

const pushbutton = {
  title: "Pushbutton",
  kind: "pushbutton",
  category: "Inputs",
  status: "simulated",
  idPrefix: "btn",
  description: "Connects its two pins while held. Wired between a GPIO and GND it drives the input LOW through the GPIO model.",
  size: { width: 4 * G, height: 4 * G },
  defaultAttrs: { color: "gray" },
  pins: [
    { name: "1", x: 0, y: 3 * G },
    { name: "2", x: 4 * G, y: 3 * G },
  ],
  // Closed (a strong connection) only while held.
  links: (part, inputs) => (inputs?.pressed?.has(part.id) ? [{ a: "1", b: "2" }] : []),
  interactive: true,
  render(part, state = {}) {
    const pressed = state.pressed === true;
    return `
      <g class="part-pushbutton${pressed ? " pressed" : ""}">
        <line x1="0" y1="${3 * G}" x2="${0.5 * G}" y2="${3 * G}" class="lead" />
        <line x1="${3.5 * G}" y1="${3 * G}" x2="${4 * G}" y2="${3 * G}" class="lead" />
        <rect x="${0.4 * G}" y="${0.4 * G}" width="${3.2 * G}" height="${3.2 * G}" rx="2" fill="#2b2f36" stroke="#14171c" stroke-width="0.8" />
        <circle cx="${0.75 * G}" cy="${0.75 * G}" r="1.4" fill="#5b6270" /><circle cx="${3.25 * G}" cy="${0.75 * G}" r="1.4" fill="#5b6270" />
        <circle cx="${0.75 * G}" cy="${3.25 * G}" r="1.4" fill="#5b6270" /><circle cx="${3.25 * G}" cy="${3.25 * G}" r="1.4" fill="#5b6270" />
        <circle cx="${2 * G}" cy="${2 * G}" r="${1.05 * G}" class="button-cap" />
      </g>`;
  },
};

const potentiometer = {
  title: "Potentiometer",
  kind: "potentiometer",
  category: "Inputs",
  status: "simulated",
  idPrefix: "pot",
  description: "Ideal voltage divider: wire VCC to 3.3V, GND to GND, and SIG to an ADC pin (PE0–PE5, PD0–PD3, PB4–PB5), or to an LCD's V0 to set its contrast. Set the knob position below; the ADC model samples the wiper voltage.",
  size: { width: 6 * G, height: 5 * G },
  defaultAttrs: { value: "10k", position: 50 },
  pins: [
    { name: "GND", x: 1 * G, y: 5 * G, label: "GND (ground end)" },
    { name: "SIG", x: 3 * G, y: 5 * G, label: "SIG / Wiper (to an ADC pin)" },
    { name: "VCC", x: 5 * G, y: 5 * G, label: "VCC (supply end)" },
  ],
  /** `state.position`: where the slider is while it is being dragged (the part's own position changes on release). */
  render(part, state = {}) {
    const position = Math.min(100, Math.max(0, Number(state.position ?? part.attrs?.position ?? 50)));
    const angle = -135 + 2.7 * (Number.isFinite(position) ? position : 50);
    // Its three terminals are drawn like the LCD's: where the wires connect, with their names on the body.
    const terminals = potentiometer.pins.map(({ name, x, y }) =>
      `<line x1="${x}" y1="${4.6 * G}" x2="${x}" y2="${y}" class="lead" />` +
      `<circle cx="${x}" cy="${y}" r="${0.32 * G}" class="pot-pad" data-terminal="${name}" /><circle cx="${x}" cy="${y}" r="${0.12 * G}" class="pot-pad-hole" />` +
      `<text x="${x}" y="${4.4 * G}" class="pin-silk">${name === "SIG" ? "SIG / Wiper" : name}</text>`).join("");
    return `
      <g class="part-pot" data-position="${Number.isFinite(position) ? position : 50}">
        <rect x="${0.2 * G}" y="${0.2 * G}" width="${5.6 * G}" height="${4.4 * G}" rx="3" fill="#1f5fa8" stroke="#123a66" stroke-width="0.8" />
        <g class="pot-knob" data-knob="">
          <circle cx="${3 * G}" cy="${2.2 * G}" r="${1.6 * G}" fill="#e0e3e8" stroke="#9aa1ab" stroke-width="0.8" />
          <rect x="${2.85 * G}" y="${0.75 * G}" width="${0.3 * G}" height="${1.4 * G}" rx="1" fill="#4a5160"
                transform="rotate(${angle.toFixed(1)} ${3 * G} ${2.2 * G})" class="pot-pointer" />
        </g>
        <text x="${3 * G}" y="${-0.35 * G}" class="part-value">${Number.isFinite(position) ? position : 50}%</text>
        ${terminals}
      </g>`;
  },
};

/** Light on an LDR, in lux: the slider's range (0.1 lux, a dark room, to 100,000 lux, direct sunlight). */
export const LUX_LIMITS = Object.freeze({ min: 0.1, max: 100_000, default: 100 });

/** The TMP36's rated range (°C), and where it starts. */
export const TMP36_LIMITS = Object.freeze({ min: -40, max: 125, default: 25 });

const photoresistor = {
  title: "Photoresistor (LDR)",
  kind: "ldr",
  category: "Inputs",
  status: "simulated",
  idPrefix: "ldr",
  description: "A light-dependent resistor: about 10 kΩ at 10 lux, less in more light (GL5528-type, γ = 0.7). Wire it with a fixed resistor as a divider between 3.3V and GND, and the middle to an ADC pin. Set the light below; the ADC reads the divider's voltage.",
  size: { width: 4 * G, height: 6 * G },
  defaultAttrs: { lux: LUX_LIMITS.default },
  pins: [
    { name: "1", x: 1 * G, y: 6 * G, label: "Leg 1" },
    { name: "2", x: 3 * G, y: 6 * G, label: "Leg 2" },
  ],
  // Like a resistor for logic levels: it passes a level weakly.
  links: () => [{ a: "1", b: "2", strength: "weak" }],
  /** `state.value`: the light while its slider is dragged (the part's own value changes on release). */
  render(part, state = {}) {
    const lux = Number(state.value ?? part.attrs?.lux ?? LUX_LIMITS.default);
    // The cell's face brightens with the light (log scale, 0.1 to 100,000 lux).
    const light = Math.min(1, Math.max(0, (Math.log10(Number.isFinite(lux) && lux > 0 ? lux : LUX_LIMITS.default) + 1) / 6));
    const track = [0.9, 1.5, 2.1, 2.7].map((y, i) =>
      `<path d="M${(i % 2 ? 2.85 : 1.15) * G} ${y * G} H${(i % 2 ? 1.15 : 2.85) * G}" />`).join("");
    return `
      <g class="part-ldr" data-lux="${escapeXml(String(lux))}">
        <line x1="${G}" y1="${3.4 * G}" x2="${G}" y2="${6 * G}" class="lead" />
        <line x1="${3 * G}" y1="${3.4 * G}" x2="${3 * G}" y2="${6 * G}" class="lead" />
        <circle cx="${2 * G}" cy="${1.8 * G}" r="${1.75 * G}" fill="hsl(40, 35%, ${Math.round(70 + 22 * light)}%)" stroke="#8d7a55" stroke-width="0.8" />
        <g fill="none" stroke="#b5532c" stroke-width="${0.32 * G}" stroke-linecap="round">${track}
          <path d="M${2.85 * G} ${0.9 * G} V${1.5 * G} M${1.15 * G} ${1.5 * G} V${2.1 * G} M${2.85 * G} ${2.1 * G} V${2.7 * G}" />
        </g>
        <text x="${2 * G}" y="${-0.35 * G}" class="part-value">${escapeXml(formatLux(lux))}</text>
      </g>`;
  },
};

/** "0.1 lux", "500 lux", "10,000 lux". */
export function formatLux(lux) {
  const value = Number(lux);
  if (!Number.isFinite(value)) {
    return String(lux ?? "");
  }
  const rounded = value < 10 ? Number(value.toPrecision(2)) : Math.round(Number(value.toPrecision(2)));
  return `${rounded.toLocaleString("en-US")} lux`;
}

const tmp36 = {
  title: "TMP36 temperature sensor",
  kind: "tmp36",
  category: "Inputs",
  status: "simulated",
  idPrefix: "tmp",
  description: "Analog temperature sensor (Experiment 9, Lab work 1): Vout = 0.5 V + 10 mV/°C, 0.75 V at 25 °C. Flat side facing you, legs down: +Vs (2.7–5.5 V), Vout to an ADC pin, GND. Set its temperature below.",
  size: { width: 4 * G, height: 6 * G },
  defaultAttrs: { celsius: TMP36_LIMITS.default },
  pins: [
    { name: "VS", x: 1 * G, y: 6 * G, label: "+Vs (supply, 2.7–5.5 V)" },
    { name: "VOUT", x: 2 * G, y: 6 * G, label: "Vout (0.5 V + 10 mV/°C, to an ADC pin)" },
    { name: "GND", x: 3 * G, y: 6 * G, label: "GND" },
  ],
  /** `state.value`: the temperature while its slider is dragged. */
  render(part, state = {}) {
    const celsius = Number(state.value ?? part.attrs?.celsius ?? TMP36_LIMITS.default);
    const legs = tmp36.pins.map(({ x, y }) => `<line x1="${x}" y1="${3.3 * G}" x2="${x}" y2="${y}" class="lead" />`).join("");
    return `
      <g class="part-tmp36" data-celsius="${Number.isFinite(celsius) ? celsius : TMP36_LIMITS.default}">
        ${legs}
        <path d="M${0.35 * G} ${3.4 * G} V${1.7 * G} A${1.65 * G} ${1.65 * G} 0 0 1 ${3.65 * G} ${1.7 * G} V${3.4 * G} Z" fill="#26292e" stroke="#0e1013" stroke-width="0.8" />
        <text x="${2 * G}" y="${2.45 * G}" class="part-label">TMP36</text>
        <text x="${2 * G}" y="${-0.35 * G}" class="part-value">${Number.isFinite(celsius) ? celsius : TMP36_LIMITS.default} °C</text>
        <text x="${1 * G}" y="${3.15 * G}" class="pin-silk pin-small">+Vs</text>
        <text x="${2 * G}" y="${3.15 * G}" class="pin-silk pin-small">OUT</text>
        <text x="${3 * G}" y="${3.15 * G}" class="pin-silk pin-small">GND</text>
      </g>`;
  },
};

/** The keypad's keys, row by row: row r and column c is KEYPAD_KEYS[4 * r + c]. */
export const KEYPAD_KEYS = Object.freeze(["1", "2", "3", "A", "4", "5", "6", "B", "7", "8", "9", "C", "*", "0", "#", "D"]);

/*
 * The keypad's drawing (outline, key sizes, positions and colors) is adapted from
 * the membrane keypad of Wokwi Elements (https://github.com/wokwi/wokwi-elements,
 * src/membrane-keypad-element.ts), used under its MIT license:
 *
 *   Copyright (c) 2020 Uri Shaked
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy
 *   of this software and associated documentation files (the "Software"), to deal
 *   in the Software without restriction, including without limitation the rights
 *   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 *   copies of the Software, and to permit persons to whom the Software is
 *   furnished to do so, subject to the following conditions:
 *
 *   The above copyright notice and this permission notice shall be included in all
 *   copies or substantial portions of the Software.
 *
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 *   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 *   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 *   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 *   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 *   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 *   SOFTWARE.
 *
 * The same notice is in THIRD_PARTY_NOTICES.md and in the browser edition's file.
 */
const MM = G / 2.54; // world units per millimetre
const KEY_ROWS_MM = [10.7, 25, 39.3, 53.6];
const KEY_COLUMNS_MM = [7, 22, 37, 52];
const KEYPAD_PIN_NAMES = ["R1", "R2", "R3", "R4", "C1", "C2", "C3", "C4"];

const keypad = {
  title: "Keypad 4×4 (membrane)",
  kind: "keypad",
  category: "Inputs",
  status: "simulated",
  idPrefix: "keypad",
  description: "A matrix keypad, 16 keys in 4 rows and 4 columns: a held key joins its row pin (R1–R4) to its column pin (C1–C4). Wire them to GPIO pins; the firmware drives the rows and reads the columns (with pull-ups). Hold a key on the drawing while the simulation runs.",
  size: { width: 28 * G, height: 34 * G },
  defaultAttrs: {},
  pins: KEYPAD_PIN_NAMES.map((name, index) => {
    const n = Number(name[1]) - 1;
    const keys = name[0] === "R" ? KEYPAD_KEYS.slice(4 * n, 4 * n + 4) : KEYPAD_KEYS.filter((_, k) => k % 4 === n);
    return { name, x: (10 + index) * G, y: 0, label: `${name} (${name[0] === "R" ? "row" : "column"} ${n + 1}: keys ${keys.join(" ")})` };
  }),
  // A held key joins its row and its column.
  links: (part, inputs) => KEYPAD_KEYS.flatMap((key, index) =>
    inputs?.pressed?.has(`${part.id}:${key}`) ? [{ a: `R${Math.floor(index / 4) + 1}`, b: `C${(index % 4) + 1}` }] : []),
  interactive: true,
  /** `state.keys`: the keys held now. */
  render(part, state = {}) {
    const width = 28 * G / MM; // the body, in millimetres
    const left = (width - 70.336) / 2;
    const top = 34 * G - 76 * MM; // the ribbon above it, with the pins on its end
    // Keys in the library's colors: digits like the knob's cap, letters in the module blue, * and # grey.
    const keys = KEYPAD_KEYS.map((label, index) => {
      const kind = /^[0-9]$/.test(label) ? "digit" : /^[A-D]$/.test(label) ? "letter" : "symbol";
      const held = state.keys?.has(label) === true;
      const x = left + KEY_COLUMNS_MM[index % 4];
      const y = KEY_ROWS_MM[Math.floor(index / 4)] + (held ? 0.35 : 0);
      return `<g class="keypad-key keypad-${kind}${held ? " pressed" : ""}" data-input="${escapeXml(label)}" role="button" aria-pressed="${held}"
                 aria-label="Key ${escapeXml(label)}: hold to press while the simulation runs" transform="translate(${x} ${y})">
          <rect width="11.2" height="11" rx="1.6" ry="1.6" />
          <text x="5.6" y="7.9" class="keypad-label">${escapeXml(label)}</text>
        </g>`;
    }).join("");
    // The ribbon from the body up to the connector: one conductor per pin. The pins are header pads, named below them.
    const ribbon = KEYPAD_PIN_NAMES.map((name, index) => {
      const x = (10 + index) * G;
      return `<line x1="${x}" y1="${1.6 * G}" x2="${x}" y2="${top + 2}" stroke="#9aa1ab" stroke-width="${0.18 * G}" />` +
        `<circle cx="${x}" cy="0" r="${0.32 * G}" class="pot-pad" /><circle cx="${x}" cy="0" r="${0.12 * G}" class="pot-pad-hole" />` +
        `<text x="${x}" y="${1.2 * G}" class="pin-silk">${name}</text>`;
    }).join("");
    return `
      <g class="part-keypad">
        <rect x="${9.5 * G}" y="0" width="${8 * G}" height="${top + 2}" rx="1.5" fill="#2b2f36" stroke="#14171c" stroke-width="0.6" />
        ${ribbon}
        <g transform="translate(0 ${top}) scale(${MM})" font-family="sans-serif" font-size="7.4" text-anchor="middle">
          <rect x="0" y="0" width="${width}" height="76" rx="4" ry="4" fill="#2b2f36" stroke="#14171c" stroke-width="0.25" />
          <rect x="${left + 2.78}" y="3.25" width="65" height="68.6" rx="3" ry="3" fill="none" stroke="#5b6270" stroke-width="0.5" />
          ${keys}
        </g>
      </g>`;
  },
};

/*
 * The 7-segment display's digit (the outline of each segment, the decimal point and
 * where they sit in the package) is adapted from the 7-segment display of Wokwi
 * Elements (src/7segment-element.ts), and the DIP switch's layout (slots, knobs, the
 * ON mark and the numbers) from its 8-way DIP switch (src/dip-switch-8-element.ts),
 * both under the MIT license quoted above the keypad (Copyright (c) 2020 Uri Shaked).
 * Their bodies, pins, colors and labels are drawn in this library's style.
 */
const SEGMENT_SHAPES = Object.freeze({
  A: "2 0 8 0 9 1 8 2 2 2 1 1",
  B: "10 2 10 8 9 9 8 8 8 2 9 1",
  C: "10 10 10 16 9 17 8 16 8 10 9 9",
  D: "8 18 2 18 1 17 2 16 8 16 9 17",
  E: "0 16 0 10 1 9 2 10 2 16 1 17",
  F: "0 8 0 2 1 1 2 2 2 8 1 9",
  G: "2 8 8 8 9 9 8 10 2 10 1 9",
});

/** A 7-segment display's lights, in the order of a segment byte (bit 0 is A, bit 7 the decimal point). */
export const SEGMENTS = Object.freeze(["A", "B", "C", "D", "E", "F", "G", "DP"]);

/** How the LEDs of a 7-segment display or an RGB LED share their common pin. */
export const COMMON_KINDS = Object.freeze(["cathode", "anode"]);

const SEGMENT_NAMES = Object.freeze({
  A: "top", B: "upper right", C: "lower right", D: "bottom", E: "lower left", F: "upper left", G: "middle", DP: "decimal point",
});

/** Each light of a part with a common pin, as an LED: { name, anode, cathode } (pin names). */
function commonLights(names, common, part) {
  return names.map((name) => (part.attrs?.common === "anode"
    ? { name, anode: common, cathode: name }
    : { name, anode: name, cathode: common }));
}

const SEGMENT_OFF = "#3a3f47";
const sevenSegment = {
  title: "7-segment display",
  kind: "seven-segment",
  category: "Displays",
  status: "simulated",
  idPrefix: "seg",
  description: "One digit with a decimal point: segments A–G and DP are LEDs sharing a common pin (COM, on both rows, joined inside). Common cathode: COM to GND, and a segment lights while its pin is HIGH. Common anode: COM to 3.3V, and a segment lights while its pin is LOW. Add a series resistor, on each segment or on COM.",
  size: { width: 6 * G, height: 10 * G },
  defaultAttrs: { common: "cathode", color: "red" },
  pins: [
    ...["G", "F", "COM1", "A", "B"].map((name, i) => ({ name, x: (1 + i) * G, y: 0 })),
    ...["E", "D", "COM2", "C", "DP"].map((name, i) => ({ name, x: (1 + i) * G, y: 10 * G })),
  ].map((pin) => ({
    ...pin,
    label: pin.name.startsWith("COM") ? "COM (common pin; both COM pins are joined inside)" : `${pin.name} (${SEGMENT_NAMES[pin.name]} segment)`.replace("decimal point segment", "decimal point"),
  })),
  links: () => [{ a: "COM1", b: "COM2" }],
  lights: (part) => commonLights(SEGMENTS, "COM1", part),
  /** `state.lights`: { A: true, ... } for the segments lit now. */
  render(part, state = {}) {
    const color = LED_COLORS[part.attrs?.color] ?? LED_COLORS.red;
    const anode = part.attrs?.common === "anode";
    const lit = SEGMENTS.filter((name) => state.lights?.[name] === true);
    const look = (name) => (lit.includes(name)
      ? `fill="${color.glow}" stroke="${color.glow}" stroke-opacity="0.45" stroke-width="0.7"`
      : `fill="${SEGMENT_OFF}"`);
    const segments = Object.entries(SEGMENT_SHAPES)
      .map(([name, points]) => `<polygon points="${points}" ${look(name)} data-segment="${name}" />`).join("");
    // The package (12.55 × 20.5 mm in the original), centred on the body.
    const ox = 0.2 * G + (5.6 * G - 12.55 * MM) / 2;
    const oy = 0.9 * G + (8.2 * G - 20.5 * MM) / 2;
    const pads = sevenSegment.pins.map(({ name, x, y }) => {
      const top = y === 0;
      return `<line x1="${x}" y1="${top ? 0 : 9.1 * G}" x2="${x}" y2="${top ? 0.9 * G : 10 * G}" class="lead" />` +
        `<circle cx="${x}" cy="${y}" r="${0.32 * G}" class="pot-pad" /><circle cx="${x}" cy="${y}" r="${0.12 * G}" class="pot-pad-hole" />` +
        `<text x="${x}" y="${top ? 1.55 * G : 8.85 * G}" class="pin-silk">${name.startsWith("COM") ? "COM" : name}</text>`;
    }).join("");
    return `
      <g class="part-7seg" data-common="${anode ? "anode" : "cathode"}" data-lit="${lit.join(" ")}">
        <rect x="${0.2 * G}" y="${0.9 * G}" width="${5.6 * G}" height="${8.2 * G}" rx="2" fill="#202328" stroke="#0e1013" stroke-width="0.8" />
        <g transform="translate(${ox} ${oy}) scale(${MM})">
          <g transform="skewX(-8) translate(3.5 2.4) scale(0.81)">${segments}</g>
          <circle cx="10.9" cy="16" r="0.89" ${look("DP")} data-segment="DP" />
        </g>
        ${pads}
        <text x="${5.35 * G}" y="${2.75 * G}" class="pin-silk pin-small" data-common-mark>${anode ? "CA" : "CC"}</text>
      </g>`;
  },
};

/*
 * A four-digit display: four of the digits above in one package, wired as the
 * 5641AS (common cathode) and 5641BS (common anode) are, the usual 0.56" displays
 * with 12 pins in two rows of six at 0.1" (seen from the front, pin 1 at the
 * bottom left):
 *
 *   top     12 DIG1   11 A   10 F   9 DIG2   8 DIG3   7 B
 *   bottom   1 E       2 D    3 DP   4 C      5 G      6 DIG4
 *
 * Each segment line (A-G, DP) goes to that segment of all four digits; each
 * digit has its own common pin (DIG1-DIG4). So the firmware shows a number by
 * multiplexing: the segments of one digit on the lines, that digit selected,
 * then the next, a few milliseconds each. The page shows what the eye would
 * see of that (multiplexed: true, multiplex.js).
 */
const FOUR_DIGIT_ROWS = Object.freeze({
  top: Object.freeze([["DIG1", 12], ["A", 11], ["F", 10], ["DIG2", 9], ["DIG3", 8], ["B", 7]]),
  bottom: Object.freeze([["E", 1], ["D", 2], ["DP", 3], ["C", 4], ["G", 5], ["DIG4", 6]]),
});

/** A four-digit display's lights: "1A" is segment A of digit 1 (the leftmost), "4DP" the decimal point of digit 4. */
export const FOUR_DIGIT_LIGHTS = Object.freeze([1, 2, 3, 4].flatMap((digit) => SEGMENTS.map((segment) => `${digit}${segment}`)));

/** The characters a segment pattern (bit 0 is A, bit 6 is G) is read as. */
const GLYPHS = new Map([
  [0x3f, "0"], [0x06, "1"], [0x5b, "2"], [0x4f, "3"], [0x66, "4"], [0x6d, "5"], [0x7d, "6"], [0x07, "7"], [0x7f, "8"], [0x6f, "9"],
  [0x7c, "6"], [0x27, "7"], [0x67, "9"], [0x00, " "], [0x40, "-"], [0x77, "A"], [0x39, "C"], [0x5e, "d"], [0x79, "E"], [0x71, "F"],
]);

/**
 * What a four-digit display reads, from the names of its lit lights: "12.34",
 * " 0.00", "--" for dashes; "?" for a digit whose segments make no character.
 */
export function readDigits(lit) {
  const on = new Set(lit);
  return [1, 2, 3, 4].map((digit) => readDigit(on, digit)).join("");
}

/** One digit (1-4) of readDigits(), from the set of lit lights: "4", "0.", " ". */
function readDigit(on, digit) {
  const pattern = SEGMENTS.slice(0, 7).reduce((byte, segment, bit) => byte | (on.has(`${digit}${segment}`) ? 1 << bit : 0), 0);
  return (GLYPHS.get(pattern) ?? "?") + (on.has(`${digit}DP`) ? "." : "");
}

const DIGIT_MM = 12.55; // one digit's width in the package, as the single digit's
const fourDigitSegment = {
  title: "4-digit 7-segment display",
  kind: "seven-segment-4",
  category: "Displays",
  status: "simulated",
  idPrefix: "disp",
  multiplexed: true,
  description: "Four digits with decimal points in one package, pinned as a 5641AS (common cathode) or 5641BS (common anode). Each segment line (A–G, DP) goes to that segment of all four digits, and each digit has its own common pin (DIG1–DIG4). The firmware multiplexes: it puts one digit's pattern on the segment lines, selects that digit, and moves on to the next every few milliseconds. Each digit lit at least 50 times a second, all four look lit. Common cathode: a segment lights while its line is HIGH and its digit's DIG pin is LOW. Common anode: line LOW and DIG pin HIGH. Add series resistors, on each segment line or on each DIG pin.",
  commonTitles: Object.freeze({ cathode: "common cathode, 5641AS (a LOW DIG pin selects its digit)", anode: "common anode, 5641BS (a HIGH DIG pin selects its digit)" }),
  size: { width: 21 * G, height: 13 * G },
  defaultAttrs: { common: "cathode", color: "red" },
  pins: [
    ...FOUR_DIGIT_ROWS.top.map(([name, number], i) => ({ name, number, x: (8 + i) * G, y: 0 })),
    ...FOUR_DIGIT_ROWS.bottom.map(([name, number], i) => ({ name, number, x: (8 + i) * G, y: 13 * G })),
  ].map(({ name, number, x, y }) => {
    const digit = /^DIG(\d)$/.exec(name)?.[1];
    const label = digit
      ? `${name} (pin ${number}: digit ${digit}${{ 1: ", the leftmost", 4: ", the rightmost" }[digit] ?? ""}, its common pin)`
      : name === "DP"
        ? `DP (pin ${number}: the decimal point of every digit)`
        : `${name} (pin ${number}: the ${SEGMENT_NAMES[name]} segment of every digit)`;
    return { name, number, x, y, label };
  }),
  lights: (part) => FOUR_DIGIT_LIGHTS.map((name) => {
    const digit = `DIG${name[0]}`;
    const segment = name.slice(1);
    return part.attrs?.common === "anode" ? { name, anode: digit, cathode: segment } : { name, anode: segment, cathode: digit };
  }),
  /** What it reads, for the inspector: 'Shows "12.34"'. */
  readout: (lit) => `Shows "${readDigits(lit)}"`,
  /** `state.lights`: { "1A": true, ... } for the lights seen lit now. */
  render(part, state = {}) {
    const color = LED_COLORS[part.attrs?.color] ?? LED_COLORS.red;
    const anode = part.attrs?.common === "anode";
    const lit = FOUR_DIGIT_LIGHTS.filter((name) => state.lights?.[name] === true);
    const on = new Set(lit);
    const look = (name) => (on.has(name)
      ? `fill="${color.glow}" stroke="${color.glow}" stroke-opacity="0.45" stroke-width="0.7"`
      : `fill="${SEGMENT_OFF}"`);
    // The four digits, each drawn as the single digit is, side by side on a darker face.
    const digits = [1, 2, 3, 4].map((digit, index) => {
      const segments = Object.entries(SEGMENT_SHAPES)
        .map(([name, points]) => `<polygon points="${points}" ${look(`${digit}${name}`)} data-segment="${name}" />`).join("");
      return `<g data-digit="${digit}" data-shows="${escapeXml(readDigit(on, digit))}" transform="translate(${(index * DIGIT_MM).toFixed(2)} 0)">` +
        `<g transform="skewX(-8) translate(3.5 2.4) scale(0.81)">${segments}</g>` +
        `<circle cx="10.9" cy="16" r="0.89" ${look(`${digit}DP`)} data-segment="DP" /></g>`;
    }).join("");
    const faceX = 0.6 * G;
    const faceY = 2.15 * G;
    const faceWidth = 19.8 * G;
    const faceHeight = 8.85 * G;
    const ox = faceX + (faceWidth - 4 * DIGIT_MM * MM) / 2;
    const oy = faceY + (faceHeight - 20.5 * MM) / 2 + 0.6 * MM; // the digit sits high in its box: centred by eye
    const pads = fourDigitSegment.pins.map(({ name, x, y }) => {
      const top = y === 0;
      const select = name.startsWith("DIG");
      return `<line x1="${x}" y1="${top ? 0 : 12.1 * G}" x2="${x}" y2="${top ? 0.9 * G : 13 * G}" class="lead" />` +
        `<circle cx="${x}" cy="${y}" r="${0.32 * G}" class="pot-pad" /><circle cx="${x}" cy="${y}" r="${0.12 * G}" class="pot-pad-hole" />` +
        `<text x="${x}" y="${top ? 1.68 * G : 11.82 * G}" class="pin-silk${select ? " pin-small pin-select" : ""}">${name}</text>`;
    }).join("");
    return `
      <g class="part-7seg4" data-common="${anode ? "anode" : "cathode"}" data-lit="${lit.join(" ")}" data-shows="${escapeXml(readDigits(lit))}">
        <rect x="${0.2 * G}" y="${0.9 * G}" width="${20.6 * G}" height="${11.2 * G}" rx="2.4" fill="#202328" stroke="#0e1013" stroke-width="0.8" />
        <rect x="${faceX}" y="${faceY}" width="${faceWidth}" height="${faceHeight}" rx="1.6" fill="#15181c" />
        <g transform="translate(${ox.toFixed(2)} ${oy.toFixed(2)}) scale(${MM})">${digits}</g>
        ${pads}
        <text x="${0.7 * G}" y="${1.68 * G}" class="pin-silk pin-small left pin-mark">${anode ? "5641BS" : "5641AS"}</text>
        <text x="${20.3 * G}" y="${1.68 * G}" class="pin-silk pin-small pin-mark" style="text-anchor: end" data-common-mark>${anode ? "CA" : "CC"}</text>
      </g>`;
  },
};

/** What each color of an RGB LED adds to the light seen (R+G is yellow, all three white). */
const RGB_MIX = Object.freeze({ R: [255, 60, 60], G: [60, 230, 90], B: [70, 120, 255] });
const RGB_LABEL = Object.freeze({ R: "#c62828", COM: "#37474f", G: "#2e7d32", B: "#1565c0" });

const rgbLed = {
  title: "RGB LED",
  kind: "rgb-led",
  category: "Outputs",
  status: "simulated",
  idPrefix: "rgb",
  description: "Red, green and blue LEDs in one diffused package with a common pin (COM, the longest leg). Common cathode: COM to GND, and a color lights while its pin is HIGH. Common anode: COM to 3.3V, and a color lights while its pin is LOW. Use a series resistor for each color; colors lit together mix.",
  size: { width: 5 * G, height: 6 * G },
  defaultAttrs: { common: "cathode" },
  pins: [
    { name: "R", x: 1 * G, y: 6 * G, label: "R (red)" },
    { name: "COM", x: 2 * G, y: 6 * G, label: "COM (common pin, the longest leg)" },
    { name: "G", x: 3 * G, y: 6 * G, label: "G (green)" },
    { name: "B", x: 4 * G, y: 6 * G, label: "B (blue)" },
  ],
  lights: (part) => commonLights(["R", "G", "B"], "COM", part),
  /** `state.lights`: { R: true, ... } for the colors lit now. */
  render(part, state = {}) {
    const anode = part.attrs?.common === "anode";
    const lit = ["R", "G", "B"].filter((name) => state.lights?.[name] === true);
    const mix = lit.length
      ? `rgb(${[0, 1, 2].map((i) => Math.min(255, lit.reduce((sum, name) => sum + RGB_MIX[name][i], 0))).join(", ")})`
      : null;
    const legs = rgbLed.pins.map(({ x, y }) => `<line x1="${x}" y1="${3.4 * G}" x2="${x}" y2="${y}" class="lead" />`).join("");
    const names = rgbLed.pins.map(({ name, x }) =>
      `<text x="${x}" y="${3.0 * G}" class="pin-silk pin-on-body" style="fill: ${RGB_LABEL[name]}">${name === "COM" ? (anode ? "+" : "−") : name}</text>`).join("");
    return `
      <g class="part-rgb${mix ? " lit" : ""}" data-common="${anode ? "anode" : "cathode"}" data-lit="${lit.join(" ")}">
        ${legs}
        ${mix ? `<circle cx="${2.5 * G}" cy="${1.9 * G}" r="${3 * G}" fill="${mix}" class="led-glow" />` : ""}
        <path d="M${0.5 * G} ${3.3 * G} V${2.2 * G} A${2 * G} ${2 * G} 0 0 1 ${4.5 * G} ${2.2 * G} V${3.3 * G} Z"
              fill="${mix ?? "#e8eaed"}" fill-opacity="${mix ? 0.95 : 0.62}" stroke="rgba(0,0,0,0.35)" stroke-width="0.6" />
        <rect x="${0.3 * G}" y="${3.15 * G}" width="${4.4 * G}" height="${0.35 * G}" rx="1" fill="#d0d4da" opacity="0.9" />
        ${names}
        <path d="M${1.1 * G} ${1.2 * G} q ${0.45 * G} ${-0.75 * G} ${1.4 * G} ${-0.85 * G}" stroke="#fff" stroke-opacity="0.55" stroke-width="1.2" fill="none" />
        <text x="${2.5 * G}" y="${-0.35 * G}" class="part-value">Common ${anode ? "anode" : "cathode"}</text>
      </g>`;
  },
};

/** The positions of a DIP switch, switch 1 first: true while it is ON. */
export function dipStates(part) {
  const stored = String(part.attrs?.switches ?? "");
  return Array.from({ length: 8 }, (_, i) => stored[i] === "1");
}

const dipSwitch = {
  title: "DIP switch (8 positions)",
  kind: "dip-switch",
  category: "Inputs",
  status: "simulated",
  idPrefix: "dip",
  description: "Eight slide switches: switch n joins its pins nb (top row) and na (bottom row) while it is ON, slid up toward ON. Typical wiring: one pin of each switch to a GPIO with its pull-up enabled and the other to GND, so an ON switch reads 0. Flip a switch on the drawing while the simulation runs, or tick it below.",
  size: { width: 9 * G, height: 5 * G },
  defaultAttrs: { switches: "00000000" },
  pins: [
    ...Array.from({ length: 8 }, (_, i) => ({ name: `${i + 1}b`, x: (1 + i) * G, y: 0, label: `${i + 1}b (switch ${i + 1}, top row)` })),
    ...Array.from({ length: 8 }, (_, i) => ({ name: `${i + 1}a`, x: (1 + i) * G, y: 5 * G, label: `${i + 1}a (switch ${i + 1}, bottom row)` })),
  ],
  // An ON switch joins its two pins (a strong connection), like a held pushbutton.
  links: (part) => dipStates(part).flatMap((on, i) => (on ? [{ a: `${i + 1}a`, b: `${i + 1}b` }] : [])),
  interactive: true,
  render(part) {
    const states = dipStates(part);
    const switches = states.map((on, i) => {
      const x = (1 + i) * G;
      return `<g class="dip-toggle${on ? " on" : ""}" data-input="${i + 1}" role="switch" aria-checked="${on}"
                 aria-label="Switch ${i + 1}: ${on ? "ON" : "OFF"}; click it to flip it while the simulation runs">
          <rect x="${x - 3.3}" y="15" width="6.6" height="19.4" fill="transparent" />
          <rect x="${x - 2.9}" y="18.2" width="5.8" height="13" rx="0.8" class="dip-slot" />
          <rect x="${x - 2.6}" y="${on ? 18.7 : 24.7}" width="5.2" height="6" rx="1" class="dip-knob" />
        </g>`;
    }).join("");
    const pads = dipSwitch.pins.map(({ x, y }) =>
      `<line x1="${x}" y1="${y === 0 ? 0 : 43.6}" x2="${x}" y2="${y === 0 ? 5.5 : 5 * G}" class="lead" />` +
      `<circle cx="${x}" cy="${y}" r="${0.32 * G}" class="pot-pad" /><circle cx="${x}" cy="${y}" r="${0.12 * G}" class="pot-pad-hole" />`).join("");
    const numbers = states.map((_, i) => `<text x="${(1 + i) * G}" y="40.4" class="dip-text">${i + 1}</text>`).join("");
    return `
      <g class="part-dip" data-switches="${states.map(Number).join("")}">
        ${pads}
        <rect x="${0.2 * G}" y="5.5" width="${8.6 * G}" height="38.1" rx="1.5" fill="#1f5fa8" stroke="#123a66" stroke-width="0.8" />
        <text x="${0.45 * G}" y="13.6" class="dip-text dip-on">ON ↑</text>
        ${numbers}
        ${switches}
      </g>`;
  },
};

const LCD_PINS = ["VSS", "VDD", "V0", "RS", "RW", "E", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "A", "K"];

const LCD_PIN_LABELS = {
  VSS: "VSS (GND)", VDD: "VDD (+5 V)", V0: "V0 (contrast)", RS: "RS (register select)", RW: "RW (read/write)",
  E: "E (enable)", A: "A (backlight +)", K: "K (backlight −)",
};

function lcdCell(cell, x, y, cgram, lit) {
  const width = 1.35 * G;
  const height = 2.2 * G;
  if (cell.custom !== null) {
    // Custom character: draw the firmware's CGRAM bitmap as 5x8 dots.
    const dots = [];
    const pitchX = width / 5;
    const pitchY = height / 8;
    cgram[cell.custom].forEach((row, r) => {
      for (let c = 0; c < 5; c++) {
        if (row & (1 << (4 - c))) {
          dots.push(`<rect x="${(x + c * pitchX + 0.2).toFixed(2)}" y="${(y + r * pitchY + 0.2).toFixed(2)}" width="${(pitchX - 0.4).toFixed(2)}" height="${(pitchY - 0.4).toFixed(2)}" class="lcd-dot" />`);
        }
      }
    });
    return dots.join("");
  }
  if (!cell.char || cell.char === " ") {
    return "";
  }
  return `<text x="${(x + width / 2).toFixed(2)}" y="${(y + height * 0.78).toFixed(2)}" class="lcd-char${lit ? " lit" : ""}">${escapeXml(cell.char)}</text>`;
}

const lcd1602 = {
  title: "LCD1602 (HD44780)",
  kind: "lcd1602",
  category: "Displays",
  status: "simulated",
  idPrefix: "lcd",
  description: "HD44780 controller driven by the firmware's GPIO writes (4- or 8-bit). Wire VDD/VSS, RS, E, D4–D7, and RW to GND (D-024).",
  size: { width: 34 * G, height: 14 * G },
  defaultAttrs: {},
  pins: LCD_PINS.map((name, index) => ({ name, x: (2 + index) * G, y: 0, label: LCD_PIN_LABELS[name] ?? name })),
  /**
   * `state.lcd`: the controller's snapshot (null when nothing runs).
   * `state.contrast`: how dark the characters are, 0 (invisible) to 1, from the
   * voltage on V0 (lcd.js lcdContrast); full when V0 is not on a knob.
   */
  render(part, state = {}) {
    const lcd = state.lcd ?? null;
    const contrast = Number.isFinite(state.contrast) ? Math.min(1, Math.max(0, state.contrast)) : 1;
    const labels = LCD_PINS.map((name, index) =>
      `<text x="${(2 + index) * G}" y="${1.45 * G}" class="pin-silk">${name}</text>`).join("");
    // The module's header holes: where its wires connect (as wide as the smallest click target, canvas.js).
    const pads = lcd1602.pins.map(({ x, y }) =>
      `<circle cx="${x}" cy="${y}" r="${0.32 * G}" class="lcd-pad" /><circle cx="${x}" cy="${y}" r="${0.12 * G}" class="lcd-pad-hole" />`).join("");
    const cells = [];
    const ink = []; // characters and cursor: they fade together as the contrast drops
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 16; col++) {
        const x = (4.2 + col * 1.6) * G;
        const y = (5.2 + row * 2.6) * G;
        cells.push(`<rect x="${x}" y="${y}" width="${1.35 * G}" height="${2.2 * G}" rx="0.6" class="lcd-cell" />`);
        if (lcd?.powered) {
          ink.push(lcdCell(lcd.cells[row][col], x, y, lcd.cgram, lcd.backlight));
          const cursor = lcd.cursor;
          if (cursor && cursor.row === row && cursor.column === col) {
            if (cursor.blink) {
              ink.push(`<rect x="${x}" y="${y}" width="${1.35 * G}" height="${2.2 * G}" class="lcd-blink" />`);
            }
            if (cursor.underline) {
              ink.push(`<rect x="${x}" y="${y + 2.0 * G}" width="${1.35 * G}" height="${0.2 * G}" class="lcd-underline" />`);
            }
          }
        }
      }
    }
    const shown = Math.round(contrast * 100) / 100;
    const screenClass = !lcd ? "" : !lcd.powered ? " off" : lcd.backlight ? " backlit" : "";
    const label = lcd?.powered ? `LCD: "${lcd.rows[0].trimEnd()}" / "${lcd.rows[1].trimEnd()}"` : "LCD: no simulated content";
    return `
      <g class="part-lcd" role="img" aria-label="${escapeXml(label)}" data-contrast="${shown}"
         data-row0="${escapeXml(lcd?.powered ? lcd.rows[0] : "")}" data-row1="${escapeXml(lcd?.powered ? lcd.rows[1] : "")}">
        <rect x="0" y="0" width="${34 * G}" height="${14 * G}" rx="4" fill="#1d6b3a" stroke="#0f3f22" stroke-width="1" />
        ${pads}
        ${labels}
        <rect x="${2.6 * G}" y="${3.4 * G}" width="${28.8 * G}" height="${9.2 * G}" rx="3" fill="#20262c" />
        <rect x="${3.4 * G}" y="${4.4 * G}" width="${27.2 * G}" height="${7.2 * G}" rx="2" class="lcd-screen${screenClass}" />
        ${cells.join("")}
        <g class="lcd-ink"${shown < 1 ? ` opacity="${shown}"` : ""}>${ink.join("")}</g>
      </g>`;
  },
};

/*
 * Half-size breadboard: 30 columns. In each column the holes a–e are one
 * strip and f–j another; each of the four power rails (25 holes in groups of
 * five) is one strip along its length. A part whose pins sit on holes is
 * plugged in (netlist.js pluggedPins): the hole's strip joins that pin's net.
 * Hole pins are named like the printing on a real board: "a1" … "j30", and
 * "TP2" / "TN2" (top + / − rail) and "BP2" / "BN2" (bottom) by column.
 */
const BREADBOARD_COLUMNS = 30;
const BREADBOARD_ROWS = Object.freeze({ a: 4, b: 5, c: 6, d: 7, e: 8, f: 10, g: 11, h: 12, i: 13, j: 14 });
/** Each rail's holes (y) and its printed line, on the side away from the other rail of the pair (lineY). */
const BREADBOARD_RAILS = Object.freeze({
  TP: { y: 1, lineY: 0.45, sign: "+", side: "top" },
  TN: { y: 2, lineY: 2.55, sign: "−", side: "top" },
  BN: { y: 16, lineY: 15.45, sign: "−", side: "bottom" },
  BP: { y: 17, lineY: 17.55, sign: "+", side: "bottom" },
});
/** Rail holes come in five groups of five, under columns 2–6, 8–12, 14–18, 20–24, and 26–30. */
const RAIL_COLUMNS = Object.freeze(Array.from({ length: BREADBOARD_COLUMNS }, (_, i) => i + 1).filter((c) => c % 6 !== 1));
const columns = Array.from({ length: BREADBOARD_COLUMNS }, (_, i) => i + 1);

const breadboard = {
  title: "Breadboard (half size)",
  kind: "breadboard",
  category: "Prototyping",
  status: "simulated",
  idPrefix: "bb",
  description: "30 columns: holes a–e of a column are connected, and so are f–j; each power rail is connected along its length. Pins placed on holes are plugged in.",
  size: { width: (BREADBOARD_COLUMNS + 1) * G, height: 18 * G },
  defaultAttrs: {},
  pins: [
    ...Object.entries(BREADBOARD_ROWS).flatMap(([row, y]) => columns.map((column) => ({
      name: `${row}${column}`, x: column * G, y: y * G, label: `hole ${row}${column} (column ${column}, ${y < 9 ? "a–e" : "f–j"} connected)`,
    }))),
    ...Object.entries(BREADBOARD_RAILS).flatMap(([rail, { y, sign, side }]) => RAIL_COLUMNS.map((column) => ({
      name: `${rail}${column}`, x: column * G, y: y * G, label: `${sign} rail, ${side} (column ${column}; the whole rail is connected)`,
    }))),
  ],
  links() {
    const links = [];
    const chain = (names) => names.slice(1).forEach((name, i) => links.push({ a: names[i], b: name }));
    for (const column of columns) {
      chain(["a", "b", "c", "d", "e"].map((row) => `${row}${column}`));
      chain(["f", "g", "h", "i", "j"].map((row) => `${row}${column}`));
    }
    for (const rail of Object.keys(BREADBOARD_RAILS)) {
      chain(RAIL_COLUMNS.map((column) => `${rail}${column}`));
    }
    return links;
  },
  /** Nothing on a breadboard changes while a simulation runs: a state refresh keeps its drawing (400 holes). */
  update() {},
  render() {
    const width = (BREADBOARD_COLUMNS + 1) * G;
    const hole = (x, y) => `<rect x="${(x - 0.18 * G).toFixed(2)}" y="${(y - 0.18 * G).toFixed(2)}" width="${(0.36 * G).toFixed(2)}" height="${(0.36 * G).toFixed(2)}" rx="0.6" class="bb-hole" />`;
    const holes = breadboard.pins.map(({ x, y }) => hole(x, y)).join("");
    const rails = Object.values(BREADBOARD_RAILS).map(({ y, lineY, sign }) => {
      const tone = sign === "+" ? "plus" : "minus";
      return `<line x1="${1.4 * G}" y1="${(lineY * G).toFixed(2)}" x2="${(width - 0.6 * G).toFixed(2)}" y2="${(lineY * G).toFixed(2)}" class="bb-rail ${tone}" />` +
        `<text x="${0.5 * G}" y="${(y * G + 0.3 * G).toFixed(2)}" class="bb-sign ${tone}">${sign}</text>`;
    }).join("");
    const rowLabels = Object.entries(BREADBOARD_ROWS).map(([row, y]) =>
      `<text x="${0.5 * G}" y="${(y * G + 0.3 * G).toFixed(2)}" class="bb-label">${row}</text>`).join("");
    const columnLabels = [1, 5, 10, 15, 20, 25, 30].map((column) =>
      `<text x="${column * G}" y="${3.35 * G}" class="bb-label">${column}</text><text x="${column * G}" y="${15.05 * G}" class="bb-label">${column}</text>`).join("");
    return `
      <g class="part-breadboard">
        <rect x="0" y="0" width="${width}" height="${18 * G}" rx="3" class="bb-body" />
        <rect x="${0.6 * G}" y="${8.7 * G}" width="${width - 1.2 * G}" height="${0.6 * G}" rx="1" class="bb-channel" />
        ${rails}${rowLabels}${columnLabels}${holes}
      </g>`;
  },
};

const logicAnalyzer = {
  title: "Logic analyzer (8 ch)",
  kind: "logic-analyzer",
  category: "Instruments",
  status: "editor",
  idPrefix: "la",
  description: "Placeable and wireable. Waveform capture is planned; channels do not record yet.",
  size: { width: 12 * G, height: 10 * G },
  defaultAttrs: {},
  pins: [...Array.from({ length: 8 }, (_, i) => ({ name: `D${i}`, x: 0, y: (1 + i) * G })), { name: "GND", x: 0, y: 9 * G }],
  render() {
    const labels = [...Array.from({ length: 8 }, (_, i) => `D${i}`), "GND"]
      .map((name, i) => `<text x="${1.1 * G}" y="${(1 + i) * G + 3}" class="pin-silk left">${name}</text>`).join("");
    return `
      <g class="part-logic">
        <rect x="${0.4 * G}" y="0" width="${11.6 * G}" height="${10 * G}" rx="4" fill="#2c3440" stroke="#151a21" stroke-width="1" />
        ${labels}
        <text x="${7.6 * G}" y="${5.3 * G}" class="part-title">LOGIC</text>
      </g>`;
  },
};

export const CATALOG = Object.freeze({
  [BOARD_PART.type]: BOARD_PART,
  led,
  resistor,
  pushbutton,
  potentiometer,
  ldr: photoresistor,
  tmp36,
  keypad,
  "seven-segment": sevenSegment,
  "seven-segment-4": fourDigitSegment,
  "rgb-led": rgbLed,
  "dip-switch-8": dipSwitch,
  lcd1602,
  "logic-analyzer": logicAnalyzer,
  // Not in the library yet: it comes with the Lab 8 example circuit.
  breadboard,
});

/** Parts offered in the library panel, in display order. */
export const LIBRARY = Object.freeze(["led", "rgb-led", "resistor", "pushbutton", "potentiometer", "dip-switch-8", "keypad", "ldr", "tmp36", "lcd1602", "seven-segment", "seven-segment-4", "logic-analyzer"]);

/** Library groups, in display order; every library part declares one of them as its category. */
export const LIBRARY_CATEGORIES = Object.freeze(["Outputs", "Inputs", "Passive", "Displays", "Instruments"]);

export function pinOf(type, name) {
  return CATALOG[type]?.pins.find((pin) => pin.name === name) ?? null;
}
