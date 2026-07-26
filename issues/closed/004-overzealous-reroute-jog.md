# 004 — Overzealous reroute jog on small Y nudge

- **Status:** closed
- **Type:** bug
- **Opened:** 2026-07-26
- **Closed:** 2026-07-26
- **Refs:** `issues/fixtures/004-table03c-jog01.md`, `issues/fixtures/004-table03c-jog02.md` (from local `ephemera/table03c-jog01.md` / `jog02.md`)

## Repro

1. Layout like jog01: MCU top, R1 on TPO pull-up, TB1/TB2 bottom, TPO horizontal branch at R1 height.
2. Nudge **TB1** upward slightly (GTP Y−).
3. Compare TPO horizontal branch height and proximity to TB2 `GND` stub.

## Expected

Upward Y-bump of TB1 does **not** drop the existing high horizontal TPO segment; branch stays near R1 row.

## Actual

Full re-route dropped the horizontal to the TB row (`jog02`), crowding the GND stub.

## Fix

`js/layout/router.js`:

- Multi-pin signal nets: MST seeded from **topmost** pin; after first pair, further pins **join nearest already-painted `netAt` cell** (not `pinOwner` — that snapped joins to the pin itself).
- Prefer high horizontal elbows; stronger turn / same-net costs.

## Verify

- Controlled TB1 Y moves keep R1 branch height stable
- `node scripts/smoke.mjs`
