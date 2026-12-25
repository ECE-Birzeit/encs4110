/*
 * Interactive circuit workspace (DOM/SVG).
 *
 * Rendering and interaction only: the diagram model (diagram.js), geometry
 * (geometry.js), and electrical evaluation (netlist.js) are separate pure
 * modules. Simulator-derived state reaches the view through `getPartState`
 * and `getPinInfo` callbacks — the canvas never invents hardware state.
 */
import {
  GRID,
  autoRoute,
  clientToWorld,
  editableSegment,
  fitViewBox,
  normalizeRotation,
  panViewBox,
  areaBounds,
  partBounds,
  partToWorld,
  partTransform,
  padCrossings,
  pathData,
  pinApproach,
  pinEscape,
  placeBeside,
  placeInView,
  placementKey,
  pointsToRouting,
  routeWire,
  routingFor,
  simplify,
  snap,
  underParts,
  unionBounds,
  viewBoxShowing,
  zoomViewBox,
} from "./geometry.js";
import { WIRE_COLORS, commands, findPart, nextPartId, sameConnection, splitEndpoint } from "./diagram.js";
import { copyItems, moveParts, pasteItems, removeItems } from "./editing.js";
import { pluggedPins } from "./netlist.js";
import { PIN_REACH_PX, nearestPoint } from "./pin-reach.js";
import { isItemSelected, sanitizeSelection, selectedParts, selectedWires, selectionOf, toggleItem } from "./selection.js";

const SVG_NS = "http://www.w3.org/2000/svg";

/** `bounds` with `margin` added on every side. */
const grown = (bounds, margin) => ({ x: bounds.x - margin, y: bounds.y - margin, width: bounds.width + margin * 2, height: bounds.height + margin * 2 });
/**
 * Screen movement that turns a press into a drag: on a pin, a release on
 * another pin connects; on empty canvas while wiring, the drag pans instead
 * of adding a bend.
 */
const WIRE_DRAG_PX = 4;
/** Screen pixels a press on a knob moves before it turns the knob; less is a click, which selects the part. */
const KNOB_DRAG_PX = 3;

/** A joystick: how far (world units) the pointer drags its stick from the centre to an end. */
const STICK_REACH = 28;
/**
 * The button (SW) under a joystick's stick or an encoder's knob: held still this long it is pressed until it is let go; a
 * shorter click presses it too. No press is shorter than TAP_MS.
 */
const HOLD_MS = 500;
const TAP_MS = 200;
/** This near an encoder's axis (px) the pointer's direction says nothing. */
const DIAL_DEAD_PX = 5;
const WIRE_HEX = {
  green: "#2e9d4e", blue: "#2f6fd6", red: "#d93a3a", black: "#2a2a2a", orange: "#ea8a1d",
  yellow: "#e2c21f", purple: "#8a4fc9", gray: "#8a929c", white: "#e9edf1",
};

function element(name, attributes = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) {
    node.setAttribute(key, String(value));
  }
  parent?.append(node);
  return node;
}

/** "2 parts and 1 wire" style label for history entries. */
function describeCount(parts, wires) {
  const list = [];
  if (parts) {
    list.push(`${parts} part${parts === 1 ? "" : "s"}`);
  }
  if (wires) {
    list.push(`${wires} wire${wires === 1 ? "" : "s"}`);
  }
  return list.join(" and ") || "nothing";
}

/**
 * What a part's body is drawn from (its attributes and simulator state) as a string, so
 * that refreshStates() redraws it only when that changed. Sets and Maps (a keypad's held
 * keys) are written out by their contents: JSON.stringify would write them as {}.
 */
function drawnFrom(part, state) {
  return JSON.stringify([part.attrs ?? null, state], (key, value) =>
    value instanceof Set ? { set: [...value] } : value instanceof Map ? { map: [...value] } : value);
}

/** The pointer's direction from a knob's axis in degrees, clockwise from 12 o'clock; null too near the axis to tell. */
function dialAngle(event, center) {
  const [dx, dy] = [event.clientX - center.x, event.clientY - center.y];
  return Math.hypot(dx, dy) < DIAL_DEAD_PX ? null : (Math.atan2(dx, -dy) * 180) / Math.PI;
}

export class Workspace extends EventTarget {
  #svg;
  #layers;
  #catalog;
  #history;
  #options;
  #viewBox = { x: -60, y: -60, width: 800, height: 600 };
  #selection = null; // see selection.js (single part/wire/component, or a group)
  #clipboard = null; // { parts, connections } from copyItems()
  #lastPaste = null; // { dx, dy } offset of the last paste of this clipboard
  #pasteInPlace = false; // the first paste after a cut goes back to the cut position
  #placedPositions = new Set(); // placementKey()s used by pastes and duplicates (no exact stacking)
  #pastedIds = new Set(); // ids created by pastes of this clipboard (the cascade may overlap them)
  #drawn = new WeakMap(); // part body -> the attributes and state it was last drawn from (refreshStates)
  #gesture = null;
  // { from, path, bends }: the pin the wire in progress starts at, its route as fixed up to the last bend (empty
  // before the first), and the bend points.
  #wireDraft = null;
  #pointer = null; // { clientX, clientY } of the pointer over the canvas, to keep hover feedback current
  #routeObstacles = null; // { pads, bodies, wires } that automatic routes keep clear of; rebuilt after the wires change
  #lastRoute = null; // { key, obstacles, route }: the preview route, reused while the wire end stays put
  #tooltip;
  #knobShown = null; // what #showKnobTooltip wrote last, and where the view was
  #showGrid = true;
  #snapToGrid = true;
  #pressedParts = new Set();
  #tap = null; // { part, timer } while the button of a joystick or an encoder that was let go is still down
  #keyed = null; // the part used or selected last on the drawing: during a run its own `keys` work it
  #heldKeys = new Map(); // key → { part, target } it presses, until it is let go
  #marks = null; // { pins, wires, guide } highlighted by showMarks(), or null
  #initialFitDone = false;
  #hotPin = null; // the pin anchor a press or a wire's end at the pointer would take (#pinAt), marked .is-hot
  #hoverWire = null; // the wire under the pointer, marked .is-hovered with its two end pins (.is-wire-end)
  #pinSpots = null; // [{ node, x, y }]: every pin anchor at its world position, rebuilt with the parts

  /**
   * @param svg        root <svg> element
   * @param tooltip    HTML element used for pin tooltips
   * @param options    { catalog, history, getPartState(part), getPinInfo(part, pin),
   *                     isInteractive(part) -> bool, isLive() -> bool (a simulation runs), onPress(part, pressed, target),
   *                     onKnob(part, position, released), onStick(part, { x, y } | null once it is let go), onTurn(part, steps clockwise),
   *                     getKnobInfo(part) }
   */
  constructor(svg, tooltip, options) {
    super();
    this.#svg = svg;
    this.#tooltip = tooltip;
    this.#catalog = options.catalog;
    this.#history = options.history;
    this.#options = options;
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    svg.setAttribute("tabindex", "0");

    const defs = element("defs", {}, svg);
    const pattern = element("pattern", { id: "grid-minor", width: GRID, height: GRID, patternUnits: "userSpaceOnUse" }, defs);
    element("circle", { cx: 0, cy: 0, r: 0.7, class: "grid-dot" }, pattern);
    const major = element("pattern", { id: "grid-major", width: GRID * 10, height: GRID * 10, patternUnits: "userSpaceOnUse" }, defs);
    element("rect", { width: GRID * 10, height: GRID * 10, fill: "url(#grid-minor)" }, major);
    element("path", { d: `M ${GRID * 10} 0 L 0 0 0 ${GRID * 10}`, class: "grid-line", fill: "none" }, major);

    this.#layers = {
      grid: element("rect", { class: "grid", x: -1e5, y: -1e5, width: 2e5, height: 2e5, fill: "url(#grid-major)" }, svg),
      parts: element("g", { class: "layer-parts" }, svg),
      wires: element("g", { class: "layer-wires" }, svg),
      marks: element("g", { class: "layer-marks" }, svg),
      // Pin anchors sit above wires so a connected pin stays hoverable and wireable.
      anchors: element("g", { class: "layer-anchors" }, svg),
      overlay: element("g", { class: "layer-overlay" }, svg),
    };

    svg.addEventListener("pointerdown", (event) => this.#onPointerDown(event));
    svg.addEventListener("pointermove", (event) => this.#onPointerMove(event));
    svg.addEventListener("pointerup", (event) => this.#onPointerUp(event));
    svg.addEventListener("pointercancel", (event) => this.#onPointerUp(event));
    svg.addEventListener("wheel", (event) => this.#onWheel(event), { passive: false });
    svg.addEventListener("keydown", (event) => this.#onKeyDown(event));
    // Wherever the focus is by then: a key whose end is missed would hold the part for ever.
    window.addEventListener("keyup", (event) => this.#releaseKeys(event.key));
    window.addEventListener("blur", () => this.#releaseKeys());
    svg.addEventListener("pointerleave", () => {
      this.#pointer = null;
      this.#markHotPin(null);
      this.#setHoverWire(null);
      this.#hideTooltip();
    });
    // Fit once the canvas has a real size (it may be 0×0 while the layout
    // settles); afterwards keep the user's view and only re-apply it.
    new ResizeObserver(() => {
      const rect = svg.getBoundingClientRect();
      if (!this.#initialFitDone && rect.width > 0 && rect.height > 0) {
        this.#initialFitDone = true;
        this.fit();
      } else {
        this.#applyViewBox();
      }
    }).observe(svg);

    this.render();
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  get diagram() {
    return this.#history.diagram;
  }

  get selection() {
    return this.#selection;
  }

  get viewBox() {
    return { ...this.#viewBox };
  }

  set showGrid(value) {
    this.#showGrid = Boolean(value);
    this.#layers.grid.style.display = this.#showGrid ? "" : "none";
    this.#emit("view");
  }

  get showGrid() {
    return this.#showGrid;
  }

  set snapToGrid(value) {
    this.#snapToGrid = Boolean(value);
    this.#emit("view");
  }

  get snapToGrid() {
    return this.#snapToGrid;
  }

  /** Executes an editing command through the undo history and re-renders. */
  execute(command) {
    this.#history.execute(command);
    this.#selection = sanitizeSelection(this.#selection, this.diagram);
    this.render();
    this.#emit("change", { label: command.label });
  }

  undo() {
    const command = this.#history.undo();
    if (command) {
      this.#selection = null;
      this.render();
      this.#emit("change", { label: `Undo ${command.label}` });
    }
  }

  redo() {
    const command = this.#history.redo();
    if (command) {
      this.#selection = sanitizeSelection(this.#selection, this.diagram);
      this.render();
      this.#emit("change", { label: `Redo ${command.label}` });
    }
  }

  select(selection) {
    this.#selection = sanitizeSelection(selection, this.diagram);
    this.#keyed = this.#selection?.kind === "part" ? this.#selection.id : null;
    this.#renderSelection();
    this.#emit("select", { selection });
  }

  /**
   * Adds a part from the library: in the middle of the view when that is
   * free, otherwise on the nearest free visible canvas (the same
   * collision-aware placement as paste and duplicate). With no free space in
   * view it goes beside the circuit, and the view pans there at the same zoom.
   * `attrs` replaces the part's default attributes (a chosen resistance).
   */
  addPart(type, attrs = {}) {
    const definition = this.#catalog[type];
    const center = { x: this.#viewBox.x + this.#viewBox.width / 2, y: this.#viewBox.y + this.#viewBox.height / 2 };
    const part = {
      type,
      id: nextPartId(this.diagram, definition.idPrefix),
      left: snap(center.x - definition.size.width / 2),
      top: snap(center.y - definition.size.height / 2),
      rotate: 0,
      attrs: { ...structuredClone(definition.defaultAttrs ?? {}), ...attrs },
    };
    const bounds = this.#boundsOf([part]);
    const obstacles = this.#obstacles(new Set());
    let place = placeInView(bounds, this.#viewBox, { dx: 0, dy: 0 }, { obstacles });
    if (place.crowded) {
      place = { ...placeBeside(bounds, this.#viewBox, obstacles), relocated: true, crowded: false };
    }
    part.left += place.dx;
    part.top += place.dy;
    const view = viewBoxShowing(this.#viewBox, this.#boundsOf([part]));
    const panned = view !== this.#viewBox;
    if (panned) {
      this.#viewBox = view;
      this.#applyViewBox();
    }
    this.execute(commands.addPart(part));
    this.select({ kind: "part", id: part.id });
    this.#reportPlacement("add", { ...place, panned }, 1, 0);
    return part;
  }

  rotateSelection() {
    const part = this.#selectedPart();
    if (part && this.#catalog[part.type].kind !== "board") {
      this.execute(commands.rotatePart(part.id, part.rotate, normalizeRotation(part.rotate + 90)));
    }
  }

  duplicateSelection() {
    if (this.#selection?.kind === "group") {
      const ids = this.#editableParts();
      if (ids.length) {
        const content = copyItems(this.diagram, ids);
        const bounds = this.#boundsOf(content.parts);
        const place = placeInView(bounds, this.#viewBox, { dx: GRID * 3, dy: GRID * 3 }, {
          avoid: this.#placedPositions,
          obstacles: this.#obstacles(new Set(ids)),
        });
        this.#placedPositions.add(placementKey(bounds, place.dx, place.dy));
        this.#pasteContent(content, `Duplicate ${ids.length} parts`, place);
      }
      return;
    }
    const part = this.#selectedPart();
    if (!part || this.#catalog[part.type].kind === "board") {
      return;
    }
    const bounds = this.#boundsOf([part]);
    const place = placeInView(bounds, this.#viewBox, { dx: GRID * 3, dy: GRID * 3 }, {
      avoid: this.#placedPositions,
      obstacles: this.#obstacles(new Set([part.id])),
    });
    this.#placedPositions.add(placementKey(bounds, place.dx, place.dy));
    const copy = {
      ...structuredClone(part),
      id: nextPartId(this.diagram, this.#catalog[part.type].idPrefix),
      left: part.left + place.dx,
      top: part.top + place.dy,
    };
    this.execute(commands.addPart(copy));
    this.select({ kind: "part", id: copy.id });
    this.#reportPlacement("duplicate", place, 1, 0);
  }

  deleteSelection() {
    const selection = this.#selection;
    if (selection?.kind === "part") {
      const part = findPart(this.diagram, selection.id);
      if (part && this.#catalog[part.type].kind !== "board") {
        this.execute(commands.removePart(this.diagram, part.id));
        this.select(null);
      }
    } else if (selection?.kind === "wire" && this.diagram.connections[selection.index]) {
      this.execute(commands.removeConnection(this.diagram, selection.index));
      this.select(null);
    } else if (selection?.kind === "group") {
      const parts = selectedParts(selection);
      const wires = selectedWires(selection);
      const after = removeItems(this.diagram, parts, wires);
      this.execute(commands.setContent(`Delete ${describeCount(parts.length, wires.length)}`, this.diagram, after));
      this.select(null);
    }
  }

  /** Selects every part except the board, and every wire. */
  selectAll() {
    const parts = this.diagram.parts.filter((part) => !this.#isBoard(part.id)).map((part) => part.id);
    this.select(selectionOf(parts, this.diagram.connections.map((_, index) => index)));
  }

  /**
   * Copies the selected parts (not the board) and the wires between them.
   * Returns false when there is nothing to copy.
   */
  copySelection() {
    const ids = this.#editableParts();
    if (!ids.length) {
      return false;
    }
    this.#clipboard = copyItems(this.diagram, ids);
    this.#lastPaste = null;
    this.#pasteInPlace = false;
    this.#placedPositions.clear();
    this.#pastedIds.clear();
    this.#emit("clipboard", { action: "copy", parts: this.#clipboard.parts.length, wires: this.#clipboard.connections.length });
    return true;
  }

  cutSelection() {
    const ids = this.#editableParts();
    if (!this.copySelection()) {
      return;
    }
    this.#pasteInPlace = true; // the first paste after a cut lands where the parts were
    this.execute(commands.setContent(`Cut ${describeCount(ids.length, 0)}`, this.diagram, removeItems(this.diagram, ids, [])));
    this.select(null);
    this.#emit("clipboard", { action: "cut", parts: this.#clipboard.parts.length, wires: this.#clipboard.connections.length });
  }

  /**
   * Pastes the clipboard with fresh ids. Successive pastes cascade by 0.3 in;
   * when that position is not fully visible, the items are placed in the
   * middle of the current view instead (smart paste). The view itself never
   * pans or zooms, and the pasted items stay selected.
   */
  paste() {
    if (!this.#clipboard?.parts.length) {
      return;
    }
    const bounds = this.#boundsOf(this.#clipboard.parts);
    const step = GRID * 3;
    const preferred = this.#pasteInPlace
      ? { dx: 0, dy: 0 }
      : this.#lastPaste
        ? { dx: this.#lastPaste.dx + step, dy: this.#lastPaste.dy + step }
        : { dx: step, dy: step };
    const inPlace = this.#pasteInPlace;
    this.#pasteInPlace = false;
    // The cascade may overlap the copied parts and earlier pastes of this clipboard, nothing else.
    const family = new Set([...this.#clipboard.parts.map((part) => part.id), ...this.#pastedIds]);
    const place = placeInView(bounds, this.#viewBox, preferred, {
      avoid: this.#placedPositions,
      obstacles: this.#obstacles(family),
      inPlace,
    });
    this.#lastPaste = { dx: place.dx, dy: place.dy };
    this.#placedPositions.add(placementKey(bounds, place.dx, place.dy));
    const newIds = this.#pasteContent(this.#clipboard, `Paste ${describeCount(this.#clipboard.parts.length, 0)}`, place);
    for (const id of newIds) {
      this.#pastedIds.add(id);
    }
  }

  /** Moves the selected part(s) by (dx, dy) world units as one undo step; a breadboard takes the parts plugged into it along. */
  nudgeSelection(dx, dy) {
    const selection = this.#selection;
    if (selection?.kind === "part") {
      const part = findPart(this.diagram, selection.id);
      const carried = part ? this.#pluggedInto(part) : [];
      if (carried.length) {
        this.execute(commands.setContent(this.#carryLabel(part, carried), this.diagram, moveParts(this.diagram, [part.id, ...carried], dx, dy)));
      } else if (part) {
        this.execute(commands.movePart(part.id, { left: part.left, top: part.top }, { left: part.left + dx, top: part.top + dy }));
      }
    } else if (selection?.kind === "group") {
      const ids = selectedParts(selection);
      if (ids.length) {
        this.execute(commands.setContent(`Move ${describeCount(ids.length, 0)}`, this.diagram, moveParts(this.diagram, ids, dx, dy)));
      }
    }
  }

  setWireColor(color) {
    const selection = this.#selection;
    if (selection?.kind === "wire" && WIRE_COLORS.includes(color)) {
      this.execute(commands.updateConnection(this.diagram, selection.index, { color }));
    }
  }

  /** World coordinates of a part pin ("partId:pin"), or null. */
  pinPosition(endpoint) {
    const parsed = splitEndpoint(endpoint);
    const part = parsed && findPart(this.diagram, parsed.partId);
    const definition = part && this.#catalog[part.type];
    const pin = definition?.pins.find((p) => p.name === parsed.pin);
    return pin ? partToWorld(pin, part, definition.size) : null;
  }

  /** What the pin `endpoint` ("part:pin") is called in its tooltip: "J1 pin 7 · PB4", "lcd1 · SDA (I²C data)". */
  pinTitle(endpoint) {
    const { partId, pin } = splitEndpoint(endpoint);
    const part = findPart(this.diagram, partId);
    return (part && this.#options.getPinInfo?.(part, pin)?.title) || endpoint;
  }

  /**
   * Highlights pins and wires for an explanation, until the next call; null
   * removes them. `pins`: { at: endpoint, label, tone }, `wires`: connection
   * indices, `guide`: [from, to] endpoints of a wire still to be drawn.
   */
  showMarks(marks) {
    this.#marks = marks;
    this.#renderMarks();
  }

  fit() {
    let bounds = unionBounds(this.diagram.parts.map((part) => partBounds(part, this.#catalog[part.type].size)));
    // A bare board is framed with a workbench to its right (1.6 in), so the first parts added land
    // beside it, next to the J4/J2 headers, not on it, whatever the canvas proportions.
    if (this.diagram.parts.length === 1) {
      bounds = { ...bounds, width: bounds.width + GRID * 16 };
    }
    // The parts with a margin; a wire drawn further out (a loop around the parts) is framed too, a grid square clear.
    bounds = grown(bounds, GRID * 2.5);
    const wires = this.#wireBounds();
    if (wires) {
      bounds = unionBounds([bounds, grown(wires, GRID)]);
    }
    const rect = this.#svg.getBoundingClientRect();
    const aspect = rect.width && rect.height ? rect.width / rect.height : 4 / 3;
    this.#viewBox = fitViewBox(bounds, aspect, 0);
    this.#applyViewBox();
  }

  /** The box every drawn wire lies in, or null without wires. */
  #wireBounds() {
    const points = this.diagram.connections.flatMap((connection) => this.#wirePoints(connection) ?? []);
    return points.length ? unionBounds(points.map(({ x, y }) => ({ x, y, width: 0, height: 0 }))) : null;
  }

  /**
   * Runs a layout change that makes the canvas narrower or wider (the inspector opening or closing)
   * without zooming: the drawing stays where it is on screen, and the canvas only loses or gains room
   * at its right and bottom. Parts that were in view stay in view: the view pans as little as that
   * needs, and zooms out only when they no longer fit at this zoom. A selected part that was cut off
   * at the edge is panned into view.
   */
  keepView(change) {
    const before = this.#svg.getBoundingClientRect();
    const scale = this.zoomLevel;
    change();
    const after = this.#svg.getBoundingClientRect();
    if (!this.#initialFitDone || !before.width || !before.height || !after.width || !after.height
      || (before.width === after.width && before.height === after.height)) {
      return;
    }
    const origin = clientToWorld(this.#viewBox, before, before.left, before.top);
    const right = origin.x + before.width / scale;
    const bottom = origin.y + before.height / scale;
    const shown = this.diagram.parts
      .map((part) => partBounds(part, this.#catalog[part.type].size))
      .filter((b) => b.x >= origin.x && b.y >= origin.y && b.x + b.width <= right && b.y + b.height <= bottom);
    let view = { ...origin, width: after.width / scale, height: after.height / scale };
    if (shown.length) {
      view = viewBoxShowing(view, unionBounds(shown));
    }
    const selected = this.#editableParts().map((id) => findPart(this.diagram, id)).filter(Boolean);
    if (selected.length) {
      const bounds = this.#boundsOf(selected);
      if (bounds.width <= view.width && bounds.height <= view.height) {
        view = viewBoxShowing(view, bounds);
      }
    }
    this.#viewBox = view;
    this.#applyViewBox();
  }

  /** Whether every part and every wire is wholly in view; when not, Fit shows them all. */
  get circuitInView() {
    const rect = this.#svg.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return true;
    }
    const from = clientToWorld(this.#viewBox, rect, rect.left, rect.top);
    const to = clientToWorld(this.#viewBox, rect, rect.right, rect.bottom);
    const wires = this.#wireBounds();
    return [...this.diagram.parts.map((part) => partBounds(part, this.#catalog[part.type].size)), ...(wires ? [wires] : [])]
      .every((b) => b.x >= from.x - 0.5 && b.y >= from.y - 0.5 && b.x + b.width <= to.x + 0.5 && b.y + b.height <= to.y + 0.5);
  }

  resetView() {
    this.fit();
  }

  zoom(factor) {
    const anchor = { x: this.#viewBox.x + this.#viewBox.width / 2, y: this.#viewBox.y + this.#viewBox.height / 2 };
    this.#viewBox = zoomViewBox(this.#viewBox, factor, anchor);
    this.#applyViewBox();
  }

  /** Zoom level relative to 1 world unit = 1 CSS pixel. */
  get zoomLevel() {
    const rect = this.#svg.getBoundingClientRect();
    return rect.width ? Math.min(rect.width / this.#viewBox.width, rect.height / this.#viewBox.height) : 1;
  }

  /** Re-renders parts and wires from the diagram. */
  render() {
    this.#checkDraft();
    this.#renderParts();
    this.#renderWires();
    this.#renderSelection();
    this.#refreshPointer();
  }

  /**
   * Applies new simulator state to part bodies. Parts with an `update`
   * hook are patched in place (keeps hover, focus, and pointer capture);
   * others re-render their body markup, only when their attributes or state
   * changed: while firmware changes pins all the time (a multiplexed display),
   * a button that is redrawn each frame would lose its hover and the press.
   * With `kind`, only the parts of that kind (a turning motor, each frame).
   */
  refreshStates(kind = null) {
    for (const group of this.#layers.parts.querySelectorAll(":scope > .part")) {
      const part = findPart(this.diagram, group.dataset.part);
      if (!part) {
        continue;
      }
      const definition = this.#catalog[part.type];
      if (kind && definition.kind !== kind) {
        continue;
      }
      const state = this.#options.getPartState?.(part) ?? {};
      const body = group.querySelector(":scope > .part-body");
      if (definition.update) {
        definition.update(body, part, state);
      } else {
        const drawn = drawnFrom(part, state);
        if (this.#drawn.get(body) !== drawn) {
          this.#drawn.set(body, drawn);
          body.innerHTML = definition.render(part, state);
        }
      }
    }
    this.#refreshPointer();
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

  #applyViewBox() {
    const { x, y, width, height } = this.#viewBox;
    this.#svg.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
    this.#svg.style.setProperty("--zoom", String(this.zoomLevel));
    this.#updateHitTargets();
    this.#emit("view");
    this.#refreshPointer();
  }

  /**
   * Breadboards are drawn first, under every other part. A hole under another
   * part (a module plugged in on top) gets no anchor: the part covers it, and
   * where a pin is plugged in, that pin's own anchor (drawn later, on top) is
   * the one a click wires.
   */
  #renderParts() {
    const layer = this.#layers.parts;
    layer.replaceChildren();
    this.#layers.anchors.replaceChildren();
    this.#pinSpots = null;
    this.#hotPin = null; // its anchor is gone; the next pointer move marks the new one
    this.#svg.classList.remove("has-hot-pin");
    const breadboard = (part) => this.#catalog[part.type].kind === "breadboard";
    const covered = underParts(this.diagram.parts, this.#catalog);
    for (const part of [...this.diagram.parts.filter(breadboard), ...this.diagram.parts.filter((p) => !breadboard(p))]) {
      const definition = this.#catalog[part.type];
      const state = this.#options.getPartState?.(part) ?? {};
      const group = element("g", {
        class: `part part-${definition.kind}`,
        transform: partTransform(part, definition.size),
        "data-part": part.id,
        "data-type": part.type,
        role: "group",
        "aria-label": `${definition.title} ${part.id}`,
      }, layer);
      element("rect", { class: "part-hitbox", x: 0, y: 0, width: definition.size.width, height: definition.size.height }, group);
      const body = element("g", { class: "part-body" }, group);
      body.innerHTML = definition.render(part, state);
      this.#drawn.set(body, drawnFrom(part, state));
      definition.update?.(body, part, state);
      const anchors = element("g", {
        class: "part-anchors",
        transform: partTransform(part, definition.size),
        "data-part": part.id,
      }, this.#layers.anchors);
      for (const pin of definition.pins) {
        if (breadboard(part) && covered(partToWorld(pin, part, definition.size))) {
          continue;
        }
        element("circle", {
          class: "pin-anchor",
          cx: pin.x,
          cy: pin.y,
          r: this.#anchorRadius(),
          "data-part": part.id,
          "data-pin": pin.name,
        }, anchors);
      }
    }
  }

  /**
   * Pin hit radius in world units: about 7 CSS px on screen, but never
   * below the drawn pad nor large enough to overlap the 0.1 in neighbour.
   */
  #anchorRadius() {
    return Math.min(GRID * 0.48, Math.max(GRID * 0.32, 7 / (this.zoomLevel || 1)));
  }

  #updateHitTargets() {
    const radius = this.#anchorRadius();
    for (const anchor of this.#layers.anchors.querySelectorAll(".pin-anchor")) {
      anchor.setAttribute("r", radius);
    }
  }

  #wirePoints(connection) {
    const from = this.pinPosition(connection[0]);
    const to = this.pinPosition(connection[1]);
    return from && to ? routeWire(from, to, connection[3] ?? []) : null;
  }

  #renderWires() {
    this.#routeObstacles = null;
    const layer = this.#layers.wires;
    layer.replaceChildren();
    this.diagram.connections.forEach((connection, index) => {
      const points = this.#wirePoints(connection);
      if (!points) {
        return;
      }
      const d = pathData(points);
      const group = element("g", { class: "wire", "data-wire": index, "data-from": connection[0], "data-to": connection[1], "data-color": connection[2] }, layer);
      element("path", { class: "wire-hit", d }, group);
      element("path", { class: "wire-casing", d }, group);
      element("path", { class: "wire-core", d, stroke: WIRE_HEX[connection[2]] ?? WIRE_HEX.green }, group);
      for (const point of [points[0], points.at(-1)]) {
        element("circle", { class: "wire-end", cx: point.x, cy: point.y, r: GRID * 0.22, fill: WIRE_HEX[connection[2]] ?? WIRE_HEX.green }, group);
      }
    });
    this.#markHolesUnderWires();
    this.#renderMarks();
  }

  /**
   * A press on a wire over breadboard holes takes the wire: the holes it passes over, but does not end in, get
   * .is-under-wire (workspace.css). While a wire is drawn they are targets like the others. Other pins keep the press.
   */
  #markHolesUnderWires() {
    const boards = this.diagram.parts.filter((part) => this.#catalog[part.type].kind === "breadboard");
    if (!boards.length) {
      return;
    }
    const wires = this.diagram.connections.map((connection) => ({ ends: connection.slice(0, 2), points: this.#wirePoints(connection) })).filter(({ points }) => points);
    for (const board of boards) {
      for (const { node, x, y } of this.#spots().filter((spot) => spot.node.dataset.part === board.id)) {
        const hole = `${board.id}:${node.dataset.pin}`;
        node.classList.toggle("is-under-wire", wires.some(({ ends, points }) => !ends.includes(hole) && padCrossings(points, [{ x, y }], GRID / 4) > 0));
      }
    }
  }

  /** Every pin anchor with its world position. */
  #spots() {
    this.#pinSpots ??= [...this.#layers.anchors.querySelectorAll(".pin-anchor")]
      .map((anchor) => ({ node: anchor, ...this.pinPosition(`${anchor.dataset.part}:${anchor.dataset.pin}`) }))
      .filter((spot) => Number.isFinite(spot.x));
    return this.#pinSpots;
  }

  #renderMarks() {
    const layer = this.#layers.marks;
    layer.replaceChildren();
    if (!this.#marks) {
      return;
    }
    const { pins, wires, guide } = this.#marks;
    const tone = pins.some((pin) => pin.tone === "ok") ? "ok" : "path";
    for (const index of wires) {
      const points = this.diagram.connections[index] && this.#wirePoints(this.diagram.connections[index]);
      if (points) {
        element("path", { class: "mark-wire", "data-tone": tone, "data-wire": index, d: pathData(points) }, layer);
      }
    }
    const ends = guide?.map((at) => this.pinPosition(at));
    if (ends?.every(Boolean)) {
      element("path", { class: "mark-guide", d: pathData(ends) }, layer);
    }
    const spots = pins.map(({ at }) => this.pinPosition(at)).filter(Boolean);
    for (const { at, label, tone: pinTone } of pins) {
      const point = this.pinPosition(at);
      if (point) {
        element("circle", { class: "mark-pin", "data-tone": pinTone, "data-at": at, cx: point.x, cy: point.y, r: GRID * 0.62 }, layer);
        if (label) {
          // Beside the pin, on the side where its part ends, so that neighbouring pins stay readable.
          const part = findPart(this.diagram, splitEndpoint(at).partId);
          const { x, width } = partBounds(part, this.#catalog[part.type].size);
          const outside = point.x < x + width / 2;
          // Not over another marked pin of the same row (an LCD's): then on its other side, or not at all, since the part prints its pins' names.
          const covers = (toLeft) => spots.some((spot) => Math.abs(spot.y - point.y) < GRID / 2 && (toLeft ? point.x - spot.x : spot.x - point.x) > 0 && Math.abs(spot.x - point.x) < GRID * (1.5 + 0.55 * label.length));
          const left = covers(outside) ? !outside : outside;
          if (covers(left)) {
            continue;
          }
          const place = { x: point.x + GRID * (left ? -0.9 : 0.9), y: point.y + GRID * 0.35, "text-anchor": left ? "end" : "start" };
          element("text", { class: "mark-label", "data-tone": pinTone, ...place }, layer).textContent = label;
        }
      }
    }
  }

  #renderSelection() {
    for (const node of this.#svg.querySelectorAll(".is-selected")) {
      node.classList.remove("is-selected");
    }
    const selection = this.#selection;
    if (selection?.kind === "component") {
      this.#svg.querySelector(`.part[data-part="${CSS.escape(selection.partId)}"] [data-component="${CSS.escape(selection.id)}"]`)?.classList.add("is-selected");
      return;
    }
    for (const id of selectedParts(selection)) {
      this.#svg.querySelector(`.part[data-part="${CSS.escape(id)}"]`)?.classList.add("is-selected");
    }
    for (const index of selectedWires(selection)) {
      this.#svg.querySelector(`.wire[data-wire="${index}"]`)?.classList.add("is-selected");
    }
    // One selected wire keeps both of its ends marked, to follow it once the pointer is elsewhere.
    const connection = selection?.kind === "wire" ? this.diagram.connections[selection.index] : null;
    for (const endpoint of connection?.slice(0, 2) ?? []) {
      this.#anchorOf(endpoint)?.classList.add("is-selected");
    }
  }

  #renderDraft(pointerWorld, valid = null, target = null) {
    const overlay = this.#layers.overlay;
    overlay.replaceChildren();
    this.#showWiring(Boolean(this.#wireDraft));
    if (!this.#wireDraft) {
      return;
    }
    const { points } = this.#routeNewWire(target, pointerWorld);
    element("path", {
      class: `wire-draft${valid === false ? " invalid" : ""}`,
      d: pathData(points),
    }, overlay);
    for (const bend of this.#wireDraft.bends) {
      element("circle", { class: "wire-bend", cx: bend.x, cy: bend.y, r: GRID * 0.22 }, overlay);
    }
  }

  // ---------------------------------------------------------------------------
  // Interaction
  // ---------------------------------------------------------------------------

  #world(event) {
    return clientToWorld(this.#viewBox, this.#svg.getBoundingClientRect(), event.clientX, event.clientY);
  }

  #isBoard(id) {
    const part = findPart(this.diagram, id);
    return Boolean(part) && this.#catalog[part.type].kind === "board";
  }

  /** Selected part ids that can be copied, moved as a group, or deleted (not the board). */
  #editableParts() {
    return selectedParts(this.#selection).filter((id) => !this.#isBoard(id));
  }

  #pasteContent(clipboard, label, place) {
    const result = pasteItems(this.diagram, clipboard, place.dx, place.dy, (part) => this.#catalog[part.type].idPrefix);
    this.execute(commands.setContent(label, this.diagram, result));
    this.select(selectionOf(result.newIds, result.newWires));
    this.#reportPlacement(label.startsWith("Duplicate") ? "duplicate" : "paste", place, result.newIds.length, result.newWires.length);
    return result.newIds;
  }

  /**
   * Occupied canvas regions for placement: every existing part (the board
   * included). Parts in `family` (the source of a paste/duplicate and its
   * earlier copies) may be overlapped by the familiar cascade.
   */
  #obstacles(family) {
    return this.diagram.parts.map((part) => ({
      ...partBounds(part, this.#catalog[part.type].size),
      family: family.has(part.id),
    }));
  }

  /** World bounding box of parts (at their stored positions). */
  #boundsOf(parts) {
    return unionBounds(parts.map((part) => partBounds(part, this.#catalog[part.type].size)));
  }

  /** Tells the app when placement moved items off their preferred spot (cascade, or the view's middle for add). */
  #reportPlacement(action, place, parts, wires) {
    if (place.relocated) {
      this.#emit("clipboard", { action, parts, wires, relocated: true, crowded: place.crowded, panned: place.panned });
    }
  }

  #moveGroupLive(ids, origins, dx, dy) {
    for (const id of ids) {
      const part = findPart(this.diagram, id);
      const origin = origins.get(id);
      part.left = origin.left + dx;
      part.top = origin.top + dy;
      const transform = partTransform(part, this.#catalog[part.type].size);
      for (const node of this.#svg.querySelectorAll(`[data-part="${CSS.escape(id)}"]:is(.part, .part-anchors)`)) {
        node.setAttribute("transform", transform);
      }
    }
    this.#renderWires();
    this.#renderSelection();
  }

  #renderBox(start, end) {
    const overlay = this.#layers.overlay;
    overlay.replaceChildren();
    element("rect", {
      class: "selection-box",
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
    }, overlay);
  }

  /** Parts (not the board) overlapping a world rectangle, and the wires between them. */
  #itemsInBox(start, end) {
    const box = { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), x2: Math.max(start.x, end.x), y2: Math.max(start.y, end.y) };
    const parts = this.diagram.parts.filter((part) => {
      if (this.#isBoard(part.id)) {
        return false;
      }
      const b = partBounds(part, this.#catalog[part.type].size);
      return b.x < box.x2 && b.x + b.width > box.x && b.y < box.y2 && b.y + b.height > box.y;
    }).map((part) => part.id);
    const inside = new Set(parts);
    const wires = [];
    this.diagram.connections.forEach(([from, to], index) => {
      if (inside.has(splitEndpoint(from)?.partId) && inside.has(splitEndpoint(to)?.partId)) {
        wires.push(index);
      }
    });
    return { parts, wires };
  }

  #selectedPart() {
    return this.#selection?.kind === "part" ? findPart(this.diagram, this.#selection.id) : null;
  }

  /** Ids of the parts with a pin plugged into this breadboard (none for any other part). */
  #pluggedInto(part) {
    if (this.#catalog[part.type]?.kind !== "breadboard") {
      return [];
    }
    const ids = pluggedPins(this.diagram, this.#catalog)
      .filter(([, hole]) => splitEndpoint(hole).partId === part.id)
      .map(([pin]) => splitEndpoint(pin).partId);
    return [...new Set(ids)];
  }

  #carryLabel(part, carried) {
    return `Move ${part.id} with ${carried.length > 2 ? `${carried.length} plugged parts` : carried.join(" and ")}`;
  }

  #emit(type, detail = {}) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  #onPointerDown(event) {
    if (event.button !== 0 && event.button !== 1) {
      return;
    }
    this.#svg.focus({ preventScroll: true });
    const target = event.target;
    const world = this.#world(event);

    // Middle button or space-less empty-canvas drag pans.
    // A wire in progress ends on the pin its preview shows (#updateDraft), over a part or not.
    const pinNode = target.closest?.(".pin-anchor") ?? (event.button === 0 ? this.#pinAt(event, { overParts: Boolean(this.#wireDraft) }) : null);
    const interactiveNode = target.closest?.("[data-input]");
    const partNode = target.closest?.(".part");
    const wireNode = target.closest?.(".wire");

    if (event.button === 0 && pinNode) {
      const starting = !this.#wireDraft;
      this.#onPinClick(`${pinNode.dataset.part}:${pinNode.dataset.pin}`, event);
      if (starting && this.#wireDraft) {
        this.#armWirePress(event);
      }
      event.preventDefault();
      return;
    }
    if (this.#wireDraft) {
      // While wiring, a drag on empty canvas (or with the middle button anywhere) pans and keeps
      // the wire; a click there without moving adds a bend. Presses on parts and wires cancel.
      const empty = !partNode && !wireNode && !event.shiftKey && !event.ctrlKey && !event.metaKey;
      if (event.button === 1 || (event.button === 0 && empty)) {
        this.#gesture = {
          type: "pan",
          last: { x: event.clientX, y: event.clientY },
          pointerId: event.pointerId,
          wiring: { client: { x: event.clientX, y: event.clientY }, button: event.button, moved: false },
        };
        this.#svg.setPointerCapture(event.pointerId);
        this.#svg.classList.add("is-panning");
        event.preventDefault();
        return;
      }
      this.#cancelDraft("Wire cancelled.");
      return;
    }

    // A potentiometer's knob turns under the pointer (its body still moves the part): the circuit follows while the
    // button is held, and the release is one undoable edit. A click without turning selects the part.
    // During a run the whole part turns it, so a press beside the small knob does not pull the part out of its holes.
    const knobNode = target.closest?.("[data-knob]") ?? (this.#options.isLive?.() ? partNode?.querySelector("[data-knob]") : null);
    if (event.button === 0 && partNode && knobNode && this.#options.onKnob && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
      const box = knobNode.getBoundingClientRect();
      this.#gesture = {
        type: "knob",
        part: findPart(this.diagram, partNode.dataset.part),
        center: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
        client: { x: event.clientX, y: event.clientY },
        position: null,
        pointerId: event.pointerId,
      };
      this.#svg.setPointerCapture(event.pointerId);
      this.#svg.classList.add("is-turning");
      event.preventDefault();
      return;
    }

    // A joystick's stick tilts while it is dragged and springs back when it is let go. A click presses its button (SW);
    // held still first, it stays pressed while it tilts. A click beside the stick selects the part. As for a knob, the
    // whole part tilts it during a run; before one, a drag moves the part. The arrows around it are buttons (data-input).
    const stickNode = this.#options.isLive?.() && !interactiveNode ? partNode?.querySelector("[data-stick]") : null;
    if (event.button === 0 && stickNode && this.#options.onStick && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
      const part = findPart(this.diagram, partNode.dataset.part);
      this.#startPress(event, { type: "stick", part, onButton: stickNode.contains(target), rest: this.#catalog[part.type].rest(part) });
      return;
    }

    // An encoder's knob turns step by step while it is dragged around; a click or a hold presses its button, as on a
    // joystick. The buttons beside the knob (data-input) turn it by one step each.
    const dialNode = this.#options.isLive?.() ? target.closest?.("[data-dial]") : null;
    if (event.button === 0 && partNode && dialNode && this.#options.onTurn && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
      const box = dialNode.getBoundingClientRect();
      const part = findPart(this.diagram, partNode.dataset.part);
      const center = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      this.#startPress(event, {
        type: "dial",
        part,
        onButton: true,
        step: 360 / this.#catalog[part.type].detents, // degrees
        center,
        angle: dialAngle(event, center), // the pointer's direction from the axis
        turned: 0, // degrees since the last step
      });
      return;
    }

    if (event.button === 0 && partNode) {
      const part = findPart(this.diagram, partNode.dataset.part);
      // During simulation, interactive parts (pushbuttons, board switches) are pressed, not dragged.
      if (part && this.#options.isInteractive?.(part, interactiveNode)) {
        const targetName = interactiveNode?.dataset.input ?? null;
        this.#keyed = part.id;
        this.#gesture = { type: "press", part, target: targetName, pointerId: event.pointerId };
        this.#svg.setPointerCapture(event.pointerId);
        this.#setPressed(part, targetName, true);
        event.preventDefault();
        return;
      }
      // Shift/Ctrl/Cmd+click adds or removes the part from the selection.
      if (event.shiftKey || event.ctrlKey || event.metaKey) {
        this.select(toggleItem(this.#selection, { part: part.id }, (id) => this.#isBoard(id)));
        event.preventDefault();
        return;
      }
      // Dragging any member of a group moves the whole group.
      if (this.#selection?.kind === "group" && isItemSelected(this.#selection, { part: part.id })) {
        const ids = selectedParts(this.#selection);
        this.#gesture = {
          type: "drag-group",
          ids,
          origins: new Map(ids.map((id) => {
            const member = findPart(this.diagram, id);
            return [id, { left: member.left, top: member.top }];
          })),
          start: world,
          delta: { x: 0, y: 0 },
          clicked: part.id,
          pointerId: event.pointerId,
        };
        this.#svg.setPointerCapture(event.pointerId);
        event.preventDefault();
        return;
      }
      this.select({ kind: "part", id: part.id });
      // A breadboard carries the parts plugged into it: one move, one undo step, and the breadboard stays selected.
      const carried = this.#pluggedInto(part);
      if (carried.length) {
        const ids = [part.id, ...carried];
        this.#gesture = {
          type: "drag-group",
          ids,
          origins: new Map(ids.map((id) => {
            const member = findPart(this.diagram, id);
            return [id, { left: member.left, top: member.top }];
          })),
          start: world,
          delta: { x: 0, y: 0 },
          clicked: part.id,
          label: this.#carryLabel(part, carried),
          pointerId: event.pointerId,
        };
        this.#svg.setPointerCapture(event.pointerId);
        event.preventDefault();
        return;
      }
      this.#gesture = {
        type: "drag-part",
        part,
        start: world,
        origin: { left: part.left, top: part.top },
        moved: false,
        // A click (no drag) on a board component selects that component.
        component: target.closest?.("[data-component]")?.dataset.component ?? null,
        pointerId: event.pointerId,
      };
      this.#svg.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }

    if (event.button === 0 && wireNode) {
      const index = Number(wireNode.dataset.wire);
      if (event.shiftKey || event.ctrlKey || event.metaKey) {
        this.select(toggleItem(this.#selection, { wire: index }, (id) => this.#isBoard(id)));
        event.preventDefault();
        return;
      }
      this.select({ kind: "wire", index });
      const points = this.#wirePoints(this.diagram.connections[index]);
      // Any segment can be dragged perpendicular to reroute the wire; a
      // segment at a pin grows a short jog there, so the pins stay attached.
      const editable = editableSegment(points, this.#segmentAt(points, world));
      if (editable) {
        this.#gesture = { type: "drag-segment", index, points: editable.points, segment: editable.segment, start: world, moved: false, pointerId: event.pointerId };
        this.#svg.setPointerCapture(event.pointerId);
      }
      event.preventDefault();
      return;
    }

    // Shift+drag on empty canvas draws a selection box (added to the selection).
    if (event.button === 0 && event.shiftKey) {
      this.#gesture = { type: "box", start: world, end: world, pointerId: event.pointerId };
      this.#svg.setPointerCapture(event.pointerId);
      this.#renderBox(world, world);
      event.preventDefault();
      return;
    }

    this.select(null);
    this.#gesture = { type: "pan", last: { x: event.clientX, y: event.clientY }, pointerId: event.pointerId };
    this.#svg.setPointerCapture(event.pointerId);
    this.#svg.classList.add("is-panning");
  }

  #onPointerMove(event) {
    this.#pointer = { clientX: event.clientX, clientY: event.clientY };
    const world = this.#world(event);
    const gesture = this.#gesture;

    if (gesture?.type === "wire-press" && event.pointerId === gesture.pointerId && !gesture.dragged
      && Math.hypot(event.clientX - gesture.client.x, event.clientY - gesture.client.y) > WIRE_DRAG_PX) {
      gesture.dragged = true;
      this.#emit("wire", { state: "dragging", from: gesture.from });
    }
    if (!gesture || gesture.type === "wire-press") {
      this.#markHotPin(event);
      this.#setHoverWire(gesture || this.#wireDraft || this.#hotPin ? null : event.target.closest?.(".wire"));
      this.#updateDraft(event, world);
      this.#updateTooltip(event);
      return;
    }

    if (gesture.type === "pan") {
      if (gesture.wiring && event.pointerId !== gesture.pointerId) {
        return;
      }
      const rect = this.#svg.getBoundingClientRect();
      const scale = Math.min(rect.width / this.#viewBox.width, rect.height / this.#viewBox.height);
      this.#viewBox = panViewBox(this.#viewBox, (event.clientX - gesture.last.x) / scale, (event.clientY - gesture.last.y) / scale);
      gesture.last = { x: event.clientX, y: event.clientY };
      this.#applyViewBox();
      if (gesture.wiring) {
        const { client } = gesture.wiring;
        gesture.wiring.moved ||= Math.hypot(event.clientX - client.x, event.clientY - client.y) > WIRE_DRAG_PX;
        this.#updateDraft(event); // the wire end stays under the pointer while the view moves
      }
    } else if (gesture.type === "knob") {
      if (gesture.position === null && Math.hypot(event.clientX - gesture.client.x, event.clientY - gesture.client.y) <= KNOB_DRAG_PX) {
        return;
      }
      // Angle from 12 o'clock, clockwise: the knob sweeps -135° (0 %) to +135° (100 %), as the drawing shows it.
      // Past either end (the gap at the bottom) it stays at that end.
      const angle = (Math.atan2(event.clientX - gesture.center.x, gesture.center.y - event.clientY) * 180) / Math.PI;
      const last = gesture.position ?? Number(gesture.part.attrs?.position ?? 50);
      const position = Math.abs(angle) > 135 ? (last >= 50 ? 100 : 0) : Math.round(Math.min(100, Math.max(0, (angle + 135) / 2.7)));
      if (position !== gesture.position) {
        gesture.position = position;
        this.#options.onKnob(gesture.part, position, false);
      }
      this.#showKnobTooltip(event, gesture.part);
    } else if (gesture.type === "stick") {
      if (!this.#hasMoved(event, gesture)) {
        return;
      }
      const [dx, dy] = [event.clientX - gesture.client.x, event.clientY - gesture.client.y];
      // The pointer's way in the part's own directions: a rotated joystick tilts where it is dragged.
      const turn = ((gesture.part.rotate ?? 0) * Math.PI) / 180;
      const reach = STICK_REACH * (this.zoomLevel || 1);
      const at = (rest, way) => Math.round(Math.min(100, Math.max(0, rest + (way / reach) * 50)));
      this.#options.onStick(gesture.part, {
        x: at(gesture.rest.x, dx * Math.cos(turn) + dy * Math.sin(turn)),
        y: at(gesture.rest.y, dy * Math.cos(turn) - dx * Math.sin(turn)),
      });
      this.#showKnobTooltip(event, gesture.part);
    } else if (gesture.type === "dial") {
      const angle = dialAngle(event, gesture.center);
      if (!this.#hasMoved(event, gesture) || angle === null) {
        return;
      }
      gesture.angle ??= angle;
      gesture.turned += ((angle - gesture.angle + 540) % 360) - 180; // the short way round
      gesture.angle = angle;
      const steps = Math.trunc(gesture.turned / gesture.step);
      if (steps !== 0) {
        gesture.turned -= steps * gesture.step;
        this.#options.onTurn(gesture.part, steps);
      }
      this.#showKnobTooltip(event, gesture.part);
    } else if (gesture.type === "drag-part") {
      let left = gesture.origin.left + world.x - gesture.start.x;
      let top = gesture.origin.top + world.y - gesture.start.y;
      if (this.#snapToGrid) {
        left = snap(left);
        top = snap(top);
      }
      if (left !== gesture.part.left || top !== gesture.part.top) {
        gesture.part.left = left;
        gesture.part.top = top;
        gesture.moved = true;
        const transform = partTransform(gesture.part, this.#catalog[gesture.part.type].size);
        for (const node of this.#svg.querySelectorAll(`[data-part="${CSS.escape(gesture.part.id)}"]:is(.part, .part-anchors)`)) {
          node.setAttribute("transform", transform);
        }
        this.#renderWires();
        this.#renderSelection();
      }
    } else if (gesture.type === "drag-group") {
      let dx = world.x - gesture.start.x;
      let dy = world.y - gesture.start.y;
      if (this.#snapToGrid) {
        dx = snap(dx);
        dy = snap(dy);
      }
      if (dx !== gesture.delta.x || dy !== gesture.delta.y) {
        gesture.delta = { x: dx, y: dy };
        this.#moveGroupLive(gesture.ids, gesture.origins, dx, dy);
      }
    } else if (gesture.type === "box") {
      gesture.end = world;
      this.#renderBox(gesture.start, world);
    } else if (gesture.type === "drag-segment") {
      const a = gesture.points[gesture.segment];
      const b = gesture.points[gesture.segment + 1];
      const vertical = a.x === b.x;
      const delta = vertical ? world.x - gesture.start.x : world.y - gesture.start.y;
      const offset = this.#snapToGrid ? snap(delta) : delta;
      const points = gesture.points.map((p, i) =>
        i === gesture.segment || i === gesture.segment + 1
          ? (vertical ? { x: p.x + offset, y: p.y } : { x: p.x, y: p.y + offset })
          : p);
      gesture.preview = points;
      gesture.moved = offset !== 0;
      const group = this.#svg.querySelector(`.wire[data-wire="${gesture.index}"]`);
      for (const path of group?.querySelectorAll("path") ?? []) {
        path.setAttribute("d", pathData(points));
      }
    }
  }

  #onPointerUp(event) {
    const gesture = this.#gesture;
    if (gesture?.type === "wire-press") {
      if (event.pointerId === gesture.pointerId) {
        this.#gesture = null;
        this.#finishWirePress(gesture, event);
      }
      return;
    }
    if (gesture?.wiring && event.pointerId !== gesture.pointerId) {
      return; // another pointer: the pan while wiring continues
    }
    if (gesture?.wiring && event.type === "pointerup" && !gesture.wiring.moved && gesture.wiring.button === 0) {
      this.#addBend(event);
    }
    this.#gesture = null;
    this.#svg.classList.remove("is-panning");
    if (!gesture) {
      return;
    }
    if (this.#svg.hasPointerCapture?.(event.pointerId)) {
      this.#svg.releasePointerCapture(event.pointerId);
    }
    if (gesture.type === "press") {
      this.#setPressed(gesture.part, gesture.target, false);
    } else if (gesture.type === "knob") {
      this.#svg.classList.remove("is-turning");
      this.#hideTooltip();
      if (gesture.position === null) {
        this.select({ kind: "part", id: gesture.part.id });
      } else {
        this.#options.onKnob(gesture.part, gesture.position, true);
      }
    } else if (gesture.type === "stick" || gesture.type === "dial") {
      if (gesture.type === "stick" && gesture.moved) {
        this.#options.onStick(gesture.part, null);
      }
      this.#endPress(event, gesture);
    } else if (gesture.type === "drag-part" && gesture.moved) {
      const to = { left: gesture.part.left, top: gesture.part.top };
      Object.assign(gesture.part, gesture.origin); // the command applies the move
      this.execute(commands.movePart(gesture.part.id, gesture.origin, to));
    } else if (gesture.type === "drag-part" && gesture.component) {
      this.select({ kind: "component", partId: gesture.part.id, id: gesture.component });
    } else if (gesture.type === "drag-group") {
      const { x: dx, y: dy } = gesture.delta;
      // Restore the live preview; the command applies the move (one undo step).
      this.#moveGroupLive(gesture.ids, gesture.origins, 0, 0);
      if (dx !== 0 || dy !== 0) {
        this.execute(commands.setContent(gesture.label ?? `Move ${describeCount(gesture.ids.length, 0)}`, this.diagram, moveParts(this.diagram, gesture.ids, dx, dy)));
      } else {
        // A click without dragging selects just that part.
        this.select({ kind: "part", id: gesture.clicked });
      }
    } else if (gesture.type === "box") {
      this.#layers.overlay.replaceChildren();
      const found = this.#itemsInBox(gesture.start, gesture.end);
      const current = this.#selection?.kind === "group" || this.#selection?.kind === "part" || this.#selection?.kind === "wire"
        ? { parts: selectedParts(this.#selection).filter((id) => !this.#isBoard(id)), wires: selectedWires(this.#selection) }
        : { parts: [], wires: [] };
      this.select(selectionOf([...current.parts, ...found.parts], [...current.wires, ...found.wires]));
    } else if (gesture.type === "drag-segment" && gesture.moved && gesture.preview) {
      this.execute(commands.updateConnection(this.diagram, gesture.index, { routing: pointsToRouting(gesture.preview) }));
    }
  }

  /** Starts a gesture on a part that moves under the pointer and has a button: held still on it, it presses the button. */
  #startPress(event, details) {
    this.#endTap();
    this.#keyed = details.part.id;
    const gesture = {
      ...details,
      client: { x: event.clientX, y: event.clientY },
      moved: false,
      pressed: null, // since when, performance.now()
      hold: null,
      pointerId: event.pointerId,
    };
    if (gesture.onButton) {
      // One frame later: on a busy computer the timer can come before a move that was made earlier, and a drag must not press.
      gesture.hold = setTimeout(() => requestAnimationFrame(() => {
        if (this.#gesture === gesture && !gesture.moved) {
          gesture.pressed = performance.now();
          this.#setPressed(gesture.part, null, true);
          this.#showKnobTooltip(event, gesture.part);
        }
      }), HOLD_MS);
    }
    this.#gesture = gesture;
    this.#svg.setPointerCapture(event.pointerId);
    this.#svg.classList.add("is-turning");
    event.preventDefault();
  }

  /** Whether the pointer has left the place it was pressed at: from then on the gesture is a drag. */
  #hasMoved(event, gesture) {
    if (!gesture.moved && Math.hypot(event.clientX - gesture.client.x, event.clientY - gesture.client.y) > KNOB_DRAG_PX) {
      gesture.moved = true;
      clearTimeout(gesture.hold);
    }
    return gesture.moved;
  }

  /** Lets go: ends the press of a hold, presses for a click on the button, selects the part for a click beside it. */
  #endPress(event, gesture) {
    clearTimeout(gesture.hold);
    this.#svg.classList.remove("is-turning");
    this.#hideTooltip();
    const release = (ms) => {
      this.#tap = { part: gesture.part, timer: setTimeout(() => this.#endTap(), ms) };
    };
    if (gesture.pressed !== null) {
      release(Math.max(0, gesture.pressed + TAP_MS - performance.now()));
    } else if (!gesture.moved && event.type === "pointerup") {
      if (gesture.onButton) {
        this.#setPressed(gesture.part, null, true);
        release(TAP_MS);
      } else {
        this.select({ kind: "part", id: gesture.part.id });
      }
    }
  }

  /** Ends the press of a button that was let go, at the latest when the next one begins. */
  #endTap() {
    if (this.#tap) {
      const { part, timer } = this.#tap;
      this.#tap = null;
      clearTimeout(timer);
      this.#setPressed(part, null, false);
    }
  }

  #setPressed(part, target, pressed) {
    const key = target ? `${part.id}:${target}` : part.id;
    if (pressed) {
      this.#pressedParts.add(key);
    } else {
      this.#pressedParts.delete(key);
    }
    this.#options.onPress?.(part, pressed, target);
  }

  #onWheel(event) {
    event.preventDefault();
    const factor = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.0015));
    this.#viewBox = zoomViewBox(this.#viewBox, factor, this.#world(event));
    this.#applyViewBox();
  }

  /** Handles a key as if the canvas had focus: the app passes on keys pressed while the circuit's toolbar was used last. */
  handleKey(event) {
    this.#onKeyDown(event);
  }

  /**
   * During a run the keys of a part that has some (a joystick, an encoder: the arrows and Space) press on it what they stand for,
   * once it was used or selected on the drawing, and again as they repeat. True when this key is one of them.
   */
  #pressKey(event) {
    const part = this.#options.isLive?.() ? findPart(this.diagram, this.#keyed) : null;
    const target = part ? this.#catalog[part.type].keys?.(event.key, part) : undefined;
    if (target === undefined || (event.key === " " && event.target.closest?.("button"))) { // Space on a toolbar button is that button's
      return false;
    }
    this.#heldKeys.set(event.key, { part, target });
    this.#setPressed(part, target, true);
    return true;
  }

  /** Lets go what a key presses, or every key when none is named. */
  #releaseKeys(key = null) {
    for (const [held, { part, target }] of this.#heldKeys) {
      if (key === null || key === held) {
        this.#heldKeys.delete(held);
        this.#setPressed(part, target, false);
      }
    }
  }

  #onKeyDown(event) {
    const ctrl = event.ctrlKey || event.metaKey;
    if (!ctrl && !event.altKey && this.#pressKey(event)) {
      event.preventDefault();
      return;
    }
    const key = event.key.toLowerCase();
    if (ctrl && key === "z" && !event.shiftKey) {
      this.undo();
    } else if (ctrl && (key === "y" || (key === "z" && event.shiftKey))) {
      this.redo();
    } else if (ctrl && key === "d") {
      this.duplicateSelection();
    } else if (ctrl && key === "a") {
      this.selectAll();
    } else if (ctrl && key === "c") {
      this.copySelection();
    } else if (ctrl && key === "x") {
      this.cutSelection();
    } else if (ctrl && key === "v") {
      this.paste();
    } else if (!ctrl && key.startsWith("arrow")) {
      // 0.1 in per press (the header pitch), 1 in with Shift.
      const step = event.shiftKey ? GRID * 10 : GRID;
      const delta = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[key];
      if (!delta) {
        return;
      }
      this.nudgeSelection(...delta);
    } else if (!ctrl && key === "r") {
      this.rotateSelection();
    } else if (key === "delete" || key === "backspace") {
      this.deleteSelection();
    } else if (key === "escape") {
      if (this.#wireDraft) {
        this.#cancelDraft("Wire cancelled.");
      } else {
        this.select(null);
      }
    } else if (key === "+" || key === "=") {
      this.zoom(1.25);
    } else if (key === "-") {
      this.zoom(0.8);
    } else if (key === "0" || key === "f") {
      this.fit();
    } else if (key === "g") {
      this.showGrid = !this.showGrid;
    } else {
      return;
    }
    event.preventDefault();
  }

  // ---------------------------------------------------------------------------
  // Wiring
  // ---------------------------------------------------------------------------

  #onPinClick(endpoint, event) {
    if (!this.#wireDraft) {
      this.#wireDraft = { from: endpoint, path: [], bends: [] };
      this.#renderDraft(this.#world(event));
      this.#emit("wire", { state: "started", from: endpoint });
      return;
    }
    const error = this.#validateWire(this.#wireDraft.from, endpoint);
    if (error) {
      this.#emit("wire", { state: "invalid", from: this.#wireDraft.from, to: endpoint, error });
      this.#flashInvalid(endpoint);
      return;
    }
    const { routing } = this.#routeNewWire(endpoint); // the route the preview showed
    const connection = [this.#wireDraft.from, endpoint, this.#defaultColor(this.#wireDraft.from, endpoint), routing];
    this.#wireDraft = null;
    this.#showWiring(false);
    this.#layers.overlay.replaceChildren();
    this.execute(commands.addConnection(connection));
    this.select({ kind: "wire", index: this.diagram.connections.length - 1 });
    this.#emit("wire", { state: "created", connection });
  }

  /**
   * A click on empty canvas while wiring: fixes the route as previewed up to that (snapped) point, and
   * the wire continues from there. Clicking the same point again (a double-click) adds nothing.
   */
  #addBend(event) {
    if (!this.#wireDraft) {
      return;
    }
    const { from, path, bends } = this.#wireDraft;
    const bend = this.#freeEnd(this.#world(event));
    const last = path.at(-1) ?? this.pinPosition(from);
    if (bend.x === last.x && bend.y === last.y) {
      return;
    }
    this.#wireDraft = { from, path: this.#routeNewWire(null, bend).points, bends: [...bends, bend] };
    this.#renderDraft(bend);
    this.#emit("wire", { state: "bend", from, bends: bends.length + 1 });
  }

  /**
   * An edit while wiring (undo, delete, a nudge) can remove the wire's starting pin, or move it away
   * from the route its bends have fixed: the wire in progress then ends.
   */
  #checkDraft() {
    if (!this.#wireDraft) {
      return;
    }
    const start = this.pinPosition(this.#wireDraft.from);
    const [first] = this.#wireDraft.path;
    if (!start || (first && (first.x !== start.x || first.y !== start.y))) {
      this.#cancelDraft(start ? "Wire cancelled: its starting pin moved." : "Wire cancelled: its starting pin was removed.");
    }
  }

  /**
   * Drag-to-connect: the press that started a wire is followed until its
   * pointer is released. No pointer capture, so hover feedback keeps working;
   * a release outside the canvas just ends the gesture (window listener).
   */
  #armWirePress(event) {
    const gesture = { type: "wire-press", pointerId: event.pointerId, from: this.#wireDraft.from, client: { x: event.clientX, y: event.clientY }, dragged: false };
    this.#gesture = gesture;
    const end = (up) => {
      if (up.pointerId !== gesture.pointerId) {
        return;
      }
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (this.#gesture === gesture) {
        this.#gesture = null; // released outside the canvas, or cancelled: never connects
        this.#emitWaiting(gesture);
      }
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }

  #finishWirePress(gesture, event) {
    if (event.type !== "pointerup" || !gesture.dragged || this.#wireDraft?.from !== gesture.from) {
      return; // a click, a cancelled pointer, or the wire already ended: the draft (if any) continues as after a click
    }
    const pinNode = this.#pinAt(event);
    const target = pinNode ? `${pinNode.dataset.part}:${pinNode.dataset.pin}` : null;
    if (target && target !== gesture.from) {
      this.#onPinClick(target, event); // same validation, feedback, creation, and undo step as clicking the pin
    } else {
      this.#emitWaiting(gesture);
    }
  }

  /** A drag that started a wire ended without connecting it: the wire now waits for a click on its target. */
  #emitWaiting(gesture) {
    if (gesture.dragged && this.#wireDraft?.from === gesture.from) {
      this.#emit("wire", { state: "waiting", from: gesture.from });
    }
  }

  /**
   * Moves the end of the wire in progress to the pin or (snapped) point under the pointer.
   * `world` is the pointer in world units when the caller already has it for the current view.
   */
  #updateDraft(event, world = null) {
    if (!this.#wireDraft) {
      return;
    }
    world ??= this.#world(event);
    const pinNode = this.#pinAt(event);
    this.#setHotPin(pinNode); // the pin the wire would end on
    const target = pinNode ? `${pinNode.dataset.part}:${pinNode.dataset.pin}` : null;
    const valid = target ? this.#validateWire(this.#wireDraft.from, target) === null : null;
    const end = target ? this.pinPosition(target) : this.#freeEnd(world);
    this.#renderDraft(end, valid, target);
  }

  /** Where the wire in progress ends when it is not over a pin: the pointer, on the grid when snapping is on. */
  #freeEnd(world) {
    return this.#snapToGrid ? { x: snap(world.x), y: snap(world.y) } : world;
  }

  /** Direction a wire leaves or enters the pin `endpoint` ("part:pin"), or null. */
  #pinEscape(endpoint) {
    const parsed = splitEndpoint(endpoint);
    const part = parsed && findPart(this.diagram, parsed.partId);
    const definition = part && this.#catalog[part.type];
    const pin = definition?.pins.find((p) => p.name === parsed.pin);
    return pin ? pinEscape(pin, part, definition.size) : null;
  }

  /**
   * The route of the wire in progress to pin `to`, or to the free point `end`
   * while it is drawn: its bends as placed, then the automatic route (smart
   * routing, geometry.js autoRoute), clear of unrelated pin pads and existing
   * wires where possible. The preview and the created wire both come from
   * here, so they are the same.
   */
  #routeNewWire(to, end = this.pinPosition(to)) {
    const { from, path } = this.#wireDraft;
    const start = path.at(-1) ?? this.pinPosition(from);
    this.#routeObstacles ??= this.#obstaclesForRoutes();
    const key = `${from} ${to} ${end.x} ${end.y} ${pathData(path)}`;
    if (this.#lastRoute?.key !== key || this.#lastRoute.obstacles !== this.#routeObstacles) {
      const others = this.#routeObstacles.pads.filter((pad) => pad.id !== from && pad.id !== to);
      let route = autoRoute(start, end, {
        fromEscape: path.length ? null : this.#pinEscape(from),
        toEscape: to ? this.#pinEscape(to) : null,
        pads: others,
        bodies: this.#routeObstacles.bodies,
        // Past a bend, the wire also keeps off its own route so far.
        wires: path.length ? [...this.#routeObstacles.wires, path] : this.#routeObstacles.wires,
        approaches: others.map((pad) => pad.approach).filter(Boolean),
      });
      if (path.length) {
        const routing = routingFor(simplify([...path, ...route.points]));
        route = { routing, points: routeWire(path[0], end, routing) };
      }
      this.#lastRoute = { key, obstacles: this.#routeObstacles, route };
    }
    return this.#lastRoute.route;
  }

  /**
   * What automatic routes keep clear of: pin pads (and the approach in front
   * of each), part bodies, and the wires. Wires run over a breadboard: its
   * body is no obstacle, and of its holes only those a wire ends on count (a
   * plugged pin is a pad of its own part, and no wire reaches it directly, so
   * it has no approach to keep free).
   */
  #obstaclesForRoutes() {
    const wireEnds = new Set(this.diagram.connections.flatMap(([a, b]) => [a, b]));
    const plugged = new Set(pluggedPins(this.diagram, this.#catalog).map(([pin]) => pin));
    return {
      pads: this.diagram.parts.flatMap((part) => {
        const definition = this.#catalog[part.type];
        const breadboard = definition.kind === "breadboard";
        return definition.pins.flatMap((pin) => {
          const id = `${part.id}:${pin.name}`;
          if (breadboard && !wireEnds.has(id)) {
            return [];
          }
          const at = partToWorld(pin, part, definition.size);
          return [{ id, ...at, approach: plugged.has(id) ? null : pinApproach(at, pinEscape(pin, part, definition.size)) }];
        });
      }),
      // A part keeps wires off its whole body; the board, whose headers sit inside it, only off its switches.
      bodies: this.diagram.parts.flatMap((part) => {
        const definition = this.#catalog[part.type];
        if (definition.kind === "breadboard") {
          return [];
        }
        return definition.kind === "board"
          ? (definition.keepOut ?? []).map((area) => areaBounds(area, part, definition.size))
          : [partBounds(part, definition.size)];
      }),
      wires: this.diagram.connections.map((connection) => this.#wirePoints(connection)).filter(Boolean),
    };
  }

  /** The pin under the pointer, by position (touch and pen pointers stay targeted at the pin they pressed). */
  /**
   * The pin a press or a wire's end at the pointer takes: the pin under it, or else the nearest pin
   * within PIN_REACH_PX on screen (pins 0.1 in apart are small at the zoom an example opens with).
   * With `overParts` false, over a wire, a control (a board button) or the body of a part that can
   * be moved, only a pin right under the pointer counts, so the body still drags and the wire still
   * selects; the board, which never moves, gives its header pins the reach between them.
   */
  #pinAt(event, { overParts = true } = {}) {
    const node = document.elementFromPoint?.(event.clientX, event.clientY) ?? event.target;
    const direct = node?.closest?.(".pin-anchor");
    if (direct) {
      return direct;
    }
    if (!node || !this.#svg.contains(node)) {
      return null;
    }
    if (!overParts) {
      const partNode = node.closest?.(".part");
      if (node.closest?.(".wire, [data-input]") || (partNode && !this.#isBoard(partNode.dataset.part))) {
        return null;
      }
    }
    const spots = this.#spots();
    const index = nearestPoint(spots, this.#world(event), PIN_REACH_PX / (this.zoomLevel || 1));
    return index < 0 ? null : spots[index].node;
  }

  /** Marks the pin a press at the pointer would take (.is-hot), so a near miss shows its target. */
  #markHotPin(event) {
    this.#setHotPin(event && !this.#gesture ? this.#pinAt(event, { overParts: Boolean(this.#wireDraft) }) : null);
  }

  /** Marks a wire under the pointer and the two pins it joins, so both ends show at once. */
  #setHoverWire(wire) {
    if (wire === this.#hoverWire) {
      return;
    }
    for (const node of this.#svg.querySelectorAll(".is-hovered, .is-wire-end")) {
      node.classList.remove("is-hovered", "is-wire-end");
    }
    this.#hoverWire = wire ?? null;
    if (!wire) {
      return;
    }
    wire.classList.add("is-hovered");
    for (const endpoint of [wire.dataset.from, wire.dataset.to]) {
      this.#anchorOf(endpoint)?.classList.add("is-wire-end");
    }
  }

  /** The anchor of the pin `endpoint` ("part:pin"), or null (a breadboard hole under a part has none). */
  #anchorOf(endpoint) {
    const { partId, pin } = splitEndpoint(endpoint);
    return this.#svg.querySelector(`.pin-anchor[data-part="${CSS.escape(partId)}"][data-pin="${CSS.escape(pin)}"]`);
  }

  #setHotPin(pin) {
    if (pin !== this.#hotPin) {
      this.#hotPin?.classList.remove("is-hot");
      pin?.classList.add("is-hot");
      this.#hotPin = pin;
      this.#svg.classList.toggle("has-hot-pin", Boolean(pin));
    }
  }

  /** While a wire is drawn, every pin shows as a target and the starting pin is marked. */
  #showWiring(on) {
    this.#svg.classList.toggle("is-wiring", on);
    for (const node of this.#svg.querySelectorAll(".pin-anchor.is-source")) {
      node.classList.remove("is-source");
    }
    const from = on ? splitEndpoint(this.#wireDraft.from) : null;
    if (from) {
      this.#svg.querySelector(`.pin-anchor[data-part="${CSS.escape(from.partId)}"][data-pin="${CSS.escape(from.pin)}"]`)?.classList.add("is-source");
    }
  }

  #cancelDraft(message) {
    this.#wireDraft = null;
    this.#showWiring(false);
    this.#layers.overlay.replaceChildren();
    this.#emit("wire", { state: "cancelled", message });
  }

  /** Returns null when the wire is acceptable, otherwise a reason. */
  #validateWire(from, to) {
    if (from === to) {
      return "A wire cannot start and end on the same pin.";
    }
    if (this.diagram.connections.some((c) => sameConnection(c, [from, to]))) {
      return "These pins are already connected.";
    }
    const a = splitEndpoint(from);
    const b = splitEndpoint(to);
    const roleA = this.#options.getPinInfo?.(findPart(this.diagram, a.partId), a.pin);
    const roleB = this.#options.getPinInfo?.(findPart(this.diagram, b.partId), b.pin);
    const kinds = new Set([roleA?.kind, roleB?.kind]);
    if (kinds.has("power") && kinds.has("ground")) {
      return "Connecting a supply pin directly to GND would short the supply.";
    }
    return null;
  }

  #defaultColor(from, to) {
    const roles = [from, to].map((e) => {
      const p = splitEndpoint(e);
      return this.#options.getPinInfo?.(findPart(this.diagram, p.partId), p.pin)?.kind;
    });
    if (roles.includes("ground")) {
      return "black";
    }
    if (roles.includes("power")) {
      return "red";
    }
    return "green";
  }

  #flashInvalid(endpoint) {
    const parsed = splitEndpoint(endpoint);
    const node = this.#svg.querySelector(`.pin-anchor[data-part="${CSS.escape(parsed.partId)}"][data-pin="${CSS.escape(parsed.pin)}"]`);
    node?.classList.add("invalid");
    setTimeout(() => node?.classList.remove("invalid"), 700);
  }

  #segmentAt(points, world) {
    let best = -1;
    let bestDistance = Infinity;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const distance = a.x === b.x
        ? Math.abs(world.x - a.x) + Math.max(0, Math.min(a.y, b.y) - world.y, world.y - Math.max(a.y, b.y))
        : Math.abs(world.y - a.y) + Math.max(0, Math.min(a.x, b.x) - world.x, world.x - Math.max(a.x, b.x));
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    }
    return best;
  }

  // ---------------------------------------------------------------------------
  // Tooltips
  // ---------------------------------------------------------------------------

  #updateTooltip(event) {
    const pinNode = event.target.closest?.(".pin-anchor") ?? (this.#hotPin?.isConnected ? this.#hotPin : null);
    if (!pinNode) {
      this.#showWireTooltip(event);
      return;
    }
    const part = findPart(this.diagram, pinNode.dataset.part);
    const info = this.#options.getPinInfo?.(part, pinNode.dataset.pin);
    if (!info) {
      this.#hideTooltip();
      return;
    }
    const endpoint = `${part.id}:${pinNode.dataset.pin}`;
    const rows = [
      `<strong>${escapeHtml(info.title)}</strong>`,
      ...info.lines.map((line) => `<span>${escapeHtml(line)}</span>`),
      `<span class="muted">${escapeHtml(this.#describeWires(endpoint))}</span>`,
    ];
    this.#tooltip.innerHTML = rows.join("");
    this.#tooltip.hidden = false;
    this.#tooltip.dataset.pin = endpoint;
    delete this.#tooltip.dataset.wire;
    this.#placeTooltip(event);
  }

  /** Puts the tooltip by the pointer, inside the canvas: flipped left/up near the right/bottom edges. */
  #placeTooltip(event) {
    const host = this.#tooltip.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0, width: Infinity, height: Infinity };
    const { offsetWidth: width, offsetHeight: height } = this.#tooltip;
    let left = event.clientX - host.left + 14;
    let top = event.clientY - host.top + 14;
    if (left + width > host.width - 4) {
      left = Math.max(4, event.clientX - host.left - width - 14);
    }
    if (top + height > host.height - 4) {
      top = Math.max(4, event.clientY - host.top - height - 14);
    }
    this.#tooltip.style.left = `${left}px`;
    this.#tooltip.style.top = `${top}px`;
  }

  /** Over a wire (not while one is drawn): the two pins it joins, named as their tooltips name them. */
  #showWireTooltip(event) {
    const wire = this.#wireDraft ? null : event.target.closest?.(".wire");
    if (!wire?.dataset.from) {
      this.#hideTooltip();
      return;
    }
    this.#tooltip.innerHTML = [
      `<strong>Wire</strong>`,
      `<span>${escapeHtml(this.pinTitle(wire.dataset.from))}</span>`,
      `<span>${escapeHtml(this.pinTitle(wire.dataset.to))}</span>`,
      `<span class="muted">Drag it to reroute; Delete removes it</span>`,
    ].join("");
    this.#tooltip.hidden = false;
    delete this.#tooltip.dataset.pin;
    this.#tooltip.dataset.wire = wire.dataset.wire;
    this.#placeTooltip(event);
  }

  /** While a knob turns: its position and what it sets, in the tooltip's text size, by the pointer. */
  #showKnobTooltip(event, part) {
    const info = this.#options.getKnobInfo?.(part);
    if (!info) {
      return;
    }
    const text = [`<strong>${escapeHtml(info.title)}</strong>`, ...info.lines.map((line) => `<span>${escapeHtml(line)}</span>`)].join("");
    const shown = [part.id, ...Object.values(this.#viewBox), text].join("\n");
    if (this.#tooltip.dataset.knob === part.id && this.#knobShown === shown) {
      return; // it says so already: writing it again would have the browser lay out the page for every move of the pointer
    }
    this.#knobShown = shown;
    this.#tooltip.innerHTML = text;
    this.#tooltip.hidden = false;
    delete this.#tooltip.dataset.pin;
    delete this.#tooltip.dataset.wire;
    this.#tooltip.dataset.knob = part.id;
    // Beside the part, not under the pointer: the knob, its percentage and the circuit stay in view.
    const box = this.#svg.querySelector(`.part[data-part="${CSS.escape(part.id)}"]`)?.getBoundingClientRect();
    if (!box) {
      this.#placeTooltip(event);
      return;
    }
    const host = this.#tooltip.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0, width: Infinity, height: Infinity };
    const { offsetWidth: width, offsetHeight: height } = this.#tooltip;
    let left = box.right - host.left + 12;
    if (left + width > host.width - 4) {
      left = Math.max(4, box.left - host.left - width - 12);
    }
    const top = Math.min(Math.max(4, box.top - host.top), Math.max(4, host.height - height - 4));
    this.#tooltip.style.left = `${left}px`;
    this.#tooltip.style.top = `${top}px`;
  }

  #hideTooltip() {
    delete this.#tooltip.dataset.knob;
    delete this.#tooltip.dataset.wire;
    this.#tooltip.hidden = true;
    delete this.#tooltip.dataset.pin;
  }

  /**
   * "Not connected", "Wired to led1:A", or "Wired to led1:A, r1:2 (2 wires)": the pin's wires as drawn now,
   * after "Plugged into bb1 j3" for a pin that sits on a breadboard hole.
   */
  #describeWires(endpoint) {
    const others = this.diagram.connections.filter(([a, b]) => a === endpoint || b === endpoint).map(([a, b]) => (a === endpoint ? b : a));
    const hole = pluggedPins(this.diagram, this.#catalog).find(([pin]) => pin === endpoint)?.[1];
    const plugged = hole ? `Plugged into ${hole.replace(":", " ")}` : null;
    if (!others.length) {
      return plugged ?? "Not connected";
    }
    const listed = others.length > 4 ? [...others.slice(0, 3), "…"] : others;
    const wired = `Wired to ${listed.join(", ")}${others.length > 1 ? ` (${others.length} wires)` : ""}`;
    return plugged ? `${plugged}; ${wired}` : wired;
  }

  /**
   * Re-applies hover feedback at the last pointer position, for changes under
   * a pointer that did not move: a wire made, deleted, undone, or redone; a
   * zoom, Fit, or resize; new simulator state. The pin tooltip shows the
   * current wires and state, and a wire in progress ends under the pointer.
   */
  #refreshPointer() {
    if (!this.#pointer) {
      return;
    }
    if (this.#gesture?.type === "dial") {
      // Its tooltip stands beside the part, whatever the pointer is over; the contacts still move after the hand has stopped.
      if (this.#tooltip.dataset.knob) {
        this.#showKnobTooltip(this.#pointer, this.#gesture.part);
      }
      return;
    }
    const { clientX, clientY } = this.#pointer;
    const target = document.elementFromPoint?.(clientX, clientY);
    if (!target || !this.#svg.contains(target)) {
      this.#hideTooltip();
      return;
    }
    const event = { clientX, clientY, target };
    this.#updateDraft(event);
    if (!this.#gesture || this.#gesture.type === "wire-press") {
      this.#updateTooltip(event);
    }
  }
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
