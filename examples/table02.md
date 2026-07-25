| Signal     | ESP32-C3 | ADS1115 | ZMCT103C | RELAY |
|------------|----------|---------|----------|-------|
| I2C DATA   | GPIO8    | SDA     |          |       |
| I2C CLOCK  | GPIO9    | SCL     |          |       |
| I2C ADDR   | GPIO4    | ADDR    |          |       |
| °TPO       |          | AIN0    |          |       |
| °TPU       |          | AIN1    |          |       |
| °AMB       |          | AIN2    |          |       |
| CURRENT    |          | AIN3    | OUT      |       |
| RELAY_CMD  | GPIO3    |         |          | IN    |
| °PUMP_IN   |          |         |          | NO    |
| °PUMP_OUT  |          |         |          | COM   |
| °3.3V      | 3V3      | VDD     |          |       |
| °5V        |          |         | 5V       | 5V    |
| °GND       | GND      | GND     | GND      | GND   |

NOTES: ° = floating rail
Abbreviations:
  ESP32-C3 ≝ "ESP32-C3 SuperMini (or board of record)"
  ADS1115  ≝ "ADS1115 4-ch I2C ADC breakout"
  ZMCT103C ≝ "ZMCT103C current-sensor module"
  RELAY    ≝ "1-ch relay module (IN active per module datasheet)"
  TPO      ≝ "NTC channel: pump outlet (front-end not expanded)"
  TPU      ≝ "NTC channel: pump / unit (front-end not expanded)"
  AMB      ≝ "NTC channel: ambient (front-end not expanded)"
  PUMP_IN  ≝ "Relay NO toward load/TB (mains path deferred)"
  PUMP_OUT ≝ "Relay COM toward load/TB (mains path deferred)"

