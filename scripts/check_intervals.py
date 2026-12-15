#!/usr/bin/env python3
"""Check an Intervals.icu personal API key and preview last week.

Run this on your computer, not on the ESP32. It prompts for the
key (or reads INTERVALS_API_KEY from the environment), fetches the
previous completed Monday-Sunday week exactly as the display's
stats panel uses it, and prints one line per activity.

The key is never written to disk by this script. For the display,
put the key in the Cloudflare Worker's INTERVALS_API_KEY secret —
not on the ESP32. See worker/README.md.

No third-party packages required.
"""

import base64
import getpass
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, timedelta

API_BASE = "https://intervals.icu/api/v1"
FIELDS = ",".join(
    [
        "id",
        "start_date_local",
        "type",
        "distance",
        "icu_distance",
        "moving_time",
        "elapsed_time",
        "total_elevation_gain",
        "device_watts",
        "icu_average_watts",
        "icu_recording_time",
        "icu_zone_times",
    ]
)


def get_json(path, api_key, params):
    url = API_BASE + path + "?" + urllib.parse.urlencode(params)
    auth = base64.b64encode(f"API_KEY:{api_key}".encode()).decode()
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Basic {auth}",
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")[:500]
        print(f"Intervals.icu request failed: HTTP {e.code} {body}")
        if e.code in (401, 403):
            print("Check the personal API key in Intervals.icu Settings.")
        sys.exit(1)
    except urllib.error.URLError as e:
        print(f"Intervals.icu request failed: {e}")
        sys.exit(1)


def main():
    print("Intervals.icu check for the e-paper calendar\n")
    api_key = os.environ.get("INTERVALS_API_KEY", "").strip()
    if not api_key:
        api_key = getpass.getpass("Intervals.icu personal API key: ").strip()
    if not api_key:
        print("No key given.")
        return 1

    today = date.today()
    this_monday = today - timedelta(days=today.weekday())
    stats_start = this_monday - timedelta(days=7)
    stats_end = stats_start + timedelta(days=6)

    activities = get_json(
        "/athlete/0/activities",
        api_key,
        {
            "oldest": stats_start.isoformat(),
            "newest": stats_end.isoformat() + "T23:59:59",
            "fields": FIELDS,
        },
    )

    curves = get_json(
        "/athlete/0/activity-power-curves.json",
        api_key,
        {
            "oldest": stats_start.isoformat(),
            "newest": stats_end.isoformat() + "T23:59:59",
            "type": "Ride",
            "secs": "1",
        },
    )
    secs = curves.get("secs") or []
    watts_index = secs.index(1) if 1 in secs else 0
    max_by_id = {}
    for curve in curves.get("curves") or []:
        watts = curve.get("watts") or []
        if curve.get("id") and len(watts) > watts_index:
            max_by_id[curve["id"]] = watts[watts_index]

    print(f"\n{len(activities)} activities, previous Mon-Sun "
          f"{stats_start} to {stats_end}:\n")
    for a in sorted(activities, key=lambda x: x.get("start_date_local") or ""):
        measured = a.get("device_watts") is True
        z2 = None
        if measured:
            for zone in a.get("icu_zone_times") or []:
                if zone.get("id") == "Z2":
                    z2 = zone.get("secs")
                    break
        dist_m = a.get("distance")
        if dist_m is None:
            dist_m = a.get("icu_distance") or 0
        moving_min = (a.get("moving_time") or a.get("elapsed_time") or 0) / 60
        avg = a.get("icu_average_watts") if measured else None
        peak = max_by_id.get(a.get("id")) if measured else None
        print(
            f"{(a.get('start_date_local') or '')[:10]}  "
            f"{a.get('type', '?'):22s} "
            f"{dist_m / 1609.344:6.1f} mi  "
            f"{moving_min:6.1f} min  "
            f"elev {a.get('total_elevation_gain') or 0:.0f} m  "
            f"avg {avg if avg is not None else '-'} W  "
            f"max {peak if peak is not None else '-'} W  "
            f"Z2 {z2 if z2 is not None else '-'} s"
        )

    print("\nIf those numbers look right, set the same key as the "
          "INTERVALS_API_KEY secret on the intervals-epd-relay Worker.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
