/**
 * asciiWiring — browser GUI entry point.
 * Pipeline: SoT → layout YAML IR → route → ASCII
 */

import { parseSot } from "./sot/parser.js";
import { toMarkdown, toCsv, toBundle, parseProjectBundle } from "./sot/serializer.js";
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
  looksLikeLayoutYaml,
  layoutApplyNotes,
} from "./layout/layout.js";
import { routeAndRender, clearStickyRoutes } from "./layout/router.js";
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
  { path: "examples/table03.md", label: "table03 — TB bridges (NET/NET')" },
  { path: "examples/table04.md", label: "table04 — multi-TB + passives" },
  { path: "examples/table05.md", label: "table05 — dense multi-bus + TBs (stress)" },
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
/**
 * Selected component names (order = selection order; last is primary/anchor for X/Y).
 * @type {string[]}
 */
let selectedNames = [];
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
  workspace: document.querySelector(".workspace"),
  paneSplitter: $("pane-splitter"),
  btnUpload: $("btn-upload"),
  dropOverlay: $("drop-overlay"),
  pinsRow: $("pins-row"),
  pinsMultiMsg: $("pins-multi-msg"),
};

/** Last SoT file handle for showOpenFilePicker({ startIn }) — Chromium folder memory */
/** @type {FileSystemFileHandle|null} */
let lastSotFileHandle = null;

const SOT_HANDLE_DB = "asciiWiring";
const SOT_HANDLE_STORE = "fs-handles";
const SOT_HANDLE_KEY = "lastSotFile";
const SOT_FILE_RE = /\.(md|markdown|csv|txt)$/i;
const LAYOUT_FILE_RE = /\.ya?ml$/i;

const LEFT_PANE_KEY = "asciiWiring.leftPanePct";
const LEFT_PANE_MIN = 20;
/** Allow near-full SoT edit width; art keeps a thin strip (issue 012). */
const LEFT_PANE_MAX = 95;
const LEFT_PANE_DEFAULT = 40;

// ── Init ───────────────────────────────────────────────────────────
async function init() {
  bindEvents();
  initPaneSplitter();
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

  // Pane splitter bound in initPaneSplitter()

  el.btnParse.addEventListener("click", () => regenerate({ auto: true }));
  el.btnAutolayout.addEventListener("click", () => {
    if (!netlist) return regenerate({ auto: true });
    clearStickyRoutes();
    layoutDoc = autoLayout(netlist, { keepPositions: false });
    clearSelection();
    rerender();
    persistActiveDoc({ dirty: true });
    setStatus("Auto-layout applied", "ok");
  });

  if (el.btnUpload) {
    el.btnUpload.addEventListener("click", () => openProjectUpload());
  }

  el.fileInput.addEventListener("change", async () => {
    const files = [...(el.fileInput.files || [])];
    el.fileInput.value = "";
    if (!files.length) return;
    await ingestUploadFiles(files, { via: "upload" });
  });

  initDragAndDropUpload();
  void restoreLastSotHandle();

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
    const multiKey = ev.ctrlKey || ev.metaKey || ev.shiftKey;
    if (!hit) {
      if (!multiKey) clearSelection();
    } else if (multiKey) {
      toggleSelected(hit.name);
    } else {
      selectedNames = [hit.name];
    }
    if (selectedNames.length) setLeftPane("gtp");
    rerender();
  });

  el.canvas.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      if (!selectedNames.length) return;
      ev.preventDefault();
      clearSelection();
      rerender();
      return;
    }
    if (!selectedNames.length || !netlist) return;
    let dx = 0;
    let dy = 0;
    if (ev.key === "ArrowLeft") dx = -1;
    else if (ev.key === "ArrowRight") dx = 1;
    else if (ev.key === "ArrowUp") dy = -1;
    else if (ev.key === "ArrowDown") dy = 1;
    else return;
    ev.preventDefault();
    nudgeSelection(dx, dy);
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    if (ev.target instanceof HTMLElement) {
      if (ev.target.closest("textarea, input, select")) return;
    }
    if (!selectedNames.length) return;
    clearSelection();
    rerender();
  });

  el.adjustPanel.querySelectorAll("[data-nudge]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!selectedNames.length || !netlist) return;
      const [dx, dy] = btn.getAttribute("data-nudge").split(",").map(Number);
      nudgeSelection(dx, dy);
    });
  });

  el.posX.addEventListener("change", () => {
    if (!selectedNames.length || !netlist) return;
    movePrimaryTo(Number(el.posX.value) || 0, null);
  });
  el.posY.addEventListener("change", () => {
    if (!selectedNames.length || !netlist) return;
    movePrimaryTo(null, Number(el.posY.value) || 0);
  });

  el.posX.addEventListener("keydown", (ev) => {
    if (!selectedNames.length || !netlist) return;
    if (ev.key === "ArrowLeft") {
      ev.preventDefault();
      nudgeSelection(-1, 0);
    } else if (ev.key === "ArrowRight") {
      ev.preventDefault();
      nudgeSelection(1, 0);
    }
  });
  el.posY.addEventListener("keydown", (ev) => {
    if (!selectedNames.length || !netlist) return;
    if (ev.key === "ArrowUp") {
      ev.preventDefault();
      nudgeSelection(0, -1);
    } else if (ev.key === "ArrowDown") {
      ev.preventDefault();
      nudgeSelection(0, 1);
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
  clearStickyRoutes();
  clearSelection();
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
  clearStickyRoutes();
  clearSelection();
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
 * @param {{ via?: string, auto?: boolean, clearLayout?: boolean }} [opts]
 */
async function ingestSotFile(file, opts = {}) {
  if (!file) return;
  const textRaw = await file.text();
  const kind = classifyUpload(file.name, textRaw);
  if (kind === "bundle") {
    await ingestBundleText(textRaw, file.name, opts);
    return;
  }
  if (kind === "layout") {
    await ingestLayoutText(textRaw, file.name, opts);
    return;
  }
  if (kind !== "sot" && !isSotFileName(file.name) && !looksCsv(textRaw)) {
    setStatus(`Not a SoT / layout / bundle file: ${file.name}`, "warn");
    return;
  }
  loadSotText(textRaw, file.name, {
    via: opts.via,
    auto: opts.auto !== false,
    clearLayout: opts.clearLayout !== false,
  });
}

/**
 * @param {string} textRaw
 * @param {string} fileName
 * @param {{ via?: string, auto?: boolean, clearLayout?: boolean }} [opts]
 */
function loadSotText(textRaw, fileName, opts = {}) {
  persistActiveDoc();
  const isCsv = /\.csv$/i.test(fileName) || looksCsv(textRaw);
  let text = textRaw;
  let format = isCsv ? "csv" : "md";
  try {
    if (isCsv) {
      text = toMarkdown(parseSot(textRaw));
      format = "md";
      setStatus(`Loaded ${fileName} → editing as Markdown`, "ok");
    } else {
      const via = opts.via ? ` (${opts.via})` : "";
      setStatus(`Loaded ${fileName}${via}`, "ok");
    }
  } catch {
    /* keep raw */
  }

  // Session name: prefer table stem for bundles named *_bundle.md
  const sessionName = fileName.replace(/_bundle\.(md|txt)$/i, ".$1");

  let doc = session.docs.find((d) => d.name === sessionName && d.source === "upload");
  if (doc) {
    doc.sotText = text;
    doc.sotFormat = /** @type {'md'|'csv'} */ (format);
    if (opts.clearLayout !== false) doc.layoutYaml = null;
    doc.dirty = false;
    doc.displayName = sessionName;
  } else {
    doc = makeDoc({
      name: sessionName,
      displayName: sessionName,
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
  if (opts.clearLayout !== false) layoutDoc = null;
  clearStickyRoutes();
  clearSelection();
  regenerate({ auto: opts.auto !== false });
  rebuildDocSelect(el.exampleSelect, session, EXAMPLES);
  updateWorkBanner();
}

/**
 * Apply layout YAML onto the current netlist (resume GTP across sessions).
 * @param {string} text
 * @param {string} label
 * @param {{ via?: string }} [opts]
 */
function ingestLayoutText(text, label, opts = {}) {
  if (!looksLikeLayoutYaml(text)) {
    setStatus(`Not a layout YAML dossier: ${label}`, "warn");
    return false;
  }
  // Geometry replaced wholesale — do not keep corridors from the prior pack
  clearStickyRoutes();
  let layout;
  try {
    layout = parseYaml(text);
  } catch (err) {
    setStatus(err.message || `Failed to parse ${label}`, "err");
    return false;
  }
  if (!Object.keys(layout.components || {}).length) {
    setStatus(`Layout has no components: ${label}`, "warn");
    return false;
  }

  // Ensure we have a live netlist from the editor
  if (!netlist) {
    try {
      regenerate({ auto: true });
    } catch {
      /* status set in regenerate */
    }
  }
  if (!netlist) {
    setStatus("Load a SoT table first, then apply layout YAML", "warn");
    return false;
  }

  const notes = layoutApplyNotes(netlist, layout);
  const { layout: merged, needsPlace } = mergeLayout(netlist, layout);
  applyLayoutDoc(netlist, merged);
  if (needsPlace.length) {
    layoutDoc = autoLayout(netlist, { keepPositions: true, only: needsPlace });
  } else {
    layoutDoc = layoutFromNetlist(netlist);
  }

  const doc = activeDoc();
  if (doc) {
    doc.layoutYaml = toYaml(layoutDoc, { title: `${docStem(doc)}_layout.yaml` });
    doc.dirty = true;
    saveSession(session);
  }

  clearSelection();
  rerender();
  const via = opts.via ? ` (${opts.via})` : "";
  if (notes.length) {
    setStatus(`Applied layout from ${label}${via} · ${notes.length} note(s)`, "warn");
    showWarnings(notes);
  } else {
    setStatus(`Applied layout from ${label}${via}`, "ok");
    showWarnings([]);
  }
  updateWorkBanner();
  return true;
}

/**
 * Restore SoT (+ layout) from a Download ▾ bundle.
 * @param {string} text
 * @param {string} label
 * @param {{ via?: string }} [opts]
 */
function ingestBundleText(text, label, opts = {}) {
  const parts = parseProjectBundle(text);
  if (!parts.sotText && !parts.layoutYaml) {
    setStatus(`Not a project bundle: ${label}`, "warn");
    return;
  }
  if (parts.sotText) {
    loadSotText(parts.sotText, label, {
      via: opts.via,
      auto: !parts.layoutYaml,
      clearLayout: !parts.layoutYaml,
    });
  }
  if (parts.layoutYaml) {
    if (!parts.sotText && !netlist) {
      setStatus("Bundle has layout but no SoT — open a SoT first", "warn");
      return;
    }
    ingestLayoutText(parts.layoutYaml, label, opts);
  }
}

/**
 * Classify upload by name + content (bundle before plain SoT .md).
 * @param {string} name
 * @param {string} text
 * @returns {'layout'|'bundle'|'sot'|'unknown'}
 */
function classifyUpload(name, text) {
  const n = String(name || "");
  if (LAYOUT_FILE_RE.test(n)) return "layout";

  // Full project bundle (Download ▾) before plain SoT .md
  const bundle = parseProjectBundle(text);
  if (bundle.sotText && bundle.layoutYaml) return "bundle";

  if (looksLikeLayoutYaml(text)) {
    // Table + embedded layout section without both extractable parts → still SoT-ish
    const hasTable = text.includes("|") || looksCsv(text);
    if (hasTable && bundle.layoutYaml) return "bundle";
    if (!hasTable) return "layout";
  }

  if (isSotFileName(n) || looksCsv(text) || text.includes("|")) return "sot";
  if (looksLikeLayoutYaml(text)) return "layout";
  return "unknown";
}

/**
 * @param {File[]} files
 * @param {{ via?: string }} [opts]
 */
async function ingestUploadFiles(files, opts = {}) {
  const list = (files || []).filter(Boolean);
  if (!list.length) return;

  /** @type {{ file: File, text: string, kind: string }[]} */
  const items = [];
  for (const file of list) {
    const text = await file.text();
    items.push({ file, text, kind: classifyUpload(file.name, text) });
  }

  const bundles = items.filter((i) => i.kind === "bundle");
  const layouts = items.filter((i) => i.kind === "layout");
  const sots = items.filter((i) => i.kind === "sot");

  if (bundles.length) {
    await ingestBundleText(bundles[0].text, bundles[0].file.name, opts);
    if (bundles.length > 1 || layouts.length || sots.length) {
      setStatus(
        `Opened bundle ${bundles[0].file.name}` +
          (list.length > 1 ? ` (${list.length} files dropped — used bundle first)` : ""),
        list.length > 1 ? "warn" : "ok"
      );
    }
    return;
  }

  // Paired SoT + layout (typical resume: myboard.md + myboard_layout.yaml)
  if (sots.length && layouts.length) {
    loadSotText(sots[0].text, sots[0].file.name, {
      via: opts.via,
      auto: true,
      clearLayout: true,
    });
    ingestLayoutText(layouts[0].text, layouts[0].file.name, opts);
    if (sots.length > 1 || layouts.length > 1) {
      setStatus(
        `Loaded ${sots[0].file.name} + ${layouts[0].file.name} (${list.length} files)`,
        "warn"
      );
    }
    return;
  }

  if (layouts.length) {
    ingestLayoutText(layouts[0].text, layouts[0].file.name, opts);
    if (layouts.length > 1) {
      setStatus(`Applied ${layouts[0].file.name} (${layouts.length} YAML files dropped)`, "warn");
    }
    return;
  }

  if (sots.length) {
    await ingestSotFile(sots[0].file, opts);
    if (sots.length > 1) {
      setStatus(`Dropped ${sots.length} files — opening ${sots[0].file.name}`, "warn");
    }
    return;
  }

  setStatus(
    `Unrecognized drop — use SoT (.md/.csv), layout (.yaml), or a project bundle`,
    "warn"
  );
}

function isSotFileName(name) {
  return SOT_FILE_RE.test(String(name || ""));
}

/* ── Upload picker + folder memory + drag-and-drop (issues 007, 015) ─── */

async function openProjectUpload() {
  if (typeof window.showOpenFilePicker === "function") {
    try {
      await openProjectFilePicker();
      return;
    } catch (err) {
      if (err && /** @type {DOMException} */ (err).name === "AbortError") return;
      // Fall through to plain input (permissions / unsupported options)
    }
  }
  el.fileInput.click();
}

async function openProjectFilePicker() {
  const baseOpts = {
    id: "asciiWiring-sot",
    types: [
      {
        description: "SoT, layout YAML, or bundle",
        accept: {
          "text/markdown": [".md", ".markdown"],
          "text/csv": [".csv"],
          "text/plain": [".txt"],
          "text/yaml": [".yaml", ".yml"],
          "application/yaml": [".yaml", ".yml"],
        },
      },
    ],
    excludeAcceptAllOption: false,
    multiple: true,
  };

  // startIn: last file (or its folder) so Chromium reopens that directory.
  // id alone is supposed to remember location; startIn + IDB handle is stronger.
  let handles;
  try {
    const opts = { ...baseOpts };
    if (lastSotFileHandle) opts.startIn = lastSotFileHandle;
    handles = await window.showOpenFilePicker(opts);
  } catch (err) {
    if (err && /** @type {DOMException} */ (err).name === "AbortError") throw err;
    // Stale handle / bad startIn — retry once without it
    if (lastSotFileHandle) {
      lastSotFileHandle = null;
      handles = await window.showOpenFilePicker(baseOpts);
    } else {
      throw err;
    }
  }
  if (handles?.length) {
    lastSotFileHandle = handles[0];
    void persistLastSotHandle(handles[0]);
  }
  const files = [];
  for (const h of handles || []) {
    files.push(await h.getFile());
  }
  await ingestUploadFiles(files, { via: "upload" });
}

function openHandleDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("no idb"));
      return;
    }
    const req = indexedDB.open(SOT_HANDLE_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SOT_HANDLE_STORE)) {
        db.createObjectStore(SOT_HANDLE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("idb open failed"));
  });
}

/** @param {FileSystemFileHandle} handle */
async function persistLastSotHandle(handle) {
  try {
    const db = await openHandleDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(SOT_HANDLE_STORE, "readwrite");
      tx.objectStore(SOT_HANDLE_STORE).put(handle, SOT_HANDLE_KEY);
      tx.oncomplete = () => resolve(undefined);
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    /* private mode / unsupported handle store */
  }
}

async function restoreLastSotHandle() {
  try {
    const db = await openHandleDb();
    /** @type {FileSystemFileHandle|null} */
    const handle = await new Promise((resolve, reject) => {
      const tx = db.transaction(SOT_HANDLE_STORE, "readonly");
      const req = tx.objectStore(SOT_HANDLE_STORE).get(SOT_HANDLE_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (handle) lastSotFileHandle = handle;
  } catch {
    /* ignore */
  }
}

function initDragAndDropUpload() {
  let dragDepth = 0;

  const hasFiles = (ev) => {
    const types = ev.dataTransfer && ev.dataTransfer.types;
    if (!types) return false;
    return [...types].includes("Files");
  };

  const showOverlay = (on) => {
    if (!el.dropOverlay) return;
    el.dropOverlay.classList.toggle("hidden", !on);
    el.dropOverlay.setAttribute("aria-hidden", on ? "false" : "true");
    document.body.classList.toggle("is-file-drag", on);
  };

  window.addEventListener("dragenter", (ev) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    dragDepth++;
    showOverlay(true);
  });

  window.addEventListener("dragleave", (ev) => {
    if (!hasFiles(ev) && dragDepth === 0) return;
    ev.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) showOverlay(false);
  });

  window.addEventListener("dragover", (ev) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = "copy";
  });

  window.addEventListener("drop", async (ev) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    dragDepth = 0;
    showOverlay(false);

    const files = [...(ev.dataTransfer?.files || [])];
    if (!files.length) {
      setStatus("Drop a SoT, layout YAML, or project bundle", "warn");
      return;
    }
    await ingestUploadFiles(files, { via: "drop" });
  });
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

    // Fresh pack or SoT rebuild: drop sticky corridors (issue 016)
    if (opts.auto || !prevLayout) clearStickyRoutes();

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

    pruneSelection();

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
  pruneSelection();
  layoutDoc = layoutFromNetlist(netlist);
  routeResult = routeAndRender(netlist, { selected: selectedNames });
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

function clearSelection() {
  selectedNames = [];
}

/** @param {string} name */
function toggleSelected(name) {
  const i = selectedNames.indexOf(name);
  if (i >= 0) selectedNames.splice(i, 1);
  else selectedNames.push(name);
}

function pruneSelection() {
  if (!netlist || !selectedNames.length) return;
  selectedNames = selectedNames.filter((n) => getComponent(netlist, n));
}

/** Last clicked / primary anchor for X·Y fields */
function primaryComponent() {
  if (!netlist || !selectedNames.length) return null;
  return getComponent(netlist, selectedNames[selectedNames.length - 1]);
}

/** Move every selected component by the same delta. */
function nudgeSelection(dx, dy) {
  if (!netlist || !selectedNames.length) return;
  for (const name of selectedNames) {
    const c = getComponent(netlist, name);
    if (!c) continue;
    c.x = Math.max(0, Math.round(c.x + dx));
    c.y = Math.max(0, Math.round(c.y + dy));
  }
  rerender();
  persistActiveDoc({ dirty: true });
}

/**
 * Set primary to (x,y); apply the same delta to the whole selection.
 * Pass null for x or y to keep that axis.
 * @param {number|null} x
 * @param {number|null} y
 */
function movePrimaryTo(x, y) {
  const primary = primaryComponent();
  if (!primary) return;
  const nx = x == null ? primary.x : Math.max(0, Math.round(x));
  const ny = y == null ? primary.y : Math.max(0, Math.round(y));
  nudgeSelection(nx - primary.x, ny - primary.y);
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
  const multiMsg = el.pinsMultiMsg;
  if (multiMsg) multiMsg.classList.add("hidden");
  el.adjustPanel.classList.remove("is-multi");

  if (!selectedNames.length || !netlist) {
    el.adjustPanel.classList.add("disabled");
    el.adjustName.textContent = "—";
    el.selectionLabel.textContent = "Click · Ctrl/⌘-click multi · Esc clear";
    el.pinList.innerHTML = "";
    if (el.gtpHint) el.gtpHint.classList.remove("hidden");
    return;
  }

  el.adjustPanel.classList.remove("disabled");
  if (el.gtpHint) el.gtpHint.classList.add("hidden");

  const primary = primaryComponent();
  if (!primary) {
    clearSelection();
    el.adjustPanel.classList.add("disabled");
    return;
  }

  const multi = selectedNames.length > 1;
  if (multi) {
    el.adjustPanel.classList.add("is-multi");
    if (multiMsg) multiMsg.classList.remove("hidden");
    el.adjustName.textContent = `${selectedNames.length} selected`;
    el.selectionLabel.textContent = `Selected: ${selectedNames.join(", ")}`;
    el.posX.value = String(primary.x);
    el.posY.value = String(primary.y);
    el.pinList.innerHTML = "";
    return;
  }

  const comp = primary;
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

/* ── Resizable panes (issue 005) ───────────────────────────────── */

function clampLeftPct(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return LEFT_PANE_DEFAULT;
  return Math.min(LEFT_PANE_MAX, Math.max(LEFT_PANE_MIN, Math.round(x * 10) / 10));
}

function loadLeftPanePct() {
  try {
    const raw = localStorage.getItem(LEFT_PANE_KEY);
    if (raw == null || raw === "") return LEFT_PANE_DEFAULT;
    return clampLeftPct(parseFloat(raw));
  } catch {
    return LEFT_PANE_DEFAULT;
  }
}

function saveLeftPanePct(pct) {
  try {
    localStorage.setItem(LEFT_PANE_KEY, String(clampLeftPct(pct)));
  } catch {
    /* private mode / quota */
  }
}

/** @param {number} pct left pane width as % of workspace */
function applyLeftPanePct(pct) {
  const p = clampLeftPct(pct);
  if (el.workspace) el.workspace.style.setProperty("--left-pct", String(p));
  if (el.paneSplitter) el.paneSplitter.setAttribute("aria-valuenow", String(Math.round(p)));
  return p;
}

function initPaneSplitter() {
  const split = el.paneSplitter;
  const workspace = el.workspace;
  if (!split || !workspace) return;

  applyLeftPanePct(loadLeftPanePct());

  /** @type {{ startX: number, startPct: number } | null} */
  let drag = null;

  const onMove = (clientX) => {
    if (!drag) return;
    const rect = workspace.getBoundingClientRect();
    if (rect.width < 80) return;
    // Delta in % of workspace; dragging right widens left pane
    const deltaPct = ((clientX - drag.startX) / rect.width) * 100;
    applyLeftPanePct(drag.startPct + deltaPct);
  };

  const endDrag = () => {
    if (!drag) return;
    drag = null;
    workspace.classList.remove("is-resizing");
    document.body.style.removeProperty("cursor");
    const now = parseFloat(workspace.style.getPropertyValue("--left-pct")) || LEFT_PANE_DEFAULT;
    saveLeftPanePct(now);
  };

  split.addEventListener("pointerdown", (ev) => {
    if (window.matchMedia("(max-width: 960px)").matches) return;
    ev.preventDefault();
    const cur =
      parseFloat(getComputedStyle(workspace).getPropertyValue("--left-pct")) ||
      loadLeftPanePct();
    drag = { startX: ev.clientX, startPct: cur };
    workspace.classList.add("is-resizing");
    document.body.style.cursor = "col-resize";
    try {
      split.setPointerCapture(ev.pointerId);
    } catch {
      /* ignore */
    }
  });

  split.addEventListener("pointermove", (ev) => {
    if (!drag) return;
    onMove(ev.clientX);
  });

  split.addEventListener("pointerup", endDrag);
  split.addEventListener("pointercancel", endDrag);
  split.addEventListener("lostpointercapture", endDrag);

  split.addEventListener("keydown", (ev) => {
    if (window.matchMedia("(max-width: 960px)").matches) return;
    let cur =
      parseFloat(getComputedStyle(workspace).getPropertyValue("--left-pct")) ||
      loadLeftPanePct();
    const step = ev.shiftKey ? 5 : 2;
    if (ev.key === "ArrowLeft") {
      ev.preventDefault();
      cur = applyLeftPanePct(cur - step);
      saveLeftPanePct(cur);
    } else if (ev.key === "ArrowRight") {
      ev.preventDefault();
      cur = applyLeftPanePct(cur + step);
      saveLeftPanePct(cur);
    } else if (ev.key === "Home") {
      ev.preventDefault();
      cur = applyLeftPanePct(LEFT_PANE_MIN);
      saveLeftPanePct(cur);
    } else if (ev.key === "End") {
      ev.preventDefault();
      cur = applyLeftPanePct(LEFT_PANE_MAX);
      saveLeftPanePct(cur);
    }
  });

  // Double-click resets to default balance
  split.addEventListener("dblclick", () => {
    applyLeftPanePct(LEFT_PANE_DEFAULT);
    saveLeftPanePct(LEFT_PANE_DEFAULT);
  });
}

void toBundle;

init();
