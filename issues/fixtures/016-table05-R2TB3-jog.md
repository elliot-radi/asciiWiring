# Fixture 016 — table05 after small R2/TB3 move (jog thrash)

Source: local `ephemera/table05_art_R2TB3jogroute.md`.
Same board as goodroute; small component nudges reshuffle elbows / TB3 approach.

```
┌──────────┐         ┌──────────┐
│ ESP32-C3 │         │ ADS1115  │
│          │         │          │
│    GPIO8 ●─────────●SDA  AIN2 ●───────────────────┐
│    GPIO9 ●─────────●SCL  AIN1 ●───────┐           │
│    GPIO4 ●─────────●ADDR AIN0 ●┐      │           │
│      3v3 ●─────────●VDD       ││      │           │
│      GND ●─────────●GND       ││      │           │
│       5V ●─5V      │   AIN3   ││      │           │
│   GPIO3  │         └─────●────┘│      │           │
└─────●────┘               │     │      │           │
      │                    │     │      │           │
  ┌───●───┐                │     │      │           │
  │  IN   │            ┌───●───┐ │      │           │
  │       │            │  OUT  │ │      │           │
  │ RELAY │            │       │ │      │           │
  │       │            │ ZMCT  │ │      │           │
  │    NO ●─PUMP_IN    │       │ │      │           │
  │   COM ●─PUMP_OUT   │       │ │      │           │
  │5V  GND│            │5V  GND│ │ 3.3V │           │
  └─●───●─┘            └─●───●─┘ │   │  │           │
    │   │                │   │   │┌──●─┐│    3.3V   │
   5V  GND              5V  GND  ││ R1 ││      │    │
                                 │└──●─┘│   ┌──●─┐  │ 3.3V
                      ┌──────────┴───┘  │   │ R2 │  │   │
                      │                 │   └──●─┘  │┌──●─┐
                      │                 ├──────┘    ││ R3 │
                      │                 │           │└──●─┘
                      │                 │           ├───┘
                      │                 │           │
                      │                 │           │
                      │                 │           │
                      │                 │           │
 PUMP_INPUMP_OUT      │     GND      ┌──┘  GND      │     GND      5V     GND
    │      │          │      │    ┌──●──┐   │       │      │        │      │
 ┌──●─┐ ┌──●─┐     ┌──●──┐┌──●──┐ │ TB3 │┌──●──┐ ┌──●──┐┌──●──┐  ┌──●──┐┌──●──┐
 │ J1 │ │ J2 │     │ TB1 ││ TB2 │ └──●──┘│ TB4 │ │ TB5 ││ TB6 │  │ TB7 ││ TB8 │
 └──●─┘ └──●─┘     └──●──┘└──●──┘    │   └──●──┘ └──●──┘└──●──┘  └──●──┘└──●──┘
    │      │          │┌────┐│       │┌────┐│       │┌────┐│        │      │
PUMP_IN’PUMP_OUT’     └● N1 ●┘       └● N2 ●┘       └● N3 ●┘       5V’   GND'
                       └────┘         └────┘         └────┘
```
