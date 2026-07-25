# Status

**As of:** 2026-07-25  
**Version:** pre-1.0 usable prototype  
**Repo:** https://github.com/elliot-radi/asciiWiring

## Summary

asciiWiring is a **working** static web app: SoT table → layout YAML → ASCII wiring diagram, with interactive geometry edits and session-local document management. Suitable for real small-project documentation with **best-effort auto-layout** plus manual GTP cleanup.

## What works

| Area | State |
|------|--------|
| SoT Markdown + CSV parse/serialize | Solid |
| CSV ↔ MD convert in editor; CSV upload → MD edit | Solid |
| Netlist + validation warnings | Solid |
| Layout YAML IR (download; merge on SoT edit) | Solid |
| Module portrait auto-place (bus row + peripherals) | Good enough |
| Passive compact boxes (`x` pins) | Good |
| `°` hybrid float (face-only rails, else short stubs) | Good |
| Orthogonal route + `/` hops | Usable; elbows improved |
| Board bridges `NET`/`NET'` (TB/jack) | Works; pack/route still polishable |
| GTP: XY, walls, pin order, net hints | Solid |
| Left pane SoT \| Geometry tabs; full RH canvas | Solid |
| Session docs (sessionStorage); stem-based downloads | Solid |
| Examples table01, table02 (+ layout02), table03c | Shipped |
| Headless smoke (`scripts/smoke.mjs`) | Green |

## Known limitations

- Auto-layout will not always match hand-drawn `examples/art*.md` without GTP.
- Bridge (TB) default packing is close on table03c but may need nudge for multi-TB boards.
- Some multi-net junctions can still produce awkward elbows under heavy manual moves.
- File “remember folder” only via Chromium File System Access API; Firefox uses plain file input.
- No layout YAML **upload** UI yet (download + session restore only).
- No automated visual golden-file diffs (smoke checks presence, not pixel art).
- `ephemera/` is local scratch and not part of the published tree.

## Architecture (current)

```
index.html
js/main.js          session + UI events + export
js/sot/*            SoT I/O
js/model/*          netlist, primes, validate
js/layout/*
  layout.js         YAML IR
  autoplace.js      x/y + walls + order
  geometry.js       box metrics / labels
  router.js         wires, stubs, hops, prune
js/ui/session.js    sessionStorage workbench
```

## Verification

```bash
node scripts/smoke.mjs   # table01, table02, table03c, layout02
./serve.sh               # manual GUI check
```

## License

MIT — see root `LICENSE`.
