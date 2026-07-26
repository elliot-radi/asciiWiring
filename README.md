# asciiWiring

Produce **aligned ASCII-art electrical wiring diagrams** from a tabular electrical **source of truth (SoT)**. Aimed at documentation for small electronics projects.

```
SoT (electrical)  →  Layout YAML (geometric)  →  ASCII art
```

![SoT](https://img.shields.io/badge/SoT-markdown%20%7C%20csv-blue)
![Deps](https://img.shields.io/badge/deps-none-brightgreen)
![License](https://img.shields.io/badge/license-MIT-lightgrey)

**Live / clone:** [github.com/elliot-radi/asciiWiring](https://github.com/elliot-radi/asciiWiring)

**How to use the app:** [docs/user_guide.md](docs/user_guide.md) — plain-English workflow, SoT conventions, bridges, Geometry panel, downloads.

## Features

- Browser GUI — **SoT | Geometry** left tabs, full-height ASCII canvas
- Upload / edit / download SoT as **Markdown table** or **CSV** (convert either way)
- **Layout YAML** dossier (`x/y`, walls, pin order) — download **and upload**; multi-file SoT+YAML or project **bundle** to resume GTP across tabs
- Modules as labeled boxes; ports on N/E/S/W
- Orthogonal wires + **`/`** hops; **`°` nets** hybrid rails vs short stubs
- **Stable routes under small Geometry nudges** (session sticky + pin-move morph — bully boxes, corridors hold)
- Passives: `x` → `anon_N`, `(LABEL)` optional
- **Bridges:** component on `FOO` **and** `FOO'` → TB/jack (N/S, bottom pack)
- Session documents (tab-local); downloads named from SoT stem (`myboard_art.md`, …)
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
node scripts/smoke.mjs   # headless check
```

## SoT format

Rows = nets; columns = components; cells = port names.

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

Footnotes after the table are preserved. Trailing prime on net names: `'` `’` `′` (and `` ` ``).

### Bridge example (table03)

```text
TPO  — on-board side (MCU, R1)
TPO' — off-board side (through TB1 to N1)
GND / GND' similarly through TB2
```

See `examples/table03.md`.

## GUI workflow

1. Open an **example** or **Upload** a SoT, layout YAML, or project bundle (drag-and-drop works; multi-select SoT+YAML resumes placement).
2. **Generate** / edit SoT — art updates; layout merges when possible.
3. **Geometry** tab (or click a box): nudge XY, walls, pin order; live re-route. Ctrl/⌘-click multi-select. Small nudges keep/morph routes instead of thrashing them.
4. **Download** `{stem}_art.md`, `{stem}_sot.md`, `{stem}_layout.yaml`, or bundle.

Left pane: **SoT table** | **Geometry** (drag the splitter — left up to ~95%). Right pane: ASCII canvas only.

Full walkthrough: [docs/user_guide.md](docs/user_guide.md).

## Repository layout

```
asciiWiring/
├── index.html
├── serve.sh
├── AGENTS.md                 # for new coding sessions
├── README.md
├── LICENSE
├── css/
├── js/
│   ├── main.js
│   ├── sot/                  # SoT parse / serialize
│   ├── model/                # netlist, primes, validate
│   ├── layout/               # YAML IR, place, geometry, route
│   └── ui/session.js         # sessionStorage workbench
├── examples/
├── scripts/smoke.mjs
├── issues/                   # bug/feature lab notebook
└── docs/
    ├── user_guide.md         # plain-English how-to
    ├── STATUS.md
    └── ROADMAP.md
```

## Design notes

- SoT is electrical truth; layout YAML is packing truth; art is a view (routes are derived, with session sticky/morph under edits).
- Pin order: **N/S = L→R**, **E/W = T→B**. Box size is derived.
- `°` nets rail only when pins **face** each other; otherwise short stubs.
- Auto-layout is best-effort — GTP is first-class. Download layout YAML, SoT, and art anytime; re-upload layout/bundle to resume geometry.

More detail: [`docs/user_guide.md`](docs/user_guide.md), [`docs/STATUS.md`](docs/STATUS.md), [`docs/ROADMAP.md`](docs/ROADMAP.md), [`AGENTS.md`](AGENTS.md).

## GitHub Pages

Settings → Pages → deploy from branch root (`/`).  
App URL pattern: `https://<user>.github.io/asciiWiring/`

## License

MIT — [LICENSE](LICENSE).
