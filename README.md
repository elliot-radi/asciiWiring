# asciiWiring

**v0.1.0** — feature-complete 0.x

Turn a tabular electrical **source of truth (SoT)** into **aligned ASCII-art wiring diagrams** for small electronics project docs. You edit the table (and optionally geometry); the app draws the boxes and wires.

```
SoT (electrical)  →  Layout YAML (geometric)  →  ASCII art
```

![SoT](https://img.shields.io/badge/SoT-markdown%20%7C%20csv-blue)
![Version](https://img.shields.io/badge/version-0.1.0-blue)
![Deps](https://img.shields.io/badge/deps-none-brightgreen)
![License](https://img.shields.io/badge/license-MIT-lightgrey)

**Repo:** [github.com/elliot-radi/asciiWiring](https://github.com/elliot-radi/asciiWiring)

**How to use the app:** [docs/user_guide.md](docs/user_guide.md) — plain-English workflow, SoT conventions, bridges, Geometry panel, sticky routes, downloads.

**Status:** [docs/STATUS.md](docs/STATUS.md) (0.x complete, maintenance mode) · **Roadmap:** [docs/ROADMAP.md](docs/ROADMAP.md)

## What you get

```text
  ┌──────────┐        ┌───────────┐
  │ ESP32-C3 │        │ 1306 OLED │
  │          │        │           │
  │    GPIO8 ●────────●SDA        │
  │    GPIO9 ●────────●SCK        │
  │      3V3 ●────────●VCC        │
  │      GND ●────────●GND        │
  │  GPIO5   │        └───────────┘
  └────●─────┘
       └──┬─────┐
          │┌────●───┐
          ││  (NO)  │
          ││ BUTTON │
          ││        ●─GND
          │└────────┘
          └┐
         ┌─●──┐
         │ R1 ●─3.3V
         └────┘
```

*Auto-layout from `examples/table01.md` (abridged). Real boards usually get a few Geometry nudges.*

A terminal-block bridge (`FOO` / `FOO'`) packs to the board edge:

```text
  ┌──────┐
  │ MCU  │
  │GPIO8 │
  └──●───┘
     │
     │   ┌────┐
     │   │ R1 ●─3.3V
     │   └─●──┘
     └┬────┘
      │
   ┌──●──┐   ┌─────┐
   │ TB1 │   │ TB2 │
   └──●──┘   └──●──┘
      │         │
   ┌──●──┐      …
   │ N1  │
   └─────┘
```

*From `examples/table03.md` (abridged) — unprimed side toward the board, primed side toward the load.*

## Features

- Browser GUI — **SoT | Geometry** left tabs, full-height ASCII canvas; drag the splitter (left pane up to ~95%)
- Upload / edit / download SoT as **Markdown table** or **CSV** (convert either way)
- **Layout YAML** dossier (`x/y`, walls, pin order) — download **and upload**; multi-file SoT+YAML or project **bundle** to resume Geometry work after closing the tab
- Modules as labeled boxes; ports on N/E/S/W; cap labels packed with spacing so names do not run together
- Orthogonal wires + **`/`** hops when nets must cross
- **`°` nets** (e.g. `°GND`, `°3.3V`) draw as short stubs or face-to-face rails
- **Sticky routes** under small Geometry nudges — unmoved nets keep their corridors; moved pins re-join the trunk instead of thrashing the whole net (“nudge-bully” to steer, then hold)
- Passives: `x` → stable `anon_N`, optional `(LABEL)` pins
- **Bridges:** same compact component on `FOO` **and** `FOO'` → TB/jack (N/S, bottom row, SoT column order)
- Multi-select move (Ctrl/⌘/Shift-click) for shoving whole rows
- Session documents (tab-local); downloads named from the SoT stem (`myboard_art.md`, `myboard_layout.yaml`, …)
- Zero runtime dependencies — static files only

## Quick start

```bash
git clone https://github.com/elliot-radi/asciiWiring.git
cd asciiWiring
./serve.sh 8080
# open http://127.0.0.1:8080
```

ES modules need HTTP (not `file://`). Alternatives: `python3 -m http.server 8080`, `php -S localhost:8080`.

```bash
node scripts/smoke.mjs   # headless check (examples + layout resume + sticky routes)
```

## SoT format

Rows = nets; columns = components; cells = port names on that net.

| Signal    | ESP32-C3 | 1306 OLED | BUTTON | R1 |
|-----------|----------|-----------|--------|----|
| I2C DATA  | GPIO8    | SDA       |        |    |
| I2C CLOCK | GPIO9    | SCK       |        |    |
| BUTTON    | GPIO5    |           | (NO)   | x  |
| °3.3V     | 3V3      | VCC       |        | x  |
| °GND      | GND      | GND       | x      |    |

| Cell / name | Meaning |
|-------------|---------|
| `GPIO8`, `SDA`, … | Named module port |
| *(empty)* | No connection |
| `x` | Anonymous pin |
| `(NO)` | Labeled passive pin |
| `°GND`, `°3.3V` | Floating / external / rail net |
| `FOO` + `FOO'` on same component | **Bridge** (terminal block, jack, …) |

Footnotes after the table are preserved. Trailing primes on net names: `'` `’` `′` (and backtick).

### Bridge example (table03)

```text
TPO  — on-board side (MCU, R1)
TPO' — off-board side (through TB1 to N1)
GND / GND' similarly through TB2
```

See `examples/table03.md`. Shipped examples also include `table04` (many TBs) and `table05` (dense stress case — expect Geometry polish).

## GUI workflow

1. Open an **example** or **Upload** a SoT, layout YAML, or project bundle (drag-and-drop works; multi-select SoT+YAML resumes placement).
2. **Generate** / edit the SoT — art updates; layout merges when component names still match.
3. **Geometry** tab (or click a box): nudge X/Y, walls, pin order; live re-route. Ctrl/⌘-click multi-select. If a wire looks wrong, nudge a box on that net a cell or two until the path cleans up — sticky routing tends to keep what you won.
4. **Download** `{stem}_art.md`, `{stem}_sot.md`, `{stem}_layout.yaml`, or a **bundle**. Re-upload layout or bundle in a new tab to resume geometry (sticky corridors themselves are session-only).

Left pane: **SoT table** | **Geometry**. Right pane: ASCII canvas.

Full walkthrough: [docs/user_guide.md](docs/user_guide.md).

## Repository layout

```
asciiWiring/
├── index.html
├── serve.sh
├── AGENTS.md                 # for new coding sessions (maintenance posture)
├── README.md
├── LICENSE
├── css/
├── js/
│   ├── main.js
│   ├── sot/                  # SoT parse / serialize
│   ├── model/                # netlist, primes, validate
│   ├── layout/               # YAML IR, place, geometry, route
│   └── ui/session.js         # sessionStorage workbench
├── examples/                 # table01–05, layout02, reference art
├── scripts/smoke.mjs
├── issues/                   # bug/feature lab notebook (open/ empty at 0.1.0)
└── docs/
    ├── user_guide.md         # plain-English how-to
    ├── STATUS.md
    └── ROADMAP.md
```

## Design notes

- SoT is electrical truth; layout YAML is packing truth; art is a view.
- Routes are derived each render, with **session sticky + morph** so small Geometry edits do not thrash corridors. Sticky paths are not written into YAML (by design for 0.1).
- Pin order: **N/S = L→R**, **E/W = T→B**. Box size is derived from labels and pins.
- `°` nets rail only when pins **face** each other; otherwise short stubs.
- Auto-layout is best-effort — the Geometry panel is first-class. Download layout, SoT, and art anytime; re-upload layout or bundle to resume placement.

More detail: [`docs/user_guide.md`](docs/user_guide.md), [`docs/STATUS.md`](docs/STATUS.md), [`docs/ROADMAP.md`](docs/ROADMAP.md), [`AGENTS.md`](AGENTS.md).

## GitHub Pages

Settings → Pages → deploy from branch root (`/`).  
App URL pattern: `https://<user>.github.io/asciiWiring/`

(An Actions-based deploy remains optional; see the roadmap.)

## License

MIT — [LICENSE](LICENSE).
