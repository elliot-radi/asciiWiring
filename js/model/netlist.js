/**
 * Build a working netlist + component descriptors from a parsed SoT document.
 *
 * Pass-through / bridge components are recognized when they connect a net
 * pair FOO ↔ FOO' (prime). No special cell syntax (xx removed).
 */

import { pairKey, isPrimePair, findPrimePartner } from "./nets.js";

/**
 * @typedef {'N'|'E'|'S'|'W'} Edge
 *
 * @typedef {{
 *   id: string,
 *   label: string,
 *   anonymous: boolean,
 *   net: string,
 *   floatingNet: boolean
 * }} Port
 *
 * @typedef {{
 *   name: string,
 *   ports: Port[],
 *   passive: boolean,
 *   passthrough: boolean,
 *   x: number,
 *   y: number,
 *   portEdges: Record<string, Edge>,
 *   portOrder: Record<string, number>
 * }} Component
 *
 * @typedef {{
 *   name: string,
 *   floating: boolean,
 *   pins: { component: string, portId: string }[]
 * }} Net
 *
 * @typedef {{
 *   components: Component[],
 *   nets: Net[],
 *   sot: import('../sot/parser.js').SotDocument,
 *   warnings: string[]
 * }} Netlist
 */

/**
 * @param {import('../sot/parser.js').SotDocument} sot
 * @returns {Netlist}
 */
export function buildNetlist(sot) {
  /** @type {Map<string, Component>} */
  const compMap = new Map();

  for (const name of sot.components) {
    if (!String(name).trim()) continue;
    compMap.set(name, {
      name,
      ports: [],
      passive: true,
      passthrough: false,
      x: 0,
      y: 0,
      portEdges: {},
      portOrder: {},
    });
  }

  /** @type {Net[]} */
  const nets = [];

  for (const sig of sot.signals) {
    /** @type {Net} */
    const net = { name: sig.name, floating: sig.floating, pins: [] };

    for (const compName of sot.components) {
      const cell = sig.ports[compName];
      if (cell == null) continue;
      const comp = compMap.get(compName);
      if (!comp) continue;
      const parsed = parsePortCell(cell);

      if (!parsed.anonymous && !/^\(.*\)$/.test(cell.trim())) {
        comp.passive = false;
      }

      const portId = uniquePortId(comp, parsed.label, parsed.anonymous);
      const port = {
        id: portId,
        label: parsed.label,
        anonymous: parsed.anonymous,
        net: sig.name,
        floatingNet: sig.floating,
      };
      comp.ports.push(port);
      net.pins.push({ component: compName, portId });
    }

    if (net.pins.length) nets.push(net);
  }

  // Recognize board-edge bridges (TB/jack): FOO ↔ FOO' on a *compact* part.
  // Do NOT promote multi-pin modules (e.g. MCU with GPIO8 on TPO and GPIO9 on
  // TPO') — those stay modules even though they touch a prime pair.
  for (const comp of compMap.values()) {
    if (!isBridgeShaped(comp)) continue;
    comp.passthrough = true;
    comp.passive = true; // geometry: compact like passives
  }

  for (const comp of compMap.values()) {
    for (const p of comp.ports) {
      if (!comp.portEdges[p.id]) comp.portEdges[p.id] = "E";
      if (comp.portOrder[p.id] == null) comp.portOrder[p.id] = 0;
    }
  }

  return {
    components: [...compMap.values()],
    nets,
    sot,
    warnings: [],
  };
}

/**
 * @param {string} cell
 */
function parsePortCell(cell) {
  const t = cell.trim();
  if (t === "x" || t === "X" || t === "*") {
    return { label: "", anonymous: true };
  }
  if (/^\([^)]+\)$/.test(t)) {
    return { label: t, anonymous: false };
  }
  return { label: t, anonymous: false };
}

/**
 * True if this component should be treated as a board-edge bridge (TB/jack).
 * Requires a FOO/FOO' pair and a compact shape — not a multi-pin module that
 * merely happens to sit on both sides of a prime pair.
 * @param {Component} comp
 */
function isBridgeShaped(comp) {
  if (!comp.ports.length) return false;
  const netNames = [...new Set(comp.ports.map((p) => p.net))];
  let hasPair = false;
  for (const n of netNames) {
    if (findPrimePartner(n, netNames)) {
      hasPair = true;
      break;
    }
  }
  if (!hasPair) return false;

  // Classic 2-pin TB/jack spanning exactly one prime pair
  if (comp.ports.length === 2) {
    return isPrimePair(comp.ports[0].net, comp.ports[1].net);
  }

  // Compact: every port anonymous or (LABEL), and still passive-looking.
  // Named module pins (GPIO8, SDA, …) disqualify.
  const compactPorts = comp.ports.every(
    (p) => p.anonymous || /^\([^)]+\)$/.test(p.label || "")
  );
  if (!compactPorts) return false;
  if (!comp.passive) return false;

  // Prefer small pin counts (single or dual TB). Larger named modules stay modules.
  return comp.ports.length <= 4;
}

/**
 * @param {Component} comp
 * @param {string} label
 * @param {boolean} anonymous
 */
function uniquePortId(comp, label, anonymous) {
  if (anonymous) {
    let n = 0;
    let id;
    do {
      id = `anon_${n++}`;
    } while (comp.ports.some((p) => p.id === id));
    return id;
  }
  let id = label;
  let n = 2;
  while (comp.ports.some((p) => p.id === id)) {
    id = `${label}#${n++}`;
  }
  return id;
}

/**
 * @param {Netlist} netlist
 * @param {string} name
 */
export function getComponent(netlist, name) {
  return netlist.components.find((c) => c.name === name) ?? null;
}

/**
 * True if component is a 2-pin passive with both ends anonymous (flippable).
 * @param {Component} comp
 */
export function isFlippablePassive(comp) {
  return (
    comp.passive &&
    !comp.passthrough &&
    comp.ports.length === 2 &&
    comp.ports.every((p) => p.anonymous)
  );
}

/** @param {Component} comp */
export function isPassthrough(comp) {
  return Boolean(comp.passthrough);
}

/**
 * For a bridge component, return { unprimed, primed } port ids if found.
 * @param {Component} comp
 */
export function bridgePortPair(comp) {
  if (!comp.passthrough) return null;
  for (const a of comp.ports) {
    for (const b of comp.ports) {
      if (a === b) continue;
      if (isPrimePair(a.net, b.net)) {
        const pa = pairKey(a.net);
        return pa.primed
          ? { unprimed: b, primed: a }
          : { unprimed: a, primed: b };
      }
    }
  }
  return null;
}

export { pairKey, isPrimePair, findPrimePartner, isPrimedNet, netBase } from "./nets.js";
