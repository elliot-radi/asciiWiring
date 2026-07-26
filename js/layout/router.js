/**
 * Orthogonal ASCII router with "/" hops and correct elbows.
 *
 * - Prefer short Manhattan paths
 * - Crossing a foreign net places "/" (hop); stubs lengthen around hops
 * - Elbow characters derived only from same-net connectivity at a cell
 * - 2-pin fully-anonymous passives: pick convenient end per net
 * - Sticky routes (issue 016):
 *   - Phase 1: reuse prior per-net cells when all pins unmoved + path valid
 *   - Phase 2: if some pins moved, keep corridor for unmoved pins and
 *     routeJoin only the movers (rubber-band stretch) instead of full A*
 */

import { measureBox, absolutePins, boundingBox, EDGE_DELTA } from "./geometry.js";

/** @typedef {import('../model/netlist.js').Netlist} Netlist */

/**
 * @typedef {{
 *   art: string,
 *   html: string,
 *   width: number,
 *   height: number,
 *   sticky?: { kept: string[], morph: string[], fresh: string[] }
 * }} RouteResult
 */

/**
 * @typedef {{
 *   pinIds: string,
 *   pinSig: string,
 *   pins: Record<string, { x: number, y: number }>,
 *   cells: { x: number, y: number }[]
 * }} StickyNet
 */

/** Session-only sticky cache (cleared on auto-layout / new SoT). */
/** @type {Map<string, StickyNet>} */
let stickyByNet = new Map();

/** Drop sticky paths (auto-layout, new document, explicit reset). */
export function clearStickyRoutes() {
  stickyByNet = new Map();
}

/** @returns {number} */
export function stickyRouteCount() {
  return stickyByNet.size;
}

/**
 * Test/debug snapshot of sticky corridors.
 * @returns {Record<string, { pinIds: string, pinSig: string, cellKey: string }>}
 */
export function getStickySnapshot() {
  /** @type {Record<string, { pinIds: string, pinSig: string, cellKey: string }>} */
  const out = {};
  for (const [name, s] of stickyByNet) {
    out[name] = {
      pinIds: s.pinIds,
      pinSig: s.pinSig,
      cellKey: s.cells
        .map((c) => `${c.x},${c.y}`)
        .sort()
        .join(";"),
    };
  }
  return out;
}

/** @param {StickyNet|undefined} s @returns {Record<string, {x:number,y:number}>} */
function stickyPinMap(s) {
  if (s?.pins && typeof s.pins === "object") return s.pins;
  return parsePinSig(s?.pinSig || "");
}

/**
 * @param {Netlist} netlist
 * @param {{ selected?: string|string[]|null, clearSticky?: boolean }} [opts]
 * @returns {RouteResult}
 */
export function routeAndRender(netlist, opts = {}) {
  // Do not mutate pin walls here — user GTP edits must stick across rerenders.
  if (opts.clearSticky) clearStickyRoutes();

  const selectedSet = new Set(
    Array.isArray(opts.selected)
      ? opts.selected
      : opts.selected
        ? [opts.selected]
        : []
  );
  const geoms = new Map(netlist.components.map((c) => [c.name, measureBox(c)]));
  /** @type {Map<string, any>} */
  const pinMap = new Map();
  let maxX = 40;
  let maxY = 24;

  for (const c of netlist.components) {
    const g = geoms.get(c.name);
    const bb = boundingBox(c, g);
    maxX = Math.max(maxX, bb.x2 + 14);
    maxY = Math.max(maxY, bb.y2 + 10);
    for (const p of absolutePins(c, g)) {
      pinMap.set(`${c.name}::${p.portId}`, p);
      maxX = Math.max(maxX, p.x + 14);
      maxY = Math.max(maxY, p.y + 8);
    }
  }

  // Canvas size from placed geometry. Top clearance for N stubs is ensured by
  // autoplace resolveOverlaps (shifts components down), not by growing height.
  const width = maxX + 8;
  const height = maxY + 8;

  /** @type {string[][]} */
  const grid = Array.from({ length: height }, () => Array(width).fill(" "));
  /** @type {string[][]} */
  const meta = Array.from({ length: height }, () => Array(width).fill(""));
  /** @type {(string|null)[][]} net at cell */
  const netAt = Array.from({ length: height }, () => Array(width).fill(null));

  // Component obstacles
  const blocked = Array.from({ length: height }, () => Array(width).fill(false));
  /** @type {Map<string, string>} cell -> net */
  const pinOwner = new Map();
  /** @type {Set<string>} */
  const pinKeys = new Set();

  for (const c of netlist.components) {
    const g = geoms.get(c.name);
    const bb = boundingBox(c, g);
    for (let y = bb.y; y <= bb.y2; y++) {
      for (let x = bb.x; x <= bb.x2; x++) {
        if (inB(x, y, width, height)) blocked[y][x] = true;
      }
    }
    for (const p of absolutePins(c, g)) {
      if (!inB(p.x, p.y, width, height)) continue;
      pinKeys.add(key(p.x, p.y));
      pinOwner.set(key(p.x, p.y), p.port.net);
      const d = EDGE_DELTA[p.edge] || EDGE_DELTA.E;
      const ex = p.x + d.dx;
      const ey = p.y + d.dy;
      if (inB(ex, ey, width, height)) pinOwner.set(key(ex, ey), p.port.net);
    }
  }

  // Collect stub jobs after signal routes
  /** @type {{anchor: any, name: string}[]} */
  const stubs = [];

  const signalNets = netlist.nets.filter((n) => !n.floating);
  const floatNets = netlist.nets.filter((n) => n.floating);

  /** @type {string[]} */
  const stickyKept = [];
  /** @type {string[]} */
  const stickyMorph = [];
  /** @type {string[]} */
  const stickyFresh = [];

  // Classify signal nets (issue 016): full keep → morph → fresh A*.
  /** @type {{ net: any, anchors: any[] }[]} */
  const signalFresh = [];
  /** @type {{ net: any, anchors: any[], cells: {x:number,y:number}[] }[]} */
  const signalSticky = [];
  /** @type {{ net: any, anchors: any[], cells: {x:number,y:number}[], moved: any[], unmoved: any[] }[]} */
  const signalMorph = [];

  for (const net of signalNets) {
    const anchors = resolveAnchors(net, pinMap, netlist);
    if (anchors.length < 2) continue;
    const pinIds = pinIdSignature(anchors);
    const pinSig = pinPosSignature(anchors);
    const prev = stickyByNet.get(net.name);
    if (prev && prev.pinIds === pinIds && prev.cells.length) {
      if (
        prev.pinSig === pinSig &&
        stickyPathValid(prev.cells, anchors, blocked, pinOwner, net.name, width, height)
      ) {
        signalSticky.push({ net, anchors, cells: prev.cells });
        continue;
      }
      const morph = tryMorphSticky(
        prev,
        anchors,
        blocked,
        pinOwner,
        net.name,
        width,
        height
      );
      if (morph) {
        signalMorph.push({ net, anchors, ...morph });
        continue;
      }
    }
    signalFresh.push({ net, anchors });
  }

  for (const { net, anchors, cells } of signalSticky) {
    paintStickyCells(grid, meta, netAt, cells, anchors, pinKeys, blocked, net.name, width, height);
    stickyKept.push(net.name);
  }
  for (const { net, anchors, cells, moved, unmoved } of signalMorph) {
    // Paint trunk for unmoved pins; movers join onto it (stretch / local spur).
    paintStickyCells(grid, meta, netAt, cells, unmoved, pinKeys, blocked, net.name, width, height);
    for (const pin of moved) {
      routeJoin(grid, meta, netAt, blocked, pinKeys, pinOwner, pin, width, height, net.name);
    }
    // Safety: if an unmoved pin lost contact, fall back to full route for this net
    const ok = unmoved.every((a) => pinTouchesNet(a, netAt, net.name, width, height));
    if (!ok) {
      // Wipe this net's cells and re-route fully
      clearNetCells(grid, meta, netAt, net.name, width, height, pinKeys);
      routeSignalNet(
        grid,
        meta,
        netAt,
        blocked,
        pinKeys,
        pinOwner,
        anchors,
        width,
        height,
        net.name,
        netlist
      );
      stickyFresh.push(net.name);
    } else {
      stickyMorph.push(net.name);
    }
  }
  for (const { net, anchors } of signalFresh) {
    routeSignalNet(
      grid,
      meta,
      netAt,
      blocked,
      pinKeys,
      pinOwner,
      anchors,
      width,
      height,
      net.name,
      netlist
    );
    stickyFresh.push(net.name);
  }

  for (const net of floatNets) {
    const anchors = resolveAnchors(net, pinMap, netlist);
    if (!anchors.length) continue;
    const { wired, stubbed } = hybridPartition(anchors, netlist);
    if (wired.length) {
      const pinIds = pinIdSignature(anchors);
      const pinSig = pinPosSignature(anchors);
      const prev = stickyByNet.get(net.name);
      const wiredAnchors = [...new Set(wired.flat())];
      if (prev && prev.pinIds === pinIds && prev.cells.length) {
        if (
          prev.pinSig === pinSig &&
          stickyPathValid(prev.cells, wiredAnchors, blocked, pinOwner, net.name, width, height)
        ) {
          paintStickyCells(
            grid,
            meta,
            netAt,
            prev.cells,
            wiredAnchors,
            pinKeys,
            blocked,
            net.name,
            width,
            height
          );
          stickyKept.push(net.name);
        } else {
          const morph = tryMorphSticky(
            prev,
            wiredAnchors,
            blocked,
            pinOwner,
            net.name,
            width,
            height
          );
          if (morph) {
            paintStickyCells(
              grid,
              meta,
              netAt,
              morph.cells,
              morph.unmoved,
              pinKeys,
              blocked,
              net.name,
              width,
              height
            );
            for (const pin of morph.moved) {
              routeJoin(
                grid,
                meta,
                netAt,
                blocked,
                pinKeys,
                pinOwner,
                pin,
                width,
                height,
                net.name
              );
            }
            stickyMorph.push(net.name);
          } else {
            for (const [a, b] of wired) {
              routePair(
                grid,
                meta,
                netAt,
                blocked,
                pinKeys,
                pinOwner,
                a,
                b,
                width,
                height,
                net.name
              );
            }
            stickyFresh.push(net.name);
          }
        }
      } else {
        for (const [a, b] of wired) {
          routePair(grid, meta, netAt, blocked, pinKeys, pinOwner, a, b, width, height, net.name);
        }
        stickyFresh.push(net.name);
      }
    }
    for (const a of stubbed) stubs.push({ anchor: a, name: net.name });
  }

  // Short stubs by default (len 1); lengthen only where a hop lands on the stub
  for (const { anchor, name } of stubs) {
    drawStub(grid, meta, netAt, blocked, pinOwner, anchor, name, width, height, 1);
  }
  extendStubsAroundHops(grid, meta, netAt, blocked, pinOwner, stubs, width, height);

  // Remove orphan spurs past elbows (degree-1 wire tips not at pins/labels)
  pruneDanglingWires(grid, meta, netAt, pinKeys, width, height);

  // Rebuild sticky cache from final painted nets (post-prune)
  /** @type {Map<string, StickyNet>} */
  const nextSticky = new Map();
  for (const net of signalNets) {
    const anchors = resolveAnchors(net, pinMap, netlist);
    if (anchors.length < 2) continue;
    const cells = harvestNetCells(netAt, width, height, net.name);
    if (!cells.length) continue;
    nextSticky.set(net.name, {
      pinIds: pinIdSignature(anchors),
      pinSig: pinPosSignature(anchors),
      pins: pinPosMap(anchors),
      cells,
    });
  }
  for (const net of floatNets) {
    const anchors = resolveAnchors(net, pinMap, netlist);
    if (!anchors.length) continue;
    const cells = harvestNetCells(netAt, width, height, net.name);
    if (!cells.length) continue;
    nextSticky.set(net.name, {
      pinIds: pinIdSignature(anchors),
      pinSig: pinPosSignature(anchors),
      pins: pinPosMap(anchors),
      cells,
    });
  }
  stickyByNet = nextSticky;

  // Stamp components last
  for (const c of netlist.components) {
    stampComponent(grid, meta, c, geoms.get(c.name), selectedSet.has(c.name));
  }
  for (const c of netlist.components) {
    for (const p of absolutePins(c, geoms.get(c.name))) {
      if (inB(p.x, p.y, width, height)) {
        grid[p.y][p.x] = "●";
        meta[p.y][p.x] = "pin-dot";
      }
    }
  }

  return {
    width,
    height,
    sticky: { kept: stickyKept, morph: stickyMorph, fresh: stickyFresh },
    ...gridToOutput(grid, meta, width, height),
  };
}

/* ── sticky routes (016 phase 1 + 2) ──────────────────────────── */

/** @param {any[]} anchors */
function pinIdSignature(anchors) {
  return anchors
    .map((a) => `${a.component}::${a.portId}`)
    .sort()
    .join("|");
}

/** @param {any[]} anchors */
function pinPosSignature(anchors) {
  return anchors
    .map((a) => `${a.component}::${a.portId}@${a.x},${a.y}`)
    .sort()
    .join("|");
}

/** @param {any[]} anchors */
function pinPosMap(anchors) {
  /** @type {Record<string, {x:number,y:number}>} */
  const m = {};
  for (const a of anchors) {
    m[`${a.component}::${a.portId}`] = { x: a.x, y: a.y };
  }
  return m;
}

/** @param {string} pinSig */
function parsePinSig(pinSig) {
  /** @type {Record<string, {x:number,y:number}>} */
  const m = {};
  if (!pinSig) return m;
  for (const part of pinSig.split("|")) {
    const at = part.lastIndexOf("@");
    if (at < 0) continue;
    const id = part.slice(0, at);
    const [xs, ys] = part.slice(at + 1).split(",");
    const x = Number(xs);
    const y = Number(ys);
    if (id && Number.isFinite(x) && Number.isFinite(y)) m[id] = { x, y };
  }
  return m;
}

/**
 * Phase 2: same pin set, some positions changed — keep corridor for unmoved
 * pins and return movers to routeJoin onto it.
 * @param {StickyNet} prev
 * @param {any[]} anchors
 * @param {boolean[][]} blocked
 * @param {Map<string,string>} pinOwner
 * @param {string} netName
 * @param {number} width
 * @param {number} height
 * @returns {{ cells: {x:number,y:number}[], moved: any[], unmoved: any[] }|null}
 */
function tryMorphSticky(prev, anchors, blocked, pinOwner, netName, width, height) {
  const prevPins = stickyPinMap(prev);
  /** @type {any[]} */
  const unmoved = [];
  /** @type {any[]} */
  const moved = [];
  for (const a of anchors) {
    const id = `${a.component}::${a.portId}`;
    const old = prevPins[id];
    if (old && old.x === a.x && old.y === a.y) unmoved.push(a);
    else moved.push(a);
  }
  if (!moved.length || !unmoved.length) return null;

  // Keep prior cells that are still clear of foreign obstacles/pins
  /** @type {{x:number,y:number}[]} */
  const valid = [];
  for (const c of prev.cells) {
    if (!inB(c.x, c.y, width, height)) continue;
    const po = pinOwner.get(key(c.x, c.y));
    if (po && po !== netName) continue;
    if (blocked[c.y][c.x] && po !== netName) continue;
    valid.push(c);
  }
  if (!valid.length) return null;

  /** @type {Set<string>} */
  let set = new Set(valid.map((c) => key(c.x, c.y)));
  for (const a of unmoved) {
    if (!inB(a.x, a.y, width, height)) return null;
    set.add(key(a.x, a.y));
  }

  // Restrict to cells reachable from unmoved pins
  set = stickyReachableFrom(unmoved, set);
  if (!unmoved.every((a) => pinTouchesSticky(a, set))) return null;

  if (unmoved.length >= 2) {
    // Drop spurs that only served old positions of moved pins
    set = pruneStickySpurs(unmoved, set);
    if (!stickyAnchorsConnected(unmoved, set)) return null;
  }
  // unmoved.length === 1: keep full reachable corridor (join movers; prune later)

  /** @type {{x:number,y:number}[]} */
  const cells = [];
  for (const k of set) {
    const [xs, ys] = k.split(",");
    const x = Number(xs);
    const y = Number(ys);
    // Skip pure pin keys with no wire history unless they were painted
    if (prev.cells.some((c) => c.x === x && c.y === y)) cells.push({ x, y });
  }
  if (!cells.length) return null;

  // Trunk must still touch every unmoved pin
  const cellSet = new Set(cells.map((c) => key(c.x, c.y)));
  for (const a of unmoved) cellSet.add(key(a.x, a.y));
  if (!unmoved.every((a) => pinTouchesSticky(a, cellSet))) return null;

  return { cells, moved, unmoved };
}

/** @param {any[]} anchors @param {Set<string>} set */
function stickyReachableFrom(anchors, set) {
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const seen = new Set();
  const q = [];
  for (const a of anchors) {
    const seeds = [key(a.x, a.y)];
    for (const [dx, dy] of dirs) seeds.push(key(a.x + dx, a.y + dy));
    const d = EDGE_DELTA[a.edge] || EDGE_DELTA.E;
    seeds.push(key(a.x + d.dx, a.y + d.dy));
    for (const sk of seeds) {
      if (!set.has(sk) && sk !== key(a.x, a.y)) continue;
      if (seen.has(sk)) continue;
      // Always allow the pin cell even if not in wire set
      seen.add(sk);
      const [xs, ys] = sk.split(",");
      q.push({ x: Number(xs), y: Number(ys) });
    }
    // Pin cell always in search even if not in set
    const pk = key(a.x, a.y);
    if (!seen.has(pk)) {
      seen.add(pk);
      q.push({ x: a.x, y: a.y });
    }
  }
  let qi = 0;
  while (qi < q.length) {
    const cur = q[qi++];
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const nk = key(nx, ny);
      if (seen.has(nk) || !set.has(nk)) continue;
      seen.add(nk);
      q.push({ x: nx, y: ny });
    }
  }
  // Return wire cells + anything reached (intersect with set, keep pin keys out of wire list via caller)
  /** @type {Set<string>} */
  const out = new Set();
  for (const k of seen) {
    if (set.has(k)) out.add(k);
  }
  for (const a of anchors) out.add(key(a.x, a.y));
  return out;
}

/**
 * Remove degree-1 chains that are not unmoved pin terminals (old join spurs).
 * @param {any[]} anchors
 * @param {Set<string>} set
 */
function pruneStickySpurs(anchors, set) {
  /** @type {Set<string>} */
  const terminals = new Set();
  for (const a of anchors) {
    terminals.add(key(a.x, a.y));
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const tk = key(a.x + dx, a.y + dy);
      if (set.has(tk)) terminals.add(tk);
    }
  }
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const s = new Set(set);
  let changed = true;
  while (changed) {
    changed = false;
    for (const k of [...s]) {
      if (terminals.has(k)) continue;
      const [xs, ys] = k.split(",");
      const x = Number(xs);
      const y = Number(ys);
      let deg = 0;
      for (const [dx, dy] of dirs) {
        if (s.has(key(x + dx, y + dy))) deg++;
      }
      if (deg <= 1) {
        s.delete(k);
        changed = true;
      }
    }
  }
  return s;
}

/** @param {any[]} anchors @param {Set<string>} set */
function stickyAnchorsConnected(anchors, set) {
  if (anchors.length < 2) return true;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const start = anchors[0];
  const seen = new Set([key(start.x, start.y)]);
  const q = [{ x: start.x, y: start.y }];
  let qi = 0;
  while (qi < q.length) {
    const cur = q[qi++];
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const nk = key(nx, ny);
      if (seen.has(nk)) continue;
      // Walk through set or onto other anchor cells
      const isAnchor = anchors.some((a) => a.x === nx && a.y === ny);
      if (!set.has(nk) && !isAnchor) continue;
      seen.add(nk);
      q.push({ x: nx, y: ny });
    }
  }
  return anchors.every((a) => seen.has(key(a.x, a.y)));
}

/**
 * Erase painted cells of a net (morph fallback before full re-route).
 * @param {string[][]} grid
 * @param {string[][]} meta
 * @param {(string|null)[][]} netAt
 * @param {string} netName
 * @param {number} width
 * @param {number} height
 * @param {Set<string>} pinKeys
 */
function clearNetCells(grid, meta, netAt, netName, width, height, pinKeys) {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (netAt[y][x] !== netName) continue;
      if (pinKeys.has(key(x, y))) continue;
      grid[y][x] = " ";
      meta[y][x] = "";
      netAt[y][x] = null;
    }
  }
}

/**
 * @param {(string|null)[][]} netAt
 * @param {number} width
 * @param {number} height
 * @param {string} netName
 */
function harvestNetCells(netAt, width, height, netName) {
  /** @type {{x:number,y:number}[]} */
  const cells = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (netAt[y][x] === netName) cells.push({ x, y });
    }
  }
  return cells;
}

/**
 * Prior path is reusable only if it stays clear of foreign obstacles/pins and
 * still orthogonally connects every anchor of the net.
 * @param {{x:number,y:number}[]} cells
 * @param {any[]} anchors
 * @param {boolean[][]} blocked
 * @param {Map<string,string>} pinOwner
 * @param {string} netName
 * @param {number} width
 * @param {number} height
 */
function stickyPathValid(cells, anchors, blocked, pinOwner, netName, width, height) {
  if (!cells.length || !anchors.length) return false;

  for (const c of cells) {
    if (!inB(c.x, c.y, width, height)) return false;
    const po = pinOwner.get(key(c.x, c.y));
    if (po && po !== netName) return false;
    if (blocked[c.y][c.x] && po !== netName) return false;
  }

  /** @type {Set<string>} */
  const set = new Set(cells.map((c) => key(c.x, c.y)));
  for (const a of anchors) {
    if (!inB(a.x, a.y, width, height)) return false;
    set.add(key(a.x, a.y));
    // Pin must touch the sticky corridor (cell or ortho neighbor in set)
    if (!pinTouchesSticky(a, set)) return false;
  }

  // One connected component covering all anchors
  const start = anchors[0];
  const sk = key(start.x, start.y);
  const seen = new Set([sk]);
  const q = [{ x: start.x, y: start.y }];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  let qi = 0;
  while (qi < q.length) {
    const cur = q[qi++];
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const nk = key(nx, ny);
      if (seen.has(nk) || !set.has(nk)) continue;
      seen.add(nk);
      q.push({ x: nx, y: ny });
    }
  }
  for (const a of anchors) {
    if (!seen.has(key(a.x, a.y))) return false;
  }
  return true;
}

/** @param {any} pin @param {Set<string>} set */
function pinTouchesSticky(pin, set) {
  if (set.has(key(pin.x, pin.y))) return true;
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    if (set.has(key(pin.x + dx, pin.y + dy))) return true;
  }
  const d = EDGE_DELTA[pin.edge] || EDGE_DELTA.E;
  if (set.has(key(pin.x + d.dx, pin.y + d.dy))) return true;
  return false;
}

/**
 * Paint a prior cell set; glyph dirs come from orthogonal neighbors in the set.
 * @param {string[][]} grid
 * @param {string[][]} meta
 * @param {(string|null)[][]} netAt
 * @param {{x:number,y:number}[]} cells
 * @param {any[]} anchors
 * @param {Set<string>} pinKeys
 * @param {boolean[][]} blocked
 * @param {string} netName
 * @param {number} width
 * @param {number} height
 */
function paintStickyCells(
  grid,
  meta,
  netAt,
  cells,
  anchors,
  pinKeys,
  blocked,
  netName,
  width,
  height
) {
  /** @type {Set<string>} */
  const set = new Set(cells.map((c) => key(c.x, c.y)));
  for (const a of anchors) set.add(key(a.x, a.y));

  const dirs4 = [
    [1, 0, "E"],
    [-1, 0, "W"],
    [0, 1, "S"],
    [0, -1, "N"],
  ];

  for (const c of cells) {
    if (!inB(c.x, c.y, width, height)) continue;
    const k = key(c.x, c.y);
    if (pinKeys.has(k)) continue;
    if (blocked[c.y][c.x]) continue;

    const existingNet = netAt[c.y][c.x];
    if (existingNet && existingNet !== netName) {
      grid[c.y][c.x] = "/";
      meta[c.y][c.x] = "wire hop";
      // Do not claim netAt — hop sits on foreign net
      continue;
    }

    /** @type {Set<string>} */
    const d = new Set();
    for (const [dx, dy, name] of dirs4) {
      if (set.has(key(c.x + dx, c.y + dy))) d.add(name);
    }
    if (d.size === 0) continue;
    if (d.size === 1) {
      const only = [...d][0];
      if (only === "E" || only === "W") {
        d.add("E");
        d.add("W");
      } else {
        d.add("N");
        d.add("S");
      }
    }
    if (existingNet === netName) mergeCharDirs(d, grid[c.y][c.x]);
    grid[c.y][c.x] = dirsToChar(d);
    meta[c.y][c.x] = "wire";
    netAt[c.y][c.x] = netName;
  }
}

/* ── anchors / hybrid ─────────────────────────────────────────── */

function resolveAnchors(net, pinMap, netlist) {
  return net.pins
    .map((pn) => pinMap.get(`${pn.component}::${pn.portId}`))
    .filter(Boolean);
}

/**
 * Floating rail wires only when two module pins face each other:
 *   left.E ↔ right.W  (horizontal)  or  top.S ↔ bottom.N (vertical).
 * Everything else stubs to label (including same-wall pairs like E–E).
 */
function hybridPartition(anchors, netlist) {
  const byName = Object.fromEntries(netlist.components.map((c) => [c.name, c]));
  const mods = anchors.filter((a) => !byName[a.component]?.passive);
  /** @type {[any, any][]} */
  const wired = [];
  const used = new Set();

  const sorted = [...mods].sort((a, b) => a.y - b.y || a.x - b.x);
  for (let i = 0; i < sorted.length; i++) {
    if (used.has(sorted[i])) continue;
    let best = null;
    let bestDist = Infinity;
    for (let j = i + 1; j < sorted.length; j++) {
      if (used.has(sorted[j])) continue;
      if (!facingPair(sorted[i], sorted[j])) continue;
      const d =
        Math.abs(sorted[i].x - sorted[j].x) + Math.abs(sorted[i].y - sorted[j].y);
      if (d < bestDist) {
        bestDist = d;
        best = sorted[j];
      }
    }
    if (best) {
      wired.push([sorted[i], best]);
      used.add(sorted[i]);
      used.add(best);
    }
  }

  return { wired, stubbed: anchors.filter((a) => !used.has(a)) };
}

/** True iff anchors face each other on a shared axis (E–W or N–S). */
function facingPair(a, b) {
  // Horizontal rail: left E meets right W, roughly same row
  const left = a.x <= b.x ? a : b;
  const right = a.x <= b.x ? b : a;
  if (
    left.edge === "E" &&
    right.edge === "W" &&
    right.x > left.x &&
    Math.abs(left.y - right.y) <= 1
  ) {
    return true;
  }
  // Vertical rail: top S meets bottom N, roughly same col
  const top = a.y <= b.y ? a : b;
  const bot = a.y <= b.y ? b : a;
  if (
    top.edge === "S" &&
    bot.edge === "N" &&
    bot.y > top.y &&
    Math.abs(top.x - bot.x) <= 1
  ) {
    return true;
  }
  return false;
}

/**
 * MST over anchors. Never connects the two ports of the same pass-through
 * component to each other (the body is the through-path).
 * Seeds from the topmost pin so trunks grow downward (more stable under Y nudges).
 * @param {any[]} anchors
 * @param {Netlist} [netlist]
 */
function mstPairs(anchors, netlist) {
  if (anchors.length < 2) return [];
  const byName = netlist
    ? Object.fromEntries(netlist.components.map((c) => [c.name, c]))
    : {};

  const forbidden = (a, b) => {
    if (a.component !== b.component) return false;
    const comp = byName[a.component];
    return Boolean(comp?.passthrough);
  };

  // Seed from topmost (then leftmost) — keeps vertical trunks stable when a
  // lower pin is nudged (avoids re-pairing R1↔TB1 and dropping horizontals).
  const seed = anchors.reduce((best, a) =>
    a.y < best.y || (a.y === best.y && a.x < best.x) ? a : best
  );

  /** @type {[any,any][]} */
  const pairs = [];
  const left = new Set(anchors.filter((a) => a !== seed));
  const tree = [seed];
  while (left.size) {
    let ba = null;
    let bb = null;
    let bd = Infinity;
    for (const a of tree) {
      for (const b of left) {
        if (forbidden(a, b)) continue;
        const d = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        // Prefer attaching higher pins first (stable branch height)
        const tie = d + a.y * 0.001 + b.y * 0.001;
        if (tie < bd) {
          bd = tie;
          ba = a;
          bb = b;
        }
      }
    }
    if (!bb) {
      // orphaned PT pin — attach geometrically nearest allowed
      for (const b of left) {
        for (const a of tree) {
          if (forbidden(a, b)) continue;
          const d = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
          if (d < bd) {
            bd = d;
            ba = a;
            bb = b;
          }
        }
      }
    }
    if (!bb) break;
    pairs.push([ba, bb]);
    tree.push(bb);
    left.delete(bb);
  }
  return pairs;
}

/**
 * Multi-pin signal nets: first pair is a full pin-to-pin route; each further
 * pin *joins* the nearest already-painted cell of this net. That keeps
 * horizontal branches at the joiner's row instead of re-dropping to a moved TB.
 */
function routeSignalNet(grid, meta, netAt, blocked, pinKeys, pinOwner, anchors, width, height, netName, netlist) {
  const pairs = mstPairs(anchors, netlist);
  if (!pairs.length) return;
  let painted = false;
  for (const [a, b] of pairs) {
    if (!painted) {
      routePair(grid, meta, netAt, blocked, pinKeys, pinOwner, a, b, width, height, netName);
      painted = true;
      continue;
    }
    // Which endpoint is not yet on this net's wires?
    const aOn = pinTouchesNet(a, netAt, netName, width, height);
    const bOn = pinTouchesNet(b, netAt, netName, width, height);
    if (aOn && !bOn) {
      routeJoin(grid, meta, netAt, blocked, pinKeys, pinOwner, b, width, height, netName);
    } else if (bOn && !aOn) {
      routeJoin(grid, meta, netAt, blocked, pinKeys, pinOwner, a, width, height, netName);
    } else if (!aOn && !bOn) {
      routePair(grid, meta, netAt, blocked, pinKeys, pinOwner, a, b, width, height, netName);
    }
    // both already on net — redundant MST edge, skip
  }
}

function pinTouchesNet(pin, netAt, netName, width, height) {
  // Pin cell or its outward escape already painted for this net
  if (inB(pin.x, pin.y, width, height) && netAt[pin.y][pin.x] === netName) return true;
  const d = EDGE_DELTA[pin.edge] || EDGE_DELTA.E;
  const ex = pin.x + d.dx;
  const ey = pin.y + d.dy;
  if (inB(ex, ey, width, height) && netAt[ey][ex] === netName) return true;
  // Neighbors (wire may sit one cell out after simplify)
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const nx = pin.x + dx;
    const ny = pin.y + dy;
    if (inB(nx, ny, width, height) && netAt[ny][nx] === netName) return true;
  }
  return false;
}

/** Route a pin to the nearest already-painted cell of netName (Steiner join). */
function routeJoin(grid, meta, netAt, blocked, pinKeys, pinOwner, pin, width, height, netName) {
  const startChain = escape(pin, blocked, pinOwner, netName, width, height, 1);
  const start = startChain[startChain.length - 1];
  const target = nearestNetCell(start, netAt, blocked, pinOwner, netName, width, height);
  if (!target) return;

  let path = findPath(start, target, blocked, pinOwner, netAt, netName, width, height, {
    preferHighHorizontal: true,
  });
  if (!path.length) return;
  path = simplifyPath(path);

  const chain = [{ x: pin.x, y: pin.y }, ...startChain];
  for (const c of path) {
    const last = chain[chain.length - 1];
    if (last.x !== c.x || last.y !== c.y) chain.push(c);
  }
  paintPath(grid, meta, netAt, simplifyPath(chain), pinKeys, blocked, netName);
}

/**
 * BFS to nearest *already painted* cell of netName (netAt only).
 * Do not use pinOwner — every pin of this net is pre-tagged there, so a join
 * would otherwise snap to its own pin and paint nothing.
 * Prefer higher (min y) on equal distance so branches stay at the joiner's row.
 */
function nearestNetCell(from, netAt, blocked, pinOwner, netName, width, height) {
  const q = [{ x: from.x, y: from.y, d: 0 }];
  const seen = new Set([key(from.x, from.y)]);
  /** @type {{x:number,y:number,d:number}|null} */
  let best = null;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  let qi = 0;
  while (qi < q.length && qi < 20000) {
    const cur = q[qi++];
    if (cur.d > 0 && netAt[cur.y][cur.x] === netName) {
      if (
        !best ||
        cur.d < best.d ||
        (cur.d === best.d && cur.y < best.y) ||
        (cur.d === best.d && cur.y === best.y && cur.x < best.x)
      ) {
        best = cur;
      }
      // Same distance ring may have a higher cell — keep scanning this d
      if (best && cur.d > best.d) break;
      continue;
    }
    if (best && cur.d > best.d) break;
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const nk = key(nx, ny);
      if (seen.has(nk) || !inB(nx, ny, width, height)) continue;
      const po = pinOwner.get(nk);
      if (po && po !== netName) continue;
      // May step onto painted same-net cells or free space; not foreign blocks
      if (blocked[ny][nx] && po !== netName && netAt[ny][nx] !== netName) continue;
      seen.add(nk);
      q.push({ x: nx, y: ny, d: cur.d + 1 });
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}

/* ── routing core ─────────────────────────────────────────────── */

function routePair(grid, meta, netAt, blocked, pinKeys, pinOwner, a, b, width, height, netName) {
  // Single-cell escape keeps elbows tight; longer escapes caused orphan spurs
  const startChain = escape(a, blocked, pinOwner, netName, width, height, 1);
  const endChain = escape(b, blocked, pinOwner, netName, width, height, 1);
  const start = startChain[startChain.length - 1];
  const end = endChain[endChain.length - 1];

  let path = findPath(start, end, blocked, pinOwner, netAt, netName, width, height, {
    preferHighHorizontal: true,
  });
  if (!path.length) return;
  path = simplifyPath(path);

  const chain = [{ x: a.x, y: a.y }, ...startChain];
  for (const c of path) {
    const last = chain[chain.length - 1];
    if (last.x !== c.x || last.y !== c.y) chain.push(c);
  }
  for (let i = endChain.length - 1; i >= 0; i--) {
    const c = endChain[i];
    const last = chain[chain.length - 1];
    if (last.x !== c.x || last.y !== c.y) chain.push(c);
  }
  chain.push({ x: b.x, y: b.y });

  paintPath(grid, meta, netAt, simplifyPath(chain), pinKeys, blocked, netName);
}

function escape(pin, blocked, pinOwner, netName, width, height, dist) {
  const d = EDGE_DELTA[pin.edge] || EDGE_DELTA.E;
  const cells = [];
  let x = pin.x;
  let y = pin.y;
  for (let i = 0; i < dist; i++) {
    const nx = x + d.dx;
    const ny = y + d.dy;
    if (!inB(nx, ny, width, height)) break;
    const own = pinOwner.get(key(nx, ny));
    if (blocked[ny][nx] && own !== netName) break;
    if (own && own !== netName && !blocked[ny][nx]) break;
    x = nx;
    y = ny;
    cells.push({ x, y });
  }
  if (!cells.length) {
    const nx = pin.x + d.dx;
    const ny = pin.y + d.dy;
    if (inB(nx, ny, width, height)) cells.push({ x: nx, y: ny });
    else cells.push({ x: pin.x, y: pin.y });
  }
  return cells;
}

/** Drop collinear intermediate points and trivial backtracks. */
function simplifyPath(path) {
  if (!path || path.length < 3) return path || [];
  // Remove immediate reversals: A-B-A
  let p = [...path];
  let changed = true;
  while (changed) {
    changed = false;
    const q = [p[0]];
    for (let i = 1; i < p.length; i++) {
      if (q.length >= 1 && q[q.length - 1].x === p[i].x && q[q.length - 1].y === p[i].y) {
        continue;
      }
      if (
        q.length >= 2 &&
        q[q.length - 2].x === p[i].x &&
        q[q.length - 2].y === p[i].y
      ) {
        q.pop();
        changed = true;
        continue;
      }
      q.push(p[i]);
    }
    p = q;
  }
  // Collapse collinear runs
  const out = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = out[out.length - 1];
    const b = p[i];
    const c = p[i + 1];
    const col =
      (a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y);
    if (col) continue;
    out.push(b);
  }
  out.push(p[p.length - 1]);
  return out;
}

function findPath(start, end, blocked, pinOwner, netAt, netName, width, height, opts = {}) {
  if (start.x === end.x && start.y === end.y) return [start];

  const walkable = (x, y) => {
    if (!inB(x, y, width, height)) return false;
    const po = pinOwner.get(key(x, y));
    if (po && po !== netName) return false; // never enter foreign pin/exit
    if (blocked[y][x]) {
      // only own pin cells
      if (po === netName) return true;
      return false;
    }
    return true;
  };

  // Try straight / elbows first (no hop)
  const clearOnly = (x, y) => walkable(x, y) && (!netAt[y][x] || netAt[y][x] === netName);

  const straight = tryOrtho(start, end, clearOnly);
  if (straight) return straight;

  // Elbow candidates. Prefer horizontal at the higher row (smaller y) so a Y-nudge
  // on a lower box does not pull an existing high branch downward.
  /** @type {{x:number,y:number}[]} */
  const mids = [];
  const pushMid = (m) => {
    if (mids.some((p) => p.x === m.x && p.y === m.y)) return;
    mids.push(m);
  };
  if (opts.preferHighHorizontal) {
    const hi = Math.min(start.y, end.y);
    pushMid({ x: end.x, y: hi });
    pushMid({ x: start.x, y: hi });
  }
  pushMid({ x: end.x, y: start.y }); // H then V from start
  pushMid({ x: start.x, y: end.y }); // V then H from start
  pushMid({ x: end.x, y: end.y });
  pushMid({ x: start.x, y: start.y });

  for (const mid of mids) {
    if (
      !clearOnly(mid.x, mid.y) &&
      !(mid.x === end.x && mid.y === end.y) &&
      !(mid.x === start.x && mid.y === start.y)
    ) {
      continue;
    }
    const p1 = tryOrtho(start, mid, clearOnly);
    const p2 = tryOrtho(mid, end, clearOnly);
    if (p1 && p2) return merge(p1, p2);
  }

  // A* allowing hops on foreign wires
  return astar(start, end, walkable, netAt, netName, width, height) || [start, end];
}

function tryOrtho(a, b, ok) {
  if (a.x !== b.x && a.y !== b.y) return null;
  const path = [{ x: a.x, y: a.y }];
  let x = a.x;
  let y = a.y;
  while (x !== b.x || y !== b.y) {
    if (x !== b.x) x += Math.sign(b.x - x);
    else y += Math.sign(b.y - y);
    if (!ok(x, y) && !(x === b.x && y === b.y) && !(x === a.x && y === a.y)) return null;
    path.push({ x, y });
  }
  return path;
}

function merge(p1, p2) {
  const out = [...p1];
  for (const c of p2) {
    const last = out[out.length - 1];
    if (last.x === c.x && last.y === c.y) continue;
    out.push(c);
  }
  return out;
}

function astar(start, end, walkable, netAt, netName, width, height) {
  const h = (x, y) => Math.abs(x - end.x) + Math.abs(y - end.y);
  /** @type {Map<string, any>} */
  const nodes = new Map();
  const open = new Map();
  const closed = new Set();
  const sk = key(start.x, start.y);
  nodes.set(sk, { x: start.x, y: start.y, g: 0, f: h(start.x, start.y), px: null, py: null });
  open.set(sk, nodes.get(sk));
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  let steps = 0;
  while (open.size && steps++ < 25000) {
    let bk = null;
    let bf = Infinity;
    for (const [k, n] of open) {
      if (n.f < bf) {
        bf = n.f;
        bk = k;
      }
    }
    const cur = open.get(bk);
    open.delete(bk);
    closed.add(bk);
    if (cur.x === end.x && cur.y === end.y) {
      const path = [];
      let c = cur;
      while (c) {
        path.push({ x: c.x, y: c.y });
        if (c.px == null) break;
        c = nodes.get(key(c.px, c.py));
      }
      path.reverse();
      return path;
    }
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!walkable(nx, ny)) continue;
      const nk = key(nx, ny);
      if (closed.has(nk)) continue;
      let cost = 1;
      if (cur.px != null) {
        const pdx = cur.x - cur.px;
        const pdy = cur.y - cur.py;
        // Stronger turn penalty → fewer jogs when a slightly longer straight exists
        if (pdx !== dx || pdy !== dy) cost += 0.85;
      }
      const owner = netAt[ny][nx];
      if (owner && owner !== netName) cost += 2.5; // hop
      else if (owner === netName) cost -= 1.2; // stick to existing trunk / branch

      const g = cur.g + cost;
      const prev = nodes.get(nk);
      if (!prev || g < prev.g - 1e-9) {
        const node = { x: nx, y: ny, g, f: g + h(nx, ny), px: cur.x, py: cur.y };
        nodes.set(nk, node);
        open.set(nk, node);
      }
    }
  }
  return null;
}

/* ── paint ────────────────────────────────────────────────────── */

function paintPath(grid, meta, netAt, path, pinKeys, blocked, netName) {
  if (!path || path.length < 2) return;

  // Expand vertices into full orthographic segments (simplifyPath may keep only corners)
  /** @type {{x:number,y:number}[]} */
  const cells = [];
  const pushCell = (x, y) => {
    const last = cells[cells.length - 1];
    if (last && last.x === x && last.y === y) return;
    cells.push({ x, y });
  };
  pushCell(path[0].x, path[0].y);
  for (let i = 0; i < path.length - 1; i++) {
    let x = path[i].x;
    let y = path[i].y;
    const tx = path[i + 1].x;
    const ty = path[i + 1].y;
    if (x !== tx && y !== ty) {
      // non-ortho: step x then y
      while (x !== tx) {
        x += Math.sign(tx - x);
        pushCell(x, y);
      }
      while (y !== ty) {
        y += Math.sign(ty - y);
        pushCell(x, y);
      }
    } else {
      while (x !== tx || y !== ty) {
        if (x !== tx) x += Math.sign(tx - x);
        else y += Math.sign(ty - y);
        pushCell(x, y);
      }
    }
  }

  /** @type {Map<string, Set<string>>} */
  const dirs = new Map();
  const add = (x, y, d) => {
    const k = key(x, y);
    if (!dirs.has(k)) dirs.set(k, new Set());
    dirs.get(k).add(d);
  };
  for (let i = 0; i < cells.length - 1; i++) {
    const a = cells[i];
    const b = cells[i + 1];
    if (b.x > a.x) {
      add(a.x, a.y, "E");
      add(b.x, b.y, "W");
    } else if (b.x < a.x) {
      add(a.x, a.y, "W");
      add(b.x, b.y, "E");
    } else if (b.y > a.y) {
      add(a.x, a.y, "S");
      add(b.x, b.y, "N");
    } else if (b.y < a.y) {
      add(a.x, a.y, "N");
      add(b.x, b.y, "S");
    }
  }

  for (const cur of cells) {
    if (!inB(cur.x, cur.y, grid[0].length, grid.length)) continue;
    const k = key(cur.x, cur.y);
    if (pinKeys.has(k)) continue;
    if (blocked[cur.y][cur.x]) continue;

    const existingNet = netAt[cur.y][cur.x];
    if (existingNet && existingNet !== netName) {
      grid[cur.y][cur.x] = "/";
      meta[cur.y][cur.x] = "wire hop";
      continue;
    }

    const d = dirs.get(k) || new Set();
    if (existingNet === netName) mergeCharDirs(d, grid[cur.y][cur.x]);

    if (d.size === 1) {
      const only = [...d][0];
      if (only === "E" || only === "W") {
        d.add("E");
        d.add("W");
      } else {
        d.add("N");
        d.add("S");
      }
    }

    grid[cur.y][cur.x] = dirsToChar(d);
    meta[cur.y][cur.x] = "wire";
    netAt[cur.y][cur.x] = netName;
  }
}

function mergeCharDirs(dirs, ch) {
  const map = {
    "─": ["E", "W"],
    "│": ["N", "S"],
    "┌": ["S", "E"],
    "┐": ["S", "W"],
    "└": ["N", "E"],
    "┘": ["N", "W"],
    "├": ["N", "S", "E"],
    "┤": ["N", "S", "W"],
    "┬": ["E", "W", "S"],
    "┴": ["E", "W", "N"],
    "┼": ["N", "E", "S", "W"],
  };
  for (const d of map[ch] || []) dirs.add(d);
}

function dirsToChar(dirs) {
  const n = dirs.has("N");
  const e = dirs.has("E");
  const s = dirs.has("S");
  const w = dirs.has("W");
  const c = (n ? 1 : 0) + (e ? 2 : 0) + (s ? 4 : 0) + (w ? 8 : 0);
  switch (c) {
    case 3:
      return "└";
    case 9:
      return "┘";
    case 6:
      return "┌";
    case 12:
      return "┐";
    case 5:
      return "│";
    case 10:
      return "─";
    case 7:
      return "├";
    case 13:
      return "┤";
    case 11:
      return "┴";
    case 14:
      return "┬";
    case 15:
      return "┼";
    case 1:
    case 4:
      return "│";
    case 2:
    case 8:
      return "─";
    default:
      return "─";
  }
}

/* ── stubs ────────────────────────────────────────────────────── */

function drawStub(grid, meta, netAt, blocked, pinOwner, anchor, netName, width, height, len = 1) {
  const d = EDGE_DELTA[anchor.edge] || EDGE_DELTA.E;
  const cells = [];
  let x = anchor.x;
  let y = anchor.y;
  for (let i = 0; i < len; i++) {
    x += d.dx;
    y += d.dy;
    if (!inB(x, y, width, height)) break;
    if (blocked[y][x]) break;
    const po = pinOwner.get(key(x, y));
    if (po && po !== netName) break;
    // Don't march through foreign wires — hop extension handles that later
    if (netAt[y][x] && netAt[y][x] !== netName) break;
    cells.push({ x, y });
  }
  if (!cells.length) return;

  const chain = [{ x: anchor.x, y: anchor.y }, ...cells];
  paintPath(grid, meta, netAt, chain, new Set([key(anchor.x, anchor.y)]), blocked, netName);

  // label past end
  const last = cells[cells.length - 1];
  placeLabel(grid, meta, netAt, blocked, last, d, netName, width, height);
}

function placeLabel(grid, meta, netAt, blocked, last, d, text, width, height) {
  let lx = last.x;
  let ly = last.y;
  if (d.dx > 0) {
    lx = last.x + 1;
    ly = last.y;
  } else if (d.dx < 0) {
    lx = last.x - text.length;
    ly = last.y;
  } else if (d.dy > 0) {
    lx = last.x - Math.floor(text.length / 2);
    ly = last.y + 1;
  } else {
    lx = last.x - Math.floor(text.length / 2);
    ly = last.y - 1;
  }
  writeLabel(grid, meta, netAt, blocked, lx, ly, text, width, height);
}

function writeLabel(grid, meta, netAt, blocked, x, y, text, width, height) {
  if (!inB(0, y, width, height)) return;
  const fits = (ox, oy) => {
    for (let i = 0; i < text.length; i++) {
      const cx = ox + i;
      if (!inB(cx, oy, width, height)) return false;
      if (blocked[oy][cx]) return false;
      if (grid[oy][cx] !== " ") return false;
    }
    return true;
  };
  let lx = x;
  let ly = y;
  if (!fits(lx, ly)) {
    for (const [tx, ty] of [
      [x + 1, y],
      [x, y + 1],
      [x, y - 1],
      [x - 1, y],
      [x + 2, y],
    ]) {
      if (fits(tx, ty)) {
        lx = tx;
        ly = ty;
        break;
      }
    }
  }
  for (let i = 0; i < text.length; i++) {
    const cx = lx + i;
    if (!inB(cx, ly, width, height)) continue;
    if (blocked[ly][cx] || grid[ly][cx] !== " ") continue;
    grid[ly][cx] = text[i];
    meta[ly][cx] = "float-label";
  }
}

function extendStubsAroundHops(grid, meta, netAt, blocked, pinOwner, stubs, width, height) {
  // Only lengthen when a hop sits on/adjacent to a stub so each side of `/` has ≥1 segment
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (grid[y][x] !== "/") continue;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inB(nx, ny, width, height)) continue;
        if (meta[ny][nx] !== "wire" || !netAt[ny][nx]) continue;
        const ox = x - dx;
        const oy = y - dy;
        if (!inB(ox, oy, width, height)) continue;
        if (blocked[oy][ox]) continue;
        if (grid[oy][ox] === " " && !pinOwner.has(key(ox, oy))) {
          const net = netAt[ny][nx];
          grid[oy][ox] = dx !== 0 ? "─" : "│";
          meta[oy][ox] = "wire";
          netAt[oy][ox] = net;
        }
      }
    }
  }
}

/**
 * Remove orphan spurs past elbows: only delete wire tips with degree 0
 * (isolated) or degree 1 that are NOT adjacent to a pin, hop, or float-label
 * and whose single neighbor is itself a tee/cross (orphan protrusion).
 *
 * Conservative: never delete cells that sit on a straight run (deg≥2) or
 * simple stub tips anchored at a pin (deg 1 + pin neighbor).
 */
function pruneDanglingWires(grid, meta, netAt, pinKeys, width, height) {
  const dirs4 = [
    [1, 0, "E"],
    [-1, 0, "W"],
    [0, 1, "S"],
    [0, -1, "N"],
  ];

  const sameNetWire = (x, y, net) => {
    if (!inB(x, y, width, height)) return false;
    if (grid[y][x] === "/") return true; // hop bridges nets visually
    return meta[y][x] === "wire" && netAt[y][x] === net;
  };

  const neighbors = (x, y, net) => {
    /** @type {{x:number,y:number,dir:string}[]} */
    const out = [];
    for (const [dx, dy, dir] of dirs4) {
      const nx = x + dx;
      const ny = y + dy;
      if (sameNetWire(nx, ny, net)) out.push({ x: nx, y: ny, dir });
      else if (pinKeys.has(key(nx, ny))) out.push({ x: nx, y: ny, dir, pin: true });
    }
    return out;
  };

  let changed = true;
  let guard = 0;
  while (changed && guard++ < 80) {
    changed = false;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (meta[y][x] !== "wire") continue;
        const net = netAt[y][x];
        if (!net) continue;
        const nb = neighbors(x, y, net);
        const wireNb = nb.filter((n) => !n.pin);
        const pinNb = nb.filter((n) => n.pin);
        const labelNb = dirs4.some(([dx, dy]) => {
          const nx = x + dx;
          const ny = y + dy;
          return inB(nx, ny, width, height) && meta[ny][nx] === "float-label";
        });

        // Isolated fragment
        if (nb.length === 0 && !labelNb) {
          grid[y][x] = " ";
          meta[y][x] = "";
          netAt[y][x] = null;
          changed = true;
          continue;
        }

        // Orphan spur: exactly one wire neighbor, no pin, no label —
        // and that neighbor has deg≥3 (we're a protrusion past a tee)
        if (wireNb.length === 1 && pinNb.length === 0 && !labelNb) {
          const n0 = wireNb[0];
          const nDeg = neighbors(n0.x, n0.y, net).length;
          if (nDeg >= 3) {
            grid[y][x] = " ";
            meta[y][x] = "";
            netAt[y][x] = null;
            changed = true;
          }
        }
      }
    }
  }

  // Rebuild glyphs from true neighbor connectivity
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (meta[y][x] !== "wire") continue;
      const net = netAt[y][x];
      const d = new Set();
      for (const [dx, dy, dir] of dirs4) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inB(nx, ny, width, height)) continue;
        if (pinKeys.has(key(nx, ny)) || sameNetWire(nx, ny, net)) d.add(dir);
      }
      if (d.size === 0) {
        grid[y][x] = " ";
        meta[y][x] = "";
        netAt[y][x] = null;
      } else if (d.size === 1) {
        const only = [...d][0];
        grid[y][x] = only === "E" || only === "W" ? "─" : "│";
      } else {
        grid[y][x] = dirsToChar(d);
      }
    }
  }
}

/* ── stamp ────────────────────────────────────────────────────── */

function stampComponent(grid, meta, comp, geom, selected) {
  const ox = comp.x;
  const oy = comp.y;
  const { w, h, pins, titleRow, titleCol, nLabelRow, sLabelRow } = geom;
  const cls = selected ? "comp selected" : "comp";

  const set = (lx, ly, ch, m = cls) => {
    const x = ox + lx;
    const y = oy + ly;
    if (!inB(x, y, grid[0].length, grid.length)) return;
    grid[y][x] = ch;
    meta[y][x] = m;
  };

  for (let ly = 0; ly < h; ly++) {
    for (let lx = 0; lx < w; lx++) {
      const top = ly === 0;
      const bot = ly === h - 1;
      const left = lx === 0;
      const right = lx === w - 1;
      if (top && left) set(lx, ly, "┌");
      else if (top && right) set(lx, ly, "┐");
      else if (bot && left) set(lx, ly, "└");
      else if (bot && right) set(lx, ly, "┘");
      else if (top || bot) set(lx, ly, "─");
      else if (left || right) set(lx, ly, "│");
      else set(lx, ly, " ");
    }
  }

  for (let i = 0; i < comp.name.length; i++) set(titleCol + i, titleRow, comp.name[i]);

  const maxW = pins.filter((p) => p.edge === "W").reduce((m, p) => Math.max(m, p.label.length), 0);

  for (const p of pins) {
    const lab = p.label;
    if (lab) {
      if (p.edge === "E") {
        let start = w - 2 - lab.length;
        if (start < maxW + 2) start = maxW + 2;
        for (let i = 0; i < lab.length; i++) {
          const lx = start + i;
          if (lx >= 1 && lx <= w - 2) set(lx, p.ly, lab[i]);
        }
      } else if (p.edge === "W") {
        for (let i = 0; i < lab.length; i++) {
          if (1 + i <= w - 2) set(1 + i, p.ly, lab[i]);
        }
      } else if (p.edge === "N" && nLabelRow != null) {
        // label immediately under N border, centered on pin column
        const start = p.lx - Math.floor(lab.length / 2);
        for (let i = 0; i < lab.length; i++) {
          const lx = start + i;
          if (lx >= 1 && lx <= w - 2) set(lx, nLabelRow, lab[i]);
        }
      } else if (p.edge === "S" && sLabelRow != null) {
        const start = p.lx - Math.floor(lab.length / 2);
        for (let i = 0; i < lab.length; i++) {
          const lx = start + i;
          if (lx >= 1 && lx <= w - 2) set(lx, sLabelRow, lab[i]);
        }
      }
    }
    set(p.lx, p.ly, "●", "pin-dot");
  }
}

function gridToOutput(grid, meta, width, height) {
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (grid[y][x] !== " ") {
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }
  maxX = Math.min(width - 1, maxX + 1);
  maxY = Math.min(height - 1, maxY + 1);

  const artLines = [];
  const htmlLines = [];
  for (let y = 0; y <= maxY; y++) {
    let art = "";
    let html = "";
    let open = null;
    let buf = "";
    const flush = () => {
      if (!buf) return;
      if (!open) html += esc(buf);
      else html += `<span class="${open}">${esc(buf)}</span>`;
      buf = "";
    };
    for (let x = 0; x <= maxX; x++) {
      const ch = grid[y][x] ?? " ";
      art += ch;
      const m = meta[y][x] || "";
      if (m !== open) {
        flush();
        open = m || null;
      }
      buf += ch;
    }
    flush();
    artLines.push(art.replace(/\s+$/, ""));
    htmlLines.push(html.replace(/\s+$/, ""));
  }
  while (artLines.length && artLines[artLines.length - 1].trim() === "") {
    artLines.pop();
    htmlLines.pop();
  }
  return { art: artLines.join("\n") + "\n", html: htmlLines.join("\n") + "\n" };
}

function esc(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function key(x, y) {
  return `${x},${y}`;
}

function inB(x, y, w, h) {
  return x >= 0 && y >= 0 && x < w && y < h;
}
