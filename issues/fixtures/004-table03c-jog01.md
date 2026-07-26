# Fixture for issue 004 — stable branch (good)

Source: local `ephemera/table03c-jog01.md` (promoted).
TPO trunk with horizontal branch at R1 height; TB1 lower.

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
     ├──────────────┘
     │
     │
     │             GND
     │              │
  ┌──●──┐        ┌──●──┐
  │ TB1 │        │ TB2 │
  └──●──┘        └──●──┘
     │              │
     │    ┌────┐    │
     └────● N1 ●────┘
          └────┘
```
