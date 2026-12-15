#pragma once
// intervals-epd — shared config, no secrets in this file.
// Settings (Wi-Fi, Worker URL + relay token, timezone, second
// refresh hour) live in Preferences (NVS) and are entered on the web
// setup page at http://192.168.4.1/setup. There is no secrets.h
// file. The Intervals.icu key lives only as a Worker secret.

// ---------- Display ----------
// 7.5" 800x480 B/W. GDEY075T7 driver covers both the Good Display
// GDEY075T7 and the Waveshare 7.5" V2 (same UC8179 panel).
// If your panel is the older GDEW075T7 (EK79655), change the driver in
// src/main.cpp to GxEPD2_750_T7 and rebuild.
#define DISPLAY_WIDTH 800
#define DISPLAY_HEIGHT 480

// DESPI-C02 wiring depends on the board (see platformio.ini envs).
// FireBeetle 2 ESP32-E (default):
//   DESPI-C02 BUSY -> GPIO 14
//   DESPI-C02 RES  -> GPIO 21
//   DESPI-C02 D/C  -> GPIO 22
//   DESPI-C02 CS   -> GPIO 13
//   DESPI-C02 SCK  -> GPIO 18
//   DESPI-C02 SDI  -> GPIO 23 (MOSI)
//   DESPI-C02 GND  -> GND
//   DESPI-C02 3.3V -> 3V3
//   DESPI-C02 RESE switch -> 0.47
//
// ESP32-S3 Supermini (BOARD_ESP32S3_SUPERMINI, env esp32s3_supermini):
//   The FireBeetle pins do not exist on the Supermini headers — only
//   GPIO 1-13, 43 and 44 are on the headers; 14, 18 and 21 are back
//   solder pads, and 22/23 are not broken out at all. This remap uses
//   header pins only, on the default FSPI bus (SCK 12, MOSI 11, SS 10):
//   DESPI-C02 BUSY -> GPIO 5
//   DESPI-C02 RES  -> GPIO 4
//   DESPI-C02 D/C  -> GPIO 2
//   DESPI-C02 CS   -> GPIO 10
//   DESPI-C02 SCK  -> GPIO 12
//   DESPI-C02 SDI  -> GPIO 11 (MOSI)
//   DESPI-C02 GND  -> GND
//   DESPI-C02 3.3V -> 3V3
//   DESPI-C02 RESE switch -> 0.47
//   All of these are safe, non-strapping header pins. Check your own
//   board's silkscreen first — "Supermini" is a generic third-party
//   format, not an official Espressif board, and variants differ.
//
// ezsbc ESP32, Portal calendar hardware (BOARD_EZSBC_PORTAL, env
// ezsbc_portal) — test build for validating the printed frame with
// the Portal panel + adapter + ezsbc + 4x AAA. Panel is the older
// GDEW075T7 (EK79655), so main.cpp uses the GxEPD2_750_T7 driver
// for this env. Pins are the Portal firmware's (HSPI in that code;
// here they are passed to the default SPI bus, which the ESP32
// GPIO matrix allows):
//   DESPI-C02 BUSY -> GPIO 27
//   DESPI-C02 RES  -> GPIO 33
//   DESPI-C02 D/C  -> GPIO 23
//   DESPI-C02 CS   -> GPIO 15
//   DESPI-C02 SCK  -> GPIO 14
//   DESPI-C02 SDI  -> GPIO 13 (MOSI)
//   DESPI-C02 GND  -> GND
//   DESPI-C02 3.3V -> 3V3
//   Panel power (driver board Rev2.3) -> GPIO 32, HIGH to power the
//   panel, LOW to cut it. main.cpp drives it around display use.
#ifdef BOARD_ESP32S3_SUPERMINI
#define EPD_CS_PIN 10
#define EPD_DC_PIN 2
#define EPD_RST_PIN 4
#define EPD_BUSY_PIN 5
#define EPD_SCK_PIN 12
#define EPD_MOSI_PIN 11
#elif defined(BOARD_EZSBC_PORTAL)
#define EPD_CS_PIN 15
#define EPD_DC_PIN 23
#define EPD_RST_PIN 33
#define EPD_BUSY_PIN 27
#define EPD_SCK_PIN 14
#define EPD_MOSI_PIN 13
#define EPD_PWR_PIN 32
#else
#define EPD_CS_PIN 13
#define EPD_DC_PIN 22
#define EPD_RST_PIN 21
#define EPD_BUSY_PIN 14
#define EPD_SCK_PIN 18
#define EPD_MOSI_PIN 23
#endif

// ---------- Time ----------
// America/Chicago. The calendar grid starts Sunday; the stats
// panel shows the previous completed Monday-Sunday week. Refresh
// is twice a day —
// midnight, plus a second refresh at the hour set on the setup page
// (default 16:00, see DEFAULT_SECOND_REFRESH_HOUR below). These are
// only the defaults: the stored Preferences values win once the
// device has been set up (see src/main.cpp "settings").
#define DEFAULT_TIMEZONE_STR "CST6CDT,M3.2.0,M11.1.0"  // POSIX TZ for Chicago
#define NTP_SERVER_1 "pool.ntp.org"
#define NTP_SERVER_2 "time.nist.gov"
#define DEFAULT_SECOND_REFRESH_HOUR 16  // 4 PM; midnight is also a refresh, fixed

// ---------- Units ----------
// Miles, feet, watts. Change only if you also change the labels in main.cpp.
#define METERS_PER_MILE 1609.344
#define METERS_PER_FOOT 0.3048

// ---------- Intervals.icu (via Cloudflare Worker relay) ----------
// The device asks the Worker for the union of the current month
// (calendar dots, through today) and the previous Mon-Sun week
// (all right-hand stats). The Worker calls Intervals.icu with the
// personal API key held as its INTERVALS_API_KEY secret, requests
// only the needed fields, adds actual 1-second max power from the
// activity power curves, and returns a small normalized array.
// Intervals.icu accepts TLS 1.2, so the relay is kept for key
// custody, not protocol translation: a personal Intervals.icu key
// has full account access and does not belong on the ESP32 or its
// local HTTP setup page. The Worker URL + relay token are entered
// on the setup page and stored in Preferences.

// ---------- Web preview (no e-paper needed) ----------
// The ESP32 serves the exact 800x480 display image on your home
// Wi-Fi, in station mode only, at http://<mdns-name>.local/ (mDNS
// name is intervals-epd-<chip-id>, printed on Serial at boot) or at
// its DHCP IP (see src/main.cpp). The same drawing code renders
// to the e-paper and to a web canvas, so the page shows
// pixel-for-pixel what the panel would show, at native size.
//
// WEB_PREVIEW_MODE decides when preview (always-awake) runs:
//   AUTO          FireBeetle daily build. Sense the VCC rail by
//                 ADC at boot/wake: USB present (~4.7 V on VCC)
//                 stays awake with preview; LiPo only (<=4.2 V)
//                 fetches, draws, and deep-sleeps. While preview
//                 is up, unplugging USB is polled and drops the
//                 device back to deep sleep until the next
//                 scheduled refresh. Plugging USB in while
//                 asleep does NOT wake it (routine charging);
//                 press reset, or wait for a scheduled refresh,
//                 to enter preview.
//   FORCE_PREVIEW Bench boards (Supermini / Portal test): always
//                 awake with preview, as before.
//   FORCE_BATTERY Never preview (setup mode excepted): fetch,
//                 draw, deep-sleep even on USB.
// Setup mode (no credentials stored) always previews, so the
// setup page is reachable. The open access point named
// WEB_PREVIEW_AP_SSID at 192.168.4.1 exists ONLY in setup mode.
//
// USB sense wiring (FireBeetle + LiPo, Allard case): true USB
// VBUS is not broken out, and the TP4056 charger gives the ESP32
// no USB-present signal, so sense the VCC header pin instead:
//   VCC -[1M]-+-[1M]- GND, GPIO33 at the midpoint (+),
//             with 100 nF from GPIO33 to GND
// VCC is ~4.7 V on USB and tracks the cell (<=4.2 V) on LiPo,
// so the thresholds below separate the two with margin. Divider
// drain is ~2 uA from the cell. If the divider is not fitted,
// GPIO33 sits at 0 V and AUTO behaves as battery mode — use
// FORCE_PREVIEW for bench work without it. Calibrate the
// thresholds against Serial's boot print ("USB sense: VCC ~x mV")
// if your board/USB supply reads differently.
//
// WEB_PREVIEW_DRAW_EPAPER: in preview mode, also draw to the
// panel. Leave 0 while no panel is attached — e-paper init can
// stall waiting on BUSY with nothing connected. Set to 1 for
// the finished calendar so scheduled refreshes while charging
// redraw the glass as well as the web page.
#define WEB_PREVIEW_MODE_AUTO 0
#define WEB_PREVIEW_MODE_FORCE_PREVIEW 1
#define WEB_PREVIEW_MODE_FORCE_BATTERY 2
#if defined(BOARD_ESP32S3_SUPERMINI) || defined(BOARD_EZSBC_PORTAL)
#define WEB_PREVIEW_MODE WEB_PREVIEW_MODE_FORCE_PREVIEW
#define USB_SENSE_PIN -1
#define BATTERY_ADC_PIN -1
#else
#define WEB_PREVIEW_MODE WEB_PREVIEW_MODE_AUTO
#define USB_SENSE_PIN 33
// FireBeetle 2 ESP32-E: the LiPo voltage is already divided
// 1M/1M on board and presented on GPIO34 (A2), so the gauge
// needs no extra wiring — read the pin and double it.
#define BATTERY_ADC_PIN 34
#endif
#define WEB_PREVIEW_AP_SSID "intervals-epd"
#define USB_SENSE_DIVIDER_TOP_OHMS 1000000L
#define USB_SENSE_DIVIDER_BOTTOM_OHMS 1000000L
// Thresholds are VCC-referred millivolts (after divider maths),
// with hysteresis: enter preview above ENTER, leave below EXIT.
#define USB_SENSE_ENTER_MV 4500
#define USB_SENSE_EXIT_MV 4350
#define USB_SENSE_POLL_MS 1000
#define USB_SENSE_EXIT_SAMPLES 5  // consecutive low polls to sleep
#ifdef BOARD_EZSBC_PORTAL
#define WEB_PREVIEW_DRAW_EPAPER 1
#else
#define WEB_PREVIEW_DRAW_EPAPER 0
#endif

// ---------- Power ----------
// Wake, fetch, draw, hibernate, then deep sleep until the next
// scheduled refresh (midnight or the second refresh hour).
// On a fetch/WiFi error, sleep 1 hour and retry so one bad refresh
// does not blank the display until the next scheduled time.
#define SLEEP_ON_ERROR_SEC (60 * 60)
#define WIFI_TIMEOUT_MS 20000
#define HTTP_TIMEOUT_MS 15000
