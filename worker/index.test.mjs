import assert from "node:assert/strict";
import test from "node:test";
import worker, { normalizeActivity } from "./src/index.js";

const env = {
  INTERVALS_API_KEY: "test-key",
  RELAY_TOKEN: "relay-secret",
};

function request(path, token = "relay-secret") {
  return new Request("https://worker.example" + path, {
    headers: token ? { "X-Relay-Token": token } : {},
  });
}

test("normalizeActivity extracts Z2 and measured power only", () => {
  const ride = normalizeActivity(
    {
      id: "i123",
      start_date_local: "2026-12-06T08:30:00",
      type: "Ride",
      distance: 80467,
      moving_time: 10800,
      elapsed_time: 11400,
      total_elevation_gain: 500,
      device_watts: true,
      icu_average_watts: 145,
      icu_recording_time: 10900,
      icu_zone_times: [
        { id: "Z1", secs: 1800 },
        { id: "Z2", secs: 7200 },
        { id: "SS", secs: 900 },
      ],
    },
    new Map([["i123", 402]]),
  );
  assert.equal(ride.date, "2026-12-06");
  assert.equal(ride.z2Sec, 7200);
  assert.equal(ride.avgWatts, 145);
  assert.equal(ride.powerSec, 10900);
  assert.equal(ride.maxWatts, 402);

  const estimated = normalizeActivity({
    id: "i124",
    start_date_local: "2026-12-05T08:30:00",
    type: "Ride",
    distance: 10000,
    moving_time: 1800,
    device_watts: false,
    icu_average_watts: 150,
    icu_zone_times: [{ id: "Z2", secs: 1200 }],
  });
  assert.equal(estimated.avgWatts, null);
  assert.equal(estimated.maxWatts, null);
  assert.equal(estimated.z2Sec, null);
});

test("activities endpoint authenticates, normalizes, and adds 1s max", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).includes("activity-power-curves.json")) {
      return Response.json({
        secs: [1],
        curves: [{ id: "i123", watts: [402] }],
      });
    }
    return Response.json([
      {
        id: "i123",
        start_date_local: "2026-12-06T08:30:00",
        type: "Ride",
        distance: 80467,
        moving_time: 10800,
        elapsed_time: 11400,
        total_elevation_gain: 500,
        device_watts: true,
        icu_average_watts: 145,
        icu_recording_time: 10900,
        icu_zone_times: [{ id: "Z2", secs: 7200 }],
      },
    ]);
  };
  try {
    const res = await worker.fetch(
      request(
        "/activities?startDate=2026-11-30&endDate=2026-12-12" +
          "&statsStartDate=2026-11-30&statsEndDate=2026-12-06",
      ),
      env,
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body[0].maxWatts, 402);
    assert.equal(body[0].z2Sec, 7200);
    assert.equal(calls.length, 2);
    assert.match(calls[0].url, /athlete\/0\/activities/);
    assert.equal(
      calls[0].options.headers.Authorization,
      "Basic " + btoa("API_KEY:test-key"),
    );
    assert.match(calls[1].url, /activity-power-curves\.json/);
    assert.match(calls[1].url, /secs=1/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("relay token and Intervals key failures stay distinct", async () => {
  let res = await worker.fetch(
    request("/activities?startDate=2026-11-30&endDate=2026-12-12", "wrong"),
    env,
  );
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: "unauthorized" });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("nope", { status: 403 });
  try {
    res = await worker.fetch(
      request("/activities?startDate=2026-11-30&endDate=2026-12-12"),
      env,
    );
    assert.equal(res.status, 401);
    assert.equal((await res.json()).error, "intervals key invalid");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("ytd sums distance through the supplied local end date", async () => {
  const originalFetch = globalThis.fetch;
  let seenUrl = "";
  globalThis.fetch = async (url) => {
    seenUrl = String(url);
    return Response.json([
      { distance: 10000 },
      { distance: null, icu_distance: 2500 },
      {},
    ]);
  };
  try {
    const res = await worker.fetch(
      request("/ytd?year=2026&endDate=2026-12-12"),
      env,
    );
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), {
      year: 2026,
      ytdDistanceM: 12500,
      ytdCount: 3,
    });
    assert.match(seenUrl, /oldest=2026-01-01/);
    assert.match(seenUrl, /newest=2026-12-12T23%3A59%3A59/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
