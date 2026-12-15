# Wiring

## Parts

- DFRobot FireBeetle 2 ESP32-E (DFR0654), with headers if you want a solder-free build
- Waveshare 7.5" e-paper V2 (800×480, B/W) or Good Display GDEY075T7
- DESPI-C02 adapter board
- LiPo cell, PL 905090 class, protected, JST-PH2.0 lead (Allard case)
- 2× 1 MΩ resistors + 100 nF capacitor (USB-sense divider, see Power)
- 8× female-to-female jumper wires

## DESPI-C02 to FireBeetle 2 ESP32-E

| DESPI-C02 | FireBeetle 2 ESP32-E | Notes |
|---|---|---|
| BUSY | GPIO 14 | Required — the driver waits on BUSY between commands |
| RES | GPIO 21 | Reset |
| D/C | GPIO 22 | Data / Command |
| CS | GPIO 13 | Chip select |
| SCK | GPIO 18 | SPI clock |
| SDI | GPIO 23 | SPI MOSI |
| GND | GND | Common ground |
| 3.3V | 3V3 | From the buck converter, not from USB while on battery |

The e-paper panel connects to the DESPI-C02 with its flat ribbon cable.
Lift the black lever on the connector, slide the ribbon in, press the lever down firmly.

**DESPI-C02 switch: set RESE to 0.47.** The display will not work without this.

If you use a Waveshare HAT instead (not recommended): Display Config to **B**, Interface Config to **0**. Rev 2.3 has an extra PWR pin — connect it to 3.3 V.

## Power — LiPo + USB-C charging (Allard case)

LiPo cell on the FireBeetle JST-PH2.0 socket; the onboard TP4056 charges it through USB-C. DESPI-C02 takes 3.3 V from the FireBeetle 3V3 pin.

- Check JST polarity against the board markings before plugging the cell in; use a protected cell.
- LiPo to the JST socket only — never to VIN/VCC, never 4.2 V into the 3V3 pin.
- Do not power the DESPI-C02 from 5 V. It is a 3.3 V part.
- Do not charge a puffy or damaged cell.

### USB-sense divider (web preview follows the plug)

```
VCC
 |
 1M
 |
 +---- GPIO33
 |       |
 1M    100nF
 |       |
GND     GND
```

VCC is ~4.7 V on USB, ≤4.2 V on LiPo. Firmware (`WEB_PREVIEW_MODE_AUTO`) senses it by ADC at boot/wake and polls it while previewing: USB present stays awake with web preview, unplugging returns to deep sleep, plugging in while asleep only charges (reset to enter preview). See README "USB sense".

## Low-power checklist

- [ ] Cut the FireBeetle low-power pad (disconnects the RGB LED on battery, ~500 µA saved, sleep ~13 µA)
- [ ] No power LED added
- [ ] LiPo JST polarity checked against board markings
- [ ] USB-sense divider fitted (1M / 1M / 100 nF into GPIO33)
- [ ] `display.hibernate()` is called before deep sleep (already in `src/main.cpp`)
- [ ] Panel is the B/W version, not red or 7-color (slower refresh = more wake time)
