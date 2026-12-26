/*
 * "Check wiring" for one LED: why it is off (or that it is lit), where to look
 * on the circuit, and one next step.
 *
 * It explains the circuit evaluation (netlist.js) and the live pin states of
 * the GPIO model; it decides nothing itself. The order is the order a student
 * can fix things in: the cathode, the anode, then the pin the firmware drives.
 * Only wiring faults can be told without a live reading; `live.reason` says
 * why there is none. The other parts are in check-wiring.js, which uses the
 * helpers here.
 *
 * Pure module — no DOM access.
 */
import { describePin } from "../board-state.js";
import { findPart, splitEndpoint } from "./diagram.js";
import { routeWire, underParts } from "./geometry.js";
import { pluggedPins } from "./netlist.js";

const endpoint = (id, pin) => `${id}:${pin}`;
/** "J3 pin 2" for the board's endpoint "board1:J3.2". */
export const boardPin = (at) => splitEndpoint(at).pin.replace(".", " pin ");
/** A breadboard rail's hole ("TN26") as [side, sign], or null. */
const railOf = (pin) => (/^[TB][PN]\d+$/.test(pin) ? [pin[0] === "T" ? "top" : "bottom", pin[1] === "P" ? "+" : "−"] : null);
/** The holes joined with this one: "bb1:TN" for a rail, "bb1:12f" for f12 to j12. */
export function groupOf(at) {
  const { partId, pin } = splitEndpoint(at);
  return `${partId}:${railOf(pin) ? pin.slice(0, 2) : `${pin.slice(1)}${pin[0] < "f" ? "a" : "f"}`}`;
}
/** "hole f12 of bb1", or "the top − rail of bb1". */
export function holeName(at) {
  const { partId, pin } = splitEndpoint(at);
  const rail = railOf(pin);
  return rail ? `the ${rail.join(" ")} rail of ${partId}` : `hole ${pin} of ${partId}`;
}

function roleOf(at, diagram, catalog) {
  const { partId, pin } = splitEndpoint(at);
  return catalog[findPart(diagram, partId).type].role?.(pin) ?? null;
}

/**
 * Everything `start` is connected to, nearest first: { at, role, wires }, with
 * the wires on the way there. Supply pins end a path (all GND pins are one).
 * `direct`: only what is joined without a resistor in between.
 */
export function reach(start, diagram, catalog, inputs, { direct = false } = {}) {
  const links = new Map();
  const join = (a, b, wire) => {
    for (const [from, to] of [[a, b], [b, a]]) {
      links.set(from, [...(links.get(from) ?? []), { to, wire }]);
    }
  };
  diagram.connections.forEach(([from, to], wire) => join(from, to, wire));
  for (const [pin, hole] of pluggedPins(diagram, catalog)) {
    join(pin, hole, null);
  }
  for (const part of diagram.parts) {
    for (const link of catalog[part.type].links?.(part, inputs) ?? []) {
      if (!direct || link.strength !== "weak") {
        join(endpoint(part.id, link.a), endpoint(part.id, link.b), null);
      }
    }
  }
  const found = [];
  const seen = new Set([start]);
  const queue = [{ at: start, wires: [] }];
  while (queue.length) {
    const { at, wires } = queue.shift();
    const role = roleOf(at, diagram, catalog);
    found.push({ at, role, wires });
    if (role?.kind === "ground" || role?.kind === "power") {
      continue;
    }
    for (const { to, wire } of links.get(at) ?? []) {
      if (!seen.has(to)) {
        seen.add(to);
        queue.push({ at: to, wires: wire === null ? wires : [...wires, wire] });
      }
    }
  }
  return found;
}

/** Half the width in which a press takes the wire and not the hole or pin under it (.wire-hit in workspace.css). */
const WIRE_REACH = 4;
/** How far a hole or pin is from `goal`. One with a wire across it comes after all others: a press there selects that wire. */
function distanceTo(goal, diagram, pinPosition) {
  const lines = diagram.connections.map(([a, b, , routing]) => ({ ends: [a, b], points: routeWire(pinPosition(a), pinPosition(b), routing ?? []) }));
  const near = (v, a, b) => v > Math.min(a, b) - WIRE_REACH && v < Math.max(a, b) + WIRE_REACH;
  return (at) => {
    const { x, y } = pinPosition(at);
    const covered = lines.some(({ ends, points }) => !ends.includes(at) && points.some((p, i) => i > 0 && near(x, points[i - 1].x, p.x) && near(y, points[i - 1].y, p.y)));
    return Math.hypot(x - goal.x, y - goal.y) + (covered ? 1e5 : 0);
  };
}

/**
 * The free end a new wire should start at, as { at, name, label? }: a breadboard rail that nothing feeds, the
 * free end of a resistor already on this side, else the pin itself (`startName`). A pin that is plugged
 * into a breadboard is under its part: the wire then starts at a free hole of the same group, the nearest to `target(at)`,
 * or at the pin when the parts cover all of them.
 */
export function looseEnd(found, start, startName, diagram, catalog, target, pinPosition) {
  const kind = (at) => catalog[findPart(diagram, splitEndpoint(at).partId).type].kind;
  const plugged = new Map(pluggedPins(diagram, catalog));
  const taken = new Set([...plugged.values(), ...diagram.connections.flatMap(([from, to]) => [from, to])]);
  const covered = underParts(diagram.parts, catalog);
  const holes = found.filter(({ at }) => kind(at) === "breadboard" && !taken.has(at) && !covered(pinPosition(at))).map(({ at }) => at);
  /** The free hole of a group that is nearest to where the wire goes. */
  const free = (group) => {
    const candidates = holes.filter((at) => groupOf(at) === group);
    const to = candidates.length ? target(candidates[0]) : null;
    const goal = to && pinPosition(to);
    const far = goal && distanceTo(goal, diagram, pinPosition);
    return goal ? candidates.reduce((best, at) => (far(at) < far(best) ? at : best)) : candidates[0] ?? null;
  };
  const rail = holes.find((at) => railOf(splitEndpoint(at).pin));
  if (rail) {
    return { at: free(groupOf(rail)), name: holeName(rail), label: `${railOf(splitEndpoint(rail).pin)[1]} rail` };
  }
  /** Nothing else is on a pin's hole group. */
  const alone = (at) => {
    const group = groupOf(plugged.get(at));
    return ![...taken].some((other) => other !== plugged.get(at) && kind(other) === "breadboard" && groupOf(other) === group);
  };
  const loose = found.filter(({ at }) => at !== start && !["board", "breadboard"].includes(kind(at)) && !taken.has(at) && (!plugged.has(at) || alone(at))).at(-1)?.at;
  if (loose) {
    const name = `the free end of ${splitEndpoint(loose).partId}`;
    const hole = plugged.has(loose) ? free(groupOf(plugged.get(loose))) : null;
    return hole ? { at: hole, name: `${name} (${holeName(hole)})`, label: "Free end" } : { at: loose, name, label: "Free end" };
  }
  const hole = holes.length ? free(groupOf(holes.at(-1))) : null;
  if (hole) {
    const own = plugged.has(start) && groupOf(plugged.get(start)) === groupOf(hole);
    return { at: hole, name: own ? `${startName} (${holeName(hole)})` : holeName(hole) };
  }
  return { at: start, name: startName };
}

/**
 * The wire that was meant for this side but sits one hole off on the breadboard, as { wire, from, to, pin }: move its end
 * from hole `from` to hole `to`, where the part's `pin` is. Either end can be off: the one at a part of this side (`found`,
 * from reach()), or the one at what this side needs. `fits(found)` tells that. `idle`: pins that nothing uses.
 * Null when there is no such wire, or more than one.
 */
export function wireBeside(found, diagram, catalog, inputs, fits, pinPosition, idle = []) {
  const isHole = (at) => catalog[findPart(diagram, splitEndpoint(at).partId).type].kind === "breadboard";
  const plugged = pluggedPins(diagram, catalog);
  const pinsIn = (group) => plugged.filter(([, hole]) => groupOf(hole) === group).map(([pin]) => pin);
  const ends = diagram.connections.flatMap(([a, b], wire) => [[a, b], [b, a]].filter(([from]) => isHole(from)).map(([from, other]) => ({ wire, from, other, group: groupOf(from) })));
  const taken = new Set([...plugged.map(([, hole]) => hole), ...ends.map(({ from }) => from)]);
  const covered = underParts(diagram.parts, catalog);
  /** The free hole of a group that is nearest to the wire's end now. */
  const freeHole = (group, from) => {
    const [, board, column, half] = /^(.+):(\d+)([af])$/.exec(group);
    const origin = pinPosition(from);
    const far = (at) => Math.hypot(pinPosition(at).x - origin.x, pinPosition(at).y - origin.y);
    return [...(half === "a" ? "abcde" : "fghij")].map((row) => `${board}:${row}${column}`).filter((at) => !taken.has(at) && !covered(pinPosition(at))).sort((a, b) => far(a) - far(b))[0];
  };
  const own = new Set(found.flatMap(({ wires }) => wires));
  const candidates = [];
  for (const group of new Set(found.filter(({ at }) => isHole(at)).map(({ at }) => groupOf(at)))) {
    const [, board, column, half] = /^(.+):(\d+)([af])$/.exec(group) ?? [];
    for (const beside of board ? [-1, 1].map((step) => `${board}:${Number(column) + step}${half}`) : []) {
      const [here, there] = [group, beside].map((name) => ends.filter((end) => end.group === name));
      // A wire beside this side's hole. One that shares its hole with a pin in use may belong to that pin, unless that has another wire.
      const spare = there.length > 1 || pinsIn(beside).every((pin) => idle.includes(pin));
      for (const { wire, from, other } of spare ? there : []) {
        const without = { ...diagram, connections: diagram.connections.filter((_, index) => index !== wire) };
        if (!own.has(wire) && fits(reach(other, without, catalog, inputs))) {
          candidates.push({ wire, from, to: freeHole(group, from), pin: pinsIn(group)[0] });
        }
      }
      // A wire of this side that ends in an empty hole, beside what it should reach.
      const [pin] = pinsIn(beside);
      if (pin && here.length === 1 && own.has(here[0].wire) && !pinsIn(group).length && fits(reach(pin, diagram, catalog, inputs))) {
        candidates.push({ wire: here[0].wire, from: here[0].from, to: freeHole(beside, here[0].from), pin });
      }
    }
  }
  return candidates.length === 1 && candidates[0].to && candidates[0].pin ? candidates[0] : null;
}

/**
 * The nearest place that gives GND, 3.3V or 5V: a free board pin, or a free hole of a breadboard rail that is
 * wired to it. { at, name }: "GND (J2 pin 1)" or "the top − rail of bb1 (GND)".
 */
export function nearestSupply(net, from, diagram, catalog, pinPosition) {
  const gives = (role) => (net === "GND" ? role?.kind === "ground" : role?.kind === "power" && role.net === net);
  const pin = nearestBoardPin(gives, from, diagram, catalog, pinPosition);
  const taken = new Set([...pluggedPins(diagram, catalog).map(([, hole]) => hole), ...diagram.connections.flatMap(([a, b]) => [a, b])]);
  const covered = underParts(diagram.parts, catalog);
  const far = distanceTo(pinPosition(from), diagram, pinPosition);
  const rails = diagram.parts.filter((part) => catalog[part.type].kind === "breadboard").flatMap((part) => ["TP", "TN", "BN", "BP"].flatMap((rail) => {
    const holes = catalog[part.type].pins.filter(({ name }) => name.startsWith(rail)).map(({ name }) => endpoint(part.id, name));
    const levels = reach(holes[0], diagram, catalog, { pressed: new Set() }, { direct: true }).filter(({ role }) => role?.kind === "ground" || role?.kind === "power");
    return levels.length && levels.every(({ role }) => gives(role)) ? holes.filter((at) => !taken.has(at) && !covered(pinPosition(at))) : [];
  }));
  const hole = rails.reduce((best, at) => (best === null || far(at) < far(best) ? at : best), null);
  return hole && (!pin || far(hole) < far(pin)) ? { at: hole, name: `${holeName(hole)} (${net})` } : pin && { at: pin, name: `${net} (${boardPin(pin)})` };
}

/** Where the wire of wireBeside() is now. */
export const besideText = ({ from, pin }) => `It is in ${holeName(from)}, beside ${splitEndpoint(pin).pin} of ${splitEndpoint(pin).partId}. The breadboard does not join the two.`;

/** The nearest board pin with this role, one without a wire if there is any. */
export function nearestBoardPin(matches, from, diagram, catalog, pinPosition) {
  const far = distanceTo(pinPosition(from), diagram, pinPosition);
  const candidates = diagram.parts.filter((part) => catalog[part.type].kind === "board").flatMap((part) =>
    catalog[part.type].pins.filter((pin) => matches(catalog[part.type].role(pin.name))).map((pin) => {
      const at = endpoint(part.id, pin.name);
      const used = diagram.connections.some(([a, b]) => a === at || b === at);
      return { at, score: far(at) + (used ? 1e6 : 0) };
    }));
  return candidates.sort((a, b) => a.score - b.score)[0]?.at ?? null;
}

/** C that writes `level` to a pin, in the course's style: GPIOF->DATA |= (1 << 1); */
const writeCode = (gpio, level) => `GPIO${gpio[1]}->DATA ${level ? `|= (1 << ${gpio[2]})` : `&= ~(1 << ${gpio[2]})`};`;

/**
 * @param id       the LED
 * @param context  {
 *   circuit       the last evaluateCircuit() result
 *   pinStates     GPIO name -> { level, state, drive } from the GPIO model
 *   live          { ok, reason, next }: whether pinStates are the running simulation's, or why not; `halted` when the CPU is
 *   pressed       pushbuttons held
 *   pinPosition   endpoint -> { x, y }, to point at the nearest GND pin
 * }
 * @returns {{
 *   status: "lit" | "wiring" | "pin" | "waiting",
 *   title: string, detail: string, next: string,
 *   pins: { at: string, label: string, tone: "problem"|"path"|"ok" }[],   // to highlight
 *   wires: number[], guide: [string, string] | null,                        // the wire to draw
 * }}
 */
export function checkLed(diagram, catalog, id, { circuit, pinStates, live, pressed, pinPosition }) {
  const anode = endpoint(id, "A");
  const cathode = endpoint(id, "C");
  const inputs = { pressed };
  const fromAnode = reach(anode, diagram, catalog, inputs);
  const fromCathode = reach(cathode, diagram, catalog, inputs);
  const of = (found, kind) => found.filter(({ role }) => role?.kind === kind);
  const isOutput = ({ role }) => pinStates[role.gpio]?.drive === "output";
  const gpioOf = (found) => of(found, "gpio").find(isOutput) ?? of(found, "gpio")[0] ?? null;
  const led = circuit.leds[id];
  const problem = (title, detail, next, { pins, wires = [], guide = null }) => ({ status: "wiring", title, detail, next, pins, wires, guide });

  // The pin to suggest for the anode: one the running firmware drives, else the red LED's.
  const headerPins = diagram.parts.flatMap((part) => (catalog[part.type].kind === "board" ? catalog[part.type].pins.map((pin) => catalog[part.type].role(pin.name)?.gpio) : []));
  const driven = live.ok ? headerPins.find((gpio) => gpio && pinStates[gpio]?.drive === "output") : undefined;
  const suggested = driven ?? "PF1";

  // On a breadboard, also when both legs sit in one group of holes.
  const joined = reach(anode, diagram, catalog, inputs, { direct: true }).find(({ at }) => at === cathode);
  if (joined) {
    return problem(`Both legs of ${id} are joined`, `An LED lights only when a current goes through it, from anode (+) to cathode (−). ${joined.wires.length ? "The marked wires join them." : "The breadboard joins the holes of one group."}`,
      joined.wires.length ? "Remove a marked wire, so that each leg has its own path." : `Move ${id} so that its legs sit in two different groups of holes.`, {
        pins: [{ at: anode, label: "Anode (+)", tone: "problem" }, { at: cathode, label: "Cathode (−)", tone: "problem" }],
        wires: joined.wires,
      });
  }

  // Where each side should get its level from.
  const high = gpioOf(fromAnode) ?? of(fromAnode, "power")[0] ?? null;
  const low = of(fromCathode, "ground")[0] ?? gpioOf(fromCathode);

  if (!high && of(fromAnode, "ground").length && !low) {
    const supply = of(fromCathode, "power")[0];
    if (supply) {
      return backwards(`its cathode (−) is on 3.3 V and its anode (+) on GND`, supply);
    }
  }
  if (!high && of(fromAnode, "ground").length && low?.role.kind === "gpio") {
    return backwards(`its anode (+) is on GND and its cathode (−) on ${low.role.gpio}`, low);
  }
  function backwards(how, other) {
    return problem(`${id} is the wrong way round`, `An LED only lights from anode (+) to cathode (−): ${how}.`, `Swap the two wires at ${id}.`, {
      pins: [{ at: anode, label: "Anode (+)", tone: "problem" }, { at: cathode, label: "Cathode (−)", tone: "problem" }],
      wires: [...new Set([...of(fromAnode, "ground")[0].wires, ...other.wires])],
    });
  }

  for (const side of [
    { start: cathode, found: fromCathode, source: low, name: "cathode (−)", label: "Cathode (−)", wrong: of(fromCathode, "power")[0], matches: (role) => role?.kind === "ground" },
    { start: anode, found: fromAnode, source: high, name: "anode (+)", label: "Anode (+)", wrong: of(fromAnode, "ground")[0], matches: (role) => role?.gpio === suggested },
  ]) {
    if (side.source) {
      continue;
    }
    const ground = side.start === cathode;
    // Wired through a pushbutton that is not pressed.
    const closed = reach(side.start, diagram, catalog, { pressed: { has: () => true } }).find(({ role }) => role?.kind === "gpio" || role?.kind === (ground ? "ground" : "power"));
    if (closed) {
      const button = buttonOnTheWay(side, closed);
      if (button) {
        return problem(`${button} is open`, `The ${side.name} of ${id} is wired through ${button}, which connects only while it is pressed.`, `Run the program, then press and hold ${button} on the circuit.`, {
          pins: [{ at: side.start, label: side.label, tone: "path" }, ...["1", "2"].map((pin) => ({ at: endpoint(button, pin), label: "", tone: "problem" }))],
          wires: closed.wires,
        });
      }
    }
    if (side.wrong) {
      const at = side.wrong.at;
      return problem(`The ${side.name} is on ${ground ? "3.3 V" : "GND"}`, `${id} lights when its cathode (−) is LOW and its anode (+) is HIGH.`,
        ground ? `Move the marked wire from ${boardPin(at)} to a GND pin.` : `Move the marked wire from ${boardPin(at)} (GND) to a GPIO pin, such as ${suggested}.`, {
          pins: [{ at: side.start, label: side.label, tone: "problem" }, { at, label: ground ? "3.3 V" : "GND", tone: "problem" }],
          wires: side.wrong.wires,
        });
    }
    const beside = wireBeside(side.found, diagram, catalog, inputs, (found) => found.some(({ role }) => (ground ? role?.kind === "ground" : role?.kind === "gpio")), pinPosition);
    if (beside) {
      return problem(`The wire of the ${side.name} is one hole off`, besideText(beside),
        `Move that end of the marked wire to ${holeName(beside.to)}.`, {
          pins: [{ at: beside.from, label: "", tone: "problem" }, { at: beside.to, label: "", tone: "path" }],
          wires: [beside.wire],
        });
    }
    const target = (at) => (ground ? nearestSupply("GND", at, diagram, catalog, pinPosition) : { at: nearestBoardPin(side.matches, at, diagram, catalog, pinPosition) });
    const { at: from, name: fromName, label = side.label } = looseEnd(side.found, side.start, `the ${side.name} of ${id}`, diagram, catalog, (at) => target(at)?.at, pinPosition);
    const nearest = target(from);
    const to = nearest?.at ?? null;
    const wired = side.found.some(({ wires }) => wires.length > 0);
    const goal = ground ? nearest?.name : driven ? `${driven}, which your code drives (${to && boardPin(to)})` : `the GPIO pin your code drives, such as ${suggested} (${to && boardPin(to)})`;
    const path = [...new Set(side.found.flatMap(({ wires }) => wires))];
    return problem(
      wired ? `The ${side.name} does not reach ${ground ? "GND" : "a GPIO pin"}` : `The ${side.name} is not connected`,
      ground ? `Current leaves ${id} at its cathode, so the cathode needs a path to GND.` : `${id} lights when a GPIO pin drives its anode HIGH. Put a resistor of 220 Ω or 330 Ω on the way.`,
      `Drag a wire from ${fromName} to ${goal}.`,
      {
        pins: [
          { at: from, label, tone: "problem" },
          ...(to ? [{ at: to, label: ground ? "GND" : suggested, tone: "problem" }] : []),
        ],
        wires: path,
        guide: to ? [from, to] : null,
      },
    );
  }

  function buttonOnTheWay(side, closed) {
    const before = new Set(side.found.map(({ at }) => at));
    return diagram.parts.find((part) => catalog[part.type].kind === "pushbutton" && !pressed.has(part.id)
      && ["1", "2"].some((pin) => before.has(endpoint(part.id, pin)))
      && reach(side.start, diagram, catalog, { pressed: new Set([...pressed, part.id]) }).some(({ at }) => at === closed.at))?.id ?? null;
  }

  // Both sides are wired: what the pins do decides.
  const name = ({ at, role }) => role.gpio ?? (role.kind === "ground" ? "GND" : `${role.net ?? "3.3 V"} (${boardPin(at)})`);
  const path = (tone) => ({
    pins: [
      { at: high.at, label: name(high), tone },
      { at: anode, label: "+", tone },
      { at: cathode, label: "−", tone },
      { at: low.at, label: name(low), tone },
    ],
    wires: [...new Set([...high.wires, ...low.wires])],
    guide: null,
  });
  const mark = (marks, at) => ({ ...marks, pins: marks.pins.map((pin) => (pin.at === at ? { ...pin, tone: "problem" } : pin)) });
  const gpios = [high, low].filter(({ role }) => role.kind === "gpio");

  if (!live.ok) {
    return { status: "waiting", title: "The wiring is correct", detail: `No live reading${gpios.length ? ` of ${gpios.map(name).join(" and ")}` : ""}: ${live.reason}.`, next: live.next, ...path("path") };
  }
  const halted = live.halted ? " The CPU is halted, so it stays like this until you resume." : "";
  if (led?.on) {
    return {
      status: "lit",
      title: `${id} is lit`,
      detail: led.share === undefined
        ? `${name(high)} is HIGH and the cathode is on ${name(low)}${low.role.kind === "gpio" ? ", which is LOW" : ""}.${halted}`
        : `A PWM signal switches it on and off too fast to see: the longer it is on in each period, the brighter it looks.${halted}`,
      next: led.warning ? `Add a 220 Ω resistor in series. ${led.warning}` : "Nothing to fix.",
      ...path("ok"),
    };
  }
  for (const [source, wanted] of [[high, 1], [low, 0]]) {
    const { gpio } = source.role;
    if (!gpio) {
      continue;
    }
    const state = pinStates[gpio];
    const marks = mark(path("path"), source.at);
    if (!state) {
      return { status: "waiting", title: "The wiring is correct", detail: `No live reading of ${gpio}: the simulator has not reported this pin yet.`, next: "Wait a moment; this check updates by itself.", ...marks };
    }
    const { label, detail } = describePin({ pins: pinStates }, gpio);
    if (state.drive === "conflict") {
      return {
        status: "pin",
        title: `${gpio} is driven from two sides`,
        detail: `Your code drives ${gpio}, and the circuit drives it to the other level.${halted}`,
        next: `Remove the wire that ties ${gpio} to a supply, a button, or another output.`,
        ...marks,
      };
    }
    if (state.drive !== "output") {
      return {
        status: "pin",
        title: `The wiring is correct, but ${gpio} is not an output`,
        detail: `Live reading: ${gpio} is ${label} (${detail}). ${id} needs ${gpio} to be a digital output.${halted}`,
        next: `In your code, enable the clock of port ${gpio[1]}, then set bit ${gpio[2]} in GPIO${gpio[1]}->DIR and GPIO${gpio[1]}->DEN.`,
        ...marks,
      };
    }
    if (state.level !== wanted) {
      return {
        status: "pin",
        title: `The wiring is correct, but ${gpio} is ${label}`,
        detail: `Live reading: ${gpio} is ${label} (${detail}). ${id} lights when ${gpio} is ${wanted ? "HIGH" : "LOW"}.${halted}`,
        next: `In your code, set ${gpio} ${wanted ? "HIGH" : "LOW"}, for example: ${writeCode(gpio, wanted)}`,
        ...marks,
      };
    }
  }
  return { status: "wiring", title: `${id} is off`, detail: circuit.errors[0] ?? `The circuit model says: ${led?.reason ?? "not evaluated"}.`, next: "Follow the marked wires: something else is connected to them.", ...path("problem") };
}
