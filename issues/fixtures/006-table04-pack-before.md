# Fixture for issue 006 — multi-TB pack lost the plot (before)

Source: local `ephemera/table04_art_omg.md` (promoted).
SoT now shipped as `examples/table04.md`.
MCU was misclassified as a board bridge (ports on TPO and TPO') and buried at the bottom; TBs not in a clean bottom row.

```
 … loads and TBs stacked …
             │┌────●────┐│
             ││  GPIO8  ││
             ││   MCU   ││
             ││  GPIO10 ●┘
             ││     3v3 ●─3.3V
             ││     GND ●─GND
             ││      5V ●─5V
             ││  GPIO9  │
             │└────●────┘
             └─────┘
```

Full dump retained only as excerpt; regenerate bad state only via old commits if needed.
