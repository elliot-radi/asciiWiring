# 006 — Multi passthrough + passives break packing

- **Status:** closed
- **Type:** bug
- **Opened:** 2026-07-26
- **Closed:** 2026-07-26
- **Refs:** `examples/table04.md` (promoted from local `ephemera/table04.md`), `issues/fixtures/006-table04-pack-before.md`

## Repro

1. Auto-layout `examples/table04.md` (many TB\*, R\*, N\* loads, one MCU; MCU also sits on TPO and TPO').
2. Observe module vs bridge placement.

## Expected

MCU (or main module) at **top**; terminal blocks in one **horizontal bottom row**; off-board loads below.

## Actual

MCU buried at bottom among TBs; packing “lost the plot” (`table04_art_omg`).

## Fix

- **Root cause:** any FOO+FOO' pair marked the component a bridge — MCU with GPIO8 on TPO and GPIO9 on TPO' became `passthrough` + passive.
- **`isBridgeShaped`** in `js/model/netlist.js`: only compact TB/jack shapes (2-pin prime pair or small anonymous/paren ports).
- Bridge row packing (issue 002); TB-named single-pin parts join bridge row; `resolveOverlaps` prefers moving passives so MCU stays planted.

## Verify

- `node scripts/smoke.mjs` includes `table04.md`
- Auto-layout: MCU top, TB1…TB8 L→R on one row
