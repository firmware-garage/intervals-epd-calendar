# garmin-epd (legacy name) — Intervals.icu e-paper calendar

A daily Intervals.icu + calendar display for a desk or wall. Built
for VS Code + PlatformIO. The project, device, and Worker names
still say "garmin" from the previous data source; they are kept so
existing device settings and the deployed Worker URL keep working.

> This project has pulled from Strava, then Garmin. It now uses
> Intervals.icu (see "Intervals.icu setup" below). The display,
> calendar, and web preview are unchanged — the data source and
> the stats period changed.

**Hardware:** DFRobot FireBeetle 2 ESP32-E + 7.5" e-paper (800×480, black/white) + DESPI-C02 adapter, powered by 3× AA batteries.

**What it shows, twice a day — at midnight, and at 4 PM (configurable):**
- Left: a generic month calendar, Sunday start, today highlighted, with the date and day of week in the header
- Right: the **previous completed Monday–Sunday week** (miles) — total distance, total time, elevation, plus current YTD distance. Monday morning it rolls to the week that just ended and then holds those numbers all week, so weekend mileage stays on display instead of resetting to a near-empty current week.
- Cycling focus for that same previous week: max power, hours in Zone 2, avg power, longest ride
- Donut chart of **time by sport** for that week (moving time, not distance) — Swim / Ride / Run / Other. Slices with no time that week are hidden, so a ride-only week shows a single ring.
- Calendar activity dots and YTD distance still include the current day; only the weekly stats are last week.

![Sample layout](docs/sample-layout.webp)

Sample week in the image: Cycling 6h 15m / 118.4 mi (64%), Running 2h 20m / 15.2 mi (24%), Swimming 1h 10m / 2.1 mi (12%). Total 9h 45m / 135.7 mi, max power 864 W, 3.9 h in Zone 2.

## Hardware

| Part | Notes |
|---|---|
| DFRobot FireBeetle 2 ESP32-E (DFR0654) | Low-power board, USB-C. ~14 µA in deep sleep, ~83 mA for ~15 s while awake. Do not substitute a generic DevKit — its USB chip + LED + regulator idle at 5–10 mA and will drain AA batteries in weeks. |
| Waveshare 7.5" e-paper V2, 800×480, black/white | Or Good Display GDEY075T7, same panel. Skip red / 7-color panels: slower refresh, more battery. |
| DESPI-C02 adapter | Set the RESE switch to **0.47**. Waveshare HAT rev 2.2 / 2.3 is not recommended for this build. |
| 3× AA holder + Schottky diode (1N5819) | 3× alkaline = 4.5 V into the FireBeetle VIN pin; the onboard regulator makes 3.3 V. The diode is optional but recommended — see Power below. |
| Jumper wires | 8 wires for the display. |

### Wiring — DESPI-C02 to FireBeetle 2 ESP32-E

| DESPI-C02 | FireBeetle 2 ESP32-E |
|---|---|
| BUSY | GPIO 14 |
| RES | GPIO 21 |
| D/C | GPIO 22 |
| CS | GPIO 13 |
| SCK | GPIO 18 |
| SDI (MOSI) | GPIO 23 |
| GND | GND |
| 3.3V | 3V3 |

The panel itself connects to the DESPI-C02 with its flat ribbon cable. The pins above are the defaults in `include/config.h` and `src/main.cpp` — if you wire differently, change them there.

Full notes in [docs/wiring.md](docs/wiring.md).

### Low-power setup — do this

1. **Cut the FireBeetle low-power pad.** On the FireBeetle 2 ESP32-E there is a thin trace labelled for low power. Cut it with a knife. This disconnects the RGB LED from battery power and drops sleep current by ~500 µA, to ~13 µA. After the cut the LED only runs on USB power.
2. **No other LEDs.** Do not add a power LED. The e-paper keeps its image with no power at all, so there is nothing to indicate.
3. **Hibernate before sleep.** The firmware calls `display.hibernate()` before `esp_deep_sleep_start()`. Do not remove that.

## Power — 3× AA into VIN

3× AA alkaline in series is 4.5 V, about 2500 mAh. Feed it straight to the FireBeetle **VIN** pin and let the onboard regulator do the job — no external buck needed. The onboard regulator is an RT9080 LDO with about 2 µA quiescent current and 0.31 V dropout at 600 mA, and VIN accepts 3.3–5.5 V, so 4.5 V is comfortably inside it.

```
3× AA (4.5 V) ──> Schottky diode ──> FireBeetle VIN + GND
                                     (onboard LDO → 3.3 V)
                                     3V3 pin → DESPI-C02
```

**Do not feed 4.5 V straight into the FireBeetle 3V3 pin.** 3V3 is the regulator's output, not an input — 4.5 V there will damage the board. VIN is the input.

**Schottky diode (recommended):** a 1N5819 (through-hole) or SS14 (SMD) in series with the pack, anode to the pack's + lead, cathode to VIN. Its job is to block USB 5 V from backfeeding into the alkaline cells — see the warning below. It drops ~0.2–0.3 V at wake currents and ~0.1 V in sleep, so the pack reads ~4.2 V at VIN when fresh, and the dropout floor moves from ~3.5 V pack to ~3.8 V pack, costing a little runtime. The alternative is a slide switch in the battery lead instead of the diode: zero voltage drop, but you have to remember to switch it off before plugging in USB.

**⚠ USB + battery warning:** never plug USB in while the AA pack is connected unless the diode is fitted. USB is 5 V and the pack is 4.5 V, so without the diode USB can push current backwards into the alkaline cells. Alkalines are not rechargeable — charging current can make them leak, heat up, or rupture. With the diode fitted, USB and battery can coexist (USB wins, the diode blocks reverse current), but the simplest safe rule is still to disconnect the pack whenever you flash over USB. Also never use 4× AA: four fresh cells are 6 V, over the 5.5 V VIN limit.

**Alternative — external buck:** a low-quiescent buck converter (quiescent < 10 µA, e.g. a Pololu 3.3 V step-down) from the pack to the FireBeetle 3V3 pin works too, and wastes less power as heat while awake. It has the same ~3.5 V pack dropout floor as the LDO, so usable capacity is about the same. The VIN route above is simpler and needs one less part, which is why it is the primary plan.

Rough budget, twice-daily refresh:
- Sleep: ~15–20 µA total (ESP32 ~13 µA + LDO ~2 µA + hibernated panel) ≈ 0.5 mAh/day
- Wake: ~25 s at ~100 mA for Wi-Fi + Intervals.icu relay + full refresh ≈ 0.7 mAh per refresh, twice a day ≈ 1.4 mAh/day
- Total: ~2.0 mAh/day

In practice, with self-discharge, cold, and Wi-Fi retries, expect 2–3 years on a set of alkalines. For reference, the same board + panel on 4× AAA (about 6.6 Wh, roughly half the usable energy of 3× AA) runs about 2 years, so 3× AA at ~1.5× the usable energy lasting longer is consistent. Lithium AAs hold their voltage flatter than alkalines and do better in the cold, if you want the best case.

There is no battery-percentage readout in this build, by design: the regulator holds 3.3 V constant until the AAs are nearly dead, so a voltage reading would read “full” until it suddenly is not.

## Setup — VS Code + PlatformIO

1. Install [VS Code](https://code.visualstudio.com/) and the **PlatformIO IDE** extension.
2. Clone / download this repo and open the folder in VS Code.
3. There is no secrets file to fill in — Wi-Fi, the Worker URL + relay token, timezone and refresh hour are entered on the device's web setup page after flashing (see "First-time setup" below). Do not create a `secrets.h`: the firmware does not read one. The Intervals.icu key is a Cloudflare Worker secret (see "Intervals.icu setup").
4. Plug the FireBeetle in over USB-C.
5. In VS Code: **PlatformIO: Upload** (or `pio run -t upload` in the terminal).
6. Open the serial monitor at 115200. On first boot the board has no settings yet, so it comes up in setup mode (see below) instead of fetching. Once set up, on success the display draws, then the board deep sleeps until the next scheduled refresh (midnight or the second refresh hour). On failure it draws an error box and retries in 1 hour.

If the upload fails while the board is asleep, hold **BOOT**, tap **RST**, release BOOT, then upload again.

## First-time setup — web setup page

No Wi-Fi password, Worker URL, relay token, or other setting is
hard-coded into the firmware. Settings are stored in Preferences
(NVS) on the device and entered on a web page served by the ESP32
itself — the same pattern as the Portal e-ink calendar (plug in USB,
the access point comes up, open the page). The Intervals.icu key itself is
not entered here at all — it lives only as a secret on the
Cloudflare Worker (see "Intervals.icu setup" below).

**First boot (no settings stored yet):**
1. Flash the firmware and power the board over USB.
2. The board starts its open Wi-Fi access point **`garmin-epd`** and serves the setup page instead of fetching Intervals.icu data. The e-paper (if attached) shows a "No setup yet" message.
3. On a phone or laptop, join the Wi-Fi network **garmin-epd** (no password).
4. Open **http://192.168.4.1/setup** in a browser (the preview page at `/` redirects there in setup mode).
5. Enter the settings and press **Save settings**. The device reboots and fetches Intervals.icu data through the Worker.

**Fields on the setup page (`/setup`):**

| Field | What it is | Default |
|---|---|---|
| Wi-Fi SSID | Your home Wi-Fi network name | — (required) |
| Wi-Fi password | Your home Wi-Fi password | — (required; stored, never shown back) |
| Cloudflare Worker URL | Full /activities URL from the deployed Worker, e.g. `https://garmin-proxy.<your-subdomain>.workers.dev/activities` | — (required) |
| Relay token | The same RELAY_TOKEN secret set on the Worker | — (required; stored, never shown back) |
| Timezone | POSIX TZ string, e.g. `CST6CDT,M3.2.0,M11.1.0` for America/Chicago | America/Chicago |
| Second refresh hour (0–23) | Evening refresh hour; see "Refresh schedule" below | 16 (4 PM) |

The Wi-Fi password and relay token fields are always blank in the
form — blank means "keep the saved value" — and neither is ever
printed to Serial or shown on the preview page. Only the SSID,
Worker URL, timezone and refresh hour are prefilled.

**Changing settings later:** after setup the device is in station
mode only — there is no access point. Stay on your home Wi-Fi and
open the preview at **http://&lt;mdns-name&gt;.local/** (the mDNS
name is `garmin-epd-` plus the low 16 bits of the chip ID in hex,
e.g. `garmin-epd-a1b2`, printed on Serial at boot), or at the DHCP
IP printed on Serial, then use the **Setup** link, or go straight
to `http://<mdns-name>.local/setup`. In normal battery mode the
web server is not up, so use preview mode (USB power) to change
settings. The setup page also has a **Forget saved settings**
button, which clears Preferences and reboots back into setup mode
(access point at 192.168.4.1 again).

**No button-hold trigger:** holding BOOT (GPIO0) at reset puts the
chip into the ROM download bootloader, so the sketch never runs —
a button hold cannot open setup. The triggers are: missing
credentials at boot, the Setup link / `/setup` route while the
preview is up, and "Forget saved settings".

**Refresh schedule:** the display refreshes twice a day — at
**midnight** (fixed; Monday midnight rolls the stats panel to the
week that just ended) and at the **second refresh hour** (default
16:00, set on the setup page). The second refresh updates calendar
dots, YTD, and any late syncs or edits to last week; it does not
pull current-week activities into the weekly stats.
In battery mode the device deep-sleeps between refreshes, waking for
whichever comes next. In preview mode, which stays awake, it checks
the clock every 30 seconds and re-fetches at those times, as well as
on manual Refresh. Setting the second hour to 0 means midnight only
— one refresh a day.

**More than one device on the same home Wi-Fi:** on the home
network each device is a normal DHCP client (no fixed IP), each
keeps its own Preferences, and the Worker relay is stateless per
request, so two devices pulling the same Intervals.icu account
just make duplicate reads. Each device also gets
its own mDNS name (`garmin-epd-` + chip ID, see below), so they
do not collide on the network. The only shared identifier is the
setup-mode access point: every device in setup broadcasts the
same SSID **`garmin-epd`** at 192.168.4.1, so set up one device at a
time — if two are in setup at once, a phone joining `garmin-epd`
may land on either one.

## Web preview — no e-paper needed

With `WEB_PREVIEW_ENABLED` set to 1 in `include/config.h` (the default), the ESP32 serves the display as a web page on your home Wi-Fi, in station mode only (no access point after setup):

1. Flash the firmware, power over USB, and wait for it to join your home Wi-Fi (settings already saved from first-time setup).
2. Stay on your home Wi-Fi — do not join any ESP32 network.
3. Open **http://&lt;mdns-name&gt;.local/** in a browser, e.g. `http://garmin-epd-a1b2.local/`. The exact name is printed on Serial at boot, along with the DHCP IP, which works as a fallback if `.local` does not resolve on your computer.

The page shows the exact 800×480 image the e-paper panel would show, at native size — 1:1 pixels, no scaling — served as a 1-bit BMP (`/display.bmp`). A **Refresh from Intervals.icu** link re-fetches the data and redraws it, and a **Setup** link opens the setup page. In preview mode the display also re-fetches by itself at the scheduled refresh times (midnight and the second refresh hour), not only on manual Refresh.

How it works: all the drawing code in `src/main.cpp` now takes an `Adafruit_GFX &`, so `drawFrame()` draws the same frame once to the e-paper and once to an in-memory `GFXcanvas1` (800×480, 1-bit). The web server streams that canvas as a BMP. The e-paper path is unchanged.

Notes:
- Preview mode stays awake to serve the page, so it does **not** deep sleep. Use USB power, not the 3× AA pack, while previewing.
- With no panel attached, the e-paper is skipped in preview mode (`WEB_PREVIEW_DRAW_EPAPER` is 0 by default) — e-paper init can stall on the BUSY pin with nothing connected. Once the panel is wired, set it to 1 if you want both the panel and the web page, or set `WEB_PREVIEW_ENABLED` to 0 for normal battery-powered daily operation.
- The ESP32 is in station mode only in preview (no access point after setup). The access point at 192.168.4.1, SSID `garmin-epd`, exists only in setup mode, when no credentials are stored yet. AP+STA mode was removed in favour of station-only. The mDNS name is unique per device (`garmin-epd-` + chip ID), so multiple devices on the same home Wi-Fi do not collide.

## ESP32-S3 Supermini build

The FireBeetle build above is the battery build. The same code also builds for an ESP32-S3 Supermini, as a USB-powered preview / development board — it is **not** a drop-in swap:

```bash
pio run -e esp32s3_supermini
pio run -t upload -e esp32s3_supermini
```

What changes in the `esp32s3_supermini` env (see `platformio.ini` and `include/config.h`):

- **Board:** there is no official Supermini board in PlatformIO, so it uses `esp32-s3-devkitc-1`. Assumes the common ESP32-S3FH4R2 board: 4 MB flash, 2 MB QSPI PSRAM. Check your chip marking if yours differs.
- **Pins:** the FireBeetle pins do not exist on the Supermini headers. Only GPIO 1–13, 43, and 44 are on the headers; 14, 18, and 21 are back solder pads, and 22/23 are not broken out at all. The S3 wiring uses header pins only, on the default SPI bus:

| DESPI-C02 | ESP32-S3 Supermini |
|---|---|
| BUSY | GPIO 5 |
| RES | GPIO 4 |
| D/C | GPIO 2 |
| CS | GPIO 10 |
| SCK | GPIO 12 |
| SDI (MOSI) | GPIO 11 |
| GND | GND |
| 3.3V | 3V3 |

- **USB serial:** `ARDUINO_USB_CDC_ON_BOOT=1` and `ARDUINO_USB_MODE=1` are set, and setup waits 2 s after `Serial.begin()`. The S3 has native USB, so without CDC on boot the serial monitor stays blank. If the board does not appear, hold BOOT, tap RST, release BOOT, then upload again.
- **Power:** treat the Supermini as USB-powered only. It has an RGB LED on GPIO48 and no low-power pad to cut, so it will not match the FireBeetle's AA battery life in daily deep-sleep mode. The web preview mode (staying awake on home Wi-Fi, at http://&lt;mdns-name&gt;.local/) is the natural fit for it.
- **Partitions:** the `esp32-s3-devkitc-1` board defaults to an 8 MB partition table, which does not fit a 4 MB Supermini — the bootloader rejects it with `partition 3 invalid - offset 0x340000 size 0x330000 exceeds flash chip size 0x400000` and reboots in a loop. This env sets `board_build.partitions = max_app_4MB.csv` (single app partition, no OTA / spiffs) to fix that. Do not use `default.csv` either: its app slots are only 0x140000 each and this firmware is already about 1.16 MB.

Check your own board's silkscreen first — "Supermini" is a generic third-party format, and flash, PSRAM, LED, and regulator details vary by seller.

## Portal hardware test build

A third env, `ezsbc_portal`, runs the same firmware on the Portal calendar hardware (ezsbc ESP32 + GDEW075T7 panel + driver board + 4x AAA), to validate the printed frame with that panel, adapter, and power setup at the same time. It is a test build, not the daily build:

```bash
pio run -e ezsbc_portal
pio run -t upload -e ezsbc_portal
```

What changes in the `ezsbc_portal` env (see `platformio.ini` and `include/config.h`):

- **Board:** `esp32dev` with `huge_app.csv` partitions, as in the Portal project. Same ESP32 chip family as the FireBeetle env.
- **Panel:** the Portal panel is the older GDEW075T7 (EK79655), so this env uses the `GxEPD2_750_T7` driver instead of the GDEY075T7 one.
- **Pins:** the Portal wiring, not the FireBeetle wiring:

| DESPI-C02 | ezsbc ESP32 (Portal) |
|---|---|
| BUSY | GPIO 27 |
| RES | GPIO 33 |
| D/C | GPIO 23 |
| CS | GPIO 15 |
| SCK | GPIO 14 |
| SDI (MOSI) | GPIO 13 |
| GND | GND |
| 3.3V | 3V3 |

- **Panel power:** the Portal driver board (Rev2.3) gates panel power on GPIO 32. The firmware drives it HIGH before display init and LOW after hibernate, mirroring the Portal firmware.
- **Preview:** `WEB_PREVIEW_DRAW_EPAPER` is 1 for this env, so the panel draws in preview mode while the web page stays up over USB. For battery-mode testing on this board, set `WEB_PREVIEW_ENABLED` to 0 in `include/config.h`.
- **Frame:** the printable frame is the rushabhcodes `usb-c-e-paper-display` enclosure on tscircuit (182.2 x 137.2 x 18.0 mm + 15° cradle), cloned with `tsci clone rushabhcodes/usb-c-e-paper-display`. It was built for a different controller board and has not been printed or fitted yet — first print is a test fit. The glass pocket and flex return already match this panel; the carrier posts and USB cutout are for the other board. A tripod mount off the back is a post-print fabrication job. The 4x AAA pack does not fit inside the 18 mm frame — wire it in externally for the test.

Flashing this env wipes the Portal firmware. Re-flash the Portal repo to restore it. Battery-life results on the ezsbc board do not transfer to the FireBeetle build — its sleep current is different.

## Intervals.icu setup

The data source is Intervals.icu. The ESP32 does not call it
directly, even though Intervals.icu accepts TLS 1.2: a personal
Intervals.icu API key has full account access, so it does not
belong on the ESP32 or on its local HTTP setup page. The existing
Cloudflare Worker (`garmin-proxy`, legacy name) holds the key as
its `INTERVALS_API_KEY` secret and returns only the normalized
activity fields this display needs. The ESP32 authenticates to the
Worker with the relay token already saved in its setup.

1. In Intervals.icu, open **Settings** and copy the personal API
   key from the developer/API section. Treat it like a password.
2. Optional check on your computer first:
   ```bash
   python3 scripts/check_intervals.py
   ```
   Paste the key when prompted. It prints the previous Mon–Sun
   week as the display will see it. The key is not written to disk.
3. Update the Worker following `worker/README.md`: add the
   `INTERVALS_API_KEY` secret to the existing `garmin-proxy`
   Worker, paste in the new `worker/src/index.js`, and deploy.
   Leave `RELAY_TOKEN` unchanged unless rotating it in both places.
   Do not use `npx wrangler deploy` from `worker/` as checked in —
   `wrangler.toml` names a different Worker (`garmin-epd-relay`).
4. Flash the updated firmware. The Worker URL and relay token
   already saved on the device stay valid; no setup-page change is
   needed.
5. After the new source is verified, the old `GARMIN_API_KEY`
   Worker secret can be deleted. Nothing reads it.

### How the numbers are computed

- **Stats week:** the previous completed Monday–Sunday week,
  local dates, computed on-device from NTP time. On Monday Dec 14,
  2026 the panel shows Mon Dec 7–Sun Dec 13; it holds that range
  until Monday Dec 21. The left calendar stays Sunday–Saturday.
- **Calendar dots / YTD:** current month through today for dots;
  Jan 1 through today for YTD distance. Those still move during
  the current week.
- **Fetch range:** the Worker is asked for the union of the
  current month and the stats week, so a stats week crossing a
  month or year boundary still works. Activities outside the
  stats week are used for dots only.
- **Total distance / time / elevation:** summed over the stats
  week from Intervals.icu `distance` (metres), `moving_time`
  (seconds, falling back to `elapsed_time`), and
  `total_elevation_gain` (metres).
- **Max power:** actual best 1-second watts in the stats week,
  from Intervals.icu `activity-power-curves.json` with `secs=1`.
  Not `icu_pm_p_max` — that is a modelled Pmax, not a recorded peak.
- **Avg power:** `icu_average_watts`, weighted by recording time.
- **Zone 2 time:** the `Z2` entry in each ride's
  `icu_zone_times`, using the power zones configured in
  Intervals.icu. Set FTP/zones there; Garmin's zones no longer
  matter to this display.
- **Measured power only:** average/max/Zone 2 are reported only
  for activities with `device_watts: true`. Estimated power shows
  as `--` rather than masquerading as power-meter data.
- **Donut:** by moving time per sport, not distance. Sport mapping
  from Intervals.icu `type`: Ride / VirtualRide /
  MountainBikeRide / GravelRide / EBikeRide / EMountainBikeRide /
  TrackRide / TrackCycling / Cyclocross / Handcycle / Velomobile
  → Ride, Run / TrailRun / VirtualRun → Run, Swim /
  OpenWaterSwim / VirtualSwim → Swim, everything else → Other.
- **Calls:** the ESP32 makes two calls per wake to the Worker
  (`/activities`, `/ytd`). The Worker makes two or three
  Intervals.icu calls: activities, 1-second power curves for the
  stats week, and YTD activities. Athlete id `0` means the key
  owner, so no athlete ID is configured anywhere.

## Changing things

- **Units:** miles / feet / watts are in `include/config.h` and the labels in `src/main.cpp`. Change both together.
- **Stats period:** previous completed Mon–Sun week, computed in `previousWeekStartTm()` / `previousWeekEndTm()` in `src/main.cpp`. The calendar grid's Sunday start is separate, in `drawCalendar()`.
- **Refresh schedule:** midnight (fixed) plus a second refresh hour, default 16 (4 PM), set on the setup page (`/setup`) and stored in Preferences. `DEFAULT_SECOND_REFRESH_HOUR` in `include/config.h` is only the default used before the device has been set up. In battery mode the device sleeps until the next of the two times after each successful refresh.
- **Panel variant:** if your panel is the older GDEW075T7 (EK79655), change the driver in `src/main.cpp` from `GxEPD2_750_GDEY075T7` to `GxEPD2_750_T7` and rebuild.
- **Layout:** `drawHeader()`, `drawCalendar()`, and `drawStatsAndPie()` in `src/main.cpp` own the 800×480 layout. The sample image in `docs/sample-layout.webp` is the target to match.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Display stays blank / white | Wiring, or DESPI-C02 RESE switch not on 0.47. Check BUSY is wired — the driver waits on it. |
| “WiFi failed” on serial | SSID / password saved on the setup page (Preferences), or 5 GHz-only network (ESP32 is 2.4 GHz only). |
| “Intervals.icu key invalid” | The `INTERVALS_API_KEY` secret on the `garmin-proxy` Worker is missing or wrong. Fix it in Cloudflare (see `worker/README.md`) and redeploy the Worker code. No ESP32 change. |
| “Relay token rejected - check Setup” | The relay token on the setup page does not match the Worker's RELAY_TOKEN secret. Make them match in Cloudflare and Setup. |
| “Intervals relay failed” | The Worker call failed for another reason. Check the serial log for the HTTP code, and test the Worker directly with curl (see `worker/README.md`). A 502 from the Worker means Intervals.icu's side failed. |
| “Intervals parse failed” | The Worker returned something the ESP32 could not parse. Check the serial log and the Worker `/activities` response. |
| Totals look low / empty week | The stats panel is last Mon–Sun, not the current week — check the date range heading the panel. Activities that have not synced into Intervals.icu are not in the API at all. |
| Z2 shows `--` | No measured power (`device_watts`) on last week's rides, or no power zones/FTP set in Intervals.icu. Zone 2 here uses Intervals.icu zones. |
| Upload fails | Board is in deep sleep. Hold BOOT, tap RST, release BOOT, upload. |
| Short battery life | Generic DevKit, an added LED, or a regulator with high quiescent current. See Power above. |

## Files

```
platformio.ini            PlatformIO + VS Code project (FireBeetle 2 ESP32-E)
src/main.cpp              All firmware: Wi-Fi, NTP, Intervals.icu relay, calendar, donut, sleep, web preview
include/config.h          Pins, timezone, refresh hour, Intervals.icu notes, web preview (no secrets)
include/secrets.h.example Note only: secrets.h is gone — settings live in Preferences, entered on the setup page
scripts/check_intervals.py  Intervals.icu key check + previous-week preview
worker/                   Cloudflare Worker relay (src/index.js, index.test.mjs, wrangler.toml, README.md)
docs/sample-layout.webp   Target layout, sample week
docs/wiring.md            Wiring + low-power notes
```

## License

MIT — see [LICENSE](LICENSE).
