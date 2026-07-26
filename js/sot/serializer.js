import { FLOAT_PREFIX } from "./parser.js";

/**
 * @param {import('./parser.js').SotDocument} doc
 * @returns {string}
 */
export function toMarkdown(doc) {
  const headers = ["Signal", ...doc.components];
  const rows = doc.signals.map((sig) => {
    const name = (sig.floating ? FLOAT_PREFIX : "") + sig.name;
    return [name, ...doc.components.map((c) => sig.ports[c] ?? "")];
  });

  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => String(r[i] ?? "").length), 3)
  );

  const fmt = (cells) =>
    "| " + cells.map((c, i) => pad(String(c ?? ""), widths[i])).join(" | ") + " |";

  const sep =
    "| " + widths.map((w) => "-".repeat(w)).join(" | ") + " |";

  const lines = [fmt(headers), sep, ...rows.map(fmt)];
  let out = lines.join("\n");
  if (doc.footnotes?.trim()) {
    out += "\n\n" + doc.footnotes.trim() + "\n";
  } else {
    out += "\n";
  }
  return out;
}

/**
 * @param {import('./parser.js').SotDocument} doc
 * @returns {string}
 */
export function toCsv(doc) {
  const headers = ["Signal", ...doc.components];
  const lines = [headers.map(csvEscape).join(",")];
  for (const sig of doc.signals) {
    const name = (sig.floating ? FLOAT_PREFIX : "") + sig.name;
    const row = [name, ...doc.components.map((c) => sig.ports[c] ?? "")];
    lines.push(row.map(csvEscape).join(","));
  }
  let out = lines.join("\n") + "\n";
  if (doc.footnotes?.trim()) {
    out += "\n" + doc.footnotes.trim() + "\n";
  }
  return out;
}

/**
 * Bundle ASCII art + SoT + footnotes for documentation export.
 * @param {string} art
 * @param {import('./parser.js').SotDocument} doc
 * @param {'md'|'txt'} style
 */
export function toBundle(art, doc, style = "md") {
  const table = style === "csv" ? toCsv(doc) : toMarkdown(doc);
  if (style === "md") {
    return [
      "# Wiring diagram",
      "",
      "```",
      art.replace(/\s+$/g, ""),
      "```",
      "",
      "## Source of truth",
      "",
      table.trimEnd(),
      "",
    ].join("\n");
  }
  return [
    "WIRING DIAGRAM",
    "==============",
    "",
    art.replace(/\s+$/g, ""),
    "",
    "SOURCE OF TRUTH",
    "===============",
    "",
    table.trimEnd(),
    "",
  ].join("\n");
}

/**
 * Extract SoT + layout YAML from a project bundle (Download ▾ bundle format).
 * @param {string} text
 * @returns {{ sotText: string|null, layoutYaml: string|null, style: 'md'|'txt'|null }}
 */
export function parseProjectBundle(text) {
  const norm = String(text || "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");

  // Markdown bundle: ## Source of truth / ## Layout
  if (/^##\s+Source of truth\b/im.test(norm) || /^##\s+Layout\b/im.test(norm)) {
    let sotText = null;
    let layoutYaml = null;

    const sotM = norm.match(
      /##\s+Source of truth\s*\n+([\s\S]*?)(?=\n##\s+\S|\n*$)/i
    );
    if (sotM) sotText = sotM[1].trim() || null;

    const lyFence = norm.match(
      /##\s+Layout\s*\n+```(?:yaml|yml)?\s*\n([\s\S]*?)```/i
    );
    if (lyFence) {
      layoutYaml = lyFence[1].replace(/\s+$/g, "") || null;
    } else {
      const lyPlain = norm.match(/##\s+Layout\s*\n+([\s\S]*?)$/i);
      if (lyPlain) {
        layoutYaml =
          lyPlain[1]
            .replace(/^```(?:yaml|yml)?\s*\n?/i, "")
            .replace(/\n?```\s*$/i, "")
            .replace(/\s+$/g, "") || null;
      }
    }

    if (sotText || layoutYaml) {
      return { sotText, layoutYaml, style: "md" };
    }
  }

  // Plain-text bundle: SOURCE OF TRUTH / LAYOUT banners
  if (/^SOURCE OF TRUTH\s*$/m.test(norm) || /^LAYOUT\s*$/m.test(norm)) {
    let sotText = null;
    let layoutYaml = null;

    const sotM = norm.match(
      /^SOURCE OF TRUTH\s*\n=+\s*\n+([\s\S]*?)(?=\nLAYOUT\s*$|\n*[A-Z][A-Z ]+\n=+\s*\n|\n*$)/m
    );
    if (sotM) sotText = sotM[1].trim() || null;

    const lyM = norm.match(/^LAYOUT\s*\n=+\s*\n+([\s\S]*?)$/m);
    if (lyM) layoutYaml = lyM[1].replace(/\s+$/g, "") || null;

    if (sotText || layoutYaml) {
      return { sotText, layoutYaml, style: "txt" };
    }
  }

  return { sotText: null, layoutYaml: null, style: null };
}

function pad(s, n) {
  return s + " ".repeat(Math.max(0, n - s.length));
}

function csvEscape(s) {
  const str = String(s ?? "");
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}
