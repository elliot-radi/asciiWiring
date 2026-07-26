# Roadmap

Living plan. Order is preference, not a promise. Check off items in PRs and reflect reality in `STATUS.md`.

## Near term (polish usable 0.x)

- [x] **Bridge packer v2** — multi-TB L→R by SoT column order; compact FOO/FOO' only; table04 shipped
- [x] **Router stress (partial)** — multi-pin nets join existing trunk; high-horizontal elbows; small Y nudges stable
- [x] **Top canvas margin** — N-wall stubs/labels not clipped (`resolveOverlaps` minY)
- [x] **° float bank on modules** — shared outer wall, power→GND order
- [x] **Resizable panes** — drag splitter; `localStorage` width
- [x] **Drag-and-drop SoT upload** — picker folder memory left as accepted browser gap
- [x] **Multi-select GTP move** — Ctrl/⌘/Shift-click; group nudge; pins single-only
- [x] **About + user guide** — header/footer links; `docs/user_guide.md`
- [x] **issues/** lab notebook — open/closed/fixtures paper trail
- [x] **Rename table03c → table03** — example naming consistency ([issue 010](../issues/closed/010-rename-table03c-example.md))
- [x] **S/N pin label padding** — ≥1 space between adjacent wall labels ([issue 011](../issues/closed/011-s-wall-pin-label-padding.md))
- [x] **Wider SoT pane** — splitter max ~95%; art min strip ~48px (fullscreen SoT still optional later) ([issue 012](../issues/closed/012-wider-or-fullscreen-sot-pane.md))
- [x] **SoT editor no-wrap + H-scroll** — wide tables stay readable ([issue 013](../issues/closed/013-sot-editor-no-wrap-hscroll.md))
- [x] **Layout YAML (and bundle) upload** — resume GTP across sessions ([issue 015](../issues/closed/015-upload-layout-yaml-resume.md))
- [x] **Route thrash / sticky morph** — session sticky + pin-move morph; bully-then-hold under GTP ([issue 016](../issues/closed/016-route-thrash-small-moves.md))
- [ ] **Visual regression** — optional smoke snapshots of art text for examples (diff-friendly)
- [ ] **README gallery** — short rendered ASCII snippets for table01–04 in docs or README

## Medium term (workflow)

- [ ] **Project bundle open** — single zip/md with SoT + layout + art round-trip (builds on 015)
- [ ] **Undo/redo** for GTP (component move / pin wall / order; multi-select aware)
- [ ] **Keyboard map** help overlay; focus traps between canvas and GTP
- [ ] **Print / copy-friendly** theme (light canvas option)
- [ ] **GitHub Pages** deploy workflow (Actions) for `elliot-radi.github.io/asciiWiring`

## Later / ideas (no commitment)

- [ ] **Route waypoints / sticky in layout YAML** — deferred 016 Phase 3; only if session sticky+morph fails on a future board
- [ ] **Tighter vertical packing** — less leggy TB↔load runs; low priority (multi-select nudge enough) ([issue 014](../issues/open/014-leggy-vertical-runs-defer.md)) **BACK-BURNER**
- [ ] Board-edge decoration (user’s `.` sketch) as optional frame
- [ ] Net highlight on canvas hover (SoT row ↔ wire)
- [ ] Component library presets (common MCU / sensor pin banks)
- [ ] Constrained width/height overrides in layout YAML (opt-in)
- [ ] Collaborative or file-backed projects (beyond sessionStorage)
- [ ] Export to SVG or plain Unicode subset for picky terminals

## Non-goals (for now)

- Full schematic capture / SPICE
- Pixel-perfect auto recreation of arbitrary hand ASCII
- Heavy frameworks or mandatory build tooling
- Server-side rendering or accounts

## Convention stability

Prefer **extending** SoT/layout conventions with docs over silent breaking changes:

- SoT cell meanings (`x`, `°`, primes)
- Layout YAML shape (`components.*.sides`)
- Hop glyph `/` only

If a convention must change, update README, `AGENTS.md`, `STATUS.md`, and `docs/user_guide.md` (when user-facing) in the same PR. Close or open matching `issues/` notes when tracking work.
