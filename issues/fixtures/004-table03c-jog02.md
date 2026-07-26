# Fixture for issue 004 — dropped branch after TB1 Y-bump (bad)

Source: local `ephemera/table03c-jog02.md` (promoted).
Same layout as jog01 except TB1 nudged upward; horizontal TPO branch dropped to TB row and crowded GND.

```
 ┌──────┐
 │ MCU  │
 │      │
 │  3v3 ●─3.3V
 │  GND ●─GND
 │ GPIO8│
 └───●──┘
     │            3.3V
     │              │
     │           ┌──●─┐
     │           │ R1 │
     │           └──●─┘
     │              │
     │              │
     │              │
     ├──────────────┘GND
  ┌──●──┐           │
  │ TB1 │        ┌──●──┐
  └──●──┘        │ TB2 │
     │           └──●──┘
     │              │
     │    ┌────┐    │
     └────● N1 ●────┘
          └────┘
```
