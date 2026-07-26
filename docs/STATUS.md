# Status

**As of:** 2026-07-26  
**Version:** pre-1.0 usable prototype  
**Repo:** https://github.com/elliot-radi/asciiWiring

## Summary

asciiWiring is a **working** static web app: SoT table → layout YAML → ASCII wiring diagram, with interactive geometry edits and session-local document management. Suitable for real small-project documentation with **best-effort auto-layout** plus manual GTP cleanup.

Recent hardening (issues 001–013, **015–016**): top-margin / bridge packing, stable multi-pin joins, float banking, resizable panes (~**95%** left), DnD/upload for **SoT + layout YAML + bundle**, multi-select move, About + guide, N/S pin-label packing, SoT no-wrap H-scroll, example **table03** rename, **route sticky + morph** (GTP bully-then-hold). Paper trail: [`issues/`](../issues/README.md). Local `ephemera/` remains scratch only.

**Open:** [**014** leggy packing](../issues/open/014-leggy-vertical-runs-defer.md) **back-burner** only. Route thrash **016 closed** (session sticky + morph; Phase 3 waypoints not taken). See [`ROADMAP`](ROADMAP.md).

## What works

| Area | State |
|------|--------|
| SoT Markdown + CSV parse/serialize | Solid |
| CSV ↔ MD convert in editor; CSV upload → MD edit | Solid |
| Netlist + validation warnings | Solid |
| Layout YAML IR (download/upload; merge on SoT edit; bundle resume) | Solid |
| Module portrait auto-place (bus row + peripherals) | Good |
| N/S pin labels on box caps | Packed L→R with ≥1 space (no `AIN0AIN1` jam) |
| Passive compact boxes (`x` pins) | Good |
| `°` hybrid float (face-only rails, else short stubs) | Good |
| Orthogonal route + `/` hops | Trunk-join; **sticky** unmoved nets; **morph** re-joins moved pins onto prior trunk (016 p1+p2) |
| Board bridges `NET`/`NET'` (TB/jack) | Compact FOO/FOO' only (not multi-pin modules); bottom row L→R by SoT columns; top margin for N stubs |
| `°` float pin sides on modules | Prefer shared outer wall (E/W), power then GND banked upper→lower |
| GTP: XY, walls, pin order, net hints | Solid |
| Multi-select move (Ctrl/⌘/Shift-click; group nudge) | Solid |
| Left pane SoT \| Geometry tabs; full RH canvas | Solid |
| Resizable SoT/art split (drag + localStorage) | Solid — left max ~95%; art can shrink to a thin strip |
| SoT editor wide tables | No wrap; horizontal scroll keeps MD columns aligned |
| Session docs (sessionStorage); stem-based downloads | Solid |
| Upload (drag-and-drop + file picker) | SoT, layout `.yaml`, project bundle; multi-file SoT+YAML; picker folder memory unreliable (accepted) |
| Examples table01–04, table05 (dense stress), layout02 | Shipped |
| Headless smoke (`scripts/smoke.mjs`) | Green |
| About + Guide links; `docs/user_guide.md` | Solid |

## Known limitations

- Auto-layout is best-effort; multi-TB boards (table03/table04) pack MCU top + TB row L→R, but dense boards (table05-class) still need GTP polish.
- Routes are **session-sticky + morph** under small GTP moves (bully-then-hold). Sticky is **not** written into layout YAML (016 Phase 3 deferred). Auto-layout / new doc clears it.
- Large placement jumps can still force awkward elbows; prefer small nudges once a corridor looks right.
- Upload picker may not remember last folder (browser/OS limits). **Drag-and-drop** is the supported way to load from a standing folder window.
- No automated visual golden-file diffs (smoke checks presence, layout resume, sticky morph — not full golden art).
- `ephemera/` is local scratch and not part of the published tree.

## Architecture (current)

```
index.html          shell, About/Guide, splitter, drop overlay
js/main.js          session, UI, DnD, multi-select, pane split, export
js/sot/*            SoT I/O
js/model/*          netlist, primes, isBridgeShaped, validate
js/layout/*
  layout.js         YAML IR
  autoplace.js      x/y + walls + TB row + float banks + overlap
  geometry.js       box metrics / N-S label pack
  router.js         wires, trunk-join, sticky corridors, stubs, hops, prune
js/ui/session.js    sessionStorage workbench
docs/user_guide.md  end-user how-to
issues/             open/closed/fixtures lab notebook
```

## Verification

```bash
node scripts/smoke.mjs   # table01–05, layout02, bundle resume, sticky routes
./serve.sh               # manual GUI check
```

## License

MIT — see root `LICENSE`.
