/**
 * Component box geometry for ASCII rendering.
 *
 * Modules: full title / pin-label layout rules.
 * Passives (esp. anon ports): compact 3-row boxes:
 *   ┌────┐      ┌─●──┐      ┌─●────┐
 *   ● R1 ●      ● R1 ●      ● R113 ●
 *   └────┘      └─●──┘      └─●────┘
 *
 * N/S cap labels are packed L→R with ≥1 space between neighbors (not
 * pure even pin pitch, which can jam centered labels like AIN0AIN1).
 */

/** @typedef {import('../model/netlist.js').Component} Component */
/** @typedef {import('../model/netlist.js').Edge} Edge */
/** @typedef {import('../model/netlist.js').Port} Port */

/**
 * @typedef {{
 *   w: number,
 *   h: number,
 *   innerW: number,
 *   innerH: number,
 *   pins: { port: Port, edge: Edge, lx: number, ly: number, label: string }[],
 *   titleRow: number,
 *   titleCol: number,
 *   nLabelRow: number|null,
 *   sLabelRow: number|null,
 *   compact: boolean
 * }} BoxGeom
 */

/** Column span of one N/S cap entry (label text, or 1 for anonymous pin). */
function capSpan(label) {
  return Math.max(1, label.length);
}

/**
 * Inner width needed for N/S labels packed L→R with one space between.
 * @param {string[]} labels
 */
function capNeedFromLabels(labels) {
  if (!labels.length) return 0;
  let need = 0;
  for (let i = 0; i < labels.length; i++) {
    need += capSpan(labels[i]);
    if (i < labels.length - 1) need += 1;
  }
  return need;
}

/**
 * Place N or S border pins so centered interior labels do not abut.
 * Extra inner width is split as side pad (centered group).
 *
 * @param {Edge} edge
 * @param {Port[]} list
 * @param {(p: Port) => string} labelOf
 * @param {number} innerW
 * @param {number} w
 * @param {number} h
 * @param {BoxGeom['pins']} pins
 */
function placeCapPins(edge, list, labelOf, innerW, w, h, pins) {
  const n = list.length;
  if (!n) return;
  const ly = edge === "N" ? 0 : h - 1;
  const labels = list.map(labelOf);
  const spans = labels.map(capSpan);
  const need = capNeedFromLabels(labels);
  const extra = Math.max(0, innerW - need);
  // Start of first label block inside the inner columns [1 .. w-2]
  let x = 1 + Math.floor(extra / 2);

  for (let i = 0; i < n; i++) {
    const lab = labels[i];
    const span = spans[i];
    // Paint centers label on pin: start = lx - floor(len/2) → lx = start + floor(len/2)
    let lx = lab ? x + Math.floor(lab.length / 2) : x;
    lx = Math.max(1, Math.min(w - 2, lx));
    pins.push({ port: list[i], edge, lx, ly, label: lab });
    x += span + 1; // label (or pin col) + mandatory gap before next
  }
}

/**
 * @param {Component} comp
 * @returns {BoxGeom}
 */
export function measureBox(comp) {
  if (comp.passive) return measurePassiveBox(comp);
  return measureModuleBox(comp);
}

/**
 * Compact passive: prefer 3-row body with name on the pin row when E/W only,
 * or name on middle row with N/S dots on borders.
 * @param {Component} comp
 * @returns {BoxGeom}
 */
function measurePassiveBox(comp) {
  const byEdge = groupByEdge(comp);
  const labelOf = (p) => (p.anonymous ? "" : p.label);
  const maxLab = (ports) => ports.reduce((m, p) => Math.max(m, labelOf(p).length), 0);

  const name = comp.name;
  const leftLab = maxLab(byEdge.W);
  const rightLab = maxLab(byEdge.E);
  const nCount = byEdge.N.length;
  const sCount = byEdge.S.length;
  const eCount = byEdge.E.length;
  const wCount = byEdge.W.length;
  const sideCount = Math.max(eCount, wCount);
  const namedN = maxLab(byEdge.N);
  const namedS = maxLab(byEdge.S);

  // Width: name with one space pad each side when possible; widen for labels
  let innerW = Math.max(name.length + 2, 4);
  if (leftLab || rightLab) {
    innerW = Math.max(
      innerW,
      leftLab + rightLab + (leftLab && rightLab ? 1 : 0) + name.length
    );
  }
  innerW = Math.max(
    innerW,
    capNeedFromLabels(byEdge.N.map(labelOf)),
    capNeedFromLabels(byEdge.S.map(labelOf))
  );

  /*
   * Height modes:
   *  A) pure compact h=3 — anon (or unlabeled) N/S, ≤1 pin per side:
   *       ┌────┐   ┌─●──┐
   *       ● R1 ●   ● R1 ●
   *       └────┘   └─●──┘
   *  B) named N or S label needs a row under/above border pin:
   *       ┌────●───┐
   *       │  (NO)  │
   *       │ BUTTON │
   *       └────●───┘
   *  C) multi side-pins: grow vertically
   */
  let h;
  let titleRow;
  let pinStartY;
  let nLabelRow = null;
  let sLabelRow = null;

  const simpleCaps = nCount <= 1 && sCount <= 1 && sideCount <= 1;
  const needsNSLabels = namedN > 0 || namedS > 0;
  const anyNamed = needsNSLabels || leftLab > 0 || rightLab > 0;

  if (simpleCaps && !anyNamed) {
    // Pure anon compact: h=3, name shares pin row
    h = 3;
    titleRow = 1;
    pinStartY = 1;
  } else {
    // Labeled passive (BUTTON etc.): keep name clear of pin labels
    // top, [Nlab], title, [side pins...], [Slab], bot
    const body = Math.max(sideCount, 1);
    let row = 1;
    if (namedN > 0) {
      nLabelRow = row++;
    }
    titleRow = row++;
    pinStartY = row;
    row += body;
    if (namedS > 0) {
      sLabelRow = row; // will adjust after h
      row += 1;
    }
    const inner = row - 1;
    h = inner + 2;
    if (namedS > 0) sLabelRow = h - 2;
    // Ensure side pins don't land on title
    if (pinStartY <= titleRow) pinStartY = titleRow + 1;
  }

  const w = innerW + 2;
  const innerH = h - 2;

  /** @type {BoxGeom['pins']} */
  const pins = [];

  // E/W pins
  if (sideCount <= 1 && h === 3) {
    // Single pin per side on middle row
    byEdge.W.forEach((p) => {
      pins.push({ port: p, edge: "W", lx: 0, ly: 1, label: labelOf(p) });
    });
    byEdge.E.forEach((p) => {
      pins.push({ port: p, edge: "E", lx: w - 1, ly: 1, label: labelOf(p) });
    });
  } else {
    byEdge.W.forEach((p, i) => {
      pins.push({
        port: p,
        edge: "W",
        lx: 0,
        ly: Math.min(h - 2, pinStartY + i),
        label: labelOf(p),
      });
    });
    byEdge.E.forEach((p, i) => {
      pins.push({
        port: p,
        edge: "E",
        lx: w - 1,
        ly: Math.min(h - 2, pinStartY + i),
        label: labelOf(p),
      });
    });
  }

  // N/S pins on borders — pack so centered labels keep ≥1 space
  placeCapPins("N", byEdge.N, labelOf, innerW, w, h, pins);
  placeCapPins("S", byEdge.S, labelOf, innerW, w, h, pins);

  // Title: centered on titleRow; if E/W labels exist on same row, squeeze name
  const titleCol = 1 + Math.max(0, Math.floor((innerW - name.length) / 2));

  return {
    w,
    h,
    innerW,
    innerH,
    pins,
    titleRow,
    titleCol,
    nLabelRow,
    sLabelRow,
    compact: true,
  };
}

/**
 * Full module geometry.
 * @param {Component} comp
 * @returns {BoxGeom}
 */
function measureModuleBox(comp) {
  const byEdge = groupByEdge(comp);
  const labelOf = (p) => (p.anonymous ? "" : p.label);
  const maxLab = (ports) => ports.reduce((m, p) => Math.max(m, labelOf(p).length), 0);

  const leftLab = maxLab(byEdge.W);
  const rightLab = maxLab(byEdge.E);
  const name = comp.name;

  let innerW = Math.max(
    name.length + 2,
    leftLab + (leftLab && rightLab ? 1 : 0) + rightLab,
    leftLab + 1,
    rightLab + 1,
    6
  );
  if (leftLab > 0 && rightLab > 0) {
    innerW = Math.max(innerW, leftLab + 1 + rightLab + 1);
  }

  // N/S: sum of real label widths + 1-col gaps (not maxLab×n even pitch)
  innerW = Math.max(
    innerW,
    capNeedFromLabels(byEdge.N.map(labelOf)),
    capNeedFromLabels(byEdge.S.map(labelOf))
  );

  const sideCount = Math.max(byEdge.W.length, byEdge.E.length, 0);
  const hasN = byEdge.N.length > 0;
  const hasS = byEdge.S.length > 0;

  let titleRow;
  let nLabelRow = null;
  let pinStartY;
  let innerH;

  if (hasN) {
    nLabelRow = 1;
    titleRow = 3;
    pinStartY = 5;
    const bodyPins = Math.max(sideCount, 1);
    innerH = 4 + bodyPins + (hasS ? 1 : 0);
  } else {
    titleRow = 1;
    pinStartY = 3;
    const bodyPins = Math.max(sideCount, 1);
    innerH = 2 + bodyPins + (hasS ? 1 : 0);
  }

  const w = innerW + 2;
  let h = innerH + 2;
  const sLabelRow = hasS ? h - 2 : null;

  const lastSideY = pinStartY + Math.max(sideCount, 1) - 1;
  const maxSideY = hasS ? h - 3 : h - 2;
  if (lastSideY > maxSideY) {
    const grow = lastSideY - maxSideY;
    h += grow;
    innerH += grow;
  }

  /** @type {BoxGeom['pins']} */
  const pins = [];

  byEdge.W.forEach((p, i) => {
    pins.push({
      port: p,
      edge: "W",
      lx: 0,
      ly: pinStartY + i,
      label: labelOf(p),
    });
  });
  byEdge.E.forEach((p, i) => {
    pins.push({
      port: p,
      edge: "E",
      lx: w - 1,
      ly: pinStartY + i,
      label: labelOf(p),
    });
  });

  placeCapPins("N", byEdge.N, labelOf, innerW, w, h, pins);
  placeCapPins("S", byEdge.S, labelOf, innerW, w, h, pins);

  const titleCol = 1 + Math.max(0, Math.floor((innerW - name.length) / 2));
  const finalSLabel = hasS ? h - 2 : null;

  return {
    w,
    h,
    innerW,
    innerH: h - 2,
    pins,
    titleRow,
    titleCol,
    nLabelRow,
    sLabelRow: finalSLabel,
    compact: false,
  };
}

/**
 * @param {Component} comp
 */
function groupByEdge(comp) {
  /** @type {Record<Edge, Port[]>} */
  const byEdge = { N: [], E: [], S: [], W: [] };
  for (const p of comp.ports) {
    const edge = comp.portEdges[p.id] || "E";
    byEdge[edge].push(p);
  }
  for (const e of /** @type {Edge[]} */ (["N", "E", "S", "W"])) {
    byEdge[e].sort(
      (a, b) => (comp.portOrder[a.id] ?? 0) - (comp.portOrder[b.id] ?? 0)
    );
  }
  return byEdge;
}

/**
 * @param {Component} comp
 * @param {BoxGeom} [geom]
 */
export function absolutePins(comp, geom) {
  const g = geom || measureBox(comp);
  return g.pins.map((p) => ({
    ...p,
    x: comp.x + p.lx,
    y: comp.y + p.ly,
    component: comp.name,
    portId: p.port.id,
  }));
}

/**
 * @param {Component} comp
 * @param {BoxGeom} [geom]
 */
export function boundingBox(comp, geom) {
  const g = geom || measureBox(comp);
  return {
    x: comp.x,
    y: comp.y,
    w: g.w,
    h: g.h,
    x2: comp.x + g.w - 1,
    y2: comp.y + g.h - 1,
  };
}

export const EDGE_DELTA = {
  N: { dx: 0, dy: -1 },
  E: { dx: 1, dy: 0 },
  S: { dx: 0, dy: 1 },
  W: { dx: -1, dy: 0 },
};

export const OPPOSITE = { N: "S", S: "N", E: "W", W: "E" };
