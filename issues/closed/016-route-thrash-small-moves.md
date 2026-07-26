# 016 — Route thrash on small component moves

- **Status:** closed
- **Type:** bug (router stability) + design RFC
- **Opened:** 2026-07-26
- **Closed:** 2026-07-26
- **Refs:**
  - `issues/fixtures/016-table05-goodroute.md`
  - `issues/fixtures/016-table05-R2TB3-jog.md`
  - `issues/fixtures/016-table05-R2TB3-badhops.md`
  - local `ephemera/table05_art_R2_badelbow.md` / `R1_stillgood` / `R2_goodagain` (morph validation)
  - related closed `004-overzealous-reroute-jog.md`
  - distinct from open `014` (packing only, back-burner)
- **Code:** `js/layout/router.js`, `js/main.js` (`clearStickyRoutes`), `scripts/smoke.mjs`

## Repro

1. Dense multi-row board (table05-class).
2. Hand-tune until routes look good.
3. Small nudge on R2/TB3/R1 — previously reshaped half the diagram or introduced tees/hops.

## Expected

- Unrelated nets keep corridors.
- Moved pin on a net **stretches** onto the prior trunk (no random elbow thrash).
- Nudge back → bullied route stays put.

## Actual (before fix)

Global re-route every render; near-ties flipped MST/join/A\*; Phase 1 alone still full-re-routed any net whose pin moved (R2 tee thrash).

## Fix

### Phase 1 — session sticky
- Cache per-net cells + pin id/position signatures after each route.
- Unchanged pins + still-valid path → paint sticky before fresh A\*.
- `clearStickyRoutes()` on auto-layout, Generate, doc open, SoT load, layout YAML apply.

### Phase 2 — pin-move morph
- Same pin set, some xy changed → keep trunk for **unmoved** pins (prune old spurs); `routeJoin` **moved** pins only.
- Fallback to full `routeSignalNet` if unmoved pins lose contact.
- `sticky: { kept, morph, fresh }` on route result.

### Phase 3 — **not implemented** (and fine for now)
- Layout-YAML waypoints / sticky persist deliberately skipped.
- Revisit only if a future table makes GTP bullying + session sticky insurmountable.
- May it always be so.

## Verify

```bash
node scripts/smoke.mjs   # includes sticky phase 1+2
```

User GUI (table05): nudge R1/R2/R3 in X — stretch not tee; bully route then nudge back — corridor holds.

## Explicit non-goals (still)

- Full route segment editor
- Separate `route.yaml` source of truth
- Bit-exact hand ASCII clone
