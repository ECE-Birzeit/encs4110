/*
 * Analog evaluation for wired potentiometers (decision D-033).
 *
 * A potentiometer is an ideal voltage divider: its wiper (SIG) sits at
 * V(GND end) + (V(VCC end) - V(GND end)) * position. End voltages come from
 * the board supply pins wired to them (3.3V, 5V, GND). The wiper voltage is
 * applied to every ADC-capable board GPIO (AIN0-AIN11) directly wired to it;
 * the ADC model in Renode then converts it when the firmware samples. The
 * voltage on an LCD1602's V0, from a wiper, a supply or GND, sets its
 * contrast (lcd.js). A joystick is two such potentiometers that share their
 * ends: its axes are evaluated as the wipers "joy1 VRx" and "joy1 VRy".
 *
 * A TMP36 is a source of its own: Vout = 0.5 V + 10 mV/°C while +Vs (2.7-5.5 V)
 * and GND are wired. A photoresistor (LDR) is a resistance set by its light,
 * and the network of resistors it is part of is solved node by node (nodal
 * analysis), with the supply and GND pins, knob wipers and TMP36 outputs as
 * known voltages: the voltage of every ADC pin on that network goes to the
 * ADC model, so a divider of an LDR and a resistor reads as on the bench.
 *
 * Not modeled: loading by the ADC input, resistor networks without an LDR (a
 * knob is an ideal divider whatever is wired to its wiper), and voltages on
 * nets driven by GPIO outputs (logic levels are not analog sources here).
 * Pure module — no DOM access.
 */
import { ANALOG_INPUTS } from "../board-state.js";
import { splitEndpoint } from "./diagram.js";
import { SUPPLY_VOLTS, buildNets } from "./netlist.js";
import { JOYSTICK_AXES, LUX_LIMITS, TMP36_LIMITS, formatLux, formatOhms, parseOhms, stickPosition } from "./parts.js";

export { SUPPLY_VOLTS };
export const ADC_FULL_SCALE_VOLTS = 3.3;

/** A GL5528-type photoresistor: about 10 kΩ at 10 lux, R ∝ lux^-γ, at most 1 MΩ (dark). */
export const LDR_MODEL = Object.freeze({ ohmsAt10Lux: 10_000, gamma: 0.7, darkOhms: 1_000_000 });

/** The photoresistor's resistance at this light (lux). */
export function ldrOhms(lux) {
  const value = Number(lux);
  return value > 0 ? Math.min(LDR_MODEL.darkOhms, LDR_MODEL.ohmsAt10Lux * (value / 10) ** -LDR_MODEL.gamma) : LDR_MODEL.darkOhms;
}

const millivolts = (volts) => Math.round(volts * 1000) / 1000;

/** The TMP36's output at this temperature (°C), inside its rated range, to the millivolt. */
export function tmp36Volts(celsius) {
  return millivolts(0.5 + 0.01 * Math.min(TMP36_LIMITS.max, Math.max(TMP36_LIMITS.min, celsius)));
}

function attrNumber(part, key, fallback) {
  const value = Number(part.attrs?.[key] ?? fallback);
  return Number.isFinite(value) ? value : fallback;
}

/** Clamps a potentiometer position attribute to 0-100 (%). */
export function potPosition(part) {
  const value = Number(part.attrs?.position ?? 50);
  return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 50;
}

/** A part's wipers: { name, pin, position }. A potentiometer's is named by its part ("pot1"), a joystick's with the pin too ("joy1 VRx"). */
function wipersOf(part, catalog) {
  const kind = catalog[part.type]?.kind;
  if (kind === "potentiometer") {
    return [{ name: part.id, pin: "SIG", position: potPosition(part) }];
  }
  return kind === "joystick" ? Object.entries(JOYSTICK_AXES).map(([pin, axis]) => ({ name: `${part.id} ${pin}`, pin, position: stickPosition(part)[axis] })) : [];
}

/** The part and the pin of a wiper's name: "pot1" is pot1's SIG, "joy1 VRx" is joy1's VRx. */
function wiperAt(name) {
  const [partId, pin = "SIG"] = name.split(" ");
  return { partId, pin };
}

function netInfo(nets, diagram, catalog, member) {
  const root = nets.strong.find(member);
  const info = { volts: [], gpios: [], pots: [], lcds: [] };
  for (const other of nets.nodes) {
    if (other === member || nets.strong.find(other) !== root) {
      continue;
    }
    const { partId, pin } = splitEndpoint(other);
    const part = diagram.parts.find((p) => p.id === partId);
    const definition = catalog[part.type];
    const role = definition.role?.(pin);
    if (role?.kind === "power" && SUPPLY_VOLTS[role.net] !== undefined) {
      info.volts.push(SUPPLY_VOLTS[role.net]);
    } else if (role?.kind === "ground") {
      info.volts.push(0);
    } else if (role?.kind === "gpio") {
      info.gpios.push(role.gpio);
    } else if (definition.kind === "potentiometer" && pin === "SIG") {
      info.pots.push(partId);
    } else if (definition.kind === "joystick" && JOYSTICK_AXES[pin]) {
      info.pots.push(`${partId} ${pin}`);
    } else if (definition.kind === "lcd1602" && pin === "V0") {
      info.lcds.push(partId);
    }
  }
  return info;
}

function endVoltage(info) {
  const distinct = [...new Set(info.volts)];
  if (distinct.length === 1) {
    return { volts: distinct[0] };
  }
  if (distinct.length > 1) {
    return { volts: null, error: "tied to two different supplies (short circuit)" };
  }
  return { volts: null };
}

/**
 * `positions` ({ wiper: percent }, by the names in `pots`) stands in for the stored
 * positions while a knob is turned or a joystick tilted, and `values` ({ partId: lux or °C }) for a
 * photoresistor's light or a TMP36's temperature while its slider is dragged.
 * @returns {{
 *   pots: Record<string, { volts: number|null, position: number, reason: string, pins: string[], lcds: string[] }>,   // "pot1", "joy1 VRx", "joy1 VRy"
 *   supplies: Record<string, { volts: number|null, ground: number|null }>,   // a joystick's VCC and GND, an encoder's + and GND
 *   sensors: Record<string, { kind: "ldr"|"tmp36", value: number, volts: number|null, ohms?: number, reason: string, pins: string[], source: string }>,
 *   inputs: Record<string, number>,   // AIN-capable GPIO -> volts
 *   v0: Record<string, { volts: number|null, open: boolean, pot: string|null }>,   // each LCD's contrast pin
 *   errors: string[], notes: string[],
 * }}
 */
export function evaluateAnalog(diagram, catalog, { positions = {}, values = {} } = {}) {
  const nets = buildNets(diagram, catalog);
  const result = { pots: {}, supplies: {}, sensors: {}, inputs: {}, v0: {}, errors: [], notes: [] };
  const sources = new Map(); // gpio -> pot ids

  for (const part of diagram.parts) {
    if (catalog[part.type]?.kind === "encoder") {
      const [supply, ground] = ["+", "GND"].map((pin) => endVoltage(netInfo(nets, diagram, catalog, `${part.id}:${pin}`)).volts);
      result.supplies[part.id] = { volts: supply, ground };
    }
    const wipers = wipersOf(part, catalog);
    if (!wipers.length) {
      continue;
    }
    const high = endVoltage(netInfo(nets, diagram, catalog, `${part.id}:VCC`));
    const low = endVoltage(netInfo(nets, diagram, catalog, `${part.id}:GND`));
    for (const [end, info] of [["VCC", high], ["GND", low]]) {
      if (info.error) {
        result.errors.push(`${part.id} ${end} is ${info.error}.`);
      }
    }
    if (catalog[part.type].kind === "joystick") {
      result.supplies[part.id] = { volts: high.volts, ground: low.volts };
    }
    for (const wiper of wipers) {
      evaluateWiper(wiper, high, low);
    }
  }
  function evaluateWiper({ name, pin, position: stored }, high, low) {
    const position = positions[name] ?? stored;
    const wiper = netInfo(nets, diagram, catalog, `${wiperAt(name).partId}:${pin}`);
    const pins = wiper.gpios.filter((gpio) => ANALOG_INPUTS[gpio] !== undefined);
    let volts = null;
    let reason;
    if (high.volts === null || low.volts === null) {
      reason = "connect VCC and GND to board supply pins (3.3V or 5V, and GND)";
    } else {
      volts = Math.round((low.volts + (high.volts - low.volts) * position / 100) * 1000) / 1000;
      reason = `${volts.toFixed(3)} V at ${position}%`;
      // Only a wiper that reaches the MCU's ADC: on an LCD's V0 (a 5 V contrast divider) this is fine.
      if (volts > ADC_FULL_SCALE_VOLTS && pins.length) {
        result.notes.push(`${name} wiper is at ${volts.toFixed(2)} V, above the 3.3 V ADC range; on hardware this can damage the MCU.`);
      }
    }
    for (const gpio of wiper.gpios.filter((g) => ANALOG_INPUTS[g] === undefined)) {
      result.notes.push(`${name} wiper is wired to ${gpio}, which has no ADC input (AIN pins: PE0-PE5, PD0-PD3, PB4-PB5).`);
    }
    if (wiper.volts.length) {
      result.errors.push(`${name} wiper is wired directly to a supply or GND.`);
    }
    if (wiper.pots.length) {
      result.errors.push(`${name} wiper is wired to another potentiometer's wiper.`);
    }
    for (const gpio of pins) {
      sources.set(gpio, [...(sources.get(gpio) ?? []), name]);
      if (volts !== null) {
        result.inputs[gpio] = volts;
      }
    }
    result.pots[name] = { volts, position, reason, pins, lcds: wiper.lcds };
  }
  for (const part of diagram.parts) {
    if (catalog[part.type]?.kind === "lcd1602") {
      result.v0[part.id] = contrastPin(nets, diagram, catalog, part.id, result.pots);
    }
  }
  evaluateTmp36s(diagram, catalog, nets, values, result, sources);
  solveLdrNetworks(diagram, catalog, nets, values, result, sources);
  for (const [gpio, ids] of sources) {
    if (ids.length > 1) {
      const pots = ids.every((id) => result.pots[id]);
      result.errors.push(`${gpio} is driven by several ${pots ? "potentiometers" : "analog sources"} (${ids.join(", ")}).`);
      delete result.inputs[gpio];
    }
  }
  return result;
}

/**
 * What sets the voltage on an LCD's V0: a supply or GND wired to it, a knob's wiper (`pot`), or either through a
 * resistor (V0 draws next to no current). A knob with one end wired passes that end's voltage. `open`: nothing does.
 * `volts` is null when it is open, or not known (a GPIO, a divider of resistors, two sources).
 */
function contrastPin(nets, diagram, catalog, id, pots) {
  const known = (volts, pot = null) => ({ volts, open: false, pot });
  for (const wired of [nets, { ...nets, strong: nets.weak }]) { // direct wires first, then through resistors
    const { volts, gpios, pots: wipers } = netInfo(wired, diagram, catalog, `${id}:V0`);
    const levels = [...new Set(volts)];
    if (levels.length + wipers.length > 1) {
      return known(null);
    }
    if (levels.length) {
      return known(levels[0]); // also with a GPIO on it, such as RW's on GND
    }
    if (gpios.length) {
      return known(null);
    }
    if (wipers.length) {
      const [pot] = wipers;
      const ends = ["VCC", "GND"].map((end) => endVoltage(netInfo(nets, diagram, catalog, `${wiperAt(pot).partId}:${end}`)).volts);
      const end = pots[pot].volts ?? ends[0] ?? ends[1];
      return end === null ? { volts: null, open: true, pot } : known(end, pot);
    }
  }
  return { volts: null, open: true, pot: null };
}

/** TMP36 sensors: Vout = 0.5 V + 10 mV/°C on every ADC pin wired to it, while +Vs and GND are wired. */
function evaluateTmp36s(diagram, catalog, nets, values, result, sources) {
  for (const part of diagram.parts) {
    if (catalog[part.type]?.kind !== "tmp36") {
      continue;
    }
    const celsius = values[part.id] ?? attrNumber(part, "celsius", TMP36_LIMITS.default);
    const supply = endVoltage(netInfo(nets, diagram, catalog, `${part.id}:VS`));
    const ground = endVoltage(netInfo(nets, diagram, catalog, `${part.id}:GND`));
    const out = netInfo(nets, diagram, catalog, `${part.id}:VOUT`);
    for (const [end, info] of [["+Vs", supply], ["GND", ground]]) {
      if (info.error) {
        result.errors.push(`${part.id} ${end} is ${info.error}.`);
      }
    }
    let volts = null;
    let reason;
    if (supply.volts === null || ground.volts === null) {
      reason = "connect +Vs to 3.3V and GND to GND";
    } else if (supply.volts === 0 && ground.volts > 0) {
      reason = "+Vs and GND are swapped";
      result.errors.push(`${part.id}: +Vs and GND are swapped. A real TMP36 gets hot: turn it round.`);
    } else if (ground.volts !== 0 || supply.volts < 2.7) {
      reason = "+Vs needs 2.7-5.5 V (3.3V or 5V) and GND 0 V";
    } else {
      volts = tmp36Volts(celsius);
      reason = `${volts.toFixed(3)} V at ${celsius} °C`;
    }
    if (out.volts.length) {
      result.errors.push(`${part.id} Vout is wired directly to a supply or GND.`);
    }
    for (const gpio of out.gpios.filter((g) => ANALOG_INPUTS[g] === undefined)) {
      result.notes.push(`${part.id} Vout is wired to ${gpio}, which has no ADC input (AIN pins: PE0-PE5, PD0-PD3, PB4-PB5).`);
    }
    const pins = out.gpios.filter((gpio) => ANALOG_INPUTS[gpio] !== undefined);
    for (const gpio of pins) {
      sources.set(gpio, [...(sources.get(gpio) ?? []), part.id]);
      if (volts !== null) {
        result.inputs[gpio] = volts;
      }
    }
    result.sensors[part.id] = { kind: "tmp36", value: celsius, volts, reason, pins, source: part.id };
  }
}

/**
 * The networks of resistors that a photoresistor is part of, solved for the
 * voltage of each net (nodal analysis: at every net of unknown voltage, the
 * currents through its resistors add up to zero).
 */
function solveLdrNetworks(diagram, catalog, nets, values, result, sources) {
  const ldrs = diagram.parts.filter((part) => catalog[part.type]?.kind === "ldr");
  if (!ldrs.length) {
    return;
  }
  const net = (endpoint) => nets.strong.find(endpoint);
  // What is on each net: supply and GND pins, ADC-capable GPIOs.
  const info = new Map();
  for (const node of nets.nodes) {
    const root = net(node);
    if (!info.has(root)) {
      info.set(root, { volts: [], gpios: [] });
    }
    const { partId, pin } = splitEndpoint(node);
    const role = catalog[diagram.parts.find((p) => p.id === partId).type].role?.(pin);
    if (role?.kind === "power" && SUPPLY_VOLTS[role.net] !== undefined) {
      info.get(root).volts.push(SUPPLY_VOLTS[role.net]);
    } else if (role?.kind === "ground") {
      info.get(root).volts.push(0);
    } else if (role?.kind === "gpio") {
      info.get(root).gpios.push(role.gpio);
    }
  }
  // Known voltages: supplies and GND, knob wipers (ideal dividers), TMP36 outputs.
  const known = new Map();
  for (const [root, { volts }] of info) {
    const distinct = [...new Set(volts)];
    if (distinct.length === 1) {
      known.set(root, distinct[0]);
    }
  }
  for (const [name, pot] of Object.entries(result.pots)) {
    if (pot.volts !== null) {
      const { partId, pin } = wiperAt(name);
      known.set(net(`${partId}:${pin}`), pot.volts);
    }
  }
  for (const [id, sensor] of Object.entries(result.sensors)) {
    if (sensor.kind === "tmp36" && sensor.volts !== null) {
      known.set(net(`${id}:VOUT`), sensor.volts);
    }
  }
  // The resistances: resistors (their value) and photoresistors (from their light).
  const lux = new Map(ldrs.map((part) => [part.id, values[part.id] ?? attrNumber(part, "lux", LUX_LIMITS.default)]));
  const edges = [];
  for (const part of diagram.parts) {
    const kind = catalog[part.type]?.kind;
    const ohms = kind === "ldr" ? ldrOhms(lux.get(part.id)) : kind === "resistor" ? parseOhms(part.attrs?.value ?? "220") : null;
    const a = net(`${part.id}:1`);
    const b = ohms ? net(`${part.id}:2`) : a;
    if (a !== b) {
      edges.push({ id: part.id, a, b, conductance: 1 / ohms });
    }
  }
  // Networks: nets joined by resistances; only those with a photoresistor are solved.
  const parent = new Map();
  const find = (x) => (parent.get(x) ?? x) === x ? x : find(parent.get(x));
  for (const { a, b } of edges) {
    parent.set(find(a), find(b));
  }
  const solved = new Map(); // net -> volts
  const networks = new Map(); // network -> { nets, ldrs }
  for (const { id, a, b } of edges) {
    const key = find(a);
    if (!networks.has(key)) {
      networks.set(key, { nets: new Set(), ldrs: [] });
    }
    const network = networks.get(key);
    network.nets.add(a).add(b);
    if (lux.has(id)) {
      network.ldrs.push(id);
    }
  }
  for (const network of networks.values()) {
    if (!network.ldrs.length) {
      continue;
    }
    const mine = edges.filter(({ a }) => network.nets.has(a));
    // Nets that no known voltage reaches through the resistances float: no voltage.
    const reached = new Set([...network.nets].filter((n) => known.has(n)));
    for (let grew = true; grew;) {
      grew = false;
      for (const { a, b } of mine) {
        if (reached.has(a) !== reached.has(b)) {
          reached.add(a).add(b);
          grew = true;
        }
      }
    }
    const unknown = [...network.nets].filter((n) => reached.has(n) && !known.has(n));
    const index = new Map(unknown.map((n, i) => [n, i]));
    const matrix = unknown.map(() => new Array(unknown.length + 1).fill(0));
    for (const { a, b, conductance } of mine) {
      for (const [here, there] of [[a, b], [b, a]]) {
        const row = index.get(here);
        if (row === undefined) {
          continue;
        }
        matrix[row][row] += conductance;
        if (index.has(there)) {
          matrix[row][index.get(there)] -= conductance;
        } else if (known.has(there)) {
          matrix[row][unknown.length] += conductance * known.get(there);
        }
      }
    }
    const volts = gaussian(matrix);
    unknown.forEach((n, i) => solved.set(n, millivolts(volts[i])));
    // Every ADC pin on a net of unknown voltage gets that voltage; one source per network.
    const source = network.ldrs.join("+");
    const pins = [];
    for (const n of unknown) {
      for (const gpio of info.get(n)?.gpios ?? []) {
        if (ANALOG_INPUTS[gpio] === undefined) {
          continue;
        }
        pins.push(gpio);
        sources.set(gpio, [...(sources.get(gpio) ?? []), source]);
        result.inputs[gpio] = solved.get(n);
      }
    }
    for (const id of network.ldrs) {
      const ohms = ldrOhms(lux.get(id));
      const at = `${formatOhms(String(Number(ohms.toPrecision(2))))} at ${formatLux(lux.get(id))}`;
      const alone = mine.length === network.ldrs.length; // no resistor in its network
      const reason = !reached.size
        ? `${at}; ${alone ? "wire it with a resistor as a divider between 3.3V and GND" : "connect the divider to 3.3V and GND"}`
        : pins.length
          ? `${at} → ${pins.map((gpio) => `${gpio} ${result.inputs[gpio].toFixed(3)} V`).join(", ")}`
          : `${at}; wire the divider's middle to an ADC pin (PE0-PE5, PD0-PD3, PB4-PB5)`;
      result.sensors[id] = { kind: "ldr", value: lux.get(id), ohms, volts: pins.length ? result.inputs[pins[0]] : null, reason, pins, source };
    }
  }
  // A photoresistor that is in no network (one leg or both unwired).
  for (const part of ldrs) {
    if (!result.sensors[part.id]) {
      const ohms = ldrOhms(lux.get(part.id));
      result.sensors[part.id] = {
        kind: "ldr", value: lux.get(part.id), ohms, volts: null, pins: [], source: part.id,
        reason: `${formatOhms(String(Number(ohms.toPrecision(2))))} at ${formatLux(lux.get(part.id))}; wire it with a resistor as a divider between 3.3V and GND`,
      };
    }
  }
}

/** Solves the linear system in `matrix` (each row: coefficients, then the constant) by Gaussian elimination. */
function gaussian(matrix) {
  const n = matrix.length;
  for (let column = 0; column < n; column++) {
    let pivot = column;
    for (let row = column + 1; row < n; row++) {
      if (Math.abs(matrix[row][column]) > Math.abs(matrix[pivot][column])) {
        pivot = row;
      }
    }
    [matrix[column], matrix[pivot]] = [matrix[pivot], matrix[column]];
    for (let row = column + 1; row < n; row++) {
      const factor = matrix[row][column] / matrix[column][column];
      for (let k = column; k <= n; k++) {
        matrix[row][k] -= factor * matrix[column][k];
      }
    }
  }
  const x = new Array(n).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    let sum = matrix[row][n];
    for (let k = row + 1; k < n; k++) {
      sum -= matrix[row][k] * x[k];
    }
    x[row] = sum / matrix[row][row];
  }
  return x;
}

/**
 * How the analog source of an ADC-capable pin is presented (pin table row and
 * board pin tooltip share this, so they cannot disagree). `analog` is an
 * evaluateAnalog() result; `applied` is true only when this voltage has been
 * sent to the running simulator. The voltage is the circuit model's ideal
 * divider value, not a measurement. Returns null when the pin has no ADC
 * input or no potentiometer wiper is wired to it (digital reporting applies).
 */
export function describeAnalogInput(gpio, analog, { applied = false } = {}) {
  const channel = ANALOG_INPUTS[gpio];
  if (channel === undefined) {
    return null;
  }
  const pots = Object.keys(analog.pots).filter((id) => analog.pots[id].pins.includes(gpio));
  const sensors = [...new Set(Object.values(analog.sensors ?? {}).filter((sensor) => sensor.pins.includes(gpio)).map((sensor) => sensor.source))];
  if (sensors.length) {
    return describeSensorInput(gpio, `AIN${channel}`, analog, [...pots, ...sensors], applied);
  }
  if (!pots.length) {
    return null;
  }
  const ain = `AIN${channel}`;
  if (pots.length > 1) {
    return {
      level: "CONFLICT",
      detail: `${pots.join(", ")} → ${ain}`,
      tooltip: `Analog: ${ain} is wired to several potentiometer wipers (${pots.join(", ")}); no voltage is applied`,
    };
  }
  const [id] = pots;
  const volts = analog.inputs[gpio];
  if (volts === undefined) {
    return {
      level: "NO SOURCE",
      detail: `${id} → ${ain}, VCC/GND open`,
      tooltip: `Analog: ${id} drives ${ain}, but its VCC/GND are not wired to supply pins, so no voltage is applied`,
    };
  }
  const over = volts > ADC_FULL_SCALE_VOLTS;
  return {
    level: `${volts.toFixed(3)} V`,
    detail: `${id} → ${ain}${applied ? "" : " (on Run)"}${over ? ", over 3.3 V" : ""}`,
    tooltip: `Analog: ${volts.toFixed(3)} V from ${id} on ${ain} (circuit model, ideal divider), ` +
      `${applied ? "applied to the simulated ADC" : "applied when the simulation runs"}` +
      `${over ? "; above the 3.3 V ADC range (reads full scale; can damage hardware)" : ""}`,
  };
}

/** describeAnalogInput() for a pin on a photoresistor divider or a TMP36's Vout. */
function describeSensorInput(gpio, ain, analog, sources, applied) {
  if (sources.length > 1) {
    return {
      level: "CONFLICT",
      detail: `${sources.join(", ")} → ${ain}`,
      tooltip: `Analog: ${ain} is wired to several analog sources (${sources.join(", ")}); no voltage is applied`,
    };
  }
  const [source] = sources;
  const sensor = Object.values(analog.sensors).find((s) => s.source === source);
  const what = sensor.kind === "tmp36" ? `TMP36 at ${sensor.value} °C` : `divider with ${source} at ${formatLux(sensor.value)}`;
  const volts = analog.inputs[gpio];
  if (volts === undefined) {
    return {
      level: "NO SOURCE",
      detail: `${source} → ${ain}, not powered`,
      tooltip: `Analog: ${source} drives ${ain}, but no voltage is applied: ${sensor.reason}`,
    };
  }
  return {
    level: `${volts.toFixed(3)} V`,
    detail: `${source} → ${ain}${applied ? "" : " (on Run)"}`,
    tooltip: `Analog: ${volts.toFixed(3)} V from ${source} on ${ain} (circuit model, ${what}), ` +
      `${applied ? "applied to the simulated ADC" : "applied when the simulation runs"}`,
  };
}
