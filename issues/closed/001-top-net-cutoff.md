# 001 — Top net cutoff on canvas

- **Status:** closed
- **Type:** bug
- **Opened:** 2026-07-26
- **Closed:** 2026-07-26
- **Refs:** `examples/table03c.md`, `issues/fixtures/001-table03c-top-cutoff-before.md` (from local `ephemera/table03c_art_top-cutoff.md`)

## Repro

1. Load **table03c** example (or fresh auto-layout of `examples/table03c.md`).
2. Observe top of ASCII canvas around MCU N-wall / `°3.3V`.

## Expected

N-wall float stub and label (e.g. `3.3V`) fully visible above the MCU box.

## Actual

Stub/label clipped at the top edge of the canvas (art began on the box border).

## Fix

- **Wrong first attempt:** grow router grid `height` only — that pads the **bottom**, not the top.
- **Root cause:** components sat at `y≈1`; N-stub goes to `y=0`, label to `y=-1` (out of bounds).
- **Real fix:** `resolveOverlaps` in `js/layout/autoplace.js` enforces `minY >= 3` (room for stub + label). Router no longer fakes top clearance via height alone.

## Verify

- `node scripts/smoke.mjs` (table03c)
- Manual: Auto-layout table03c → `3.3V` (or equivalent) visible above MCU
