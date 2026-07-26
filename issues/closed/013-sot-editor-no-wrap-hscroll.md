# 013 — SoT editor: no wrap; horizontal scroll

- **Status:** closed
- **Type:** bug / enhancement
- **Opened:** 2026-07-26
- **Closed:** 2026-07-26
- **Refs:** `css/styles.css` (`.sot-editor`); pairs with closed 012

## Repro

1. Load a wide Markdown SoT (many component columns).
2. Narrow or default left pane; observe long table rows in the textarea.

## Expected

Table rows stay **one physical line** each; overflow uses a **horizontal scrollbar** at the bottom of the SoT editor (mono grid stays aligned).

## Actual

Long lines **wrap** inside the textarea, breaking the visual table and making the SoT hard to read/edit.

## Fix

`.sot-editor` CSS:

- `white-space: pre` (no soft wrap)
- `overflow-wrap` / `word-break: normal`
- `overflow-x: auto` (+ existing vertical scroll via flex)

Paired with 012 so wide tables can use both a wider pane and true H-scroll.

## Verify

- Load `examples/table04.md` (or wide table05): each MD table row is one line; bottom H-scrollbar when the pane is narrower than the row.
- Soft-wrap no longer splits `| … |` columns mid-row.
- `node scripts/smoke.mjs` exit 0.
