# AGENTS.md — orientation for coding agents

This file orients **new sessions** (human or AI) working on **asciiWiring**.

## What this project is

Browser app that turns an **electrical source-of-truth table** (SoT) into **aligned ASCII wiring art** for small electronics docs.

```
SoT (electrical)  →  Layout YAML (geometric IR)  →  ASCII art
```

- **SoT** owns nets, components, ports, footnotes. No geometry.
- **Layout YAML** owns `x/y`, wall (N/E/S/W), pin order on each wall.
- **ASCII** is derived; user may tweak geometry in the GTP, then re-export.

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
| `docs/` | STATUS, ROADMAP, longer notes |
| `ephemera/` | **Local scratch only** (gitignored) — bug art, experiments |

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

Component has ports on both **`FOO` and `FOO'`** (trailing prime: `'` `’` `′` `` ` ``) → **board-edge bridge**.

- Unprimed = on-board side; primed = off-board side
- Auto: **N/S** walls, packed toward **bottom**
- There is **no `xx` cell syntax** (removed)

### Layout YAML

- Keys = component column names
- `sides.N/S` order = **L→R**; `E/W` = **T→B**
- Box **w/h derived**, not stored
- Schema: see `examples/layout02.yaml`

### Routing

- Orthogonal box-drawing; cross foreign nets with **`/`** only
- `°` nets rail **only** when pins **face** (E↔W same row, or S↔N same col); else short stubs
- Do **not** mutate pin walls inside `routeAndRender` (GTP edits must stick)

## How to run / verify

```bash
./serve.sh 8080          # or python3 -m http.server 8080
node scripts/smoke.mjs   # must exit 0
```

Open `http://localhost:8080`. ES modules require HTTP (not `file://`).

## UI model

- **Left pane tabs:** SoT table | Geometry (GTP)
- **Right pane:** full-height ASCII canvas
- Click component → select + switch to GTP
- **Session** docs (uploads / edited examples) above **Examples** in the document dropdown
- Downloads named `{stem}_art.md`, `{stem}_sot.md`, `{stem}_layout.yaml`, `{stem}_bundle.md`

## Coding norms

- Prefer small, targeted changes; match existing module boundaries
- Keep dependencies at **zero** unless the user explicitly accepts new ones
- After layout/router changes, run `node scripts/smoke.mjs`
- Update `docs/STATUS.md` when behavior or public conventions change
- Do not commit secrets (`.env`), `ephemera/`, or `node_modules/`

## Where to look first for bugs

| Symptom | Start here |
|---------|------------|
| Parse / CSV / MD | `js/sot/parser.js`, `serializer.js` |
| Bridge / prime nets | `js/model/nets.js`, `netlist.js` |
| Placement / walls | `js/layout/autoplace.js` |
| Box shape / labels | `js/layout/geometry.js` |
| Wires / stubs / hops / elbows | `js/layout/router.js` |
| YAML IR | `js/layout/layout.js` |
| Session / export names | `js/ui/session.js`, `js/main.js` |

## Product intent

Usable today for small multi-module boards with manual GTP polish. Auto-layout is **best-effort**, not a bit-exact clone of hand-drawn `examples/art*.md`. Prefer improving conventions and deterministic IR over one-off hacks.
