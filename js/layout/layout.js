/**
 * Geometric layout IR (YAML dossier).
 *
 * SoT = electrical truth. Layout = packing truth (x/y, wall, pin order).
 * sides N/S are L→R; E/W are T→B. Pin tokens = port ids (SoT labels or anon_N).
 */

/** @typedef {'N'|'E'|'S'|'W'} Edge */
/** @typedef {{ x: number, y: number, sides: Record<Edge, string[]> }} CompLayout */
/** @typedef {{ components: Record<string, CompLayout> }} LayoutDoc */

const EDGES = /** @type {Edge[]} */ (["N", "E", "S", "W"]);

/**
 * Snapshot layout IR from a live netlist.
 * @param {import('../model/netlist.js').Netlist} netlist
 * @returns {LayoutDoc}
 */
export function layoutFromNetlist(netlist) {
  /** @type {LayoutDoc} */
  const doc = { components: {} };
  for (const c of netlist.components) {
    /** @type {Record<Edge, string[]>} */
    const sides = { N: [], E: [], S: [], W: [] };
    const byEdge = { N: [], E: [], S: [], W: [] };
    for (const p of c.ports) {
      const e = c.portEdges[p.id] || "E";
      byEdge[e].push(p);
    }
    for (const e of EDGES) {
      byEdge[e].sort((a, b) => (c.portOrder[a.id] ?? 0) - (c.portOrder[b.id] ?? 0));
      sides[e] = byEdge[e].map((p) => p.id);
    }
    doc.components[c.name] = { x: c.x, y: c.y, sides };
  }
  return doc;
}

/**
 * Apply layout IR onto netlist (mutates).
 * @param {import('../model/netlist.js').Netlist} netlist
 * @param {LayoutDoc|null|undefined} layout
 */
export function applyLayoutDoc(netlist, layout) {
  if (!layout?.components) return netlist;
  for (const c of netlist.components) {
    const cl = layout.components[c.name];
    if (!cl) continue;
    if (typeof cl.x === "number") c.x = cl.x;
    if (typeof cl.y === "number") c.y = cl.y;
    const sides = cl.sides || {};
    const seen = new Set();
    for (const e of EDGES) {
      const list = sides[e] || [];
      list.forEach((pid, i) => {
        if (!c.ports.some((p) => p.id === pid)) return;
        c.portEdges[pid] = e;
        c.portOrder[pid] = i;
        seen.add(pid);
      });
    }
    let extra = 0;
    for (const p of c.ports) {
      if (seen.has(p.id)) continue;
      if (!c.portEdges[p.id]) c.portEdges[p.id] = "E";
      const e = c.portEdges[p.id];
      const base = (sides[e] || []).length;
      c.portOrder[p.id] = base + extra++;
    }
  }
  return netlist;
}

/**
 * Merge previous layout into a fresh netlist after SoT change.
 * @param {import('../model/netlist.js').Netlist} netlist
 * @param {LayoutDoc|null} prev
 * @returns {{ layout: LayoutDoc, needsPlace: string[] }}
 */
export function mergeLayout(netlist, prev) {
  const fresh = layoutFromNetlist(netlist);
  /** @type {string[]} */
  const needsPlace = [];
  if (!prev?.components) {
    return { layout: fresh, needsPlace: netlist.components.map((c) => c.name) };
  }

  for (const c of netlist.components) {
    const old = prev.components[c.name];
    if (!old) {
      needsPlace.push(c.name);
      continue;
    }
    fresh.components[c.name].x = old.x;
    fresh.components[c.name].y = old.y;

    /** @type {Record<Edge, string[]>} */
    const sides = { N: [], E: [], S: [], W: [] };
    const pinSet = new Set(c.ports.map((p) => p.id));

    for (const e of EDGES) {
      for (const pid of old.sides?.[e] || []) {
        if (pinSet.has(pid)) sides[e].push(pid);
      }
    }
    const placed = new Set(EDGES.flatMap((e) => sides[e]));
    let newPins = false;
    for (const p of c.ports) {
      if (placed.has(p.id)) continue;
      sides.E.push(p.id);
      newPins = true;
    }
    if (newPins) needsPlace.push(c.name);
    fresh.components[c.name].sides = sides;
  }
  return { layout: fresh, needsPlace: [...new Set(needsPlace)] };
}

/**
 * @param {LayoutDoc} layout
 * @param {{ title?: string }} [opts]
 */
export function toYaml(layout, opts = {}) {
  const title = opts.title || "layout.yaml — packing dossier";
  const lines = [
    `# ${title}`,
    `#   components.<Name>  key = table column name`,
    `#     x, y   top-left grid cell of module box border`,
    `#     sides  pin banks N/E/S/W; N,S L→R; E,W T→B`,
    ``,
    `components:`,
  ];
  for (const [name, cl] of Object.entries(layout.components)) {
    lines.push(`  ${yamlKey(name)}:`);
    lines.push(`    x: ${cl.x}`);
    lines.push(`    y: ${cl.y}`);
    lines.push(`    sides:`);
    for (const e of EDGES) {
      const arr = cl.sides?.[e] || [];
      lines.push(`      ${e}: [${arr.map(yamlStr).join(", ")}]`);
    }
    lines.push(``);
  }
  return lines.join("\n");
}

/**
 * True if text looks like a layout dossier (components + x/y or sides).
 * @param {string} text
 */
export function looksLikeLayoutYaml(text) {
  const t = String(text || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n");
  if (!/(^|\n)components:\s*(\n|$)/.test(t)) return false;
  // Prefer real packing fields over a random YAML map named components
  return /^\s{2,}x:\s*-?\d+\s*$/m.test(t) || /^\s{2,}sides:\s*$/m.test(t);
}

/**
 * Compare layout IR to a live netlist before apply (user-facing notes).
 * @param {import('../model/netlist.js').Netlist} netlist
 * @param {LayoutDoc} layout
 * @returns {string[]}
 */
export function layoutApplyNotes(netlist, layout) {
  /** @type {string[]} */
  const notes = [];
  if (!layout?.components) {
    notes.push("layout has no components map");
    return notes;
  }
  const nlNames = new Set(netlist.components.map((c) => c.name));
  const layoutNames = Object.keys(layout.components);
  const unknown = layoutNames.filter((n) => !nlNames.has(n));
  if (unknown.length) {
    notes.push(`ignored unknown component(s): ${unknown.join(", ")}`);
  }
  const missing = netlist.components
    .filter((c) => !layout.components[c.name])
    .map((c) => c.name);
  if (missing.length) {
    notes.push(`will auto-place missing component(s): ${missing.join(", ")}`);
  }
  for (const c of netlist.components) {
    const cl = layout.components[c.name];
    if (!cl?.sides) continue;
    const ports = new Set(c.ports.map((p) => p.id));
    for (const e of EDGES) {
      for (const pid of cl.sides[e] || []) {
        if (!ports.has(pid)) {
          notes.push(`${c.name}: ignored unknown port "${pid}"`);
        }
      }
    }
  }
  return notes;
}

/**
 * Minimal YAML parser for our layout dossier shape.
 * @param {string} text
 * @returns {LayoutDoc}
 */
export function parseYaml(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  /** @type {LayoutDoc} */
  const doc = { components: {} };
  let mode = "root";
  /** @type {string|null} */
  let curComp = null;
  let inSides = false;

  for (const raw of lines) {
    const line = raw.replace(/\t/g, "  ");
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;

    if (/^components:\s*$/.test(t)) {
      mode = "components";
      continue;
    }

    // component key at 2-space indent
    const compM = line.match(/^  ([^:\s][^:]*|"(?:[^"]*)"|'(?:[^']*)'):\s*$/);
    if (mode === "components" && compM && !/^    /.test(line)) {
      curComp = unquote(compM[1].trim());
      doc.components[curComp] = {
        x: 0,
        y: 0,
        sides: { N: [], E: [], S: [], W: [] },
      };
      inSides = false;
      continue;
    }

    if (!curComp) continue;
    const cl = doc.components[curComp];

    const xy = line.match(/^    (x|y):\s*(-?\d+)\s*$/);
    if (xy) {
      cl[/** @type {'x'|'y'} */ (xy[1])] = Number(xy[2]);
      continue;
    }
    if (/^    sides:\s*$/.test(line)) {
      inSides = true;
      continue;
    }
    if (inSides) {
      const sm = line.match(/^      ([NESW]):\s*\[(.*)\]\s*$/);
      if (sm) {
        const edge = /** @type {Edge} */ (sm[1]);
        cl.sides[edge] = parseYamlList(sm[2]);
      }
    }
  }
  return doc;
}

function parseYamlList(inner) {
  if (!inner.trim()) return [];
  const out = [];
  let cur = "";
  let q = null;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (q) {
      if (ch === q) q = null;
      else cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      q = ch;
      continue;
    }
    if (ch === ",") {
      const t = cur.trim();
      if (t) out.push(unquote(t));
      cur = "";
      continue;
    }
    cur += ch;
  }
  const t = cur.trim();
  if (t) out.push(unquote(t));
  return out;
}

function unquote(s) {
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")))
    return s.slice(1, -1);
  return s;
}

function yamlKey(name) {
  if (/^[\w.-]+$/.test(name)) return name;
  return JSON.stringify(name);
}

function yamlStr(s) {
  if (s === "") return '""';
  if (/^[\w.()-]+$/.test(s)) return s;
  return JSON.stringify(s);
}

export { EDGES };
