# Roadmap

Living plan. Order is preference, not a promise. Check off items in PRs and reflect reality in `STATUS.md`.

## Near term (polish usable 0.x)

- [ ] **Bridge packer v2** — multi-TB boards closer to hand-edit (`art_table03c` / board-edge row alignment)
- [ ] **Router stress** — fewer odd elbows after large GTP moves; optional “re-route only” without re-place
- [ ] **Layout YAML upload** — pair with SoT; validate/merge with clear warnings (schema already exists)
- [ ] **Visual regression** — optional smoke snapshots of art text for examples (diff-friendly)
- [ ] **README gallery** — short rendered ASCII snippets for table01–03 in docs or README

## Medium term (workflow)

- [ ] **Project bundle open** — single zip/md with SoT + layout + art round-trip
- [ ] **Undo/redo** for GTP (component move / pin wall / order)
- [ ] **Keyboard map** help overlay; focus traps between canvas and GTP
- [ ] **Print / copy-friendly** theme (light canvas option)
- [ ] **GitHub Pages** deploy workflow (Actions) for `elliot-radi.github.io/asciiWiring`

## Later / ideas (no commitment)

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

If a convention must change, update README, `AGENTS.md`, and `STATUS.md` in the same PR.
