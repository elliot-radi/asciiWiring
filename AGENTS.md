# AGENTS.md — orientation for coding agents

This file orients **new sessions** (human or AI) working on **asciiWiring**.

## Project posture (read this first)

**0.x is feature-complete.** Issues **001–016** are closed; `issues/open/` should stay empty unless a real regression appears. Prefer:

1. Docs clarity and convention accuracy  
2. Bugfixes with a failing case (fixture or smoke)  
3. Small UX fixes the user explicitly wants  

Avoid reopening cosmetic packing (014 wontfix), sticky-in-YAML (016 Phase 3), or greenfield features from the roadmap “nice-to-have” list unless the maintainer asks. Match existing module boundaries; keep **zero** runtime dependencies.

Version / status of record: [`docs/STATUS.md`](docs/STATUS.md). End-user how-to: [`docs/user_guide.md`](docs/user_guide.md).

## What this project is

Browser app that turns an **electrical source-of-truth table** (SoT) into **aligned ASCII wiring art** for small electronics docs.

```
SoT (electrical)  →  Layout YAML (geometric IR)  →  ASCII art
```

- **SoT** owns nets, components, ports, footnotes. No geometry.
- **Layout YAML** owns `x/y`, wall (N/E/S/W), pin order on each wall.
- **ASCII** is derived; user may tweak geometry in the GTP, then re-export. Routes are also derived, with **session-only** sticky/morph under small GTP moves (not stored in YAML).

Stack: static **HTML / CSS / ES modules** — no build step, no backend. Serve with any static HTTP server (`./serve.sh` or `python3 -m http.server`).

## Repo map

| Path | Role |
|------|------|
| `index.html` | App shell (split pane, tabs, export menu) |
| `css/styles.css` | UI theme |
| `js/main.js` | GUI orchestration, session docs, export stems |
| `js/sot/` | Parse/serialize Markdown tables & CSV |
| `js/model/` | Netlist, net-name primes, validation |
| `js/layout/` | Layout IR (YAML), autoplace, geometry, router |
| `js/ui/session.js` | sessionStorage workbench (uploads + example forks) |
| `examples/` | Shipped SoT + reference art + sample layout YAML |
| `scripts/smoke.mjs` | Headless parse → layout → route check |
| `docs/` | user_guide (end users), STATUS, ROADMAP |
| `issues/` | Lab-notebook bug/feature trail (`open/`, `closed/`, `fixtures/`) — see below |
| `ephemera/` | **Local scratch only** (gitignored) — fast browser dumps; not clone-durable |

## Conventions (do not break casually)

### SoT cells

| Token | Meaning |
|-------|---------|
| port name (`GPIO8`, `SDA`) | Named module pin |
| empty | No connection |
| `x` | Anonymous pin → stable id `anon_N` in layout |
| `(NO)` | Labeled passive pin |
| `°NAME` | Floating / external / rail net (hybrid stub-or-rail) |

### Bridges (TB / jack)

A **compact** component with ports on both **`FOO` and `FOO'`** (trailing prime: `'` `’` `′` `` ` ``) → **board-edge bridge**.

- Unprimed = on-board side; primed = off-board side
- Auto: **N/S** walls, one **bottom row**, **L→R = SoT column order** (not trunk-pin X)
- Only compact shapes (typical 2-pin TB / small anonymous pins) — multi-pin modules that merely touch a prime pair stay modules (`isBridgeShaped` in `js/model/netlist.js`)
- TB-named single-pin columns may join the bridge row
- There is **no `xx` cell syntax** (removed)

### Layout YAML

- Keys = component column names
- `sides.N/S` order = **L→R**; `E/W` = **T→B**
- Box **w/h derived**, not stored
- Schema: see `examples/layout02.yaml`

### Routing

- Orthogonal box-drawing; cross foreign nets with **`/`** only
- `°` nets rail **only** when pins **face** (E↔W same row, or S↔N same col); else short stubs
- Multi-pin signal nets: first pair paints a trunk; further pins **join** nearest painted `netAt` cell
- **Sticky routes (016):** unmoved nets keep corridors; pin moves **morph** (re-join movers onto prior trunk). Session-only — `clearStickyRoutes` on auto-layout / new doc / layout upload. No waypoints in YAML (Phase 3 not taken)
- Autoplace leaves **top margin** (`minY ≥ 3`) so N-wall stubs/labels are not clipped
- Do **not** mutate pin walls inside `routeAndRender` (GTP edits must stick)
- Module single-ended `°` floats prefer a **shared outer wall** (often E), power→GND top→bottom
- N/S cap labels packed L→R with ≥1 space between neighbors (`geometry.js`)

## How to run / verify

```bash
./serve.sh 8080          # or python3 -m http.server 8080
node scripts/smoke.mjs   # table01–05 + layout02 + bundle resume + sticky; must exit 0
```

Open `http://localhost:8080`. ES modules require HTTP (not `file://`).

## UI model

- **Left pane tabs:** SoT table | Geometry (GTP); **drag splitter** to resize vs art (saved in `localStorage`; left up to ~95%)
- **Right pane:** full-height ASCII canvas
- Click component → select + switch to GTP; **Ctrl/⌘/Shift-click** multi-select; **Esc** / empty click clears
- Multi-select: group X/Y nudge; pin wall/order only when exactly one component selected
- **Upload** or **drag-and-drop** SoT (`.md`/`.csv`/`.txt`), layout (`.yaml`/`.yml`), or project **bundle**; multi-file SoT+YAML resumes GTP; picker folder memory is unreliable — prefer DnD
- Header **About** (GitHub README) · **Guide** (`docs/user_guide.md`)
- **Session** docs (uploads / edited examples) above **Examples** in the document dropdown
- Examples: `table01`, `table02` (+ `layout02.yaml`), `table03`, `table04`, `table05` (dense stress)
- Downloads named `{stem}_art.md`, `{stem}_sot.md`, `{stem}_layout.yaml`, `{stem}_bundle.md` (bundle/YAML re-upload supported)

## Issues notebook (`issues/`)

Thin paper trail for the bug/feature cycle. Full rules: [`issues/README.md`](issues/README.md).

| Path | Role |
|------|------|
| `issues/open/NNN-slug.md` | Active work (empty at 0.x close) |
| `issues/closed/NNN-slug.md` | Done or wontfix — keep for root-cause lore |
| `issues/fixtures/` | **Committed** minimal repro art/SoT promoted from scratch |

**Session habit**

1. Skim `issues/open/` at start of layout/router/UI work (expect empty).
2. User posts numbered scribbles (`1. … 2. …`) → agent files/updates `NNN` issues (coherent Repro + Expected/Actual).
3. On fix: move to `closed/`, fill **Fix** (root cause + files) and **Verify**; bump `docs/STATUS.md` if user-visible behavior changed.

**ephemera vs fixtures**

- `ephemera/` stays gitignored scratch — fine for capture, **fragile** as sole evidence.
- When an issue depends on a dump: promote into the issue body (short ASCII), and/or `issues/fixtures/NNN-…`, and/or `examples/` if it becomes a normal demo/smoke case.
- Prefer Refs to `issues/fixtures/…` or `examples/…`; mention `ephemera/…` only as `(local scratch)` optional hint.

## Coding norms

- Prefer small, targeted changes; match existing module boundaries
- Keep dependencies at **zero** unless the user explicitly accepts new ones
- After layout/router changes, run `node scripts/smoke.mjs`
- Update `docs/STATUS.md` when behavior or public conventions change
- Keep `issues/` in sync when closing or opening tracked work
- Do not commit secrets (`.env`), `ephemera/`, or `node_modules/`

## Where to look first for bugs

| Symptom | Start here |
|---------|------------|
| Parse / CSV / MD | `js/sot/parser.js`, `serializer.js` |
| Bridge / prime nets | `js/model/nets.js`, `netlist.js` (`isBridgeShaped`) |
| Placement / walls / TB row | `js/layout/autoplace.js` |
| Box shape / labels | `js/layout/geometry.js` |
| Wires / stubs / hops / elbows / joins / sticky | `js/layout/router.js` (`clearStickyRoutes` on auto-layout) |
| YAML IR | `js/layout/layout.js` |
| Session / export / DnD / multi-select / panes | `js/ui/session.js`, `js/main.js` |

## Product intent

Usable today for small multi-module boards with manual GTP polish. Auto-layout is **best-effort**, not a bit-exact clone of hand-drawn `examples/art*.md`. Prefer keeping conventions and the deterministic IR stable over one-off hacks or large refactors.
