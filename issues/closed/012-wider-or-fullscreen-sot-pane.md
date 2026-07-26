# 012 — Wider SoT pane and/or full-screen SoT edit

- **Status:** closed
- **Type:** enhancement (variation on closed 005)
- **Opened:** 2026-07-26
- **Closed:** 2026-07-26
- **Refs:** `js/main.js`, `css/styles.css`, `index.html`; closed `005-resizable-panes.md`

## Repro

1. Open a wide multi-column SoT on a small laptop width.
2. Drag the pane splitter as far left-favoring as it will go.

## Expected

Enough horizontal room to edit wide tables comfortably — either ~**95%** left width and/or a **full-screen SoT** mode (button + Esc to exit).

## Actual

Splitter tops out around **~70–75%** (`LEFT_PANE_MAX = 75` plus art `minmax(280px, …)`), still tight for big tables.

## Fix

Approach **A** only (cheap win; fullscreen B deferred unless still cramped):

- `LEFT_PANE_MAX` **75 → 95**; splitter `aria-valuemax="95"`.
- Art column floor **280px → 48px** so the grid no longer blocks a wide left pane on typical laptop widths.
- Persistence / keyboard (End = max) / mobile stack unchanged. No dedicated fullscreen SoT mode.

## Verify

- Desktop: drag splitter or press End — left pane reaches ~90–95%; art remains a thin strip.
- Reload restores saved `%` (values >95 clamp to 95).
- `@media (max-width: 960px)` still stacks; splitter hidden.
- `node scripts/smoke.mjs` exit 0.
