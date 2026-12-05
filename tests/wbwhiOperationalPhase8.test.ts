import assert from 'node:assert/strict';
import {
  computeWbwhiOperationalBriefing,
  mapWeatherObservationToFormFields
} from '../src/utils/wbwhiOperationalBriefingEngine';
import {
  WbwhiWeatherSummaryResponse,
  WeatherForecastRecord,
  WeatherObservationRecord,
  WildlifeEventRecord
} from '../src/types/wbwhi';

function makeObs(overrides: Partial<WeatherObservationRecord> = {}): WeatherObservationRecord {
  const ts = overrides.observationTimestampUtc || '2026-12-03T06:00:00.000Z';
  return {
    id: `OBS_${ts}`,
    airportIcao: 'WIII',
    airportIata: 'CGK',
    source: 'METAR_WIII',
    sourceName: 'AviationWeather.gov / ICAO Official METAR (WIII)',
    dataType: 'ACTUAL_OBSERVATION',
    observationTimestampUtc: ts,
    observationTimestampWib: '03 Des 2026 13:00 WIB',
    retrievedAtUtc: ts,
    createdAt: ts,
    updatedAt: ts,
    temperatureC: 30,
    relativeHumidityPct: 76,
    windSpeedKt: 9,
    windDirectionDeg: 110,
    windDirectionCardinal: 'ESE',
    windGustKt: null,
    rainfallMm: 0,
    visibilityM: 10000,
    cloudCoverageOktas: 2,
    cloudCoveragePct: 25,
    cloudCeilingFt: null,
    atmosphericPressureHpa: 1011,
    dewPointC: 25,
    weatherPhenomena: 'FEW020',
    weatherDescription: 'Cerah Berawan',
    thunderstorm: false,
    rawReport: 'METAR WIII 030600Z 11009KT 9999 FEW020 30/25 Q1011',
    flightCategory: 'VFR',
    dataQualityStatus: 'VALID',
    ...overrides
  };
}

function makeForecast(overrides: Partial<WeatherForecastRecord> = {}): WeatherForecastRecord {
  return {
    id: 'FC_1',
    airportIcao: 'WIII',
    airportIata: 'CGK',
    source: 'TAF_WIII',
    sourceName: 'AviationWeather.gov / Official TAF (WIII)',
    attribution: 'AviationWeather.gov / NOAA',
    forecastHorizon: 'TAF_PERIOD',
    issuedAtUtc: '2026-12-03T05:00:00.000Z',
    validFromUtc: '2026-12-03T06:00:00.000Z',
    validToUtc: '2026-12-03T14:00:00.000Z',
    validFromWib: '03 Des 2026 13:00 WIB',
    retrievedAtUtc: '2026-12-03T05:05:00.000Z',
    createdAt: '2026-12-03T05:05:00.000Z',
    updatedAt: '2026-12-03T05:05:00.000Z',
    temperatureC: 29,
    relativeHumidityPct: 82,
    windSpeedKt: 14,
    windDirectionDeg: 250,
    windDirectionCardinal: 'WSW',
    windGustKt: 22,
    rainfallMm: 6.5,
    precipitationProbabilityPct: 75,
    visibilityM: 4000,
    cloudCoverageOktas: 7,
    cloudCoveragePct: 85,
    cloudCeilingFt: 1800,
    atmosphericPressureHpa: 1009,
    weatherPhenomena: '+TSRA',
    weatherDescription: 'Badai Petir & Hujan Lebat',
    thunderstorm: true,
    changeIndicator: 'TEMPO',
    rawTaf: 'TEMPO 0306/0314 25014G22KT 4000 +TSRA',
    dataQualityStatus: 'VALID',
    ...overrides
  };
}

function makeEvent(overrides: Partial<WildlifeEventRecord> = {}): WildlifeEventRecord {
  const ts = overrides.eventTimestampUtc || '2026-12-03T04:00:00.000Z';
  return {
    id: `EV_${Math.random().toString(36).slice(2, 8)}`,
    sourceReportType: 'WOR',
    reportId: 'RPT-1',
    reportNumber: 'WOR/2026/12/001',
    eventTimestampUtc: ts,
    eventTimestampWib: '03 Des 2026 11:00 WIB',
    dateKeyWib: '2026-12-03',
    hourWib: 11,
    timeBucket: 'SIANG',
    speciesRaw: 'Blekok Sawah',
    speciesCanonical: 'Blekok Sawah',
    speciesLatin: 'Ardeola speciosa',
    speciesCategory: 'WATERBIRD',
    whmpRiskTier: 'SEDANG',
    count: 4,
    zoneId: 1,
    zoneName: 'Zona 1',
    subAreaName: 'Strip 07R',
    runwayOrGrid: '07R/25L',
    latitude: -6.13,
    longitude: 106.65,
    behaviorOrPhase: 'Foraging',
    condition: 'Terpantau',
    hasDamage: false,
    flightNumber: null,
    airline: null,
    aircraftType: null,
    reportedWeatherText: 'Berawan',
    reportedTempC: 30,
    isDraft: false,
    weatherMatchStatus: 'MATCHED_ACTUAL',
    matchedWeather: {
      observationId: 'OBS_1',
      source: 'METAR_WIII',
      dataType: 'ACTUAL_OBSERVATION',
      observationTimestampUtc: ts,
      observationTimestampWib: '03 Des 2026 11:00 WIB',
      deltaMinutes: 5,
      temperatureC: 30,
      relativeHumidityPct: 76,
      windSpeedKt: 9,
      windDirectionDeg: 110,
      windDirectionCardinal: 'ESE',
      windGustKt: null,
      rainfallMm: 0,
      visibilityM: 10000,
      cloudCoverageOktas: 2,
      cloudCeilingFt: null,
      atmosphericPressureHpa: 1011,
      thunderstorm: false,
      weatherDescription: 'Cerah Berawan'
    },
    ...overrides
  };
}

function makeSummary(obs: WeatherObservationRecord | null, isStale = false): WbwhiWeatherSummaryResponse {
  return {
    config: {
      airportIcao: 'WIII',
      airportIata: 'CGK',
      airportName: 'Soekarno-Hatta International Airport',
      latitude: -6.1256,
      longitude: 106.6559,
      timezone: 'Asia/Jakarta',
      refreshIntervalMinutes: 10,
      bmkgAdm4Code: '36.71.04.1003',
      bmkgLocationLabel: 'Benda / Pajang',
      staleThresholdMinutes: 45,
      updatedAt: '2026-12-03T06:00:00.000Z',
      updatedBy: 'system'
    },
    latestActualMetar: obs?.source === 'METAR_WIII' ? obs : null,
    latestModelObservation: obs?.source === 'OPEN_METEO' ? obs : null,
    latestTaf: [],
    latestBmkgForecasts: [],
    sources: [],
    totalObservationsStored: obs ? 1 : 0,
    totalForecastsStored: 0,
    lastRefreshUtc: '2026-12-03T06:00:00.000Z',
    lastRefreshWib: '03 Des 2026 13:00 WIB',
    isStale,
    staleReason: isStale ? 'Observasi METAR lebih dari 45 menit' : null
  };
}

// 1. Test deterministic form weather mapper & null safety
assert.equal(mapWeatherObservationToFormFields(null), null);
assert.equal(mapWeatherObservationToFormFields(undefined), null);

const mappedTs = mapWeatherObservationToFormFields(
  makeObs({
    thunderstorm: true,
    weatherPhenomena: '+TSRA',
    temperatureC: 26.7,
    visibilityM: 2500,
    windDirectionCardinal: 'WSW',
    windDirectionDeg: 250,
    windSpeedKt: 16,
    windGustKt: 24
  })
);
assert.ok(mappedTs);
assert.equal(mappedTs.cuaca, 'Hujan Lebat');
assert.equal(mappedTs.suhu, '27°C');
assert.equal(mappedTs.runwayConditionHint, 'Basah / Waspada Genangan Strip');
assert.equal(mappedTs.visibilityText, '2.5 km (2500 m)');
assert.equal(mappedTs.sourceLabel, 'METAR WIII (Aktual)');
assert.ok(mappedTs.windSummary.includes('gust 24 kt'));

const mappedRain = mapWeatherObservationToFormFields(makeObs({ rainfallMm: 1.5, weatherPhenomena: '-RA' }));
assert.equal(mappedRain?.cuaca, 'Hujan Ringan');

const mappedFog = mapWeatherObservationToFormFields(makeObs({ visibilityM: 1200, weatherPhenomena: 'BR' }));
assert.equal(mappedFog?.cuaca, 'Berkabut');
assert.equal(mappedFog?.visibilityText, '1.2 km (1200 m)');

const mappedCloudy = mapWeatherObservationToFormFields(makeObs({ cloudCoverageOktas: 6, weatherPhenomena: 'BKN020' }));
assert.equal(mappedCloudy?.cuaca, 'Berawan');

const mappedClearModel = mapWeatherObservationToFormFields(
  makeObs({
    source: 'OPEN_METEO',
    dataType: 'MODEL_OBSERVATION',
    cloudCoverageOktas: 1,
    cloudCoveragePct: 10,
    visibilityM: 12000,
    weatherPhenomena: null
  })
);
assert.equal(mappedClearModel?.cuaca, 'Cerah');
assert.equal(mappedClearModel?.visibilityText, '> 10 km');
assert.equal(mappedClearModel?.sourceLabel, 'Open-Meteo (Model Suplemen)');

// 2. Test empty baseline operational briefing
const nowMs = Date.parse('2026-12-03T06:00:00.000Z');
const obsClear = makeObs();
const baselineBriefing = computeWbwhiOperationalBriefing({
  weatherSummary: makeSummary(obsClear, false),
  observations: [obsClear],
  forecasts: [],
  events: [],
  dutyLabel: 'Pleton Alpha (Dinas Pagi APME)',
  nowMs
});

assert.equal(baselineBriefing.airportIcao, 'WIII');
assert.equal(baselineBriefing.wildlifeActivitySummary.eventsLast24h, 0);
assert.equal(baselineBriefing.wildlifeActivitySummary.timeBucketWib, 'SIANG');
assert.equal(baselineBriefing.runwayAdvisories.length, 3);
assert.equal(baselineBriefing.zoneFocusList.length, 6);
assert.ok(baselineBriefing.zoneFocusList.every((z) => z.focusTier === 'RUTIN'));
assert.ok(baselineBriefing.mitigationChecklist.some((c) => c.sourceRef === 'SOP WHMP Bab II'));
assert.ok(baselineBriefing.whatsAppBriefingText.includes('Pleton Alpha (Dinas Pagi APME)'));

// 3. Test elevated briefing with recent WSR strike, high WOR count, WHR hazard, 12h forecast, and stale warning
const obsZone1 = makeEvent({
  id: 'EV-WOR-Z1',
  sourceReportType: 'WOR',
  zoneId: 1,
  speciesCanonical: 'Blekok Sawah',
  count: 16,
  eventTimestampUtc: '2026-12-03T04:00:00.000Z'
});

const strikeZone2 = makeEvent({
  id: 'EV-STRIKE-2',
  sourceReportType: 'WSR',
  zoneId: 2,
  speciesCanonical: 'Burung Kuntul',
  count: 2,
  eventTimestampUtc: '2026-12-02T12:00:00.000Z'
});

const obsZone3 = makeEvent({
  id: 'EV-WOR-Z3',
  sourceReportType: 'WOR',
  zoneId: 3,
  speciesCanonical: 'Tekukur Biasa',
  count: 4,
  eventTimestampUtc: '2026-12-03T02:00:00.000Z'
});

const elevatedBriefing = computeWbwhiOperationalBriefing({
  weatherSummary: makeSummary(obsClear, true),
  observations: [obsClear],
  forecasts: [makeForecast()],
  events: [obsZone1, strikeZone2, obsZone3],
  dutyLabel: 'Pleton Bravo (Dinas Malam APMG)',
  nowMs
});

const zone1 = elevatedBriefing.zoneFocusList.find((z) => z.zoneId === 1);
const zone2 = elevatedBriefing.zoneFocusList.find((z) => z.zoneId === 2);
const zone3 = elevatedBriefing.zoneFocusList.find((z) => z.zoneId === 3);
const zone4 = elevatedBriefing.zoneFocusList.find((z) => z.zoneId === 4);

assert.equal(zone1?.focusTier, 'PRIORITAS_TINGGI');
assert.equal(zone2?.focusTier, 'PRIORITAS_TINGGI');
assert.equal(zone3?.focusTier, 'PEMANTAUAN_AKTIF');
assert.equal(zone4?.focusTier, 'RUTIN');
assert.equal(elevatedBriefing.wildlifeActivitySummary.strikesLast7d, 1);
assert.equal(elevatedBriefing.wildlifeActivitySummary.individualsLast24h, 22);
assert.ok(elevatedBriefing.forecastOutlook12h.hasThunderstormRisk);
assert.equal(elevatedBriefing.forecastOutlook12h.maxWindGustKt, 22);
assert.ok(elevatedBriefing.mitigationChecklist.some((c) => c.id === 'CHK_STALE'));
assert.ok(elevatedBriefing.mitigationChecklist.some((c) => c.category === 'KOORDINASI_ATC'));
assert.ok(elevatedBriefing.mitigationChecklist.some((c) => c.id === 'CHK_FC_WEATHER'));

console.log('✅ wbwhiOperationalPhase8 tests passed');
