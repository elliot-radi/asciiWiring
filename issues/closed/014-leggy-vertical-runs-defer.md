# 014 — Leggy vertical runs between stacked components (WONTFIX)

- **Status:** closed (wontfix)
- **Type:** enhancement
- **Opened:** 2026-07-26
- **Closed:** 2026-07-26
- **Refs:** `issues/fixtures/011-ads1115-s-label-crowd.md` / local `ephemera/table05_art_default01.md` (long TB↔load verticals); `js/layout/autoplace.js` gaps
- **Related:** route thrash under small moves was **not** this issue → closed [`016-route-thrash-small-moves.md`](016-route-thrash-small-moves.md)

## Repro

1. Auto-layout a multi-row board (MCU/bus top, passives, bottom TB row, loads).
2. Observe vertical wire length on nets that only need short drops (e.g. TB→N load paths with large empty bands).

## Expected

Tighter default vertical packing where it does not create overlaps or unreadable crossings — shorter “leggy” runs without undoing router stability.

## Actual

Packer leaves generous `gapY` / bottom-row offsets; vertical segments look long though routing is otherwise healthy.

## Fix

**Wontfix for 0.x (and no planned follow-up).**

Shipped examples and fixtures pack/read fine; remaining legginess is cosmetic and low pain. Multi-select GTP nudge (008) and layout YAML resume (015) already let users shorten runs in one gesture when they care. Tightening default `gapY` risks regressing overlap resolution and sticky-route behavior (016) for little gain.

Not a router bug — packer spacing preference only.

## Verify

- `node scripts/smoke.mjs` green (no behavior change).
- Manual: table03–05 remain usable; leggy drops acceptable without further packer work.
