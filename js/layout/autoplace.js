/**
 * Best-effort geometric layout → LayoutDoc.
 *
 * Portrait-ish packing:
 *  - Dense bus modules on top row(s), E–W facing, pin order aligned for straight runs
 *  - Other modules on lower rows under their strongest peer
 *  - ° / single-ended pins on outer walls out of the thoroughfare
 *  - Passives near trunks
 */

import { measureBox, boundingBox, absolutePins } from "./geometry.js";
import { layoutFromNetlist, applyLayoutDoc, EDGES } from "./layout.js";
import { isFlippablePassive, bridgePortPair, pairKey } from "../model/netlist.js";

/** @typedef {import('../model/netlist.js').Netlist} Netlist */
/** @typedef {import('../model/netlist.js').Component} Component */
/** @typedef {import('../model/netlist.js').Edge} Edge */
/** @typedef {import('./layout.js').LayoutDoc} LayoutDoc */

/**
 * Full auto layout. Mutates netlist; returns LayoutDoc.
 * @param {Netlist} netlist
 * @param {{ keepPositions?: boolean, only?: string[] }} [opts]
 * @returns {LayoutDoc}
 */
export function autoLayout(netlist, opts = {}) {
  const modules = netlist.components.filter((c) => !c.passive);
  const passives = netlist.components.filter((c) => c.passive);

  if (!opts.keepPositions) {
    placeModulesPortrait(netlist, modules);
    assignModuleSides(netlist, modules);
    alignBusPinOrders(netlist, modules);
    placePassives(netlist, passives, modules);
    assignPassiveSides(netlist, passives);
  } else {
    // Only place components listed in only[], or missing positions
    const targets = new Set(
      opts.only ||
        netlist.components.filter((c) => c.x === 0 && c.y === 0).map((c) => c.name)
    );
    const m = modules.filter((c) => targets.has(c.name));
    const p = passives.filter((c) => targets.has(c.name));
    if (m.length) {
      placeModulesPortrait(netlist, m, { among: modules });
      assignModuleSides(netlist, m);
    }
    alignBusPinOrders(netlist, modules);
    if (p.length) {
      placePassives(netlist, p, modules);
      assignPassiveSides(netlist, p);
    }
  }

  resolveOverlaps(netlist);
  return layoutFromNetlist(netlist);
}

/* ── module placement ─────────────────────────────────────────── */

/**
 * @param {Netlist} netlist
 * @param {Component[]} modules
 * @param {{ among?: Component[] }} [ctx]
 */
function placeModulesPortrait(netlist, modules, ctx = {}) {
  if (!modules.length) return;
  const allMods = ctx.among || modules;
  const weight = pairWeights(netlist);

  // Seed: MCU-like or highest module-module non-floating degree
  const score = (c) => {
    let d = 0;
    for (const net of netlist.nets) {
      if (net.floating) continue;
      if (!net.pins.some((p) => p.component === c.name)) continue;
      d += net.pins.filter((p) => {
        const o = allMods.find((m) => m.name === p.component);
        return o && o.name !== c.name;
      }).length;
    }
    if (/esp|mcu|arduino|pico|stm32|nrf|rp2040/i.test(c.name)) d += 50;
    return d;
  };

  const ordered = [...modules].sort((a, b) => score(b) - score(a));
  const placed = new Set();
  const gapX = 8;
  const gapY = 4;
  const row0y = 1;

  // Place seed and its strongest bus peer on row 0 (portrait: max 2 on top)
  const seed = ordered[0];
  seed.x = 2;
  seed.y = row0y;
  placed.add(seed.name);

  /** @type {Component[]} */
  const row0 = [seed];
  const remaining = ordered.filter((c) => c !== seed);
  // Only the single strongest peer with a real multi-net bus joins row 0
  {
    let best = null;
    let bestW = -1;
    for (const c of remaining) {
      const w = weight.get(seed.name)?.get(c.name) || 0;
      if (w > bestW) {
        bestW = w;
        best = c;
      }
    }
    // Require meaningful bus (e.g. I2C+power ≈ several edges); skip single-net peripherals
    if (best && bestW >= 4) {
      best.x = seed.x + measureBox(seed).w + gapX;
      best.y = row0y;
      row0.push(best);
      placed.add(best.name);
      remaining.splice(remaining.indexOf(best), 1);
    }
  }

  // Remaining modules: lower row(s), under strongest peer, packed L→R
  let row1y = row0y + Math.max(...row0.map((c) => measureBox(c).h)) + gapY + 2;
  // Sort remaining by peer x so left-to-right matches top row
  remaining.sort((a, b) => {
    const peerX = (c) => {
      let px = 0;
      let bw = -1;
      for (const r of row0) {
        const w = weight.get(c.name)?.get(r.name) || 0;
        if (w > bw) {
          bw = w;
          px = r.x;
        }
      }
      return px;
    };
    return peerX(a) - peerX(b) || a.name.localeCompare(b.name);
  });
  let cursorX = 2;
  for (const c of remaining) {
    let peer = null;
    let bestW = -1;
    for (const r of [...row0, ...modules.filter((m) => placed.has(m.name))]) {
      const w = weight.get(c.name)?.get(r.name) || 0;
      if (w > bestW) {
        bestW = w;
        peer = r;
      }
    }
    if (peer && bestW > 0) {
      c.x = Math.max(cursorX, peer.x);
      c.y = Math.max(row1y, peer.y + measureBox(peer).h + gapY);
    } else {
      c.x = cursorX;
      c.y = row1y;
    }
    cursorX = c.x + measureBox(c).w + gapX;
    placed.add(c.name);
  }

  // If only one row filled and we have 2 modules that weren't both on row0
  // (already handled). Align tops within each row.
  const rows = new Map();
  for (const c of modules) {
    const key = c.y;
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(c);
  }
  for (const row of rows.values()) {
    const top = Math.min(...row.map((c) => c.y));
    for (const c of row) c.y = top;
    // left-to-right pack
    row.sort((a, b) => a.x - b.x);
    let x = Math.min(...row.map((c) => c.x));
    for (const c of row) {
      c.x = x;
      x += measureBox(c).w + gapX;
    }
  }
}

/**
 * Assign walls: bus toward peer, floating outer.
 * Passives are assumed to hang below modules (not yet placed).
 * @param {Netlist} netlist
 * @param {Component[]} modules
 */
function assignModuleSides(netlist, modules) {
  const byName = Object.fromEntries(netlist.components.map((c) => [c.name, c]));

  for (const comp of modules) {
    /** @type {Record<string, Record<Edge, number>>} */
    const scores = {};
    for (const p of comp.ports) scores[p.id] = { N: 0, E: 0, S: 0, W: 0 };

    for (const net of netlist.nets) {
      const mine = net.pins.filter((pn) => pn.component === comp.name);
      if (!mine.length) continue;
      const others = net.pins
        .filter((pn) => pn.component !== comp.name)
        .map((pn) => byName[pn.component])
        .filter(Boolean);
      const modOthers = others.filter((o) => !o.passive);
      const pasOthers = others.filter((o) => o.passive);

      for (const mp of mine) {
        // Module peers: face them (E/W preferred on same row)
        for (const other of modOthers) {
          const dx = other.x + measureBox(other).w / 2 - (comp.x + measureBox(comp).w / 2);
          const dy = other.y + measureBox(other).h / 2 - (comp.y + measureBox(comp).h / 2);
          /** @type {Edge} */
          let edge;
          if (Math.abs(dx) >= Math.abs(dy) * 0.6) edge = dx >= 0 ? "E" : "W";
          else edge = dy >= 0 ? "S" : "N";
          const w = net.floating ? 2.5 : 5;
          scores[mp.portId][edge] += w;
        }

        // Passive-only peers: hang below (S) — passives placed later under module
        if (!modOthers.length && pasOthers.length) {
          scores[mp.portId].S += net.floating ? 2 : 6;
        }

        // True single-ended floating leaf
        if (!others.length) {
          if (/gnd|vss|ground/i.test(net.name)) scores[mp.portId].S += 6;
          else if (isPower(net.name)) scores[mp.portId].N += 4;
          else scores[mp.portId].E += 2;
        }

        // Floating with module peers also has passive leaves: keep bus face, don't pull to S
        if (net.floating && modOthers.length && pasOthers.length) {
          scores[mp.portId].S -= 2;
        }
      }
    }

    // Greedy assign: prefer E/W for non-float; allow N/S for floats & drops
    const counts = { N: 0, E: 0, S: 0, W: 0 };
    // Sort ports: non-float first so they claim bus faces
    const portList = [...comp.ports].sort(
      (a, b) => Number(a.floatingNet) - Number(b.floatingNet)
    );
    for (const p of portList) {
      const sc = scores[p.id];
      let best = /** @type {Edge} */ ("E");
      let bestS = -Infinity;
      for (const e of EDGES) {
        let s = sc[e] * 10 - counts[e] * 2.5;
        if (!p.floatingNet && (e === "N" || e === "S") && sc.E + sc.W > 0) s -= 8;
        if (s > bestS) {
          bestS = s;
          best = e;
        }
      }
      comp.portEdges[p.id] = best;
      counts[best]++;
    }
  }

  // Floating single-ended (no module peer): park out of the routing corridor.
  // Prefer a shared outer wall (usually E) so °3.3V / °GND / °5V sit together
  // at the upper corner rather than straddling N+S into vertical trunks.
  for (const comp of modules) {
    const busFace = dominantBusFace(comp);
    /** @type {Edge} */
    let floatWall = "E";
    if (busFace === "E") floatWall = "W";
    else if (busFace === "W") floatWall = "E";
    else if (busFace === "S") floatWall = "E";
    else floatWall = "E"; // bus on N → floats still on E (out of top corridor)

    const floatPorts = comp.ports.filter((p) => {
      if (!p.floatingNet) return false;
      const net = netlist.nets.find((n) => n.name === p.net);
      const modPeers = (net?.pins || []).filter((pn) => {
        if (pn.component === comp.name) return false;
        const o = byName[pn.component];
        return o && !o.passive;
      });
      return modPeers.length < 1;
    });
    if (!floatPorts.length) continue;

    // Order on the float wall: power first (top on E/W), then others, GND last
    const ordered = [...floatPorts].sort((a, b) => {
      const ra = floatRank(a.net);
      const rb = floatRank(b.net);
      if (ra !== rb) return ra - rb;
      return a.id.localeCompare(b.id);
    });
    for (const p of ordered) {
      comp.portEdges[p.id] = floatWall;
    }
    // Pack at the upper end of E/W (T→B order starts at 0)
    const existing = comp.ports.filter(
      (p) => comp.portEdges[p.id] === floatWall && !ordered.includes(p)
    );
    let i = 0;
    for (const p of existing) {
      comp.portOrder[p.id] = i++;
    }
    for (const p of ordered) {
      comp.portOrder[p.id] = i++;
    }
  }
}

/** Lower = higher on E/W wall (T→B). Power up top, GND at bottom of the float bank. */
function floatRank(netName) {
  if (isPower(netName) && !/gnd|vss|ground/i.test(netName)) return 0;
  if (/gnd|vss|ground/i.test(netName)) return 2;
  return 1;
}

function dominantBusFace(comp) {
  const counts = { N: 0, E: 0, S: 0, W: 0 };
  for (const p of comp.ports) {
    if (p.floatingNet) continue;
    counts[comp.portEdges[p.id] || "E"]++;
  }
  let best = /** @type {Edge} */ ("E");
  let n = -1;
  for (const e of EDGES) {
    if (counts[e] > n) {
      n = counts[e];
      best = e;
    }
  }
  return best;
}

/**
 * Align pin orders between nearest E-W neighbors for shared nets.
 * @param {Netlist} netlist
 * @param {Component[]} modules
 */
function alignBusPinOrders(netlist, modules) {
  const sorted = [...modules].sort((a, b) => a.x - b.x || a.y - b.y);
  for (let i = 0; i < sorted.length; i++) {
    const left = sorted[i];
    let right = null;
    let bestDx = Infinity;
    for (let j = 0; j < sorted.length; j++) {
      if (i === j) continue;
      const dx = sorted[j].x - left.x;
      const sameRow = Math.abs(sorted[j].y - left.y) < 3;
      if (dx > 0 && sameRow && dx < bestDx) {
        bestDx = dx;
        right = sorted[j];
      }
    }
    if (!right) continue;

    /** @type {{lp: string, rp: string, float: boolean}[]} */
    const pairs = [];
    for (const net of netlist.nets) {
      const lp = net.pins.find(
        (p) => p.component === left.name && left.portEdges[p.portId] === "E"
      );
      const rp = net.pins.find(
        (p) => p.component === right.name && right.portEdges[p.portId] === "W"
      );
      if (lp && rp) pairs.push({ lp: lp.portId, rp: rp.portId, float: net.floating });
    }
    pairs.sort((a, b) => Number(a.float) - Number(b.float));
    pairs.forEach((pr, idx) => {
      left.portOrder[pr.lp] = idx;
      right.portOrder[pr.rp] = idx;
    });
    recompact(left, "E", new Set(pairs.map((p) => p.lp)));
    recompact(right, "W", new Set(pairs.map((p) => p.rp)));
  }

  // Default order on other edges: SoT port order
  for (const comp of modules) {
    for (const e of EDGES) {
      const ports = comp.ports.filter((p) => (comp.portEdges[p.id] || "E") === e);
      const ordered = [...ports].sort((a, b) => {
        const ao = comp.portOrder[a.id];
        const bo = comp.portOrder[b.id];
        if (ao != null && bo != null && ao !== bo) return ao - bo;
        return comp.ports.indexOf(a) - comp.ports.indexOf(b);
      });
      ordered.forEach((p, i) => {
        comp.portOrder[p.id] = i;
      });
    }
  }
}

function recompact(comp, edge, reserved) {
  const res = comp.ports
    .filter((p) => comp.portEdges[p.id] === edge && reserved.has(p.id))
    .sort((a, b) => (comp.portOrder[a.id] ?? 0) - (comp.portOrder[b.id] ?? 0));
  const oth = comp.ports.filter(
    (p) => comp.portEdges[p.id] === edge && !reserved.has(p.id)
  );
  let i = 0;
  for (const p of res) comp.portOrder[p.id] = i++;
  for (const p of oth) comp.portOrder[p.id] = i++;
}

/* ── passives ─────────────────────────────────────────────────── */

/**
 * @param {Netlist} netlist
 * @param {Component[]} passives
 * @param {Component[]} modules
 */
function placePassives(netlist, passives, modules) {
  const gapY = 3;
  // Bridge row: true FOO/FOO' passthroughs + TB-named parts (even single-pin GND' drops)
  const boardBridges = passives.filter((c) => c.passthrough || isTbNamed(c));
  const normal = passives.filter((c) => !c.passthrough && !isTbNamed(c));
  // Pull-ups / labeled parts first; primed-side loads last among normals
  const orderedNormal = [...normal].sort((a, b) => {
    const ap = isPrimedOnly(a) ? 2 : isPullupBridge(a) ? 0 : 1;
    const bp = isPrimedOnly(b) ? 2 : isPullupBridge(b) ? 0 : 1;
    if (ap !== bp) return ap - bp;
    return a.name.localeCompare(b.name);
  });

  // Pure-passive circuit (no modules): pack near origin
  if (!modules.length) {
    layoutPassiveOnlyChain(netlist, [...orderedNormal, ...boardBridges]);
    return;
  }

  // 1) Ordinary passives (R1, buttons) under modules
  for (const c of orderedNormal.filter((c) => !isPrimedOnly(c))) {
    const trunk = findTrunk(c, netlist);
    const main = trunk?.comp;
    const sz = measureBox(c);
    if (!main) {
      const peer = findAnyPeer(c, netlist);
      if (peer) {
        const ps = measureBox(peer);
        c.x = peer.x;
        c.y = peer.y + ps.h + gapY;
      } else {
        c.x = 2;
        c.y = 2;
      }
      continue;
    }
    const ms = measureBox(main);
    const tx = trunk.x;
    if (isPullupBridge(c)) {
      c.x = tx + 4;
      // Clear module body + resolveOverlaps margin (2) so MCU is not shoved aside
      c.y = main.y + ms.h + gapY;
    } else {
      c.x = Math.max(1, tx - Math.floor(sz.w / 2));
      c.y = main.y + ms.h + gapY + 3;
    }
  }

  // 2) Board-edge bridges (NET/NET'): one bottom row, N/S through.
  // L→R order = SoT column order (TB1 before TB2), not trunk-pin X — trunk X
  // often puts GND bridges left of signal bridges and reverses column order.
  const bottomY = layoutBottom(
    netlist.components.filter(
      (c) => !c.passthrough && !isTbNamed(c) && !isPrimedOnly(c)
    )
  );
  let bridgeY = bottomY + gapY + 2;
  const gapBridgeX = 3;
  /** @type {Component[]} */
  const orderedBridges = [...boardBridges].sort((a, b) => {
    const ia = netlist.components.indexOf(a);
    const ib = netlist.components.indexOf(b);
    return ia - ib;
  });
  // Preferred group center from unprimed trunks (soft); packing itself is L→R by column.
  let trunkSum = 0;
  let trunkN = 0;
  for (const c of orderedBridges) {
    const trunk = findUnprimedTrunk(c, netlist);
    if (trunk) {
      trunkSum += trunk.x;
      trunkN++;
    }
  }
  const totalW = orderedBridges.reduce((s, c) => s + measureBox(c).w, 0);
  const gapsW = Math.max(0, orderedBridges.length - 1) * gapBridgeX;
  const groupW = totalW + gapsW;
  const centerX = trunkN ? trunkSum / trunkN : 10;
  let cursorX = Math.max(1, Math.round(centerX - groupW / 2));
  /** @type {Component[]} */
  const placedBridges = [];
  for (const c of orderedBridges) {
    const sz = measureBox(c);
    c.x = cursorX;
    c.y = bridgeY;
    cursorX += sz.w + gapBridgeX;
    placedBridges.push(c);
  }

  // 3) Primed-only loads (e.g. N1 on TPO'+GND') below the bridge row
  const loadY =
    (placedBridges.length
      ? Math.max(...placedBridges.map((c) => c.y + measureBox(c).h))
      : bridgeY) +
    gapY +
    1;
  for (const c of orderedNormal.filter((c) => isPrimedOnly(c))) {
    const peer =
      placedBridges.find((b) => sharesNet(c, b)) || findAnyPeer(c, netlist);
    const sz = measureBox(c);
    if (peer) {
      c.x = peer.x + Math.floor(measureBox(peer).w / 2) - Math.floor(sz.w / 2);
      c.y = loadY;
    } else {
      c.x = 4;
      c.y = loadY;
    }
  }
}

function layoutBottom(comps) {
  let max = 2;
  for (const c of comps) {
    max = Math.max(max, c.y + measureBox(c).h);
  }
  return max;
}

/** Component ports are only on primed nets (off-board side). */
function isPrimedOnly(c) {
  return c.ports.length > 0 && c.ports.every((p) => pairKey(p.net).primed);
}

/** Terminal-block style names even when SoT only shows one side of the pair. */
function isTbNamed(c) {
  return /^(TB|J|JP|CN)\s*\d+/i.test(String(c.name || "").trim());
}

function sharesNet(a, b) {
  const bn = new Set(b.ports.map((p) => p.net));
  return a.ports.some((p) => bn.has(p.net));
}

/** Trunk for board bridge: peer on the unprimed net. */
function findUnprimedTrunk(c, netlist) {
  const pair = bridgePortPair(c);
  if (!pair) return findTrunk(c, netlist);
  const unprimedNet = pair.unprimed.net;
  for (const pn of netlist.nets.find((n) => n.name === unprimedNet)?.pins || []) {
    if (pn.component === c.name) continue;
    const other = netlist.components.find((x) => x.name === pn.component);
    if (!other || other.passthrough) continue;
    const pins = absolutePins(other);
    const hit = pins.find((p) => p.portId === pn.portId);
    if (hit) return { comp: other, x: hit.x };
    return { comp: other, x: other.x + Math.floor(measureBox(other).w / 2) };
  }
  return findTrunk(c, netlist);
}

/** Stack passives that share nets in a vertical chain near (2,2). */
function layoutPassiveOnlyChain(netlist, passives) {
  if (passives.length < 2) return;
  // Pick a non-floating net with most pins as spine
  let spine = null;
  let best = 0;
  for (const net of netlist.nets) {
    if (net.floating) continue;
    const n = net.pins.length;
    if (n > best) {
      best = n;
      spine = net;
    }
  }
  if (!spine) spine = netlist.nets[0];
  if (!spine) return;

  const onSpine = passives.filter((c) =>
    spine.pins.some((p) => p.component === c.name)
  );
  let y = 2;
  const x = 4;
  for (const c of onSpine) {
    const sz = measureBox(c);
    c.x = x - Math.floor(sz.w / 2);
    c.y = y;
    y += sz.h + 2;
  }
  // others to the side
  let sx = x + 10;
  let sy = 2;
  for (const c of passives) {
    if (onSpine.includes(c)) continue;
    const sz = measureBox(c);
    c.x = sx;
    c.y = sy;
    sy += sz.h + 2;
  }
}

function findAnyPeer(c, netlist) {
  for (const net of netlist.nets) {
    if (!net.pins.some((p) => p.component === c.name)) continue;
    for (const pn of net.pins) {
      if (pn.component === c.name) continue;
      const o = netlist.components.find((x) => x.name === pn.component);
      if (o) return o;
    }
  }
  return null;
}

/** R1-style pull-up between a signal and a ° rail (not a NET/NET' board bridge). */
function isPullupBridge(c) {
  return (
    !c.passthrough &&
    c.ports.length === 2 &&
    c.ports.some((p) => p.floatingNet) &&
    c.ports.some((p) => !p.floatingNet)
  );
}

function findTrunk(c, netlist) {
  const tryPeer = (preferModule) => {
    for (const net of netlist.nets) {
      if (net.floating && preferModule) continue;
      if (!net.pins.some((p) => p.component === c.name)) continue;
      for (const pn of net.pins) {
        if (pn.component === c.name) continue;
        const other = netlist.components.find((x) => x.name === pn.component);
        if (!other) continue;
        if (preferModule && other.passive) continue;
        const pins = absolutePins(other);
        const hit = pins.find((p) => p.portId === pn.portId);
        if (hit) return { comp: other, x: hit.x };
        return { comp: other, x: other.x + Math.floor(measureBox(other).w / 2) };
      }
    }
    return null;
  };
  return tryPeer(true) || tryPeer(false);
}

/**
 * @param {Netlist} netlist
 * @param {Component[]} passives
 */
function assignPassiveSides(netlist, passives) {
  for (const c of passives) {
    // NET/NET' board bridges: unprimed on N (from above), primed on S (to load/bottom)
    if (c.passthrough || isTbNamed(c)) {
      const pair = bridgePortPair(c);
      if (pair) {
        c.portEdges[pair.unprimed.id] = "N";
        c.portEdges[pair.primed.id] = "S";
      } else if (c.ports.length >= 2) {
        c.portEdges[c.ports[0].id] = "N";
        c.portEdges[c.ports[1].id] = "S";
      } else {
        // Single-ended TB column (e.g. only GND'): primed faces off-board (S)
        for (const p of c.ports) {
          c.portEdges[p.id] = pairKey(p.net).primed ? "S" : "N";
        }
      }
    } else if (c.ports.length === 2) {
      const [a, b] = c.ports;
      const peer = findAnyPeer(c, netlist);
      const peerDir = peer
        ? Math.abs(peer.x - c.x) >= Math.abs(peer.y - c.y)
          ? peer.x >= c.x
            ? "E"
            : "W"
          : peer.y >= c.y
            ? "S"
            : "N"
        : null;
      // Off-board load on primed nets only (N1): span E–W between TB drops
      if (isPrimedOnly(c)) {
        // Put TPO'-like toward TB1 (often left/above-left) — use peer x order
        const leftNet = a;
        const rightNet = b;
        c.portEdges[leftNet.id] = "W";
        c.portEdges[rightNet.id] = "E";
      } else if (isPullupBridge(c)) {
        const sig = c.ports.find((p) => !p.floatingNet) || a;
        const flt = c.ports.find((p) => p !== sig) || b;
        if (peerDir === "N" || peerDir === "S") {
          c.portEdges[sig.id] = peerDir;
          c.portEdges[flt.id] = flt.floatingNet ? "E" : peerDir === "N" ? "S" : "N";
        } else {
          c.portEdges[sig.id] = peerDir || "W";
          c.portEdges[flt.id] = peerDir === "E" ? "W" : "E";
        }
      } else {
        const gnd = /gnd|vss/i.test(a.net) ? a : /gnd|vss/i.test(b.net) ? b : null;
        if (gnd) {
          const o = gnd === a ? b : a;
          if (peerDir && peerDir !== "S") {
            c.portEdges[o.id] = peerDir;
            c.portEdges[gnd.id] =
              peerDir === "N" ? "S" : peerDir === "E" ? "W" : peerDir === "W" ? "E" : "S";
            if (c.portEdges[gnd.id] === peerDir) c.portEdges[gnd.id] = "S";
          } else {
            c.portEdges[gnd.id] = "S";
            c.portEdges[o.id] = peerDir === "S" ? "N" : peerDir || "N";
            if (peerDir === "S") {
              c.portEdges[o.id] = "S";
              c.portEdges[gnd.id] = "E";
            }
          }
        } else {
          c.portEdges[a.id] = peerDir || "N";
          c.portEdges[b.id] =
            (peerDir || "N") === "N"
              ? "S"
              : (peerDir || "N") === "S"
                ? "N"
                : (peerDir || "N") === "E"
                  ? "W"
                  : "E";
        }
      }
    } else {
      for (const p of c.ports) {
        if (/gnd|vss/i.test(p.net)) c.portEdges[p.id] = "S";
        else if (p.floatingNet) c.portEdges[p.id] = "E";
        else c.portEdges[p.id] = "N";
      }
    }
    for (const e of EDGES) {
      c.ports
        .filter((p) => c.portEdges[p.id] === e)
        .forEach((p, i) => {
          c.portOrder[p.id] = i;
        });
    }
  }
}

/* ── shared helpers ───────────────────────────────────────────── */

function pairWeights(netlist) {
  /** @type {Map<string, Map<string, number>>} */
  const weight = new Map();
  const bump = (a, b, w) => {
    if (a === b) return;
    if (!weight.has(a)) weight.set(a, new Map());
    if (!weight.has(b)) weight.set(b, new Map());
    weight.get(a).set(b, (weight.get(a).get(b) || 0) + w);
    weight.get(b).set(a, (weight.get(b).get(a) || 0) + w);
  };
  for (const net of netlist.nets) {
    const names = [...new Set(net.pins.map((p) => p.component))];
    const w = net.floating ? 0.5 : 3;
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) bump(names[i], names[j], w);
    }
  }
  return weight;
}

function isPower(name) {
  return /^\d*\.?\d*v$/i.test(name) || /vcc|vdd|3v3|5v|pwr|vin|vbus/i.test(name);
}

/**
 * @param {Netlist} netlist
 */
export function resolveOverlaps(netlist) {
  const margin = 2;
  const comps = netlist.components;
  for (let iter = 0; iter < 50; iter++) {
    let moved = false;
    for (let i = 0; i < comps.length; i++) {
      for (let j = i + 1; j < comps.length; j++) {
        const A = comps[i];
        const B = comps[j];
        const a = boundingBox(A);
        const b = boundingBox(B);
        if (!boxesOverlap(a, b, margin)) continue;

        // Prefer moving passives; keep modules (MCU etc.) planted.
        // If both same class, move the lower/righter one (usually j).
        let mover = B;
        let keeper = A;
        let mb = b;
        let kb = a;
        if (A.passive && !B.passive) {
          mover = A;
          keeper = B;
          mb = a;
          kb = b;
        } else if (A.passive === B.passive) {
          // both modules or both passives: push the one further down-right
          if (a.y > b.y || (a.y === b.y && a.x > b.x)) {
            mover = A;
            keeper = B;
            mb = a;
            kb = b;
          }
        }

        const pushR = kb.x2 + 1 + margin - mb.x + 1;
        const pushD = kb.y2 + 1 + margin - mb.y + 1;
        if (pushR <= pushD + 2) mover.x += Math.max(1, pushR);
        else mover.y += Math.max(1, pushD);
        moved = true;
      }
    }
    if (!moved) break;
  }
  let minX = Infinity;
  let minY = Infinity;
  for (const c of comps) {
    minX = Math.min(minX, c.x);
    minY = Math.min(minY, c.y);
  }
  // Leave headroom above boxes so N-wall pins can grow a stub + float label
  // (pin at box.y, stub at y-1, label at y-2). Growing router grid height alone
  // only pads the bottom and still clips N stubs at y=0.
  const topMargin = 3;
  const leftMargin = 1;
  const dx = minX < leftMargin ? leftMargin - minX : 0;
  const dy = minY < topMargin ? topMargin - minY : 0;
  if (dx || dy) for (const c of comps) {
    c.x += dx;
    c.y += dy;
  }
}

function boxesOverlap(a, b, margin = 0) {
  return !(
    a.x2 + margin < b.x ||
    b.x2 + margin < a.x ||
    a.y2 + margin < b.y ||
    b.y2 + margin < a.y
  );
}

/**
 * @param {Netlist} netlist
 * @param {number} x
 * @param {number} y
 */
export function hitTestComponent(netlist, x, y) {
  for (const c of netlist.components) {
    const b = boundingBox(c);
    if (x >= b.x && x <= b.x2 && y >= b.y && y <= b.y2) return c;
  }
  return null;
}

/**
 * Move pin to edge; optional index on that edge.
 * @param {Component} comp
 * @param {string} portId
 * @param {Edge} edge
 * @param {number} [index]
 */
export function setPinEdge(comp, portId, edge, index) {
  comp.portEdges[portId] = edge;
  const onEdge = comp.ports.filter((p) => p.id !== portId && comp.portEdges[p.id] === edge);
  onEdge.sort((a, b) => (comp.portOrder[a.id] ?? 0) - (comp.portOrder[b.id] ?? 0));
  const ids = onEdge.map((p) => p.id);
  const at = index == null ? ids.length : Math.max(0, Math.min(ids.length, index));
  ids.splice(at, 0, portId);
  ids.forEach((id, i) => {
    comp.portOrder[id] = i;
  });
}

/**
 * Reorder pin on its current edge.
 * @param {Component} comp
 * @param {string} portId
 * @param {number} delta -1 up/left, +1 down/right
 */
export function nudgePinOrder(comp, portId, delta) {
  const edge = comp.portEdges[portId] || "E";
  const list = comp.ports
    .filter((p) => comp.portEdges[p.id] === edge)
    .sort((a, b) => (comp.portOrder[a.id] ?? 0) - (comp.portOrder[b.id] ?? 0));
  const i = list.findIndex((p) => p.id === portId);
  if (i < 0) return;
  const j = i + delta;
  if (j < 0 || j >= list.length) return;
  const tmp = list[i];
  list[i] = list[j];
  list[j] = tmp;
  list.forEach((p, k) => {
    comp.portOrder[p.id] = k;
  });
}

// re-export for main
export { applyLayoutDoc, layoutFromNetlist };
