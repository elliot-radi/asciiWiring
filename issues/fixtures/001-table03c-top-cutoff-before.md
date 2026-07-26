# Fixture for issue 001 — top net cutoff (before)

Source: local `ephemera/table03c_art_top-cutoff.md` (promoted).
Default auto-layout of `examples/table03c.md` historically clipped the N-wall `3.3V` stub.

```
                        │
                  ┌─────●─────┐
                  │    3v3    │
                  │           │
                  │    MCU    │
                  │           │
                  │           │
                  │GPIO8  GND │
                  └──●─────●──┘
```

Note: the stub segment above the MCU top border was missing / canvas started on the box.
Also showed TB2 left of TB1 (see issue 002).
