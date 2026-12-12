// Intervals.icu relay — Cloudflare Worker
//
// The ESP32 could call Intervals.icu directly (it accepts TLS 1.2),
// but a personal Intervals.icu API key has full account access.
// This Worker keeps that key off the ESP32 and off its local HTTP
// setup page. The key is a Worker secret (INTERVALS_API_KEY); the
// ESP32 authenticates here with a second secret (RELAY_TOKEN,
// header X-Relay-Token), stored in the ESP32's Preferences.
//
// Endpoints:
//   GET /health — public, {"ok":true}, for a quick deployment check.
//   GET /activities?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
//       &statsStartDate=YYYY-MM-DD&statsEndDate=YYYY-MM-DD
//     — requires X-Relay-Token. Returns a small normalized array:
//       {date, type, distanceM, movingSec, elapsedSec, elevationM,
//        avgWatts, powerSec, maxWatts, z2Sec}
//       start/end cover calendar dots plus the stats week;
//       statsStart/statsEnd identify the previous Mon-Sun week for
//       which 1-second max power is fetched.
//   GET /ytd?year=YYYY&endDate=YYYY-MM-DD
//     — requires X-Relay-Token. Returns
//       {"year", "ytdDistanceM", "ytdCount"} through endDate.
//
// Secrets:
//   INTERVALS_API_KEY — personal API key from Intervals.icu Settings.
//   RELAY_TOKEN       — any random string; must match ESP32 setup.
//
// Athlete id 0 means "the owner of the API key", so no athlete id
// needs to be configured. Intervals.icu personal-key auth is HTTP
// Basic with the literal username API_KEY and the key as password.

const INTERVALS_BASE = "https://intervals.icu/api/v1";
const ACTIVITY_FIELDS = [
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
].join(",");

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}

function isDate(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

// Intervals.icu accepts a bare date for "newest", but its docs do
// not promise that a bare date includes that whole local day.
// Sending end-of-day makes the inclusive intent explicit, which
// matters for the Sunday at the end of the stats week.
function endOfDay(date) {
  return date + "T23:59:59";
}

function numberOrNull(v) {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function intOrNull(v) {
  const n = numberOrNull(v);
  return n === null ? null : Math.round(n);
}

async function fetchIntervals(path, env) {
  return fetch(INTERVALS_BASE + path, {
    headers: {
      Authorization: "Basic " + btoa("API_KEY:" + env.INTERVALS_API_KEY),
      Accept: "application/json",
    },
  });
}

function intervalsError(res, what) {
  if (res.status === 401 || res.status === 403) {
    return json({ error: "intervals key invalid", status: res.status }, 401);
  }
  return json(
    { error: `intervals ${what} failed`, status: res.status },
    502,
  );
}

// Map activity id -> actual best 1-second watts for the stats week.
// This deliberately does not use icu_pm_p_max: that is a modelled
// Pmax from the power model, not the peak the rider actually hit.
async function fetchMaxWattsByActivity(statsStart, statsEnd, env) {
  const params = new URLSearchParams({
    oldest: statsStart,
    newest: endOfDay(statsEnd),
    type: "Ride",
    secs: "1",
  });
  const res = await fetchIntervals(
    "/athlete/0/activity-power-curves.json?" + params.toString(),
    env,
  );
  if (!res.ok) {
    // A bad key is fatal and should be reported as such. Any other
    // power-curve failure only costs the Max Power cell, so let the
    // rest of the display update with maxWatts null.
    if (res.status === 401 || res.status === 403) {
      return { error: intervalsError(res, "power curve") };
    }
    return { byId: new Map() };
  }

  const payload = await res.json();
  const secs = Array.isArray(payload.secs) ? payload.secs : [];
  const oneSecondIndex = secs.indexOf(1);
  const wattsIndex = oneSecondIndex >= 0 ? oneSecondIndex : 0;
  const byId = new Map();
  for (const curve of payload.curves || []) {
    if (!curve || typeof curve.id !== "string") continue;
    const watts = Array.isArray(curve.watts)
      ? intOrNull(curve.watts[wattsIndex])
      : null;
    if (watts !== null) byId.set(curve.id, watts);
  }
  return { byId };
}

export function normalizeActivity(a, maxWattsById = new Map()) {
  const measuredPower = a.device_watts === true;
  let z2Sec = null;
  if (measuredPower && Array.isArray(a.icu_zone_times)) {
    const z2 = a.icu_zone_times.find((z) => z && z.id === "Z2");
    z2Sec = z2 ? intOrNull(z2.secs) : 0;
  }

  const distance = numberOrNull(a.distance);
  const icuDistance = numberOrNull(a.icu_distance);
  return {
    date:
      typeof a.start_date_local === "string"
        ? a.start_date_local.slice(0, 10)
        : "",
    type: typeof a.type === "string" ? a.type : "Other",
    distanceM: distance !== null ? distance : icuDistance || 0,
    movingSec: intOrNull(a.moving_time) || 0,
    elapsedSec: intOrNull(a.elapsed_time) || 0,
    elevationM: numberOrNull(a.total_elevation_gain) || 0,
    // Only measured power counts. Estimated watts would make Avg
    // Power and Zone 2 look like power-meter data when they are not.
    avgWatts: measuredPower ? intOrNull(a.icu_average_watts) : null,
    powerSec: measuredPower
      ? intOrNull(a.icu_recording_time) || intOrNull(a.moving_time)
      : null,
    maxWatts:
      measuredPower && typeof a.id === "string"
        ? maxWattsById.get(a.id) ?? null
        : null,
    z2Sec,
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true });
    }

    if (
      request.method !== "GET" ||
      (url.pathname !== "/activities" && url.pathname !== "/ytd")
    ) {
      return json({ error: "not found" }, 404);
    }

    if (
      !env.RELAY_TOKEN ||
      request.headers.get("X-Relay-Token") !== env.RELAY_TOKEN
    ) {
      return json({ error: "unauthorized" }, 401);
    }
    if (!env.INTERVALS_API_KEY) {
      return json({ error: "intervals key not configured" }, 500);
    }

    if (url.pathname === "/ytd") {
      const endDate =
        url.searchParams.get("endDate") ||
        new Date().toISOString().slice(0, 10);
      const year = parseInt(
        url.searchParams.get("year") || endDate.slice(0, 4),
        10,
      );
      if (!isDate(endDate) || !year || year < 2000 || year > 2100) {
        return json(
          { error: "year (YYYY) and endDate (YYYY-MM-DD) are required" },
          400,
        );
      }

      const params = new URLSearchParams({
        oldest: `${year}-01-01`,
        newest: endOfDay(endDate),
        fields: "distance,icu_distance",
      });
      const res = await fetchIntervals(
        "/athlete/0/activities?" + params.toString(),
        env,
      );
      if (!res.ok) return intervalsError(res, "activities");

      const activities = await res.json();
      let ytdDistanceM = 0;
      for (const a of activities) {
        const distance = numberOrNull(a.distance);
        const icuDistance = numberOrNull(a.icu_distance);
        ytdDistanceM += distance !== null ? distance : icuDistance || 0;
      }
      return json({ year, ytdDistanceM, ytdCount: activities.length });
    }

    const startDate = url.searchParams.get("startDate");
    const endDate = url.searchParams.get("endDate");
    const statsStartDate = url.searchParams.get("statsStartDate");
    const statsEndDate = url.searchParams.get("statsEndDate");
    if (!isDate(startDate) || !isDate(endDate) || startDate > endDate) {
      return json(
        { error: "startDate and endDate (YYYY-MM-DD) are required" },
        400,
      );
    }
    if (
      (statsStartDate || statsEndDate) &&
      (!isDate(statsStartDate) ||
        !isDate(statsEndDate) ||
        statsStartDate > statsEndDate)
    ) {
      return json(
        { error: "statsStartDate and statsEndDate (YYYY-MM-DD) are required" },
        400,
      );
    }

    const params = new URLSearchParams({
      oldest: startDate,
      newest: endOfDay(endDate),
      fields: ACTIVITY_FIELDS,
    });
    const activitiesRes = await fetchIntervals(
      "/athlete/0/activities?" + params.toString(),
      env,
    );
    if (!activitiesRes.ok) return intervalsError(activitiesRes, "activities");
    const activities = await activitiesRes.json();
    if (!Array.isArray(activities)) {
      return json({ error: "intervals activities failed" }, 502);
    }

    let maxWattsById = new Map();
    if (statsStartDate && statsEndDate) {
      const max = await fetchMaxWattsByActivity(
        statsStartDate,
        statsEndDate,
        env,
      );
      if (max.error) return max.error;
      maxWattsById = max.byId;
    }

    return json(
      activities.map((a) => normalizeActivity(a, maxWattsById)),
    );
  },
};
