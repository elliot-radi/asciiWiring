/**
 * SoT / netlist validation — warnings, best-effort continue.
 */

/**
 * @param {import('../sot/parser.js').SotDocument} sot
 * @param {import('./netlist.js').Netlist} netlist
 * @returns {string[]}
 */
export function validateSot(sot, netlist) {
  /** @type {string[]} */
  const warnings = [];

  if (!sot.components.length) warnings.push("No component columns in SoT.");
  if (!sot.signals.length) warnings.push("No signal rows in SoT.");

  const seen = new Set();
  for (const name of sot.components) {
    if (!name.trim()) warnings.push("Empty component column name.");
    if (seen.has(name)) warnings.push(`Duplicate component column: ${name}`);
    seen.add(name);
  }

  for (const c of netlist.components) {
    if (!c.ports.length) warnings.push(`Component "${c.name}" has no pins.`);
  }

  for (const net of netlist.nets) {
    if (!net.pins.length) warnings.push(`Net "${net.name}" has no pins.`);
    if (!net.floating && net.pins.length === 1) {
      warnings.push(`Net "${net.name}" has a single pin (not marked °).`);
    }
  }

  // Empty named cells already skipped by parser
  return warnings;
}
