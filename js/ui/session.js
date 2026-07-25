/**
 * Session workbench — in-tab document list (survives refresh via sessionStorage).
 *
 * User uploads and edited examples live here. Built-in examples stay as
 * fetchable paths and appear below session docs in the dropdown.
 */

const STORAGE_KEY = "asciiWiring.session.v1";

/**
 * @typedef {{
 *   id: string,
 *   name: string,
 *   displayName: string,
 *   sotText: string,
 *   sotFormat: 'md'|'csv',
 *   layoutYaml: string|null,
 *   source: 'upload'|'example'|'scratch',
 *   examplePath?: string,
 *   dirty: boolean
 * }} SessionDoc
 *
 * @typedef {{
 *   docs: SessionDoc[],
 *   activeId: string|null
 * }} SessionState
 */

/** @returns {SessionState} */
export function loadSession() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return { docs: [], activeId: null };
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.docs)) return { docs: [], activeId: null };
    return {
      docs: data.docs,
      activeId: data.activeId || null,
    };
  } catch {
    return { docs: [], activeId: null };
  }
}

/** @param {SessionState} state */
export function saveSession(state) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* quota / private mode */
  }
}

export function newId() {
  return `doc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Filename stem for downloads: "mytable" from "mytable.csv", or "table02".
 * @param {SessionDoc|null|undefined} doc
 */
export function docStem(doc) {
  if (!doc?.name) return "wiring";
  const base = doc.name.replace(/\.(md|csv|txt|markdown)$/i, "");
  const safe = base.replace(/[^\w.\-()+]+/g, "_").replace(/_+/g, "_");
  return safe || "wiring";
}

/**
 * @param {Partial<SessionDoc> & { name: string, sotText: string }} init
 * @returns {SessionDoc}
 */
export function makeDoc(init) {
  return {
    id: init.id || newId(),
    name: init.name,
    displayName: init.displayName || init.name,
    sotText: init.sotText || "",
    sotFormat: init.sotFormat || "md",
    layoutYaml: init.layoutYaml ?? null,
    source: init.source || "scratch",
    examplePath: init.examplePath,
    dirty: Boolean(init.dirty),
  };
}

/**
 * Rebuild <select> options: session docs first, then built-in examples.
 * @param {HTMLSelectElement} select
 * @param {SessionState} state
 * @param {{ path: string, label: string }[]} examples
 */
export function rebuildDocSelect(select, state, examples) {
  const active = state.activeId;
  select.innerHTML = "";

  const ph = document.createElement("option");
  ph.value = "";
  ph.textContent = "Documents…";
  select.appendChild(ph);

  if (state.docs.length) {
    const og = document.createElement("optgroup");
    og.label = "Session";
    for (const d of state.docs) {
      const opt = document.createElement("option");
      opt.value = `session:${d.id}`;
      opt.textContent = d.dirty ? `${d.displayName} •` : d.displayName;
      og.appendChild(opt);
    }
    select.appendChild(og);
  }

  const eg = document.createElement("optgroup");
  eg.label = "Examples";
  for (const ex of examples) {
    const opt = document.createElement("option");
    opt.value = `example:${ex.path}`;
    opt.textContent = ex.label;
    eg.appendChild(opt);
  }
  select.appendChild(eg);

  if (active) {
    const v = `session:${active}`;
    if ([...select.options].some((o) => o.value === v)) select.value = v;
  }
}
