# 002 — Passthrough L→R pack = SoT column order

- **Status:** closed
- **Type:** enhancement
- **Opened:** 2026-07-26
- **Closed:** 2026-07-26
- **Refs:** `examples/table03c.md`, fixture `issues/fixtures/001-table03c-top-cutoff-before.md` (showed TB2 left of TB1)

## Repro

1. Auto-layout `examples/table03c.md` (components columns include TB1 then TB2).
2. Read bottom bridge row left→right.

## Expected

Multiple same-role bridges (TB\*) pack **L→R in SoT column order** (TB1, then TB2, …).

## Actual

Order followed **unprimed trunk pin X** (e.g. GND left of TPO → TB2 left of TB1). Sorting placement loop order alone did not fix X.

## Fix

`placePassives` in `js/layout/autoplace.js`: one bottom bridge row; sort by `netlist.components` index (SoT columns); pack sequentially L→R; trunk X only centers the **group**.

## Verify

- table03c art: TB1 left of TB2
- table04: TB1…TB8 L→R by column index
