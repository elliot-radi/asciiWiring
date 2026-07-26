# 010 — Rename examples/table03c.md → table03.md

- **Status:** closed
- **Type:** enhancement (consistency tweak)
- **Opened:** 2026-07-26
- **Closed:** 2026-07-26
- **Refs:** `examples/table03.md`, `js/main.js`, `scripts/smoke.mjs`, docs, `AGENTS.md`

## Repro

1. List `examples/` — bridge demo was named `table03c.md` while peers are `table01`, `table02`, `table04`.

## Expected

Shipped example named `examples/table03.md` (and UI/smoke/docs strings updated). No behavior change.

## Fix

- `git mv examples/table03c.md examples/table03.md`
- Updated EXAMPLES dropdown, smoke list, README, user_guide, STATUS, ROADMAP, AGENTS.md
- Closed issues / fixtures that pointed at `examples/table03c.md` now reference `table03.md`
- Historical fixture *filenames* (`001-table03c-…`) kept as lore

## Verify

```bash
ls examples/table03.md
node scripts/smoke.mjs   # includes table03.md
```
