# Fixture for issue 011 — crowded S-wall pin labels

Source: local `ephemera/table05_art_default01.md` (promoted excerpt).

## Before

ADS1115 S wall: labels run together (`AIN0AIN1`) with no inter-label pad.

```
  │ ESP32-C3 │        │      ADS1115      │
  │       5V ●─5V     │AIN3 AIN0AIN1 AIN2 │
```

## After (geometry pack)

```
  │ ESP32-C3 │        │      ADS1115      │
  │       5V ●─5V     │AIN3 AIN0 AIN1 AIN2│
```
