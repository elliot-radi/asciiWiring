# 009 — About link + plain-English user guide

- **Status:** closed
- **Type:** enhancement
- **Opened:** 2026-07-26
- **Closed:** 2026-07-26
- **Refs:** `index.html`, `css/styles.css`, `README.md`, `docs/user_guide.md`, `AGENTS.md`, `docs/STATUS.md`

## Repro

1. Open the running app with no prior project context.
2. Look for how-to / project home without leaving the UI guesswork.

## Expected

- Header or footer **About** (or Docs) link to the repo README.
- README links to plain-English **`docs/user_guide.md`**.
- Keep README short; guide holds tutorial depth.

## Actual

No About control in the chrome; README easy to miss from the live app.

## Fix

- Header **About** → GitHub README; **Guide** → `docs/user_guide.md` (same origin when served).
- Footer mirrors both links.
- New `docs/user_guide.md`: tour, first diagram, SoT cells, `°` nets, bridges, GTP/multi-select, downloads, examples, tips.
- README points at the guide (top + GUI section); tree lists `issues/` and `user_guide.md`.

## Verify

- Hard-refresh app: About / Guide visible in header and footer.
- Guide opens under local `./serve.sh` as `/docs/user_guide.md`.
- About opens GitHub README in a new tab.
