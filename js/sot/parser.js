/**
 * Parse electrical SoT tables from Markdown or CSV text.
 *
 * Table shape:
 *   columns[0] = Signal (net name)
 *   columns[1..] = component names
 *   cells = port name | "x" | "(LABEL)" | empty
 *   nets starting with ° are floating/external rails
 *   trailing text after the table = footnotes
 */

const FLOAT_PREFIX = "°";

/**
 * @typedef {{ name: string, floating: boolean, ports: Record<string, string|null> }} SignalRow
 * @typedef {{
 *   components: string[],
 *   signals: SignalRow[],
 *   footnotes: string,
 *   format: 'md'|'csv',
 *   rawTable: string
 * }} SotDocument
 */

/**
 * Detect format and parse.
 * @param {string} text
 * @returns {SotDocument}
 */
export function parseSot(text) {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (looksLikeMarkdownTable(normalized)) {
    return parseMarkdown(normalized);
  }
  return parseCsv(normalized);
}

function looksLikeMarkdownTable(text) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return false;
  const first = lines.find((l) => l.includes("|"));
  if (!first || !first.includes("|")) return false;
  const idx = lines.indexOf(first);
  const sep = lines[idx + 1];
  if (!sep || !sep.includes("|") || !sep.includes("-")) return false;
  return isSeparatorRow(sep);
}

/**
 * @param {string} text
 * @returns {SotDocument}
 */
export function parseMarkdown(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  while (i < lines.length && !lines[i].includes("|")) i++;
  if (i >= lines.length) {
    throw new Error("No markdown table found. Expected a | Signal | Comp | … | header row.");
  }

  const tableLines = [];
  while (i < lines.length && lines[i].includes("|")) {
    tableLines.push(lines[i]);
    i++;
  }

  // Skip separator validation soft-fail
  if (tableLines.length < 2) {
    throw new Error("Markdown table needs a header and at least one data row.");
  }

  const header = splitMdRow(tableLines[0]);
  let dataStart = 1;
  if (isSeparatorRow(tableLines[1])) dataStart = 2;

  if (header.length < 2) {
    throw new Error("Table needs a Signal column and at least one component column.");
  }

  const signalKey = header[0];
  const components = header.slice(1).map((c) => c.trim()).filter(Boolean);
  if (!components.length) throw new Error("No component columns found.");

  /** @type {SignalRow[]} */
  const signals = [];
  for (let r = dataStart; r < tableLines.length; r++) {
    const cells = splitMdRow(tableLines[r]);
    if (!cells.length) continue;
    const rawName = (cells[0] || "").trim();
    if (!rawName) continue;
    const floating = rawName.startsWith(FLOAT_PREFIX);
    const name = floating ? rawName.slice(FLOAT_PREFIX.length).trim() : rawName;
    /** @type {Record<string, string|null>} */
    const ports = {};
    components.forEach((comp, ci) => {
      const cell = (cells[ci + 1] ?? "").trim();
      ports[comp] = cell === "" ? null : cell;
    });
    // Skip fully empty connection rows
    if (Object.values(ports).every((p) => p == null)) continue;
    signals.push({ name, floating, ports });
  }

  const footnotes = lines.slice(i).join("\n").replace(/^\n+/, "").trimEnd();

  return {
    components,
    signals,
    footnotes,
    format: "md",
    rawTable: tableLines.join("\n"),
  };
}

/**
 * @param {string} text
 * @returns {SotDocument}
 */
export function parseCsv(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  // Allow leading blank lines / comments
  while (i < lines.length && (lines[i].trim() === "" || lines[i].trimStart().startsWith("#"))) i++;
  if (i >= lines.length) throw new Error("CSV is empty.");

  const table = [];
  let footnotesStart = lines.length;
  for (let j = i; j < lines.length; j++) {
    const t = lines[j].trim();
    // Footnotes: blank line then non-csv prose, or NOTES:/Abbreviations:
    if (table.length >= 2 && t === "") {
      // peek ahead
      const rest = lines.slice(j + 1).join("\n").trim();
      if (rest && !looksLikeCsvDataLine(rest.split("\n")[0] || "")) {
        footnotesStart = j + 1;
        break;
      }
      continue;
    }
    if (
      table.length >= 2 &&
      /^(NOTES?|Abbreviations|Note)\b/i.test(t) &&
      !t.includes(",")
    ) {
      footnotesStart = j;
      break;
    }
    if (!t) continue;
    table.push(parseCsvLine(lines[j]));
  }

  if (table.length < 2) throw new Error("CSV needs a header and at least one data row.");

  const header = table[0].map((c) => c.trim());
  const components = header.slice(1).filter(Boolean);
  if (!components.length) throw new Error("No component columns found in CSV.");

  /** @type {SignalRow[]} */
  const signals = [];
  for (let r = 1; r < table.length; r++) {
    const row = table[r];
    const rawName = (row[0] || "").trim();
    if (!rawName) continue;
    const floating = rawName.startsWith(FLOAT_PREFIX);
    const name = floating ? rawName.slice(FLOAT_PREFIX.length).trim() : rawName;
    /** @type {Record<string, string|null>} */
    const ports = {};
    components.forEach((comp, ci) => {
      const cell = (row[ci + 1] ?? "").trim();
      ports[comp] = cell === "" ? null : cell;
    });
    if (Object.values(ports).every((p) => p == null)) continue;
    signals.push({ name, floating, ports });
  }

  const footnotes = lines.slice(footnotesStart).join("\n").replace(/^\n+/, "").trimEnd();

  return {
    components,
    signals,
    footnotes,
    format: "csv",
    rawTable: "",
  };
}

function splitMdRow(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((c) => c.trim());
}

function isSeparatorRow(line) {
  const cells = splitMdRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{1,}:?$/.test(c.replace(/\s/g, "")));
}

function looksLikeCsvDataLine(line) {
  return line.includes(",") && !/^(NOTES?|Abbreviations|Note)\b/i.test(line.trim());
}

/** RFC-style CSV line parser with quotes */
function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQ = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

export { FLOAT_PREFIX };
