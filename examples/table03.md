| Signal | N1 | TB1 | TB2 | R1 | MCU   |
|--------|----|-----|-----|----|-------|
| TPO    |    | x   |     | x  | GPIO8 |
| TPO'   | x  | x   |     |    |       |
| °3.3V  |    |     |     | x  | 3v3   |
| °GND   |    |     | x   |    | GND   |
| GND'   | x  |     | x   |    |       |

NOTES: ° = floating rail

Pass-through / board-edge bridges:
  A component that connects net FOO and FOO' (prime) is a terminal block / jack.
  Unprimed side faces the on-board circuit; primed side faces off-board loads.
  Example: TB1 bridges TPO↔TPO'; TB2 bridges GND↔GND'; N1 is the off-board load.
