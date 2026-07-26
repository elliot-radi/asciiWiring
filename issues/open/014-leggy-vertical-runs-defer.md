# 014 — Leggy vertical runs between stacked components (DEFER)

- **Status:** open
- **Type:** enhancement
- **Opened:** 2026-07-26
- **Refs:** `issues/fixtures/011-ads1115-s-label-crowd.md` / local `ephemera/table05_art_default01.md` (long TB↔load verticals); `js/layout/autoplace.js` gaps; router secondary
- **Priority:** **Back-burner / low** — multi-select GTP nudge makes legginess easy to hand-fix; not blocking
- **Related:** route thrash under small moves was **not** this issue → closed [`016-route-thrash-small-moves.md`](../closed/016-route-thrash-small-moves.md)

## Repro

1. Auto-layout a multi-row board (MCU/bus top, passives, bottom TB row, loads).
2. Observe vertical wire length on nets that only need short drops (e.g. TB→N load paths with large empty bands).

## Expected

Tighter default vertical packing where it does not create overlaps or unreadable crossings — shorter “leggy” runs without undoing recent router stability.

## Actual

Packer leaves generous `gapY` / bottom-row offsets; vertical segments look long though routing is otherwise healthy.

## Why back-burner

- Fixable via packer gaps, but **low user pain** now: multi-select move (008) lets users shove TB/load rows in one gesture; layout YAML (015) keeps that.
- Packer/router coupling is finicky; tightening gaps without **016 sticky routes** risks more thrash while moving boxes closer.
- **014 does not fix route thrash** (and thrash does not fix legginess). Prefer 016 first if any router/packer work happens.

## Next step

Leave open. Sticky routing (016) has landed; revisit 014 only if default table05-class packing still feels wasteful enough to automate beyond multi-select nudge.
