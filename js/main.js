/**
 * asciiWiring — browser GUI entry point.
 * Pipeline: SoT → layout YAML IR → route → ASCII
 */

import { parseSot } from "./sot/parser.js";
import { toMarkdown, toCsv, toBundle } from "./sot/serializer.js";
import { buildNetlist, getComponent } from "./model/netlist.js";
import { validateSot } from "./model/validate.js";
import {
  autoLayout,
  hitTestComponent,
  setPinEdge,
  nudgePinOrder,
} from "./layout/autoplace.js";
import {
  layoutFromNetlist,
  applyLayoutDoc,
  mergeLayout,
  toYaml,
  parseYaml,
} from "./layout/layout.js";
import { routeAndRender } from "./layout/router.js";
import {
  loadSession,
  saveSession,
  makeDoc,
  rebuildDocSelect,
  docStem,
} from "./ui/session.js";

// ── Built-in examples (always at bottom of dropdown) ───────────────
const EXAMPLES = [
  { path: "examples/table01.md", label: "table01 — ESP32 + OLED + button" },
  { path: "examples/table02.md", label: "table02 — ESP32 + ADS1115 + relay" },
  { path: "examples/table03c.md", label: "table03c — TB bridges (NET/NET')" },
];

// ── State ──────────────────────────────────────────────────────────
/** @type {import('./sot/parser.js').SotDocument|null} */
let sotDoc = null;
/** @type {import('./model/netlist.js').Netlist|null} */
let netlist = null;
/** @type {import('./layout/layout.js').LayoutDoc|null} */
let layoutDoc = null;
/** @type {import('./layout/router.js').RouteResult|null} */
let routeResult = null;
/** @type {string|null} */
let selected = null;
/** @type {string[]} */
let warnings = [];

/** @type {import('./ui/session.js').SessionState} */
let session = loadSession();

// ── DOM ────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

const el = {
  editor: $("sot-editor"),
  canvas: $("art-canvas"),
  parseStatus: $("parse-status"),
  selectionLabel: $("selection-label"),
  stats: $("stats"),
  fileInput: $("file-input"),
  exampleSelect: $("example-select"),
  btnParse: $("btn-parse"),
  btnAutolayout: $("btn-autolayout"),
  btnExport: $("btn-export"),
  exportMenu: $("export-menu"),
  btnCopy: $("btn-copy"),
  chkGrid: $("chk-grid"),
  adjustPanel: $("adjust-panel"),
  adjustName: $("adjust-name"),
  posX: $("pos-x"),
  posY: $("pos-y"),
  pinList: $("pin-list"),
  sotFormat: $("sot-format"),
  warnBanner: $("warn-banner"),
  viewSot: $("view-sot"),
  viewGtp: $("view-gtp"),
  gtpHint: $("gtp-hint"),
  workBanner: $("work-banner"),
};

// ── Init ───────────────────────────────────────────────────────────
async function init() {
  bindEvents();
  rebuildDocSelect(el.exampleSelect, session, EXAMPLES);
  updateWorkBanner();

  // Restore last session doc, else default example
  if (session.activeId) {
    const doc = session.docs.find((d) => d.id === session.activeId);
    if (doc) {
      await openSessionDoc(doc.id, { skipSave: true });
      return;
    }
  }
  try {
    await openExample("examples/table01.md", { skipSave: true });
  } catch {
    el.editor.value = sampleFallback();
    ensureScratchDoc("scratch.md");
    regenerate({ auto: true });
  }
}

function bindEvents() {
  document.querySelectorAll(".lh-tab").forEach((tab) => {
    tab.addEventListener("click", () => setLeftPane(tab.getAttribute("data-lh")));
  });

  el.btnParse.addEventListener("click", () => regenerate({ auto: true }));
  el.btnAutolayout.addEventListener("click", () => {
    if (!netlist) return regenerate({ auto: true });
    layoutDoc = autoLayout(netlist, { keepPositions: false });
    selected = null;
    rerender();
    persistActiveDoc({ dirty: true });
    setStatus("Auto-layout applied", "ok");
  });

  const uploadBtn = document.querySelector(".file-btn");
  if (uploadBtn && typeof window.showOpenFilePicker === "function") {
    uploadBtn.addEventListener("click", async (e) => {
      if (e.target.closest("input")) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        const [handle] = await window.showOpenFilePicker({
          id: "asciiWiring-sot",
          types: [
            {
              description: "SoT tables",
              accept: {
                "text/markdown": [".md", ".markdown"],
                "text/csv": [".csv"],
                "text/plain": [".txt"],
              },
            },
          ],
          excludeAcceptAllOption: false,
          multiple: false,
        });
        const file = await handle.getFile();
        await ingestSotFile(file);
      } catch (err) {
        if (err && err.name === "AbortError") return;
        el.fileInput.click();
      }
    });
  }

  el.fileInput.addEventListener("change", async () => {
    const file = el.fileInput.files?.[0];
    if (!file) return;
    await ingestSotFile(file);
    el.fileInput.value = "";
  });

  el.sotFormat.addEventListener("change", () => {
    convertEditorFormat(el.sotFormat.value);
    persistActiveDoc({ dirty: true });
  });

  el.exampleSelect.addEventListener("change", async () => {
    const v = el.exampleSelect.value;
    if (!v) return;
    if (v.startsWith("session:")) {
      await openSessionDoc(v.slice("session:".length));
    } else if (v.startsWith("example:")) {
      await openExample(v.slice("example:".length));
    }
  });

  let t = null;
  el.editor.addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(() => {
      regenerate({ auto: false, merge: true });
      persistActiveDoc({ dirty: true });
    }, 450);
  });

  el.btnExport.addEventListener("click", (e) => {
    e.stopPropagation();
    el.exportMenu.classList.toggle("hidden");
  });
  document.addEventListener("click", () => el.exportMenu.classList.add("hidden"));
  el.exportMenu.addEventListener("click", (e) => {
    e.stopPropagation();
    const btn = e.target.closest("[data-export]");
    if (!btn) return;
    doExport(btn.getAttribute("data-export"));
    el.exportMenu.classList.add("hidden");
  });

  el.btnCopy.addEventListener("click", async () => {
    if (!routeResult) return;
    try {
      await navigator.clipboard.writeText(routeResult.art);
      setStatus("Copied ASCII art", "ok");
    } catch {
      setStatus("Clipboard unavailable", "err");
    }
  });

  el.chkGrid.addEventListener("change", () => {
    el.canvas.classList.toggle("show-grid", el.chkGrid.checked);
  });

  el.canvas.addEventListener("click", (ev) => {
    if (!netlist) return;
    const pos = charPosFromEvent(ev);
    if (!pos) return;
    const hit = hitTestComponent(netlist, pos.x, pos.y);
    selected = hit ? hit.name : null;
    if (hit) setLeftPane("gtp");
    rerender();
  });

  el.canvas.addEventListener("keydown", (ev) => {
    if (!selected || !netlist) return;
    const comp = getComponent(netlist, selected);
    if (!comp) return;
    let dx = 0;
    let dy = 0;
    if (ev.key === "ArrowLeft") dx = -1;
    else if (ev.key === "ArrowRight") dx = 1;
    else if (ev.key === "ArrowUp") dy = -1;
    else if (ev.key === "ArrowDown") dy = 1;
    else return;
    ev.preventDefault();
    moveComponent(comp, comp.x + dx, comp.y + dy);
  });

  el.adjustPanel.querySelectorAll("[data-nudge]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!selected || !netlist) return;
      const comp = getComponent(netlist, selected);
      if (!comp) return;
      const [dx, dy] = btn.getAttribute("data-nudge").split(",").map(Number);
      moveComponent(comp, comp.x + dx, comp.y + dy);
    });
  });

  el.posX.addEventListener("change", () => {
    if (!selected || !netlist) return;
    const comp = getComponent(netlist, selected);
    if (!comp) return;
    moveComponent(comp, Number(el.posX.value) || 0, comp.y);
  });
  el.posY.addEventListener("change", () => {
    if (!selected || !netlist) return;
    const comp = getComponent(netlist, selected);
    if (!comp) return;
    moveComponent(comp, comp.x, Number(el.posY.value) || 0);
  });

  el.posX.addEventListener("keydown", (ev) => {
    if (!selected || !netlist) return;
    const comp = getComponent(netlist, selected);
    if (!comp) return;
    if (ev.key === "ArrowLeft") {
      ev.preventDefault();
      moveComponent(comp, comp.x - 1, comp.y);
    } else if (ev.key === "ArrowRight") {
      ev.preventDefault();
      moveComponent(comp, comp.x + 1, comp.y);
    }
  });
  el.posY.addEventListener("keydown", (ev) => {
    if (!selected || !netlist) return;
    const comp = getComponent(netlist, selected);
    if (!comp) return;
    if (ev.key === "ArrowUp") {
      ev.preventDefault();
      moveComponent(comp, comp.x, comp.y - 1);
    } else if (ev.key === "ArrowDown") {
      ev.preventDefault();
      moveComponent(comp, comp.x, comp.y + 1);
    }
  });
}

// ── Session / documents ────────────────────────────────────────────

function activeDoc() {
  return session.docs.find((d) => d.id === session.activeId) || null;
}

/** Snapshot editor + layout into the active session doc. */
function persistActiveDoc(opts = {}) {
  const doc = activeDoc();
  if (!doc) return;
  doc.sotText = el.editor.value;
  doc.sotFormat = /** @type {'md'|'csv'} */ (el.sotFormat.value || "md");
  if (netlist) {
    layoutDoc = layoutFromNetlist(netlist);
    doc.layoutYaml = toYaml(layoutDoc, { title: `${docStem(doc)}_layout.yaml` });
  }
  if (opts.dirty) doc.dirty = true;
  if (opts.displayName) doc.displayName = opts.displayName;
  saveSession(session);
  rebuildDocSelect(el.exampleSelect, session, EXAMPLES);
  updateWorkBanner();
}

function updateWorkBanner() {
  const doc = activeDoc();
  if (!el.workBanner) return;
  if (!doc) {
    el.workBanner.textContent = "";
    el.workBanner.classList.add("hidden");
    return;
  }
  el.workBanner.classList.remove("hidden");
  const mark = doc.dirty ? " •" : "";
  el.workBanner.textContent = `Working: ${doc.displayName}${mark}`;
  el.workBanner.title = doc.source === "example" ? `from ${doc.examplePath || doc.name}` : doc.name;
}

/**
 * @param {string} id
 * @param {{ skipSave?: boolean }} [opts]
 */
async function openSessionDoc(id, opts = {}) {
  if (!opts.skipSave) persistActiveDoc();
  const doc = session.docs.find((d) => d.id === id);
  if (!doc) return;
  session.activeId = id;
  saveSession(session);
  el.editor.value = doc.sotText;
  el.sotFormat.value = doc.sotFormat || "md";
  layoutDoc = null;
  if (doc.layoutYaml) {
    try {
      layoutDoc = parseYaml(doc.layoutYaml);
    } catch {
      layoutDoc = null;
    }
  }
  selected = null;
  regenerate({ auto: !layoutDoc, merge: false });
  rebuildDocSelect(el.exampleSelect, session, EXAMPLES);
  updateWorkBanner();
}

/**
 * Open a built-in example. If already open as a session fork, switch to it;
 * otherwise create a session copy so edits are retained.
 * @param {string} path
 * @param {{ skipSave?: boolean }} [opts]
 */
async function openExample(path, opts = {}) {
  if (!opts.skipSave) persistActiveDoc();

  // Reuse existing session fork of this example
  const existing = session.docs.find(
    (d) => d.source === "example" && d.examplePath === path
  );
  if (existing) {
    await openSessionDoc(existing.id, { skipSave: true });
    return;
  }

  const res = await fetch(path);
  if (!res.ok) throw new Error(`Failed to load ${path}`);
  let text = await res.text();
  let format = path.endsWith(".csv") ? "csv" : "md";
  if (format === "csv") {
    try {
      text = toMarkdown(parseSot(text));
      format = "md";
    } catch {
      /* keep csv */
    }
  }

  let layoutYaml = null;
  const m = path.match(/table(\d+[a-z]*)\.(md|csv)$/i);
  if (m) {
    try {
      const ly = await fetch(`examples/layout${m[1]}.yaml`);
      if (ly.ok) layoutYaml = await ly.text();
    } catch {
      /* none */
    }
  }

  const baseName = path.split("/").pop() || path;
  const doc = makeDoc({
    name: baseName,
    displayName: baseName,
    sotText: text,
    sotFormat: /** @type {'md'|'csv'} */ (format),
    layoutYaml,
    source: "example",
    examplePath: path,
    dirty: false,
  });
  session.docs.unshift(doc);
  session.activeId = doc.id;
  saveSession(session);

  el.editor.value = text;
  el.sotFormat.value = format;
  layoutDoc = layoutYaml ? (() => {
    try {
      return parseYaml(layoutYaml);
    } catch {
      return null;
    }
  })() : null;
  selected = null;
  regenerate({ auto: !layoutDoc, merge: false });
  rebuildDocSelect(el.exampleSelect, session, EXAMPLES);
  updateWorkBanner();
}

function ensureScratchDoc(name) {
  const doc = makeDoc({
    name,
    displayName: name,
    sotText: el.editor.value,
    sotFormat: "md",
    source: "scratch",
    dirty: false,
  });
  session.docs.unshift(doc);
  session.activeId = doc.id;
  saveSession(session);
  rebuildDocSelect(el.exampleSelect, session, EXAMPLES);
  updateWorkBanner();
}

/**
 * Load SoT file; CSV → Markdown for editing. Adds/replaces session entry.
 * @param {File} file
 */
async function ingestSotFile(file) {
  persistActiveDoc();
  const textRaw = await file.text();
  const isCsv = /\.csv$/i.test(file.name) || looksCsv(textRaw);
  let text = textRaw;
  let format = isCsv ? "csv" : "md";
  try {
    if (isCsv) {
      text = toMarkdown(parseSot(textRaw));
      format = "md";
      setStatus(`Loaded ${file.name} → editing as Markdown`, "ok");
    }
  } catch {
    /* keep raw */
  }

  // Replace existing session doc with same name, or add new
  let doc = session.docs.find((d) => d.name === file.name && d.source === "upload");
  if (doc) {
    doc.sotText = text;
    doc.sotFormat = /** @type {'md'|'csv'} */ (format);
    doc.layoutYaml = null;
    doc.dirty = false;
    doc.displayName = file.name;
  } else {
    doc = makeDoc({
      name: file.name,
      displayName: file.name,
      sotText: text,
      sotFormat: /** @type {'md'|'csv'} */ (format),
      source: "upload",
      dirty: false,
    });
    session.docs.unshift(doc);
  }
  session.activeId = doc.id;
  saveSession(session);

  el.editor.value = text;
  el.sotFormat.value = format;
  layoutDoc = null;
  selected = null;
  regenerate({ auto: true });
  rebuildDocSelect(el.exampleSelect, session, EXAMPLES);
  updateWorkBanner();
}

function looksCsv(text) {
  const line = text.trim().split("\n")[0] || "";
  return line.includes(",") && !line.includes("|");
}

function convertEditorFormat(target) {
  const text = el.editor.value;
  if (!text.trim()) return;
  try {
    const doc = parseSot(text);
    el.editor.value = target === "csv" ? toCsv(doc) : toMarkdown(doc);
    sotDoc = doc;
    setStatus(`SoT shown as ${target === "csv" ? "CSV" : "Markdown"}`, "ok");
  } catch (err) {
    setStatus(err.message || "Format convert failed", "err");
    el.sotFormat.value = looksCsv(text) ? "csv" : "md";
  }
}

// ── Generate / render ──────────────────────────────────────────────

/**
 * @param {{ auto?: boolean, merge?: boolean }} opts
 */
function regenerate(opts = {}) {
  const text = el.editor.value;
  if (!text.trim()) {
    setStatus("Empty SoT", "warn");
    return;
  }
  try {
    const prevLayout = layoutDoc || (netlist ? layoutFromNetlist(netlist) : null);

    sotDoc = parseSot(text);
    netlist = buildNetlist(sotDoc);
    warnings = validateSot(sotDoc, netlist);
    netlist.warnings = warnings;

    if (opts.auto || !prevLayout) {
      layoutDoc = autoLayout(netlist, { keepPositions: false });
    } else if (opts.merge && prevLayout) {
      const { layout, needsPlace } = mergeLayout(netlist, prevLayout);
      applyLayoutDoc(netlist, layout);
      if (needsPlace.length) {
        layoutDoc = autoLayout(netlist, { keepPositions: true, only: needsPlace });
      } else {
        layoutDoc = layoutFromNetlist(netlist);
      }
    } else if (layoutDoc) {
      applyLayoutDoc(netlist, layoutDoc);
      const missing = netlist.components.filter((c) => !layoutDoc.components[c.name]);
      if (missing.length) {
        layoutDoc = autoLayout(netlist, {
          keepPositions: true,
          only: missing.map((c) => c.name),
        });
      } else {
        layoutDoc = layoutFromNetlist(netlist);
      }
    } else {
      layoutDoc = autoLayout(netlist, { keepPositions: false });
    }

    if (selected && !getComponent(netlist, selected)) selected = null;

    rerender();
    const bridges = netlist.components.filter((c) => c.passthrough).length;
    const base = `${sotDoc.components.length} components · ${sotDoc.signals.length} nets${
      bridges ? ` · ${bridges} bridge(s)` : ""
    }`;
    if (warnings.length) setStatus(`${base} · ${warnings.length} warning(s)`, "warn");
    else setStatus(base, "ok");
    showWarnings(warnings);
  } catch (err) {
    console.error(err);
    setStatus(err.message || String(err), "err");
    showWarnings([err.message || String(err)]);
  }
}

function rerender() {
  if (!netlist) return;
  layoutDoc = layoutFromNetlist(netlist);
  routeResult = routeAndRender(netlist, { selected });
  el.canvas.innerHTML = routeResult.html;
  updateAdjustPanel();
  updateStats();
  // Keep layout in session without marking dirty on pure selection redraw
  const doc = activeDoc();
  if (doc) {
    doc.layoutYaml = toYaml(layoutDoc, { title: `${docStem(doc)}_layout.yaml` });
    doc.sotText = el.editor.value;
    saveSession(session);
  }
}

function moveComponent(comp, x, y) {
  comp.x = Math.max(0, Math.round(x));
  comp.y = Math.max(0, Math.round(y));
  rerender();
  persistActiveDoc({ dirty: true });
}

/** @param {'sot'|'gtp'} mode */
function setLeftPane(mode) {
  const sot = mode === "sot";
  document.querySelectorAll(".lh-tab").forEach((tab) => {
    const on = tab.getAttribute("data-lh") === mode;
    tab.classList.toggle("active", on);
    tab.setAttribute("aria-selected", on ? "true" : "false");
  });
  el.viewSot.classList.toggle("hidden", !sot);
  el.viewGtp.classList.toggle("hidden", sot);
}

function updateAdjustPanel() {
  if (!selected || !netlist) {
    el.adjustPanel.classList.add("disabled");
    el.adjustName.textContent = "—";
    el.selectionLabel.textContent = "Click a component to adjust";
    el.pinList.innerHTML = "";
    if (el.gtpHint) el.gtpHint.classList.remove("hidden");
    return;
  }
  const comp = getComponent(netlist, selected);
  if (!comp) return;
  el.adjustPanel.classList.remove("disabled");
  if (el.gtpHint) el.gtpHint.classList.add("hidden");
  const kind = comp.passthrough
    ? " (bridge NET/NET')"
    : comp.passive
      ? " (passive)"
      : "";
  el.adjustName.textContent = comp.name + kind;
  el.selectionLabel.textContent = `Selected: ${comp.name}`;
  el.posX.value = String(comp.x);
  el.posY.value = String(comp.y);

  el.pinList.innerHTML = "";

  for (const edge of ["N", "E", "S", "W"]) {
    const ports = comp.ports
      .filter((p) => (comp.portEdges[p.id] || "E") === edge)
      .sort((a, b) => (comp.portOrder[a.id] ?? 0) - (comp.portOrder[b.id] ?? 0));
    if (!ports.length) continue;

    const group = document.createElement("div");
    group.className = "pin-edge-group";
    const head = document.createElement("div");
    head.className = "pin-edge-head";
    head.textContent =
      edge + " · " + (edge === "N" || edge === "S" ? "L→R" : "T→B");
    group.appendChild(head);

    ports.forEach((p, idx) => {
      const item = document.createElement("div");
      item.className = "pin-item";

      const lab = document.createElement("span");
      lab.className = "pin-lab";
      const netTag = `${p.floatingNet ? "°" : ""}${p.net}`;
      lab.textContent = p.anonymous ? `${p.id} · ${netTag}` : `${p.label} · ${netTag}`;
      lab.title = `port ${p.id} on net ${netTag}${comp.passthrough ? " (bridge)" : ""}`;

      const sel = document.createElement("select");
      sel.title = "Wall";
      for (const e of ["N", "E", "S", "W"]) {
        const opt = document.createElement("option");
        opt.value = e;
        opt.textContent = e;
        if (edge === e) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener("change", () => {
        setPinEdge(comp, p.id, /** @type {any} */ (sel.value));
        rerender();
        persistActiveDoc({ dirty: true });
      });

      const ord = document.createElement("div");
      ord.className = "pin-ord";
      const up = document.createElement("button");
      up.type = "button";
      up.className = "btn btn-sm";
      up.textContent = "↑";
      up.title = edge === "N" || edge === "S" ? "Move left" : "Move up";
      up.disabled = idx === 0;
      up.addEventListener("click", () => {
        nudgePinOrder(comp, p.id, -1);
        rerender();
        persistActiveDoc({ dirty: true });
      });
      const dn = document.createElement("button");
      dn.type = "button";
      dn.className = "btn btn-sm";
      dn.textContent = "↓";
      dn.title = edge === "N" || edge === "S" ? "Move right" : "Move down";
      dn.disabled = idx === ports.length - 1;
      dn.addEventListener("click", () => {
        nudgePinOrder(comp, p.id, 1);
        rerender();
        persistActiveDoc({ dirty: true });
      });
      ord.appendChild(up);
      ord.appendChild(dn);

      item.appendChild(lab);
      item.appendChild(sel);
      item.appendChild(ord);
      group.appendChild(item);
    });
    el.pinList.appendChild(group);
  }
}

function updateStats() {
  if (!netlist || !routeResult) {
    el.stats.textContent = "";
    return;
  }
  const lines = routeResult.art.replace(/\n$/, "").split("\n").length;
  const cols = Math.max(0, ...routeResult.art.split("\n").map((l) => l.length));
  el.stats.textContent = `${lines}×${cols} chars · ${netlist.components.length} boxes · ${netlist.nets.length} nets`;
}

function setStatus(msg, kind) {
  el.parseStatus.textContent = msg;
  el.parseStatus.classList.remove("error", "warn");
  if (kind === "err") el.parseStatus.classList.add("error");
  if (kind === "warn") el.parseStatus.classList.add("warn");
}

function showWarnings(list) {
  if (!el.warnBanner) return;
  if (!list.length) {
    el.warnBanner.classList.add("hidden");
    el.warnBanner.textContent = "";
    return;
  }
  el.warnBanner.classList.remove("hidden");
  el.warnBanner.textContent = "⚠ " + list.join(" · ");
}

function charPosFromEvent(ev) {
  const pre = el.canvas;
  const rect = pre.getBoundingClientRect();
  const cs = getComputedStyle(pre);
  const lineHeight = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
  const probe = document.createElement("span");
  probe.style.cssText = `position:absolute;visibility:hidden;font:${cs.font};white-space:pre;`;
  probe.textContent = "M";
  document.body.appendChild(probe);
  const charW = probe.getBoundingClientRect().width || 8;
  probe.remove();
  const x = Math.floor((ev.clientX - rect.left) / charW);
  const y = Math.floor((ev.clientY - rect.top) / lineHeight);
  return { x: Math.max(0, x), y: Math.max(0, y) };
}

function doExport(kind) {
  if (!sotDoc || !routeResult) {
    setStatus("Nothing to export — generate first", "warn");
    return;
  }
  try {
    sotDoc = parseSot(el.editor.value);
  } catch {
    /* keep */
  }
  if (netlist) layoutDoc = layoutFromNetlist(netlist);
  persistActiveDoc();

  const stem = docStem(activeDoc());
  let content = "";
  let filename = stem;
  let mime = "text/plain";

  switch (kind) {
    case "art-txt":
      content = routeResult.art;
      filename = `${stem}_art.txt`;
      break;
    case "art-md":
      content = "```\n" + routeResult.art.replace(/\s+$/, "") + "\n```\n";
      filename = `${stem}_art.md`;
      mime = "text/markdown";
      break;
    case "sot-md":
      content = toMarkdown(sotDoc);
      filename = `${stem}_sot.md`;
      mime = "text/markdown";
      break;
    case "sot-csv":
      content = toCsv(sotDoc);
      filename = `${stem}_sot.csv`;
      mime = "text/csv";
      break;
    case "layout-yaml":
      content = toYaml(layoutDoc || { components: {} }, {
        title: `${stem}_layout.yaml — packing dossier`,
      });
      filename = `${stem}_layout.yaml`;
      mime = "text/yaml";
      break;
    case "bundle-md":
      content = bundleAll("md");
      filename = `${stem}_bundle.md`;
      mime = "text/markdown";
      break;
    case "bundle-txt":
      content = bundleAll("txt");
      filename = `${stem}_bundle.txt`;
      break;
    default:
      return;
  }
  download(filename, content, mime);
  setStatus(`Downloaded ${filename}`, "ok");
}

function bundleAll(style) {
  const art = routeResult.art.replace(/\s+$/, "");
  const table = toMarkdown(sotDoc);
  const yaml = toYaml(layoutDoc || { components: {} });
  if (style === "md") {
    return [
      "# Wiring diagram",
      "",
      "```",
      art,
      "```",
      "",
      "## Source of truth",
      "",
      table.trimEnd(),
      "",
      "## Layout",
      "",
      "```yaml",
      yaml.trimEnd(),
      "```",
      "",
    ].join("\n");
  }
  return [
    "WIRING DIAGRAM",
    "==============",
    "",
    art,
    "",
    "SOURCE OF TRUTH",
    "===============",
    "",
    table.trimEnd(),
    "",
    "LAYOUT",
    "======",
    "",
    yaml.trimEnd(),
    "",
  ].join("\n");
}

function download(filename, content, mime) {
  const blob = new Blob([content], { type: mime + ";charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function sampleFallback() {
  return `| Signal    | ESP32-C3 | 1306 OLED | BUTTON | R1   |
|-----------|----------|-----------|--------|------|
| I2C DATA  | GPIO8    | SDA       |        |      |
| I2C CLOCK | GPIO9    | SCK       |        |      |
| BUTTON    | GPIO5    |           | (NO)   |  x   |
| °3.3V     | 3V3      | VCC       |        |  x   |
| °GND      | GND      | GND       |  x     |      |

NOTES: ° = floating rail
`;
}

void toBundle;

init();
