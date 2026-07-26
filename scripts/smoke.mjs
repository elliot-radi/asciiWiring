#!/usr/bin/env node
/**
 * Headless smoke test: parse → layout → route.
 * Run: node scripts/smoke.mjs
 */
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

import { parseSot } from "../js/sot/parser.js";
import { toMarkdown, toCsv, parseProjectBundle } from "../js/sot/serializer.js";
import { buildNetlist } from "../js/model/netlist.js";
import { validateSot } from "../js/model/validate.js";
import { autoLayout } from "../js/layout/autoplace.js";
import {
  layoutFromNetlist,
  toYaml,
  parseYaml,
  applyLayoutDoc,
  mergeLayout,
  looksLikeLayoutYaml,
  layoutApplyNotes,
} from "../js/layout/layout.js";
import {
  routeAndRender,
  clearStickyRoutes,
  stickyRouteCount,
  getStickySnapshot,
} from "../js/layout/router.js";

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

/** Issue 015 — layout YAML detect, apply notes, bundle round-trip resume. */
function runLayoutUploadResume() {
  console.log("\n=== layout upload / bundle resume (015) ===");
  const sotText = readFileSync(join(root, "examples/table02.md"), "utf8");
  const yamlText = readFileSync(join(root, "examples/layout02.yaml"), "utf8");
  if (!looksLikeLayoutYaml(yamlText)) throw new Error("layout02 not detected as layout YAML");
  if (looksLikeLayoutYaml(sotText)) throw new Error("SoT misclassified as layout YAML");

  const sot = parseSot(sotText);
  const layout = parseYaml(yamlText);
  const nl = buildNetlist(sot);
  const notes = layoutApplyNotes(nl, layout);
  if (notes.length) throw new Error(`unexpected notes on clean layout02: ${notes.join("; ")}`);

  // Deliberate mismatch notes
  const bad = parseYaml(yamlText + "\n  NoSuchPart:\n    x: 0\n    y: 0\n    sides:\n      N: []\n      E: []\n      S: []\n      W: []\n");
  const badNotes = layoutApplyNotes(nl, bad);
  if (!badNotes.some((n) => /NoSuchPart/.test(n))) {
    throw new Error("expected unknown-component note");
  }

  applyLayoutDoc(nl, layout);
  const before = layoutFromNetlist(nl);
  const { art } = routeAndRender(nl);

  // Synthetic Download ▾ bundle-md (matches main.js bundleAll)
  const bundleMd = [
    "# Wiring diagram",
    "",
    "```",
    art.replace(/\s+$/g, ""),
    "```",
    "",
    "## Source of truth",
    "",
    toMarkdown(sot).trimEnd(),
    "",
    "## Layout",
    "",
    "```yaml",
    toYaml(before, { title: "table02_layout.yaml" }).trimEnd(),
    "```",
    "",
  ].join("\n");

  const parts = parseProjectBundle(bundleMd);
  if (!parts.sotText) throw new Error("bundle missing SoT");
  if (!parts.layoutYaml) throw new Error("bundle missing layout YAML");
  if (!looksLikeLayoutYaml(parts.layoutYaml)) throw new Error("extracted layout not recognized");

  const sot2 = parseSot(parts.sotText);
  const lay2 = parseYaml(parts.layoutYaml);
  const nl2 = buildNetlist(sot2);
  // Start from autoplace, then merge uploaded layout (resume path)
  autoLayout(nl2);
  const { layout: merged } = mergeLayout(nl2, lay2);
  applyLayoutDoc(nl2, merged);
  const after = layoutFromNetlist(nl2);
  for (const name of Object.keys(before.components)) {
    const a = before.components[name];
    const b = after.components[name];
    if (!b) throw new Error(`resume lost component ${name}`);
    if (a.x !== b.x || a.y !== b.y) {
      throw new Error(`resume xy mismatch ${name}: ${a.x},${a.y} vs ${b.x},${b.y}`);
    }
  }

  // TXT bundle shape
  const bundleTxt = [
    "WIRING DIAGRAM",
    "==============",
    "",
    art.replace(/\s+$/g, ""),
    "",
    "SOURCE OF TRUTH",
    "===============",
    "",
    toMarkdown(sot).trimEnd(),
    "",
    "LAYOUT",
    "======",
    "",
    toYaml(before).trimEnd(),
    "",
  ].join("\n");
  const partsTxt = parseProjectBundle(bundleTxt);
  if (!partsTxt.sotText || !partsTxt.layoutYaml) {
    throw new Error("txt bundle parse failed");
  }
  console.log("bundle md+txt parse OK; layout02 positions restored after merge");
}

/** Issue 016 phase 1+2 — full keep, morph on pin move, clear. */
function runStickyRoutes() {
  console.log("\n=== sticky routes (016 phase 1+2) ===");
  clearStickyRoutes();
  const sot = parseSot(readFileSync(join(root, "examples/table02.md"), "utf8"));
  const layout = parseYaml(readFileSync(join(root, "examples/layout02.yaml"), "utf8"));
  const nl = buildNetlist(sot);
  applyLayoutDoc(nl, layout);

  const r1 = routeAndRender(nl);
  if (!r1.sticky || r1.sticky.kept.length !== 0) {
    throw new Error("first route should be all fresh (no sticky yet)");
  }
  if (!Array.isArray(r1.sticky.morph)) throw new Error("sticky.morph missing");
  if (stickyRouteCount() < 1) throw new Error("sticky cache empty after first route");
  const art1 = r1.art;
  const snap1 = getStickySnapshot();

  // Second render, no geometry change — everything eligible should stick
  const r2 = routeAndRender(nl);
  if (!r2.sticky.kept.length) throw new Error("second identical render kept 0 sticky nets");
  if (r2.sticky.fresh.length) {
    throw new Error(`second render re-routed unexpectedly: ${r2.sticky.fresh.join(",")}`);
  }
  if (r2.sticky.morph.length) {
    throw new Error(`second render morph unexpectedly: ${r2.sticky.morph.join(",")}`);
  }
  if (r2.art !== art1) throw new Error("identical geometry art changed under sticky");

  // Nets that do not touch RELAY should keep cell sets after RELAY-only nudge
  const relay = nl.components.find((c) => c.name === "RELAY");
  if (!relay) throw new Error("no RELAY");
  const untouched = nl.nets
    .filter(
      (n) =>
        !n.floating &&
        n.pins.length >= 2 &&
        !n.pins.some((p) => p.component === "RELAY")
    )
    .map((n) => n.name);
  if (!untouched.length) throw new Error("no nets independent of RELAY");

  relay.x += 2;
  relay.y += 1;

  const r3 = routeAndRender(nl);
  const snap3 = getStickySnapshot();
  const keptUntouched = untouched.filter((n) => r3.sticky.kept.includes(n));
  if (!keptUntouched.length) {
    throw new Error(
      `expected untouched nets sticky after RELAY nudge; untouched=${untouched.join(",")} kept=${r3.sticky.kept.join(",") || "(none)"} fresh=${r3.sticky.fresh.join(",")} morph=${r3.sticky.morph.join(",")}`
    );
  }
  for (const n of keptUntouched) {
    if (!snap1[n] || !snap3[n]) throw new Error(`missing sticky snap for ${n}`);
    if (snap1[n].cellKey !== snap3[n].cellKey) {
      throw new Error(`sticky net ${n} cells changed after unrelated RELAY nudge`);
    }
  }
  // RELAY-attached signal nets should morph (partial) or fresh — not full-keep
  const relayNets = nl.nets
    .filter((n) => !n.floating && n.pins.some((p) => p.component === "RELAY"))
    .map((n) => n.name);
  const morphOrFresh = relayNets.filter(
    (n) => r3.sticky.morph.includes(n) || r3.sticky.fresh.includes(n)
  );
  if (!morphOrFresh.length) {
    throw new Error(
      `expected RELAY nets morph/fresh after nudge; relayNets=${relayNets.join(",")} kept=${r3.sticky.kept.join(",")} morph=${r3.sticky.morph.join(",")} fresh=${r3.sticky.fresh.join(",")}`
    );
  }
  // Phase 2: multi-pin net with only RELAY moved should morph, not full fresh when possible
  const morphRelay = relayNets.filter((n) => r3.sticky.morph.includes(n));
  if (!morphRelay.length) {
    // Accept fresh if morph impossible (e.g. single other pin geometry), but prefer morph
    console.log("  note: RELAY nets went fresh (no morph) —", relayNets.join(","));
  }

  // Phase 2 stretch: move ADS1115 in X only — bus nets should morph, trunk cells subset
  clearStickyRoutes();
  applyLayoutDoc(nl, layout);
  // reset relay
  const layRelay = layout.components.RELAY;
  if (layRelay) {
    relay.x = layRelay.x;
    relay.y = layRelay.y;
  }
  routeAndRender(nl);
  const snapBeforeAds = getStickySnapshot();
  const ads = nl.components.find((c) => c.name === "ADS1115");
  if (!ads) throw new Error("no ADS1115");
  const busNets = nl.nets
    .filter(
      (n) =>
        !n.floating &&
        n.pins.some((p) => p.component === "ESP32-C3") &&
        n.pins.some((p) => p.component === "ADS1115")
    )
    .map((n) => n.name);
  ads.x += 2;
  const rAds = routeAndRender(nl);
  const morphBus = busNets.filter((n) => rAds.sticky.morph.includes(n));
  if (!morphBus.length) {
    throw new Error(
      `expected bus nets to morph after ADS X nudge; bus=${busNets.join(",")} morph=${rAds.sticky.morph.join(",")} fresh=${rAds.sticky.fresh.join(",")} kept=${rAds.sticky.kept.join(",")}`
    );
  }
  // Unmoved ESP-only side: morph nets should retain a large fraction of prior cells
  const snapAfterAds = getStickySnapshot();
  for (const n of morphBus) {
    const before = new Set((snapBeforeAds[n]?.cellKey || "").split(";").filter(Boolean));
    const after = new Set((snapAfterAds[n]?.cellKey || "").split(";").filter(Boolean));
    if (!before.size || !after.size) continue;
    let retain = 0;
    for (const c of before) if (after.has(c)) retain++;
    const ratio = retain / before.size;
    if (ratio < 0.4) {
      throw new Error(
        `morph net ${n} retained only ${(ratio * 100).toFixed(0)}% of prior cells (want stretch, not thrash)`
      );
    }
  }

  clearStickyRoutes();
  if (stickyRouteCount() !== 0) throw new Error("clearStickyRoutes failed");
  const r4 = routeAndRender(nl, { clearSticky: true });
  if (r4.sticky.kept.length || r4.sticky.morph.length) {
    throw new Error("clearSticky opt left kept/morph nets");
  }

  console.log(
    `sticky OK: re-render kept ${r2.sticky.kept.length}; RELAY nudge kept ${keptUntouched.length} untouched, morph/fresh relay ${morphOrFresh.join(",")}; ADS+2 morph bus ${morphBus.join(",")}`
  );
}

let failed = 0;
for (const f of ["table01.md", "table02.md", "table03.md", "table04.md", "table05.md"]) {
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
try {
  runLayoutUploadResume();
  console.log("OK layout upload / bundle resume");
} catch (e) {
  failed++;
  console.error("FAIL layout upload resume:", e);
}
try {
  runStickyRoutes();
  console.log("OK sticky routes");
} catch (e) {
  failed++;
  console.error("FAIL sticky routes:", e);
}

process.exit(failed ? 1 : 0);
