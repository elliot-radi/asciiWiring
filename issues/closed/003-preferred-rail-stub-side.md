# 003 — Preferred side for ° rail stubs on modules

- **Status:** closed
- **Type:** enhancement
- **Opened:** 2026-07-26
- **Closed:** 2026-07-26
- **Refs:** `examples/table03c.md`, `examples/table04.md`

## Repro

1. Auto-layout table03c (MCU with `°3.3V` and `°GND`, signal nets going downward).
2. Inspect MCU port walls for floating nets.

## Expected

Floating rails sit together in an **out-of-the-way** bank (prefer shared outer wall, upper corner on E/W), not split across N+S into the vertical trunk corridor when they are not face-railing to another module.

## Actual

OK-ish but split: e.g. `3.3V` on N and `GND` on S, competing with downward signal routing.

## Fix

`assignModuleSides` in `js/layout/autoplace.js`: single-ended module floats → shared outer wall (usually E; W if bus is E); order power → other → GND (T→B on E/W). Face-only hybrid rails for multi-module floats unchanged in the router.

## Verify

- table03c / table04: MCU `3v3`/`GND`/`5V` banked on E (or outer wall), not N+S split by default
