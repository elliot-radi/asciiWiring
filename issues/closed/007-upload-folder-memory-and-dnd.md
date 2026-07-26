# 007 — Upload folder memory + drag-and-drop

- **Status:** closed
- **Type:** bug / enhancement
- **Opened:** 2026-07-26
- **Closed:** 2026-07-26
- **Refs:** `js/main.js`, `index.html`, `css/styles.css`

## Repro

1. Chromium/Brave: Upload SoT from a deep project folder.
2. Upload another file later in the same session/browser.
3. Drag a `.md`/`.csv` from the OS file manager onto the app.

## Expected

- Open picker remembers last directory when File System Access API is available.
- Drag-and-drop of SoT files onto the window uses the same ingest path as Upload.

## Actual (pre-fix)

- Picker often started at filesystem root.
- No drag-and-drop ingest.

## Fix

- **Done / ships:** window-level **drag-and-drop** with overlay; first `.md`/`.csv`/`.txt` → `ingestSotFile(..., { via: 'drop' })`. This is the practical workflow win.
- Upload is a real **button** (not a `<label>` wrapping `<input>`), FSA picker when available, else plain file input.
- **Attempted** folder memory: `showOpenFilePicker({ id, startIn })` + last handle in memory/IDB. **Not reliable in practice** — still opens at root depending on browser/OS/permission policy. Not worth further chase; treat as known gap.

## Known gap (accepted)

Picker **path/folder persistence** remains flaky or absent across browser/OS configs. Prefer DnD from an OS folder window. Do not spend more cycles on FSA `startIn` unless a clean, documented API path appears.

## Verify

- **Confirmed:** drag SoT onto the window → loads session doc.
- **Not confirmed / accepted fail:** Upload button reopening the last directory.
- `node scripts/smoke.mjs`
