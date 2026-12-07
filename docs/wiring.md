# Wiring

## Parts

- DFRobot FireBeetle 2 ESP32-E (DFR0654), with headers if you want a solder-free build
- Waveshare 7.5" e-paper V2 (800×480, B/W) or Good Display GDEY075T7
- DESPI-C02 adapter board
- 3× AA battery holder
- Schottky diode, 1N5819 (through-hole) or SS14 (SMD) — recommended, see Power
- 8× female-to-female jumper wires
- Optional alternative: low-quiescent 3.3 V buck converter (quiescent < 10 µA)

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

## Power — 3× AA into VIN (primary plan)

```
3× AA (4.5 V) ──> Schottky diode ──> FireBeetle VIN + GND
                                     (onboard LDO → 3.3 V)
                                     3V3 pin → DESPI-C02
```

Feed the pack straight to the FireBeetle **VIN** pin. The onboard regulator is an RT9080 LDO (about 2 µA quiescent, 0.31 V dropout at 600 mA), and VIN accepts 3.3–5.5 V, so 4.5 V fresh is comfortably inside it. No external buck is needed. The DESPI-C02 takes its 3.3 V from the FireBeetle 3V3 pin as in the table above.

- Do not connect 4.5 V to the FireBeetle 3V3 pin directly. 3V3 is the regulator's output, not an input.
- Do not power the DESPI-C02 from 5 V. It is a 3.3 V part.
- Never use 4× AA: four fresh cells are 6 V, over the 5.5 V VIN limit.
- The FireBeetle's JST LiPo connector is not used in this build. Leave it empty.
- JST-PH 2.0 polarity is not standardised on all batteries — not relevant here since no LiPo is used, but check polarity if you ever switch to one.

### Schottky diode (recommended)

A 1N5819 or SS14 in series with the pack: anode to the pack's + lead, cathode to VIN. It blocks USB 5 V from backfeeding into the alkaline cells (see the warning below). It drops ~0.2–0.3 V at wake currents and ~0.1 V in sleep, so the pack reads ~4.2 V at VIN when fresh and the dropout floor moves from ~3.5 V pack to ~3.8 V pack — a small runtime cost for the protection. The alternative is a slide switch in the battery lead instead of the diode: zero voltage drop, but you have to remember to switch it off before plugging in USB.

### ⚠ USB + battery warning

Never plug USB in while the AA pack is connected unless the diode is fitted. USB is 5 V and the pack is 4.5 V, so without the diode USB can push current backwards into the alkaline cells. Alkalines are not rechargeable — charging current can make them leak, heat up, or rupture. With the diode fitted, USB and battery can coexist (USB wins, the diode blocks reverse current), but the simplest safe rule is still to disconnect the pack whenever you flash over USB.

### Alternative — external buck

A low-quiescent buck converter (quiescent < 10 µA) from the pack to the FireBeetle 3V3 pin also works and wastes less power as heat while awake. It has the same ~3.5 V pack dropout floor as the onboard LDO, so usable capacity is about the same. The VIN route above is the primary plan because it is simpler and needs one less part.

## Low-power checklist

- [ ] Cut the FireBeetle low-power pad (disconnects the RGB LED on battery, ~500 µA saved, sleep ~13 µA)
- [ ] No power LED added
- [ ] Schottky diode fitted in the battery lead (or a switch, switched off before USB)
- [ ] Pack disconnected whenever USB is plugged in (unless the diode is fitted)
- [ ] If using the buck alternative instead of VIN: buck quiescent current < 10 µA
- [ ] `display.hibernate()` is called before deep sleep (already in `src/main.cpp`)
- [ ] Panel is the B/W version, not red or 7-color (slower refresh = more wake time)
