#!/usr/bin/env node
/**
 * Headless smoke test: parse → layout → route.
 * Run: node scripts/smoke.mjs
 */
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

import { parseSot } from "../js/sot/parser.js";
import { toMarkdown, toCsv } from "../js/sot/serializer.js";
import { buildNetlist } from "../js/model/netlist.js";
import { validateSot } from "../js/model/validate.js";
import { autoLayout } from "../js/layout/autoplace.js";
import {
  layoutFromNetlist,
  toYaml,
  parseYaml,
  applyLayoutDoc,
  mergeLayout,
} from "../js/layout/layout.js";
import { routeAndRender } from "../js/layout/router.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function runTable(name) {
  const text = readFileSync(join(root, "examples", name), "utf8");
  const sot = parseSot(text);
  console.log(`\n=== ${name} ===`);
  console.log(`components: ${sot.components.join(", ")}`);

  const md = toMarkdown(sot);
  const csv = toCsv(sot);
  if (parseSot(md).signals.length !== sot.signals.length) throw new Error("MD roundtrip");
  if (parseSot(csv).signals.length !== sot.signals.length) throw new Error("CSV roundtrip");

  const nl = buildNetlist(sot);
  const warns = validateSot(sot, nl);
  if (warns.length) console.log("warnings:", warns.join("; "));

  const layout = autoLayout(nl);
  const yaml = toYaml(layout, { title: `layout from ${name}` });
  const parsed = parseYaml(yaml);
  if (Object.keys(parsed.components).length !== sot.components.length) {
    throw new Error("YAML roundtrip component count");
  }

  // merge identity
  const { layout: merged } = mergeLayout(buildNetlist(sot), layout);
  applyLayoutDoc(nl, merged);

  const { art } = routeAndRender(nl);
  console.log(yaml.split("\n").slice(0, 20).join("\n") + "\n…");
  console.log(art);

  for (const c of sot.components) {
    if (!art.includes(c)) throw new Error(`Missing component in art: ${c}`);
  }
  if (!art.includes("●")) throw new Error("No pin dots");
  return { art, layout };
}

function runLayout02() {
  const sot = parseSot(readFileSync(join(root, "examples/table02.md"), "utf8"));
  const yamlText = readFileSync(join(root, "examples/layout02.yaml"), "utf8");
  const layout = parseYaml(yamlText);
  const nl = buildNetlist(sot);
  applyLayoutDoc(nl, layout);
  const { art } = routeAndRender(nl);
  console.log("\n=== table02 + layout02.yaml ===");
  console.log(art);
  for (const c of sot.components) {
    if (!art.includes(c)) throw new Error(`layout02 missing ${c}`);
  }
}

let failed = 0;
for (const f of ["table01.md", "table02.md", "table03c.md", "table04.md"]) {
  try {
    runTable(f);
    console.log(`OK ${f}`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${f}:`, e);
  }
}
try {
  runLayout02();
  console.log("OK layout02.yaml");
} catch (e) {
  failed++;
  console.error("FAIL layout02:", e);
}

process.exit(failed ? 1 : 0);
