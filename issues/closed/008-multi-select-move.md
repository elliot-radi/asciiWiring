# 008 — Multi-select move in Geometry panel

- **Status:** closed
- **Type:** enhancement
- **Opened:** 2026-07-26
- **Closed:** 2026-07-26
- **Refs:** `js/main.js`, `js/layout/router.js`, `index.html`, `css/styles.css`

## Repro

1. Auto-layout a dense board (e.g. table04).
2. Want to shift **several** boxes down to free top space, then place MCU.
3. Click one module — only single selection; must nudge each box.

## Expected

- Ctrl-click and/or Shift-click add/remove modules in a multi-selection.
- GTP X/Y and nudge arrows apply the **same Δ** to all selected modules.
- Pin wall / pin order UI **disabled** until exactly one module is selected.
- Clear selection: click empty canvas / Esc.

## Actual

Single-component selection only.

## Fix

- Selection is `selectedNames[]` (last = primary anchor for X/Y fields).
- Canvas: plain click = sole select; Ctrl/⌘/Shift-click = toggle; empty click clears; Esc clears.
- `nudgeSelection(dx,dy)` moves all; X/Y inputs move primary and apply the same delta to the group.
- Multi: pin list hidden + message; all selected boxes highlighted via `routeAndRender({ selected: string[] })`.

## Verify

- Manual: Ctrl-click two TBs + R1, nudge ↓ — all move; pin UI suppressed; single-click restores pins.
- Esc / click empty clears highlight.
- `node scripts/smoke.mjs`
