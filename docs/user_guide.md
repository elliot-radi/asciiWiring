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
| **Upload** | Open a SoT (`.md`/`.csv`), **layout YAML**, or a **project bundle**; multi-select SoT+YAML to resume geometry |
| **Documents…** | Session copies of files you opened, plus built-in examples |
| **Generate** | Re-parse the SoT and refresh layout/art (merges layout when it can) |
| **Auto-layout** | Throw away manual geometry and pack again from scratch |
| **Download ▾** | Art, SoT, layout YAML, or a bundle (bundle re-opens via Upload) |
| **Left pane** | **SoT table** editor or **Geometry** tweak panel |
| **Splitter** | Drag to widen the table or the diagram |
| **Right pane** | Live ASCII wiring diagram |

**Tip:** Drag files from your file manager onto the window — SoT, `*_layout.yaml`, or a downloaded bundle. Pairing SoT + YAML restores GTP work after a closed tab.

## Your first diagram

1. Start the app (`./serve.sh 8080` → open the URL). Do not open `index.html` as a `file://` page; modules need HTTP.
2. Pick an example from **Documents…** (e.g. `table01`) or paste a Markdown table into the SoT editor.
3. Click **Generate** if art did not appear.
4. Click a box on the diagram → left pane switches to **Geometry**. Nudge position or move pins between walls. If a wire looks ugly, **nudge-bully** the related boxes — routes are sticky and tend to hold once they look right (see below).
5. **Download** ASCII art (`.md` or `.txt`) and, if you care about placement later, the **layout YAML** or a **bundle**. Re-open those via **Upload** (or drop) to resume Geometry edits in a new tab.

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

See examples `table03` (simple TB) and `table04` (many TBs).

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

### Sticky routes — nudge-bully if a wire looks wrong

Wires are **auto-routed**. There is no elbow/segment drag tool. Instead, routes are **sticky** under Geometry edits, so you can **nudge-bully** unsatisfactory wires into shape:

1. **If a path looks bad**, move a box on that net a cell or two (often sideways on a resistor, TB, or module) until the wire takes a cleaner corridor.
2. **Small further nudges keep what you won** — unmoved nets hold their paths; a moved pin re-attaches to the existing trunk (stretch) instead of thrashing the whole net.
3. **Nudge back** toward a tidy packing if you want; the bullied corridor usually **stays**.

In short: *steer with boxes, not with a route editor.* Once it looks right, sticky memory protects it for the rest of the tab session.

**Clears sticky (routes from scratch again):** **Auto-layout**, **Generate** with a full re-pack, or opening/uploading a different document. Sticky corridors are **session-only** — they are **not** saved in layout YAML. **Box positions** still are: download layout or a bundle to resume geometry across tabs.

### Resume layout after closing the tab

Session storage dies with the tab. To keep polished geometry:

1. **Download → Layout dossier (.yaml)** and/or **Bundle art + SoT + layout**
2. Later: **Upload** the bundle alone, or multi-select **SoT + YAML**, or drop the YAML onto an already-open matching SoT
3. Mismatched components/ports show as status warnings; missing parts are auto-placed

### Auto-layout vs your edits

- Editing the SoT usually **merges** into the existing layout when component names still match.  
- **Auto-layout** rebuilds placement from scratch — use when the packing is hopeless, not for a one-pin tweak.

## Downloads

Names use the document stem (e.g. `table04` → `table04_art.md`):

| Download | Contents |
|----------|----------|
| ASCII art `.txt` / `.md` | The diagram |
| SoT `.md` / `.csv` | Your table |
| Layout `.yaml` | Positions and pin walls — **Upload** or drop to resume GTP later |
| Bundle | Art + SoT + layout in one file — **Upload** restores SoT + layout together |

Session documents live in **sessionStorage** for this browser tab — close the tab and they may go away. Download anything you care about.

## Examples shipped with the app

| Example | About |
|---------|--------|
| `table01` | MCU + OLED + button + pull-up |
| `table02` | Bus + relay + sensor (+ optional `layout02.yaml`) |
| `table03` | Terminal-block bridges NET/NET' |
| `table04` | Many TBs, pull-ups, off-board loads |
| `table05` | Dense multi-bus + passives + many TBs (stress; GTP polish expected) |

## Tips and limits

- Auto-layout is **best-effort**. Expect to polish non-trivial boards in Geometry.  
- Crossing nets use a **`/`** hop character.  
- Prefer **drag-and-drop** from a folder window if the Upload dialog forgets your last path (browser limitation).  
- Drag the **pane splitter** when the SoT is very wide (left pane up to ~95%; art stays a thin strip). Wide table rows do not wrap — use the editor’s **horizontal scrollbar**.  
- For contributors and agents: [AGENTS.md](../AGENTS.md), [issues/](../issues/README.md).

## License

MIT — see [LICENSE](../LICENSE).
