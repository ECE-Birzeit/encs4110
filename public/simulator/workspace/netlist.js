/*
 * Logic-level circuit evaluation for wired external parts (decision D-012:
 * logical electrical model, not SPICE).
 *
 * Nets are built from wires plus each part's internal connections:
 *   - strong links: wires, closed pushbuttons, board-internal shorts
 *     (all GND pins, R9/R10 between PD0-PB6 and PD1-PB7), breadboard strips,
 *     and pins plugged into a breadboard hole (pluggedPins)
 *   - weak links:   resistors (pass a logic level, but lose to a strong one)
 *
 * Inputs to this module come from the simulator: the resolved state of each
 * TM4C123 pin as reported by the Renode GPIO model. Outputs are
 *   - which external LEDs (and segments of a 7-segment display, colors of an RGB LED) are lit, and why, and
 *   - which external levels must be driven onto board GPIO inputs.
 * The browser applies the latter through the orchestrator's input API, so
 * firmware sees them through the real GPIO model.
 *
 * Board GPIOs joined through a held keypad key or an ON DIP switch are the exception: the page
 * learns of a GPIO output change only after the simulator has moved on, too
 * late for a loop that drives a row and reads the columns at once. Their
 * groups (`links`) go to the GPIO model, which resolves them as the firmware
 * reads, and the page leaves their GPIO-to-GPIO levels out of `boardInputs`.
 *
 * Pure module — no DOM access.
 */
import { splitEndpoint } from "./diagram.js";
import { partToWorld } from "./geometry.js";

/** A world point as a map key, to 0.01 unit (parts snap to the 9.6-unit grid). */
const spot = ({ x, y }) => `${Math.round(x * 100)},${Math.round(y * 100)}`;

/**
 * Pins plugged into a breadboard: every pin of another part that sits exactly
 * on a hole, as [pin, hole] endpoints ("lcd1:V0", "bb1:j3"). Moving the part
 * off the holes unplugs it. The LaunchPad and breadboards never plug in.
 */
export function pluggedPins(diagram, catalog) {
  const holes = new Map();
  for (const part of diagram.parts) {
    const definition = catalog[part.type];
    if (definition?.kind === "breadboard") {
      for (const pin of definition.pins) {
        holes.set(spot(partToWorld(pin, part, definition.size)), `${part.id}:${pin.name}`);
      }
    }
  }
  const plugged = [];
  if (!holes.size) {
    return plugged;
  }
  for (const part of diagram.parts) {
    const definition = catalog[part.type];
    if (!definition || definition.kind === "breadboard" || definition.kind === "board") {
      continue;
    }
    for (const pin of definition.pins) {
      const hole = holes.get(spot(partToWorld(pin, part, definition.size)));
      if (hole) {
        plugged.push([`${part.id}:${pin.name}`, hole]);
      }
    }
  }
  return plugged;
}

class UnionFind {
  #parent = new Map();

  find(node) {
    if (!this.#parent.has(node)) {
      this.#parent.set(node, node);
    }
    let root = node;
    while (this.#parent.get(root) !== root) {
      root = this.#parent.get(root);
    }
    let current = node;
    while (this.#parent.get(current) !== root) {
      const next = this.#parent.get(current);
      this.#parent.set(current, root);
      current = next;
    }
    return root;
  }

  union(a, b) {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA !== rootB) {
      this.#parent.set(rootA, rootB);
    }
  }

  groups(nodes) {
    const groups = new Map();
    for (const node of nodes) {
      const root = this.find(node);
      if (!groups.has(root)) {
        groups.set(root, []);
      }
      groups.get(root).push(node);
    }
    return groups;
  }
}

const node = (partId, pin) => `${partId}:${pin}`;

/**
 * @param diagram   normalized diagram
 * @param catalog   part catalog: { [type]: { pins, links?(part, inputs), role?(pin) } }
 * @param inputs    { pressed: Set<partId> } — external pushbuttons currently held
 */
export function buildNets(diagram, catalog, inputs = { pressed: new Set() }) {
  const strong = new UnionFind();
  const weak = new UnionFind();
  const nodes = new Set();

  for (const part of diagram.parts) {
    const definition = catalog[part.type];
    for (const pin of definition.pins) {
      nodes.add(node(part.id, pin.name));
      strong.find(node(part.id, pin.name));
      weak.find(node(part.id, pin.name));
    }
    for (const link of definition.links?.(part, inputs) ?? []) {
      const a = node(part.id, link.a);
      const b = node(part.id, link.b);
      weak.union(a, b);
      if (link.strength !== "weak") {
        strong.union(a, b);
      }
    }
  }
  for (const [from, to] of diagram.connections) {
    if (splitEndpoint(from) && splitEndpoint(to)) {
      strong.union(from, to);
      weak.union(from, to);
    }
  }
  for (const [pin, hole] of pluggedPins(diagram, catalog)) {
    strong.union(pin, hole);
    weak.union(pin, hole);
  }
  return { strong, weak, nodes: [...nodes] };
}

/**
 * Classifies what drives a set of nodes.
 * `pinStates` maps GPIO names ("PF1") to { level, drive } from board-state.
 */
function sources(members, diagram, catalog, pinStates, exclude = null, ignoreGpio = false) {
  const found = { high: [], low: [] };
  for (const member of members) {
    if (member === exclude) {
      continue;
    }
    const { partId, pin } = splitEndpoint(member);
    const part = diagram.parts.find((p) => p.id === partId);
    const definition = catalog[part.type];
    const role = definition.role?.(pin);
    if (!role) {
      continue;
    }
    if (role.kind === "power") {
      found.high.push(member);
    } else if (role.kind === "ground") {
      found.low.push(member);
    } else if (role.kind === "gpio" && !ignoreGpio) {
      const state = pinStates[role.gpio];
      if (state?.drive === "output" && state.level === 1) {
        found.high.push(member);
      } else if (state?.drive === "output" && state.level === 0) {
        found.low.push(member);
      }
    }
  }
  return found;
}

function netLevel(nets, member, diagram, catalog, pinStates, exclude, ignoreGpio = false) {
  const strongMembers = membersOf(nets.strong, nets.nodes, member);
  const strongSources = sources(strongMembers, diagram, catalog, pinStates, exclude, ignoreGpio);
  if (strongSources.high.length && strongSources.low.length) {
    return { level: null, strength: "strong", short: true, sources: strongSources };
  }
  if (strongSources.high.length || strongSources.low.length) {
    return { level: strongSources.high.length ? 1 : 0, strength: "strong", short: false, sources: strongSources };
  }
  const weakMembers = membersOf(nets.weak, nets.nodes, member);
  const weakSources = sources(weakMembers, diagram, catalog, pinStates, exclude, ignoreGpio);
  if (weakSources.high.length && weakSources.low.length) {
    return { level: null, strength: "weak", short: false, contention: true, sources: weakSources };
  }
  if (weakSources.high.length || weakSources.low.length) {
    return { level: weakSources.high.length ? 1 : 0, strength: "weak", short: false, sources: weakSources };
  }
  return { level: null, strength: "none", short: false, sources: weakSources };
}

/** Each net's members (in node order), worked out once per build: a breadboard adds 400 nodes. */
const netGroups = new WeakMap();

function membersOf(unionFind, nodes, member) {
  return netGroupsOf(unionFind, nodes).get(unionFind.find(member)) ?? [];
}

/** Parts whose closed contacts join GPIOs for the GPIO model: a held keypad key, an ON DIP switch. */
const SWITCH_KINDS = new Set(["keypad", "dip-switch"]);

/**
 * Board GPIO pins joined through a held keypad key or an ON DIP switch: the pin names of every
 * strong net that joins two or more board GPIOs and passes through a keypad or a DIP switch,
 * as groups for the GPIO model ([["PE1", "PC6"]]), sorted so that equal
 * circuits give equal groups.
 */
export function linkedGpioGroups(diagram, catalog, nets) {
  const groups = [];
  for (const members of netGroupsOf(nets.strong, nets.nodes).values()) {
    const gpios = new Set();
    let switched = false;
    for (const member of members) {
      const { partId, pin } = splitEndpoint(member);
      const definition = catalog[diagram.parts.find((p) => p.id === partId).type];
      switched ||= SWITCH_KINDS.has(definition.kind);
      const role = definition.role?.(pin);
      if (role?.kind === "gpio") {
        gpios.add(role.gpio);
      }
    }
    if (switched && gpios.size >= 2) {
      groups.push([...gpios].sort());
    }
  }
  return groups.sort((a, b) => a[0].localeCompare(b[0]));
}

/** An LED's state from the levels of its anode and cathode nets (netLevel): lit when forward biased. */
function diodeState(anode, cathode) {
  const on = anode.level === 1 && cathode.level === 0;
  let reason;
  if (on) {
    reason = "forward biased";
  } else if (anode.level === null && cathode.level === null) {
    reason = "not connected to a driven net";
  } else if (anode.level !== 1) {
    reason = anode.level === 0 ? "anode is LOW" : "anode is not driven HIGH";
  } else {
    reason = cathode.level === 1 ? "cathode is HIGH" : "cathode is not connected to LOW/GND";
  }
  const entry = { on, reason };
  if (on && anode.strength === "strong" && cathode.strength === "strong") {
    entry.warning = "No series resistor: a real LED would draw excessive current.";
  }
  return entry;
}

function netGroupsOf(unionFind, nodes) {
  if (!netGroups.has(unionFind)) {
    netGroups.set(unionFind, unionFind.groups(nodes));
  }
  return netGroups.get(unionFind);
}

/** A net's fixed sources (power, ground) and the GPIOs on it, strong and weak, as netLevel() weighs them. */
function netDrivers(nets, member, diagram, catalog) {
  const side = (unionFind) => {
    const found = { power: 0, ground: 0, gpios: [] };
    for (const at of membersOf(unionFind, nets.nodes, member)) {
      const { partId, pin } = splitEndpoint(at);
      const role = catalog[diagram.parts.find((p) => p.id === partId).type].role?.(pin);
      if (role?.kind === "power") {
        found.power++;
      } else if (role?.kind === "ground") {
        found.ground++;
      } else if (role?.kind === "gpio") {
        found.gpios.push(role.gpio);
      }
    }
    return found;
  };
  return { strong: side(nets.strong), weak: side(nets.weak) };
}

/** netLevel()'s level (1, 0 or null) of a net from its drivers (netDrivers) and the pin states. */
function driversLevel(drivers, pinStates) {
  for (const side of [drivers.strong, drivers.weak]) {
    let high = side.power;
    let low = side.ground;
    for (const gpio of side.gpios) {
      const state = pinStates[gpio];
      if (state?.drive === "output") {
        high += state.level === 1 ? 1 : 0;
        low += state.level === 0 ? 1 : 0;
      }
    }
    if (high || low) {
      return high && low ? null : high ? 1 : 0;
    }
  }
  return null;
}

/**
 * The lights of the parts marked `multiplexed` (a four-digit display), worked out
 * once per circuit so that they can be read on every pin change: { parts: [{ id,
 * names }], lit(pinStates) } where lit() gives, for each part, a bit mask of its
 * lights lit by evaluateCircuit()'s rule (bit i: names[i]). At most 32 lights a part.
 */
export function compileLights(diagram, catalog, inputs = { pressed: new Set() }) {
  if (!diagram.parts.some((part) => catalog[part.type].multiplexed)) {
    return { parts: [], lit: () => ({}) };
  }
  const nets = buildNets(diagram, catalog, inputs);
  const netIds = new Map(); // a net's root -> index into drivers
  const drivers = [];
  const netOf = (member) => {
    const root = nets.weak.find(member) + "|" + nets.strong.find(member);
    if (!netIds.has(root)) {
      netIds.set(root, drivers.length);
      drivers.push(netDrivers(nets, member, diagram, catalog));
    }
    return netIds.get(root);
  };
  const parts = diagram.parts.filter((part) => catalog[part.type].multiplexed).map((part) => {
    const lights = catalog[part.type].lights(part);
    if (lights.length > 32) {
      throw new Error(`${part.id}: more than 32 lights`);
    }
    return { id: part.id, names: lights.map((light) => light.name), anodes: lights.map((light) => netOf(node(part.id, light.anode))), cathodes: lights.map((light) => netOf(node(part.id, light.cathode))) };
  });
  return {
    parts: parts.map(({ id, names }) => ({ id, names })),
    lit(pinStates) {
      const levels = drivers.map((net) => driversLevel(net, pinStates));
      const masks = {};
      for (const { id, anodes, cathodes } of parts) {
        let mask = 0;
        for (let i = 0; i < anodes.length; i++) {
          if (levels[anodes[i]] === 1 && levels[cathodes[i]] === 0) {
            mask |= 1 << i;
          }
        }
        masks[id] = mask >>> 0;
      }
      return masks;
    },
  };
}

/**
 * Evaluates the circuit for the current simulator pin states.
 *
 * @returns {{
 *   leds: Record<string, { on: boolean, reason: string, warning?: string }>,
 *   lights: Record<string, Record<string, { on: boolean, reason: string, warning?: string }>>, // a 7-segment display's segments, an RGB LED's colors

 *   boardInputs: Record<string, { level: boolean|null, strength: string }>,
 *   links: string[][],   // GPIOs joined through held keypad keys and ON DIP switches (linkedGpioGroups)
 *   errors: string[],
 * }}
 */
export function evaluateCircuit(diagram, catalog, pinStates, inputs = { pressed: new Set() }) {
  const nets = buildNets(diagram, catalog, inputs);
  const links = linkedGpioGroups(diagram, catalog, nets);
  const linked = new Set(links.flat());
  const result = { leds: {}, lights: {}, boardInputs: {}, links, errors: [] };
  const diode = (partId, anodePin, cathodePin) => diodeState(
    netLevel(nets, node(partId, anodePin), diagram, catalog, pinStates),
    netLevel(nets, node(partId, cathodePin), diagram, catalog, pinStates),
  );

  for (const part of diagram.parts) {
    const definition = catalog[part.type];
    if (definition.kind === "led") {
      result.leds[part.id] = diode(part.id, "A", "C");
    } else if (definition.lights) {
      // Several LEDs with a common pin (a 7-segment display, an RGB LED): each lights by the LED's rule.
      result.lights[part.id] = Object.fromEntries(definition.lights(part).map(({ name, anode, cathode }) => [name, diode(part.id, anode, cathode)]));
    }
  }

  // External drive onto each board GPIO pin (pushbuttons, pulls, direct ties).
  for (const part of diagram.parts) {
    const definition = catalog[part.type];
    if (definition.kind !== "board") {
      continue;
    }
    for (const pin of definition.pins) {
      const role = definition.role(pin.name);
      if (role?.kind !== "gpio") {
        continue;
      }
      const member = node(part.id, pin.name);
      // Only external connections count: ignore the pin's own output. The GPIO model
      // resolves the outputs of linked GPIOs itself (links), so they don't count here.
      const level = netLevel(nets, member, diagram, catalog, pinStates, member, linked.has(role.gpio));
      if (level.short) {
        result.errors.push(`Short circuit on the net of ${pin.name} (${role.gpio}): HIGH and LOW are tied together.`);
      }
      const externallyDriven = level.level !== null && (level.sources.high.length + level.sources.low.length) > 0;
      const previous = result.boardInputs[role.gpio];
      // A GPIO may appear on several header pins (and R9/R10 shorts); keep the strongest.
      if (!previous || (externallyDriven && previous.level === null) || (level.strength === "strong" && previous.strength !== "strong")) {
        result.boardInputs[role.gpio] = externallyDriven
          ? { level: level.level === 1, strength: level.strength }
          : { level: null, strength: "none" };
      }
    }
  }
  return result;
}
