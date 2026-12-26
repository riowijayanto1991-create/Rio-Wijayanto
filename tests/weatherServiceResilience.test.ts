import assert from 'node:assert/strict';
import { getAirportWeather, resetWeatherServiceCacheForTests } from '../server/services/weatherService';

async function run() {
  const originalFetch = globalThis.fetch;

  try {
    // 1. Test concurrent request coalescing (10 parallel calls -> only 1 Open-Meteo + 1 METAR fetch)
    resetWeatherServiceCacheForTests();
    let openMeteoCalls = 0;
    let metarCalls = 0;

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('open-meteo.com')) {
        openMeteoCalls++;
        await new Promise((r) => setTimeout(r, 25));
        return new Response(
          JSON.stringify({
            current: {
              temperature_2m: 29.4,
              relative_humidity_2m: 78,
              dew_point_2m: 25.1,
              apparent_temperature: 34.2,
              precipitation: 0,
              weather_code: 2,
              surface_pressure: 1011,
              wind_speed_10m: 14,
              wind_direction_10m: 240,
              wind_gusts_10m: 20,
              visibility: 9000,
              uv_index: 5
            },
            hourly: {
              time: ['2026-12-02T15:00:00Z'],
              temperature_2m: [29],
              precipitation_probability: [15],
              weather_code: [2],
              wind_speed_10m: [12],
              wind_direction_10m: [240]
            }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('aviationweather.gov')) {
        metarCalls++;
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      throw new Error(`Unexpected URL in test: ${url}`);
    }) as typeof fetch;

    const batch = await Promise.all([
      getAirportWeather('WIII', false),
      getAirportWeather('WIII', false),
      getAirportWeather('WIII', false),
      getAirportWeather('WIII', false),
      getAirportWeather('WIII', false)
    ]);

    assert.equal(openMeteoCalls, 1, 'Concurrent calls must coalesce to 1 upstream Open-Meteo fetch');
    assert.equal(metarCalls, 1, 'Concurrent calls must coalesce to 1 upstream METAR fetch');
    assert.equal(batch[0].current.temperature_c, 29.4);

    // 2. Test HTTP 429 fallback without error or fabricated values
    resetWeatherServiceCacheForTests();
    let rateLimitedCalls = 0;

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('open-meteo.com')) {
        rateLimitedCalls++;
        return new Response('Too Many Requests', {
          status: 429,
          headers: { 'Retry-After': '45' }
        });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;

    const first429Fallback = await getAirportWeather('WIII', true);
    assert.equal(first429Fallback.meta.isStale, true, '429 fallback must clearly mark data as stale/archived');
    assert.ok(
      first429Fallback.meta.disclaimer.includes('Pembatasan permintaan'),
      '429 fallback disclaimer must explain rate-limit notice'
    );

    // Second call during cooldown must NOT hit Open-Meteo again
    const secondDuringCooldown = await getAirportWeather('WIII', true);
    assert.equal(rateLimitedCalls, 1, 'Cooldown must prevent hammering upstream during 429 window');
    assert.equal(secondDuringCooldown.meta.isStale, true);

    // Shared cooldown must also block WBWHI Open-Meteo adapter during the same 429 window
    const { fetchOpenMeteoWiiiAdapter } = await import('../server/services/wbwhi/weatherAdapters');
    await assert.rejects(
      () => fetchOpenMeteoWiiiAdapter(),
      /Open-Meteo cooldown aktif/i,
      'WBWHI Open-Meteo adapter must respect shared 429 cooldown'
    );
    assert.equal(rateLimitedCalls, 1, 'WBWHI adapter must not fire upstream request during active 429 cooldown');

    console.log('weatherServiceResilience.test.ts: ALL TESTS PASSED');
  } finally {
    globalThis.fetch = originalFetch;
    resetWeatherServiceCacheForTests();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
