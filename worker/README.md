# Intervals.icu relay — Cloudflare Worker

Relay between the ESP32 and Intervals.icu.

Intervals.icu accepts TLS 1.2, so this relay is not needed for
protocol translation. It is kept for key custody: a personal
Intervals.icu API key has full account access, so it should not
live on the ESP32 or be typed into the device's local HTTP setup
page. The key stays here as a Worker secret. The ESP32 only knows
the Worker URL and a relay token that can read this display's
normalized activity data and nothing else.

## Existing deployment: `garmin-proxy`

The deployed Worker for this project is named **`garmin-proxy`**
(`garmin-proxy.<CLOUDFLARE_USER_NAME>.workers.dev`). The name is legacy; the
backend is now Intervals.icu.

Do **not** redeploy this folder with `npx wrangler deploy` unless
you first change `wrangler.toml` to name `garmin-proxy` — as
checked in, it names `garmin-epd-relay`, so wrangler would create
or update the wrong Worker.

To update the existing Worker:

1. In Intervals.icu, open **Settings** and copy the personal API
   key from the developer/API section. Treat it like a password;
   do not paste it into chat, the ESP32 setup page, or this repo.
2. In Cloudflare, open **Workers & Pages → `garmin-proxy` →
   Settings → Variables and Secrets**.
3. Add a secret named **`INTERVALS_API_KEY`** with that key.
   Leave the existing **`RELAY_TOKEN`** secret in place unless you
   are deliberately rotating it in both the Worker and the ESP32
   setup page at the same time.
4. Open **Workers & Pages → `garmin-proxy` → Edit code**, replace
   the code with `worker/src/index.js`, and deploy.
5. Flash the updated ESP32 firmware. The saved Worker URL and
   relay token on the device do not need to change.

The old `GARMIN_API_KEY` secret can be deleted from the Worker
after the Intervals.icu version is verified. Nothing reads it any
more.

## Test it

Replace the token with the relay token already saved on the ESP32:

```bash
curl https://garmin-proxy.<CLOUDFLARE_USER_NAME>.workers.dev/health

curl -H "X-Relay-Token: <your-relay-token>" \
  "https://garmin-proxy.<CLOUDFLARE_USER_NAME>.workers.dev/activities?startDate=2026-11-30&endDate=2026-12-12&statsStartDate=2026-11-30&statsEndDate=2026-12-06"

curl -H "X-Relay-Token: <your-relay-token>" \
  "https://garmin-proxy.<CLOUDFLARE_USER_NAME>.workers.dev/ytd?year=2026&endDate=2026-12-12"
```

`/health` returns `{"ok":true}`. `/activities` returns a normalized
JSON array (empty `[]` is valid). `/ytd` returns
`{"year":2026,"ytdDistanceM":...,"ytdCount":...}`.

## What the Worker does

- Calls `GET /api/v1/athlete/0/activities` on Intervals.icu.
  Athlete `0` means the owner of the API key, so no athlete ID is
  configured. Personal-key auth is HTTP Basic with username
  `API_KEY` and the key as the password.
- Requests only the fields the display needs.
- For the previous Mon–Sun stats week, also calls
  `activity-power-curves.json` with `secs=1` and attaches each
  ride's actual best 1-second watts as `maxWatts`. It does not use
  `icu_pm_p_max`, which is a modelled Pmax rather than the peak
  actually recorded.
- Extracts Zone 2 seconds from the `Z2` entry in
  `icu_zone_times`.
- Only reports average/max/Zone 2 power for activities with
  `device_watts: true`, so estimated power does not masquerade as
  power-meter data.
- Sums YTD distance server-side so the ESP32 never receives a year
  of activities.

## Rotating secrets

- **Intervals.icu key:** generate a replacement in Intervals.icu
  Settings, update `INTERVALS_API_KEY` on `garmin-proxy`, deploy,
  verify, then revoke the old key if Intervals.icu offers that
  option. No ESP32 change.
- **Relay token:** change `RELAY_TOKEN` on the Worker and the
  relay-token field on the ESP32 setup page together. Until both
  match, the display shows “Relay token rejected - check Setup”.

## Tests

```bash
node --test worker/index.test.mjs
```

The tests mock Intervals.icu and cover normalization, measured vs
estimated power, 1-second max power, distinct auth failures, and
YTD summing.
