# 005 — X-sizable panes (SoT vs ASCII canvas)

- **Status:** closed
- **Type:** enhancement
- **Opened:** 2026-07-26
- **Closed:** 2026-07-26
- **Refs:** `index.html`, `css/styles.css`, `js/main.js`

## Repro

1. Open a wide SoT (e.g. `examples/table04.md`).
2. Try to read full table columns while also reading ASCII art.

## Expected

User can drag a vertical splitter to widen the left (SoT/GTP) pane and narrow the art canvas, and vice versa. Preference may persist for the session (or `localStorage`).

## Actual

Fixed flex/grid split; wide tables force horizontal scroll in a narrow left pane while art may waste width.

## Fix

- Workspace grid: `left | 6px splitter | art` with `--left-pct` (default 40, clamp 20–75).
- Drag splitter (pointer capture); ←/→ (±2, Shift ±5), Home/End; double-click resets to 40%.
- Persist `localStorage` key `asciiWiring.leftPanePct`.
- Stacked layout under 960px hides the splitter (no horizontal resize on narrow viewports).

## Verify

- Manual: drag splitter on desktop width; reload — width restored.
- Keyboard focus on splitter, arrow keys change width.
- `node scripts/smoke.mjs` (no UI regression expected).
