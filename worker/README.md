# Intervals.icu relay — Cloudflare Worker

Relay between the ESP32 and Intervals.icu.

Intervals.icu accepts TLS 1.2, so this relay is not needed for
protocol translation. It is kept for key custody: a personal
Intervals.icu API key has full account access, so it should not
live on the ESP32 or be typed into the device's local HTTP setup
page. The key stays here as a Worker secret. The ESP32 only knows
the Worker URL and a relay token that can read this display's
normalized activity data and nothing else.

## Deployment: `intervals-epd-relay`

The Worker for this project is named **`intervals-epd-relay`**
(`intervals-epd-relay.<your-subdomain>.workers.dev`), matching
`name` in `wrangler.toml`. A Worker cannot simply be renamed in
place in the dashboard: to move from an older Worker, create
this one, set fresh secrets, point the ESP32 setup page at the
new URL/token, verify, then delete the old Worker.

Dashboard route:

1. In Intervals.icu, open **Settings** and copy the personal API
   key from the developer/API section. Treat it like a password;
   do not paste it into chat, the ESP32 setup page, or this repo.
2. In Cloudflare, **Workers & Pages → Create → Worker**, name it
   **`intervals-epd-relay`**, and deploy the placeholder.
3. Open **Settings → Variables and Secrets** and add two secrets:
   **`INTERVALS_API_KEY`** (the Intervals.icu key) and
   **`RELAY_TOKEN`** (a fresh long random token, e.g.
   `openssl rand -hex 24`).
4. Open **Edit code**, replace the code with
   `worker/src/index.js`, and deploy.
5. Flash the ESP32 firmware and, on its setup page, set the
   Worker URL to
   `https://intervals-epd-relay.<your-subdomain>.workers.dev/activities`
   and the relay token to the same `RELAY_TOKEN` value.
6. Verify with the curl tests below and on the panel/preview.
   Only then delete any older Worker for this project.

Wrangler route: `wrangler.toml` already names
`intervals-epd-relay`, so `npx wrangler deploy` from `worker/`
targets the right Worker. Set secrets with
`npx wrangler secret put INTERVALS_API_KEY` and
`npx wrangler secret put RELAY_TOKEN`.

## Test it

Replace the token with the relay token saved on the ESP32:

```bash
curl https://intervals-epd-relay.<your-subdomain>.workers.dev/health

curl -H "X-Relay-Token: <your-relay-token>" \
  "https://intervals-epd-relay.<your-subdomain>.workers.dev/activities?startDate=2026-11-30&endDate=2026-12-12&statsStartDate=2026-11-30&statsEndDate=2026-12-06"

curl -H "X-Relay-Token: <your-relay-token>" \
  "https://intervals-epd-relay.<your-subdomain>.workers.dev/ytd?year=2026&endDate=2026-12-12"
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
  Settings, update `INTERVALS_API_KEY` on `intervals-epd-relay`, deploy,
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
