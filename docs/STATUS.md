# Status

**As of:** 2026-07-26  
**Version:** pre-1.0 usable prototype  
**Repo:** https://github.com/elliot-radi/asciiWiring

## Summary

asciiWiring is a **working** static web app: SoT table → layout YAML → ASCII wiring diagram, with interactive geometry edits and session-local document management. Suitable for real small-project documentation with **best-effort auto-layout** plus manual GTP cleanup.

Recent hardening (issues 001–009): top-margin / bridge packing / compact bridges only, stable multi-pin joins, float banking, resizable panes, DnD upload, multi-select move, About + [`user_guide.md`](user_guide.md). Paper trail: [`issues/`](../issues/README.md). Local `ephemera/` remains scratch only.

## What works

| Area | State |
|------|--------|
| SoT Markdown + CSV parse/serialize | Solid |
| CSV ↔ MD convert in editor; CSV upload → MD edit | Solid |
| Netlist + validation warnings | Solid |
| Layout YAML IR (download; merge on SoT edit) | Solid |
| Module portrait auto-place (bus row + peripherals) | Good |
| Passive compact boxes (`x` pins) | Good |
| `°` hybrid float (face-only rails, else short stubs) | Good |
| Orthogonal route + `/` hops | Improved: multi-pin nets join existing trunk (stable branches under Y nudges) |
| Board bridges `NET`/`NET'` (TB/jack) | Compact FOO/FOO' only (not multi-pin modules); bottom row L→R by SoT columns; top margin for N stubs |
| `°` float pin sides on modules | Prefer shared outer wall (E/W), power then GND banked upper→lower |
| GTP: XY, walls, pin order, net hints | Solid |
| Multi-select move (Ctrl/⌘/Shift-click; group nudge) | Solid |
| Left pane SoT \| Geometry tabs; full RH canvas | Solid |
| Resizable SoT/art split (drag + localStorage) | Solid |
| Session docs (sessionStorage); stem-based downloads | Solid |
| Upload SoT (drag-and-drop + file picker) | Solid DnD; picker folder memory unreliable (browser/OS — accepted gap) |
| Examples table01, table02 (+ layout02), table03c, table04 | Shipped |
| Headless smoke (`scripts/smoke.mjs`) | Green |
| About + Guide links; `docs/user_guide.md` | Solid |

## Known limitations

- Auto-layout is best-effort; multi-TB boards (table03c/table04) pack MCU top + TB row L→R, but dense routing may still need GTP.
- Heavy GTP moves can still produce awkward elbows; small Y nudges on TBs no longer drop high horizontals.
- Upload picker may not remember last folder (browser/OS limits; FSA `startIn` tried, not reliable). **Drag-and-drop** is the supported way to load from a standing folder window.
- No layout YAML **upload** UI yet (download + session restore only).
- No automated visual golden-file diffs (smoke checks presence, not pixel art).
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
  geometry.js       box metrics / labels
  router.js         wires, trunk-join, stubs, hops, prune
js/ui/session.js    sessionStorage workbench
docs/user_guide.md  end-user how-to
issues/             open/closed/fixtures lab notebook
```

## Verification

```bash
node scripts/smoke.mjs   # table01, table02, table03c, table04, layout02
./serve.sh               # manual GUI check
```

## License

MIT — see root `LICENSE`.
