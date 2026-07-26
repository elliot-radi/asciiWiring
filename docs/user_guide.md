# asciiWiring — user guide

Plain-English how-to for the browser app. For install and repo layout see the [README](../README.md). For current engineering status see [STATUS](STATUS.md).

## What it does

You describe a small board as a **table** (who connects to whom). The app turns that into a **box-and-wire ASCII diagram** you can paste into docs or Markdown.

```
SoT table  →  layout (positions & pin walls)  →  ASCII art
```

- **SoT** = electrical truth (nets, components, pin names). No drawing coordinates.
- **Layout** = where boxes sit and which wall each pin uses. Editable; downloadable as YAML.
- **Art** = the picture. Always regenerated from SoT + layout.

Everything runs in your browser. Nothing is uploaded to a server.

## Quick tour of the window

| Area | Role |
|------|------|
| **Upload SoT** | Open a `.md` / `.csv` / `.txt` table |
| **Documents…** | Session copies of files you opened, plus built-in examples |
| **Generate** | Re-parse the SoT and refresh layout/art (merges layout when it can) |
| **Auto-layout** | Throw away manual geometry and pack again from scratch |
| **Download ▾** | Art, SoT, layout YAML, or a bundle |
| **Left pane** | **SoT table** editor or **Geometry** tweak panel |
| **Splitter** | Drag to widen the table or the diagram |
| **Right pane** | Live ASCII wiring diagram |

**Tip:** Drag a SoT file from your file manager onto the window — often easier than Upload.

## Your first diagram

1. Start the app (`./serve.sh 8080` → open the URL). Do not open `index.html` as a `file://` page; modules need HTTP.
2. Pick an example from **Documents…** (e.g. `table01`) or paste a Markdown table into the SoT editor.
3. Click **Generate** if art did not appear.
4. Click a box on the diagram → left pane switches to **Geometry**. Nudge position or move pins between walls.
5. **Download** ASCII art (`.md` or `.txt`) and, if you care about placement later, the layout YAML too.

## Writing a SoT table

- **Rows** = signals / nets  
- **Columns** = components (modules, passives, terminal blocks)  
- **Cells** = the pin name on that component for that net  

Example:

```markdown
| Signal    | ESP32-C3 | 1306 OLED | BUTTON | R1 |
|-----------|----------|-----------|--------|----|
| I2C DATA  | GPIO8    | SDA       |        |    |
| I2C CLOCK | GPIO9    | SCK       |        |    |
| BUTTON    | GPIO5    |           | (NO)   | x  |
| °3.3V     | 3V3      | VCC       |        | x  |
| °GND      | GND      | GND       | x      |    |
```

Text **after** the table is kept as footnotes.

### Cell meanings

| You write | Meaning |
|-----------|---------|
| `GPIO8`, `SDA`, … | Named pin on a module |
| *(empty)* | No connection on this net |
| `x` | Anonymous pin (resistor end, etc.) → stable id like `anon_0` in layout |
| `(NO)` | Labeled passive pin (e.g. button normally-open) |
| `°GND`, `°3.3V` | Floating / external / power-style net (see below) |

CSV works too; uploads convert to Markdown for editing. Use the format dropdown to convert either way.

## Power and floating nets (`°`)

Prefix a net name with **`°`** (degree sign) for rails and externals: `°3.3V`, `°GND`, `°5V`.

- If two module pins **face** each other (E↔W same row, or S↔N same column), the app may draw a **rail** between them.
- Otherwise you get a short **stub** and a label — good for “this pin goes to 3.3V somewhere.”

Auto-layout prefers parking several float pins together on an outer wall (often the east side) so they stay out of the main signal corridor. You can always move them in Geometry.

## Bridges (terminal blocks, jacks)

A **bridge** is a small part that joins a net to its primed twin:

- Unprimed: `TPO`, `GND` — on-board side  
- Primed: `TPO'`, `GND'` — off-board side  

Primes accepted: `'` `’` `′` and backtick.

If the **same component column** has pins on both `FOO` and `FOO'`, that column is treated as a TB/jack:

- Packed on a **bottom row**, left→right in **table column order**
- Unprimed pin faces **N** (up into the board), primed faces **S** (down to the load)

Only **compact** parts become bridges (typical 2-pin TB). A big MCU that happens to touch both `TPO` and `TPO'` stays a normal module.

See examples `table03c` (simple TB) and `table04` (many TBs).

## Geometry panel (GTP)

Click a box (or open the **Geometry** tab):

- **Nudge** or type **X / Y** — grid cells for the box’s top-left  
- **Wall** N/E/S/W per port  
- **Order** on a wall: N/S are left→right; E/W are top→bottom  
- Box width/height are **computed** from labels and pins — you do not set them  

### Multi-select

- **Ctrl-click** / **⌘-click** / **Shift-click** to add or remove boxes  
- Nudge and X/Y apply the **same movement** to everyone selected  
- Pin wall/order editing only when **exactly one** box is selected  
- **Esc** or click empty diagram to clear selection  

Use this to shove a whole bottom row of TBs down and free space at the top.

### Auto-layout vs your edits

- Editing the SoT usually **merges** into the existing layout when component names still match.  
- **Auto-layout** rebuilds placement from scratch — use when the packing is hopeless, not for a one-pin tweak.

## Downloads

Names use the document stem (e.g. `table04` → `table04_art.md`):

| Download | Contents |
|----------|----------|
| ASCII art `.txt` / `.md` | The diagram |
| SoT `.md` / `.csv` | Your table |
| Layout `.yaml` | Positions and pin walls (re-open later by keeping it with the project; upload UI for YAML is still limited) |
| Bundle | Art + SoT + layout in one file |

Session documents live in **sessionStorage** for this browser tab — close the tab and they may go away. Download anything you care about.

## Examples shipped with the app

| Example | About |
|---------|--------|
| `table01` | MCU + OLED + button + pull-up |
| `table02` | Bus + relay + sensor (+ optional `layout02.yaml`) |
| `table03c` | Terminal-block bridges NET/NET' |
| `table04` | Many TBs, pull-ups, off-board loads |

## Tips and limits

- Auto-layout is **best-effort**. Expect to polish non-trivial boards in Geometry.  
- Crossing nets use a **`/`** hop character.  
- Prefer **drag-and-drop** from a folder window if the Upload dialog forgets your last path (browser limitation).  
- Drag the **pane splitter** when the SoT is very wide.  
- For contributors and agents: [AGENTS.md](../AGENTS.md), [issues/](../issues/README.md).

## License

MIT — see [LICENSE](../LICENSE).
