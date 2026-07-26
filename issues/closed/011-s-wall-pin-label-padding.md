# 011 — Crowded S-wall pin labels (no pad between neighbors)

- **Status:** closed
- **Type:** bug
- **Opened:** 2026-07-26
- **Closed:** 2026-07-26
- **Refs:** `issues/fixtures/011-ads1115-s-label-crowd.md`; `js/layout/geometry.js`

## Repro

1. Auto-layout dense multi-pin module with several **S**-wall named ports (ADS1115 AIN0–AIN3 style — see fixture).
2. Inspect interior labels on the S edge of the box.

## Expected

Adjacent S-wall (and likely N-wall) pin labels have **≥1 space** between them so they remain readable (`AIN0 AIN1` not `AIN0AIN1`).

## Actual

Labels abut with zero padding, e.g. `AIN0AIN1` / `AIN2` jammed on the bottom interior row.

## Fix

**Root cause:** N/S pin `lx` used even pitch across `innerW`, while stamp paints labels *centered* on each pin. Rounding made some center-to-center gaps smaller than `labelWidth + 1`, so neighboring labels abutted (`AIN0AIN1`) even when total width was enough (`maxLab×n + (n−1)`).

**Change (`js/layout/geometry.js`):**
- `capNeedFromLabels` — inner width = sum of real label spans + 1-col gap between neighbors (anon pin span 1).
- `placeCapPins` — pack labels L→R with mandatory gaps; center the group with side pad; set pin `lx` so stamp’s centered paint matches the packed slots.
- Shared by module and passive boxes. E/W banks are one pin per row, so same-wall horizontal jam does not apply.

## Verify

```bash
node scripts/smoke.mjs   # exit 0
# table05 (local): ADS1115 S row shows "AIN3 AIN0 AIN1 AIN2" (no AIN\dAIN jam)
```

Before (fixture): `AIN3 AIN0AIN1 AIN2`  
After: `AIN3 AIN0 AIN1 AIN2`
