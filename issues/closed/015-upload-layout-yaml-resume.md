# 015 — Upload layout YAML to resume GTP work across sessions

- **Status:** closed
- **Type:** enhancement (workflow)
- **Opened:** 2026-07-26
- **Closed:** 2026-07-26
- **Refs:** `js/main.js`, `js/layout/layout.js`, `js/sot/serializer.js`, `scripts/smoke.mjs`, closed 007

## Repro

1. Open/edit a SoT; polish geometry in GTP; **Download** layout YAML (or bundle).
2. Close the browser tab (sessionStorage gone).
3. New session: upload SoT only — placement is auto again; no way to re-apply saved layout.

## Expected

- Upload (and/or DnD) a **layout `.yaml`** alone or **paired with SoT**.
- Apply/merge onto current netlist with clear warnings if components/ports mismatch.
- Ideal: drop a **bundle** and restore SoT + layout together.
- After apply, art matches prior GTP work (within schema).

## Fix

- **Upload** button (was “Upload SoT”) accepts `.md`/`.csv`/`.txt`/`.yaml`/`.yml`; multi-select enabled.
- Classify by name+content: layout YAML, project bundle, or SoT (bundle before plain SoT `.md`).
- `ingestLayoutText` → `mergeLayout` + `applyLayoutDoc`; auto-place only missing comps; `layoutApplyNotes` for unknown comps/ports.
- `parseProjectBundle` restores Download ▾ **bundle-md** / **bundle-txt** (SoT + `## Layout` / `LAYOUT` YAML).
- Multi-file drop/picker: SoT + YAML together loads both.
- DnD overlay copy updated.
- Smoke: detect layout02, mismatch notes, md+txt bundle parse, xy resume after merge.

## Verify

```bash
node scripts/smoke.mjs   # includes “layout upload / bundle resume”
```

Manual:
1. table02 + polish GTP → Download layout YAML → new tab → Upload SoT then YAML (or both) → positions restored.
2. Download bundle → Upload bundle alone → SoT + layout restored.
3. YAML with unknown component → status warn, not silent drop of whole file.
