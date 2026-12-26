import {
  CorrelationDirection,
  CorrelationParameterKey,
  CorrelationStrength,
  CorrelationSufficiencyStatus,
  SpeciesWeatherSensitivityRow,
  StrikeWeatherConditionSummary,
  WbwhiCorrelationAnalysisResponse,
  WeatherCorrelationMetric,
  WeatherObservationRecord,
  WeatherRegimeBinStat,
  WildlifeEventRecord,
  WildlifeSourceReportType,
  WildlifeSpeciesCategory,
  WildlifeTimeOfDayBucket,
  ZoneWeatherPatternRow
} from '../types/wbwhi';

const MINIMUM_CORRELATION_SAMPLE = 5;
const SUFFICIENT_CORRELATION_SAMPLE = 10;

const SPECIES_CATEGORY_LABELS: Record<WildlifeSpeciesCategory, string> = {
  WATERBIRD: 'Burung Air',
  RAPTOR: 'Raptor / Pemangsa',
  FLOCKING_SONGBIRD: 'Burung Kawanan / Terestrial',
  SHOREBIRD: 'Burung Pantai',
  MAMMAL: 'Mamalia',
  REPTILE: 'Reptil',
  OTHER: 'Lainnya'
};

const ZONE_LABELS: Record<number, string> = {
  1: 'Zona 1 (Runway Selatan 07R/25L)',
  2: 'Zona 2 (Runway Tengah 07L/25R)',
  3: 'Zona 3 (Runway Utara 06/24)',
  4: 'Zona 4 (Taxiway West & East / Apron)',
  5: 'Zona 5 (Fasilitas Penunjang Operasional)',
  6: 'Zona 6 (Terminal, Kargo & Buffer)'
};

const PARAMETER_META: Array<{
  key: CorrelationParameterKey;
  label: string;
  unit: string;
}> = [
  { key: 'temperatureC', label: 'Suhu Udara', unit: '°C' },
  { key: 'relativeHumidityPct', label: 'Kelembapan Relatif (RH)', unit: '%' },
  { key: 'windSpeedKt', label: 'Kecepatan Angin', unit: 'kt' },
  { key: 'rainfallMm', label: 'Curah Hujan', unit: 'mm' },
  { key: 'visibilityM', label: 'Jarak Pandang (Visibility)', unit: 'm' },
  { key: 'cloudCoveragePct', label: 'Tutupan Awan', unit: '%' },
  { key: 'atmosphericPressureHpa', label: 'Tekanan Udara (QNH)', unit: 'hPa' }
];

function formatWibString(date: Date): string {
  const wib = new Date(date.getTime() + 7 * 3600 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wib.getUTCDate()).padStart(2, '0');
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mi = String(wib.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mi} WIB`;
}

function roundTo(val: number, decimals: number = 3): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function avgOrNull(values: number[], decimals: number = 1): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((a, b) => a + b, 0);
  return roundTo(sum / values.length, decimals);
}

/**
 * Computes exact Pearson correlation coefficient r on finite numeric pairs.
 * Returns null if n < minSample or if either series has zero variance.
 */
export function computePearsonCorrelation(
  xs: Array<number | null | undefined>,
  ys: Array<number | null | undefined>,
  minSample: number = MINIMUM_CORRELATION_SAMPLE
): { r: number | null; n: number } {
  const pairs: Array<[number, number]> = [];
  const len = Math.min(xs.length, ys.length);
  for (let i = 0; i < len; i++) {
    const x = xs[i];
    const y = ys[i];
    if (
      typeof x === 'number' &&
      typeof y === 'number' &&
      Number.isFinite(x) &&
      Number.isFinite(y)
    ) {
      pairs.push([x, y]);
    }
  }

  const n = pairs.length;
  if (n < minSample) {
    return { r: null, n };
  }

  let sumX = 0;
  let sumY = 0;
  for (const [x, y] of pairs) {
    sumX += x;
    sumY += y;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (const [x, y] of pairs) {
    const dx = x - meanX;
    const dy = y - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }

  const denom = Math.sqrt(varX * varY);
  if (denom <= 1e-12) {
    return { r: null, n };
  }

  const rawR = Math.max(-1, Math.min(1, cov / denom));
  return { r: roundTo(rawR, 3), n };
}

function assignAverageRanks(values: number[]): number[] {
  const indexed = values.map((v, idx) => ({ v, idx })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(values.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i + 1;
    while (j < indexed.length && indexed[j].v === indexed[i].v) {
      j++;
    }
    const avgRank = (i + 1 + j) / 2;
    for (let k = i; k < j; k++) {
      ranks[indexed[k].idx] = avgRank;
    }
    i = j;
  }
  return ranks;
}

/**
 * Computes exact Spearman rank correlation coefficient rho with tie averaging.
 */
export function computeSpearmanCorrelation(
  xs: Array<number | null | undefined>,
  ys: Array<number | null | undefined>,
  minSample: number = MINIMUM_CORRELATION_SAMPLE
): { rho: number | null; n: number } {
  const pairsX: number[] = [];
  const pairsY: number[] = [];
  const len = Math.min(xs.length, ys.length);

  for (let i = 0; i < len; i++) {
    const x = xs[i];
    const y = ys[i];
    if (
      typeof x === 'number' &&
      typeof y === 'number' &&
      Number.isFinite(x) &&
      Number.isFinite(y)
    ) {
      pairsX.push(x);
      pairsY.push(y);
    }
  }

  const n = pairsX.length;
  if (n < minSample) {
    return { rho: null, n };
  }

  const ranksX = assignAverageRanks(pairsX);
  const ranksY = assignAverageRanks(pairsY);
  const res = computePearsonCorrelation(ranksX, ranksY, minSample);
  return { rho: res.r, n };
}

function extractEventWeatherParam(
  ev: WildlifeEventRecord,
  param: CorrelationParameterKey
): number | null {
  const mw = ev.matchedWeather;
  if (!mw) return null;
  switch (param) {
    case 'temperatureC':
      return mw.temperatureC;
    case 'relativeHumidityPct':
      return mw.relativeHumidityPct;
    case 'windSpeedKt':
      return mw.windSpeedKt;
    case 'rainfallMm':
      return mw.rainfallMm;
    case 'visibilityM':
      return mw.visibilityM;
    case 'cloudCoveragePct':
      return mw.cloudCoverageOktas !== null && Number.isFinite(mw.cloudCoverageOktas)
        ? Math.round((mw.cloudCoverageOktas / 8) * 100)
        : null;
    case 'atmosphericPressureHpa':
      return mw.atmosphericPressureHpa;
  }
}

function extractObsWeatherParam(
  obs: WeatherObservationRecord,
  param: CorrelationParameterKey
): number | null {
  switch (param) {
    case 'temperatureC':
      return obs.temperatureC;
    case 'relativeHumidityPct':
      return obs.relativeHumidityPct;
    case 'windSpeedKt':
      return obs.windSpeedKt;
    case 'rainfallMm':
      return obs.rainfallMm;
    case 'visibilityM':
      return obs.visibilityM;
    case 'cloudCoveragePct':
      return obs.cloudCoveragePct !== null
        ? obs.cloudCoveragePct
        : obs.cloudCoverageOktas !== null
        ? Math.round((obs.cloudCoverageOktas / 8) * 100)
        : null;
    case 'atmosphericPressureHpa':
      return obs.atmosphericPressureHpa;
  }
}

function classifyCorrelation(r: number | null, n: number): {
  sufficiency: CorrelationSufficiencyStatus;
  direction: CorrelationDirection;
  strength: CorrelationStrength;
} {
  const sufficiency: CorrelationSufficiencyStatus =
    n >= SUFFICIENT_CORRELATION_SAMPLE
      ? 'SUFFICIENT'
      : n >= MINIMUM_CORRELATION_SAMPLE
      ? 'LOW_SAMPLE'
      : 'INSUFFICIENT';

  if (r === null || sufficiency === 'INSUFFICIENT') {
    return {
      sufficiency,
      direction: 'TIDAK_TERSEDIA',
      strength: 'TIDAK_TERSEDIA'
    };
  }

  const absR = Math.abs(r);
  const strength: CorrelationStrength =
    absR >= 0.6
      ? 'KUAT'
      : absR >= 0.3
      ? 'SEDANG'
      : absR >= 0.1
      ? 'LEMAH'
      : 'TIDAK_SIGNIFIKAN';

  const direction: CorrelationDirection =
    absR < 0.1 ? 'NETRAL' : r > 0 ? 'POSITIF' : 'NEGATIF';

  return { sufficiency, direction, strength };
}

function buildCorrelationInterpretation(
  label: string,
  primaryR: number | null,
  n: number,
  sufficiency: CorrelationSufficiencyStatus,
  direction: CorrelationDirection,
  strength: CorrelationStrength
): string {
  if (sufficiency === 'INSUFFICIENT' || primaryR === null) {
    return n === 0
      ? `Belum ada observasi ${label} tertaut untuk dihitung.`
      : `Sampel berpasangan ${label} baru ${n} (minimal ${MINIMUM_CORRELATION_SAMPLE} atau varians > 0) untuk koefisien korelasi valid.`;
  }

  const cave = sufficiency === 'LOW_SAMPLE' ? ` (catatan: sampel masih terbatas, n=${n})` : ` (n=${n})`;
  if (strength === 'TIDAK_SIGNIFIKAN') {
    return `Tidak tampak hubungan linear bermakna antara ${label} dan jumlah individu satwa${cave}.`;
  }
  const dirText =
    direction === 'POSITIF'
      ? `peningkatan ${label} cenderung diikuti peningkatan jumlah satwa teramati`
      : `peningkatan ${label} cenderung diikuti penurunan jumlah satwa teramati`;
  return `Korelasi ${strength.toLowerCase()} arah ${direction.toLowerCase()} (r=${primaryR}): ${dirText}${cave}.`;
}

function buildHourlyWeatherBuckets(
  events: WildlifeEventRecord[],
  observations: WeatherObservationRecord[]
): Array<{
  hourKey: string;
  weather: Record<CorrelationParameterKey, number | null>;
  eventsCount: number;
  individualsCount: number;
}> {
  if (observations.length === 0 || events.length === 0) return [];

  // Scope hourly weather slots strictly to active date range of filtered wildlife events (±24h)
  const eventMsList = events
    .map((e) => new Date(e.eventTimestampUtc).getTime())
    .filter((ms) => Number.isFinite(ms));
  if (eventMsList.length === 0) return [];

  const minMs = Math.min(...eventMsList) - 24 * 3600 * 1000;
  const maxMs = Math.max(...eventMsList) + 24 * 3600 * 1000;

  const weatherByHour = new Map<
    string,
    { metar?: WeatherObservationRecord; model?: WeatherObservationRecord }
  >();

  for (const obs of observations) {
    const ms = new Date(obs.observationTimestampUtc).getTime();
    if (!Number.isFinite(ms) || ms < minMs || ms > maxMs) continue;
    const hourKey = obs.observationTimestampUtc.slice(0, 13); // YYYY-MM-DDTHH
    const slot = weatherByHour.get(hourKey) || {};
    if (obs.source === 'METAR_WIII' || obs.dataType === 'ACTUAL_OBSERVATION') {
      if (!slot.metar) slot.metar = obs;
    } else if (!slot.model) {
      slot.model = obs;
    }
    weatherByHour.set(hourKey, slot);
  }

  const wildlifeByHour = new Map<string, { eventsCount: number; individualsCount: number }>();
  for (const ev of events) {
    const hourKey = ev.eventTimestampUtc.slice(0, 13);
    const cur = wildlifeByHour.get(hourKey) || { eventsCount: 0, individualsCount: 0 };
    cur.eventsCount += 1;
    cur.individualsCount += ev.count || 0;
    wildlifeByHour.set(hourKey, cur);
  }

  const buckets: Array<{
    hourKey: string;
    weather: Record<CorrelationParameterKey, number | null>;
    eventsCount: number;
    individualsCount: number;
  }> = [];

  for (const [hourKey, slot] of weatherByHour.entries()) {
    const primary = slot.metar || slot.model;
    if (!primary) continue;
    const wl = wildlifeByHour.get(hourKey) || { eventsCount: 0, individualsCount: 0 };

    const getMerged = (param: CorrelationParameterKey): number | null => {
      const pVal = extractObsWeatherParam(primary, param);
      if (pVal !== null) return pVal;
      if (slot.model && primary !== slot.model) {
        return extractObsWeatherParam(slot.model, param);
      }
      return null;
    };

    buckets.push({
      hourKey,
      weather: {
        temperatureC: getMerged('temperatureC'),
        relativeHumidityPct: getMerged('relativeHumidityPct'),
        windSpeedKt: getMerged('windSpeedKt'),
        rainfallMm: getMerged('rainfallMm'),
        visibilityM: getMerged('visibilityM'),
        cloudCoveragePct: getMerged('cloudCoveragePct'),
        atmosphericPressureHpa: getMerged('atmosphericPressureHpa')
      },
      eventsCount: wl.eventsCount,
      individualsCount: wl.individualsCount
    });
  }

  return buckets;
}

function computeRegimeBreakdowns(matchedEvents: WildlifeEventRecord[]): WeatherRegimeBinStat[] {
  const totalMatched = matchedEvents.length;

  const makeBin = (
    regimeGroup: WeatherRegimeBinStat['regimeGroup'],
    regimeLabel: string,
    binId: string,
    binLabel: string,
    predicate: (ev: WildlifeEventRecord) => boolean
  ): WeatherRegimeBinStat => {
    const rows = matchedEvents.filter(predicate);
    const eventsCount = rows.length;
    const individualsCount = rows.reduce((s, r) => s + (r.count || 0), 0);
    const strikeCount = rows.filter((r) => r.sourceReportType === 'WSR').length;
    return {
      regimeGroup,
      regimeLabel,
      binId,
      binLabel,
      eventsCount,
      individualsCount,
      strikeCount,
      avgIndividualsPerEvent: eventsCount > 0 ? roundTo(individualsCount / eventsCount, 1) : null,
      shareOfMatchedEventsPct: totalMatched > 0 ? roundTo((eventsCount / totalMatched) * 100, 1) : 0
    };
  };

  return [
    // Rainfall
    makeBin('RAINFALL', 'Curah Hujan', 'RAIN_DRY', 'Kering (0 mm)', (e) => e.matchedWeather?.rainfallMm === 0),
    makeBin(
      'RAINFALL',
      'Curah Hujan',
      'RAIN_LIGHT',
      'Hujan Ringan (0.1–2.5 mm)',
      (e) =>
        e.matchedWeather?.rainfallMm !== null &&
        e.matchedWeather?.rainfallMm !== undefined &&
        e.matchedWeather.rainfallMm > 0 &&
        e.matchedWeather.rainfallMm <= 2.5
    ),
    makeBin(
      'RAINFALL',
      'Curah Hujan',
      'RAIN_HEAVY',
      'Hujan Sedang/Lebat (> 2.5 mm)',
      (e) =>
        e.matchedWeather?.rainfallMm !== null &&
        e.matchedWeather?.rainfallMm !== undefined &&
        e.matchedWeather.rainfallMm > 2.5
    ),

    // Wind Speed
    makeBin(
      'WIND',
      'Kecepatan Angin',
      'WIND_CALM',
      'Tenang / Ringan (0–5 kt)',
      (e) =>
        e.matchedWeather?.windSpeedKt !== null &&
        e.matchedWeather?.windSpeedKt !== undefined &&
        e.matchedWeather.windSpeedKt <= 5
    ),
    makeBin(
      'WIND',
      'Kecepatan Angin',
      'WIND_MOD',
      'Sedang (6–12 kt)',
      (e) =>
        e.matchedWeather?.windSpeedKt !== null &&
        e.matchedWeather?.windSpeedKt !== undefined &&
        e.matchedWeather.windSpeedKt > 5 &&
        e.matchedWeather.windSpeedKt <= 12
    ),
    makeBin(
      'WIND',
      'Kecepatan Angin',
      'WIND_STRONG',
      'Kencang (> 12 kt)',
      (e) =>
        e.matchedWeather?.windSpeedKt !== null &&
        e.matchedWeather?.windSpeedKt !== undefined &&
        e.matchedWeather.windSpeedKt > 12
    ),

    // Visibility
    makeBin(
      'VISIBILITY',
      'Jarak Pandang',
      'VIS_LOW',
      'Terbatas (< 5.000 m)',
      (e) =>
        e.matchedWeather?.visibilityM !== null &&
        e.matchedWeather?.visibilityM !== undefined &&
        e.matchedWeather.visibilityM < 5000
    ),
    makeBin(
      'VISIBILITY',
      'Jarak Pandang',
      'VIS_MOD',
      'Sedang (5.000–8.000 m)',
      (e) =>
        e.matchedWeather?.visibilityM !== null &&
        e.matchedWeather?.visibilityM !== undefined &&
        e.matchedWeather.visibilityM >= 5000 &&
        e.matchedWeather.visibilityM <= 8000
    ),
    makeBin(
      'VISIBILITY',
      'Jarak Pandang',
      'VIS_GOOD',
      'Baik (> 8.000 m)',
      (e) =>
        e.matchedWeather?.visibilityM !== null &&
        e.matchedWeather?.visibilityM !== undefined &&
        e.matchedWeather.visibilityM > 8000
    ),

    // Humidity
    makeBin(
      'HUMIDITY',
      'Kelembapan Relatif',
      'RH_LOW',
      'Normal (< 70%)',
      (e) =>
        e.matchedWeather?.relativeHumidityPct !== null &&
        e.matchedWeather?.relativeHumidityPct !== undefined &&
        e.matchedWeather.relativeHumidityPct < 70
    ),
    makeBin(
      'HUMIDITY',
      'Kelembapan Relatif',
      'RH_MOD',
      'Lembap (70–85%)',
      (e) =>
        e.matchedWeather?.relativeHumidityPct !== null &&
        e.matchedWeather?.relativeHumidityPct !== undefined &&
        e.matchedWeather.relativeHumidityPct >= 70 &&
        e.matchedWeather.relativeHumidityPct <= 85
    ),
    makeBin(
      'HUMIDITY',
      'Kelembapan Relatif',
      'RH_HIGH',
      'Sangat Lembap (> 85%)',
      (e) =>
        e.matchedWeather?.relativeHumidityPct !== null &&
        e.matchedWeather?.relativeHumidityPct !== undefined &&
        e.matchedWeather.relativeHumidityPct > 85
    ),

    // Temperature
    makeBin(
      'TEMPERATURE',
      'Suhu Udara',
      'TEMP_COOL',
      'Sejuk (< 27 °C)',
      (e) =>
        e.matchedWeather?.temperatureC !== null &&
        e.matchedWeather?.temperatureC !== undefined &&
        e.matchedWeather.temperatureC < 27
    ),
    makeBin(
      'TEMPERATURE',
      'Suhu Udara',
      'TEMP_WARM',
      'Hangat (27–31 °C)',
      (e) =>
        e.matchedWeather?.temperatureC !== null &&
        e.matchedWeather?.temperatureC !== undefined &&
        e.matchedWeather.temperatureC >= 27 &&
        e.matchedWeather.temperatureC <= 31
    ),
    makeBin(
      'TEMPERATURE',
      'Suhu Udara',
      'TEMP_HOT',
      'Panas (> 31 °C)',
      (e) =>
        e.matchedWeather?.temperatureC !== null &&
        e.matchedWeather?.temperatureC !== undefined &&
        e.matchedWeather.temperatureC > 31
    ),

    // Thunderstorm
    makeBin('THUNDERSTORM', 'Konvektif (TS)', 'TS_YES', 'Badai Petir (TS)', (e) => Boolean(e.matchedWeather?.thunderstorm)),
    makeBin('THUNDERSTORM', 'Konvektif (TS)', 'TS_NO', 'Tanpa Badai Petir', (e) => e.matchedWeather !== null && !e.matchedWeather.thunderstorm)
  ];
}

function computeSpeciesSensitivity(events: WildlifeEventRecord[]): SpeciesWeatherSensitivityRow[] {
  const categories: WildlifeSpeciesCategory[] = [
    'WATERBIRD',
    'RAPTOR',
    'FLOCKING_SONGBIRD',
    'SHOREBIRD',
    'MAMMAL',
    'REPTILE',
    'OTHER'
  ];

  const rows: SpeciesWeatherSensitivityRow[] = [];

  for (const cat of categories) {
    const group = events.filter((e) => e.speciesCategory === cat);
    if (group.length === 0) continue;

    const matched = group.filter((e) => e.matchedWeather !== null);
    const totalIndividuals = group.reduce((s, e) => s + (e.count || 0), 0);

    const temps = matched.map((e) => e.matchedWeather!.temperatureC).filter((v): v is number => v !== null);
    const rhs = matched.map((e) => e.matchedWeather!.relativeHumidityPct).filter((v): v is number => v !== null);
    const winds = matched.map((e) => e.matchedWeather!.windSpeedKt).filter((v): v is number => v !== null);
    const rainyRows = matched.filter(
      (e) => e.matchedWeather!.rainfallMm !== null && e.matchedWeather!.rainfallMm > 0
    );
    const rainKnown = matched.filter((e) => e.matchedWeather!.rainfallMm !== null);

    // Peak time bucket by individuals
    const bucketCounts = new Map<WildlifeTimeOfDayBucket, number>();
    const zoneCounts = new Map<number, number>();
    for (const ev of group) {
      bucketCounts.set(ev.timeBucket, (bucketCounts.get(ev.timeBucket) || 0) + (ev.count || 0));
      if (ev.zoneId !== null) {
        zoneCounts.set(ev.zoneId, (zoneCounts.get(ev.zoneId) || 0) + (ev.count || 0));
      }
    }

    let peakTimeBucket: WildlifeTimeOfDayBucket | null = null;
    let maxBucketVal = -1;
    for (const [b, val] of bucketCounts.entries()) {
      if (val > maxBucketVal) {
        maxBucketVal = val;
        peakTimeBucket = b;
      }
    }

    let dominantZoneId: number | null = null;
    let maxZoneVal = -1;
    for (const [z, val] of zoneCounts.entries()) {
      if (val > maxZoneVal) {
        maxZoneVal = val;
        dominantZoneId = z;
      }
    }

    rows.push({
      speciesCategory: cat,
      categoryLabel: SPECIES_CATEGORY_LABELS[cat],
      eventsCount: group.length,
      matchedEventsCount: matched.length,
      totalIndividuals,
      avgTempC: avgOrNull(temps, 1),
      avgHumidityPct: avgOrNull(rhs, 1),
      avgWindSpeedKt: avgOrNull(winds, 1),
      rainyEventsCount: rainyRows.length,
      rainyEventPct: rainKnown.length > 0 ? roundTo((rainyRows.length / rainKnown.length) * 100, 1) : null,
      peakTimeBucket,
      dominantZoneId
    });
  }

  return rows.sort((a, b) => b.totalIndividuals - a.totalIndividuals);
}

function computeZonePatterns(events: WildlifeEventRecord[]): ZoneWeatherPatternRow[] {
  const zoneIds: Array<number | null> = [1, 2, 3, 4, 5, 6];
  if (events.some((e) => e.zoneId === null)) {
    zoneIds.push(null);
  }

  return zoneIds.map((zId) => {
    const group = events.filter((e) => e.zoneId === zId);
    const matched = group.filter((e) => e.matchedWeather !== null);
    const totalIndividuals = group.reduce((s, e) => s + (e.count || 0), 0);
    const strikeCount = group.filter((e) => e.sourceReportType === 'WSR').length;

    const temps = matched.map((e) => e.matchedWeather!.temperatureC).filter((v): v is number => v !== null);
    const winds = matched.map((e) => e.matchedWeather!.windSpeedKt).filter((v): v is number => v !== null);
    const vis = matched.map((e) => e.matchedWeather!.visibilityM).filter((v): v is number => v !== null);
    const rainKnown = matched.filter((e) => e.matchedWeather!.rainfallMm !== null);
    const rainyRows = rainKnown.filter((e) => (e.matchedWeather!.rainfallMm || 0) > 0);

    const spMap = new Map<string, number>();
    for (const ev of group) {
      spMap.set(ev.speciesCanonical, (spMap.get(ev.speciesCanonical) || 0) + (ev.count || 0));
    }
    let dominantSpecies: string | null = null;
    let maxSp = -1;
    for (const [sp, cnt] of spMap.entries()) {
      if (cnt > maxSp) {
        maxSp = cnt;
        dominantSpecies = sp;
      }
    }

    return {
      zoneId: zId,
      zoneLabel: zId !== null ? ZONE_LABELS[zId] : 'Belum Terpetakan',
      eventsCount: group.length,
      matchedEventsCount: matched.length,
      totalIndividuals,
      strikeCount,
      avgTempC: avgOrNull(temps, 1),
      avgWindSpeedKt: avgOrNull(winds, 1),
      avgVisibilityM: avgOrNull(vis, 0),
      rainyEventsCount: rainyRows.length,
      rainyEventPct: rainKnown.length > 0 ? roundTo((rainyRows.length / rainKnown.length) * 100, 1) : null,
      dominantSpecies
    };
  });
}

function computeStrikeAnalysis(allFilteredByDateAndZone: WildlifeEventRecord[]): StrikeWeatherConditionSummary {
  const strikes = allFilteredByDateAndZone.filter((e) => e.sourceReportType === 'WSR');
  const matched = strikes.filter((e) => e.matchedWeather !== null);

  const temps = matched.map((e) => e.matchedWeather!.temperatureC).filter((v): v is number => v !== null);
  const rhs = matched.map((e) => e.matchedWeather!.relativeHumidityPct).filter((v): v is number => v !== null);
  const winds = matched.map((e) => e.matchedWeather!.windSpeedKt).filter((v): v is number => v !== null);
  const vis = matched.map((e) => e.matchedWeather!.visibilityM).filter((v): v is number => v !== null);

  const phaseMap = new Map<
    string,
    { phase: string; strikes: number; damageCount: number; inRainCount: number; winds: number[] }
  >();

  for (const st of strikes) {
    const phase = st.behaviorOrPhase || 'Tidak Tercatat';
    const cur = phaseMap.get(phase) || {
      phase,
      strikes: 0,
      damageCount: 0,
      inRainCount: 0,
      winds: []
    };
    cur.strikes += 1;
    if (st.hasDamage === true) cur.damageCount += 1;
    if (st.matchedWeather && (st.matchedWeather.rainfallMm ?? 0) > 0) cur.inRainCount += 1;
    if (st.matchedWeather && st.matchedWeather.windSpeedKt !== null) {
      cur.winds.push(st.matchedWeather.windSpeedKt);
    }
    phaseMap.set(phase, cur);
  }

  return {
    totalStrikes: strikes.length,
    matchedStrikes: matched.length,
    unmatchedStrikes: strikes.length - matched.length,
    damageStrikes: strikes.filter((s) => s.hasDamage === true).length,
    strikesInRain: matched.filter((s) => (s.matchedWeather!.rainfallMm ?? 0) > 0).length,
    strikesLowVisibility: matched.filter(
      (s) => s.matchedWeather!.visibilityM !== null && s.matchedWeather!.visibilityM < 5000
    ).length,
    strikesThunderstorm: matched.filter((s) => s.matchedWeather!.thunderstorm).length,
    strikesWindOver10Kt: matched.filter(
      (s) => s.matchedWeather!.windSpeedKt !== null && s.matchedWeather!.windSpeedKt > 10
    ).length,
    avgTempAtStrikeC: avgOrNull(temps, 1),
    avgHumidityAtStrikePct: avgOrNull(rhs, 1),
    avgWindAtStrikeKt: avgOrNull(winds, 1),
    avgVisibilityAtStrikeM: avgOrNull(vis, 0),
    byFlightPhase: Array.from(phaseMap.values())
      .map((p) => ({
        phase: p.phase,
        strikes: p.strikes,
        damageCount: p.damageCount,
        inRainCount: p.inRainCount,
        avgWindKt: avgOrNull(p.winds, 1)
      }))
      .sort((a, b) => b.strikes - a.strikes),
    strikeEvents: strikes.slice(0, 200)
  };
}

export function computeWbwhiCorrelationAnalysis(params: {
  events: WildlifeEventRecord[];
  observations: WeatherObservationRecord[];
  filters?: {
    sourceType?: WildlifeSourceReportType | 'ALL';
    zoneId?: number | null;
    speciesCategory?: WildlifeSpeciesCategory | 'ALL';
    days?: number | null;
  };
  nowMs?: number;
}): WbwhiCorrelationAnalysisResponse {
  const nowMs = params.nowMs ?? Date.now();
  const filters = {
    sourceType: params.filters?.sourceType || 'ALL',
    zoneId: params.filters?.zoneId ?? null,
    speciesCategory: params.filters?.speciesCategory || 'ALL',
    days: params.filters?.days ?? null
  };

  // Base slice (date + zone + speciesCategory) also feeds Strike Analysis
  const baseEvents = params.events.filter((ev) => {
    if (filters.days && filters.days > 0) {
      const evMs = new Date(ev.eventTimestampUtc).getTime();
      if (!Number.isFinite(evMs) || evMs < nowMs - filters.days * 24 * 3600 * 1000) {
        return false;
      }
    }
    if (filters.zoneId !== null && ev.zoneId !== filters.zoneId) return false;
    if (filters.speciesCategory !== 'ALL' && ev.speciesCategory !== filters.speciesCategory) {
      return false;
    }
    return true;
  });

  const evaluatedEvents =
    filters.sourceType === 'ALL'
      ? baseEvents
      : baseEvents.filter((ev) => ev.sourceReportType === filters.sourceType);

  const matchedEvents = evaluatedEvents.filter((ev) => ev.matchedWeather !== null);
  const matchedActualCount = evaluatedEvents.filter(
    (ev) => ev.weatherMatchStatus === 'MATCHED_ACTUAL'
  ).length;
  const matchedModelCount = evaluatedEvents.filter(
    (ev) => ev.weatherMatchStatus === 'MATCHED_MODEL'
  ).length;

  const hourlyBuckets = buildHourlyWeatherBuckets(evaluatedEvents, params.observations);

  const parameterCorrelations: WeatherCorrelationMetric[] = PARAMETER_META.map((meta) => {
    const xsEvent = matchedEvents.map((e) => extractEventWeatherParam(e, meta.key));
    const ysEvent = matchedEvents.map((e) => e.count);

    const validXs = xsEvent.filter((v): v is number => v !== null && Number.isFinite(v));
    const eventPearson = computePearsonCorrelation(xsEvent, ysEvent);
    const eventSpearman = computeSpearmanCorrelation(xsEvent, ysEvent);

    const xsHourly = hourlyBuckets.map((b) => b.weather[meta.key]);
    const ysHourly = hourlyBuckets.map((b) => b.individualsCount);
    const hourlyPearson = computePearsonCorrelation(xsHourly, ysHourly);
    const hourlySpearman = computeSpearmanCorrelation(xsHourly, ysHourly);

    const primaryR = eventPearson.r !== null ? eventPearson.r : hourlyPearson.r;
    const primaryN = Math.max(eventPearson.n, hourlyPearson.n);
    const classified = classifyCorrelation(primaryR, primaryN);

    return {
      parameter: meta.key,
      label: meta.label,
      unit: meta.unit,
      sampleSize: eventPearson.n,
      hourlySlotSampleSize: hourlyPearson.n,
      eventPearsonR: eventPearson.r,
      eventSpearmanRho: eventSpearman.rho,
      hourlyPearsonR: hourlyPearson.r,
      hourlySpearmanRho: hourlySpearman.rho,
      sufficiency: classified.sufficiency,
      direction: classified.direction,
      strength: classified.strength,
      meanAtEvents: avgOrNull(validXs, 1),
      minAtEvents: validXs.length > 0 ? roundTo(Math.min(...validXs), 1) : null,
      maxAtEvents: validXs.length > 0 ? roundTo(Math.max(...validXs), 1) : null,
      interpretation: buildCorrelationInterpretation(
        meta.label,
        primaryR,
        primaryN,
        classified.sufficiency,
        classified.direction,
        classified.strength
      )
    };
  });

  const regimeBreakdowns = computeRegimeBreakdowns(matchedEvents);
  const speciesSensitivity = computeSpeciesSensitivity(evaluatedEvents);
  const zonePatterns = computeZonePatterns(evaluatedEvents);
  const strikeAnalysis = computeStrikeAnalysis(baseEvents);

  // Build factual Indonesian keyFindings without speculation
  const keyFindings: string[] = [];
  if (matchedEvents.length === 0) {
    keyFindings.push(
      `Belum terdapat kejadian satwa pada rentang filter ini yang memiliki observasi cuaca tertaut dalam jendela ±90 menit (0/${evaluatedEvents.length}).`
    );
  } else {
    keyFindings.push(
      `${matchedEvents.length} dari ${evaluatedEvents.length} kejadian satwa (${roundTo(
        (matchedEvents.length / Math.max(1, evaluatedEvents.length)) * 100,
        1
      )}%) berhasil ditautkan ke observasi cuaca WIII (${matchedActualCount} METAR aktual, ${matchedModelCount} model Open-Meteo).`
    );

    const significantCorrs = parameterCorrelations
      .filter((c) => c.sufficiency !== 'INSUFFICIENT' && c.eventPearsonR !== null && Math.abs(c.eventPearsonR) >= 0.3)
      .sort((a, b) => Math.abs(b.eventPearsonR || 0) - Math.abs(a.eventPearsonR || 0));

    if (significantCorrs.length > 0) {
      const top = significantCorrs[0];
      keyFindings.push(
        `Korelasi terkuat teramati pada ${top.label} (Pearson r=${top.eventPearsonR}, Spearman ρ=${top.eventSpearmanRho ?? '--'}, n=${top.sampleSize}).`
      );
    } else {
      keyFindings.push(
        `Belum ditemukan korelasi linear sedang/kuat (|r| ≥ 0.3) atau ukuran sampel berpasangan masih di bawah ambang n ≥ ${MINIMUM_CORRELATION_SAMPLE}.`
      );
    }

    const dryBin = regimeBreakdowns.find((b) => b.binId === 'RAIN_DRY');
    const rainLight = regimeBreakdowns.find((b) => b.binId === 'RAIN_LIGHT');
    const rainHeavy = regimeBreakdowns.find((b) => b.binId === 'RAIN_HEAVY');
    const rainEvents = (rainLight?.eventsCount || 0) + (rainHeavy?.eventsCount || 0);
    if (rainEvents > 0 || (dryBin?.eventsCount || 0) > 0) {
      keyFindings.push(
        `Distribusi curah hujan pada sampel tertaut: ${rainEvents} kejadian saat hujan vs ${dryBin?.eventsCount || 0} kejadian saat kondisi kering (0 mm).`
      );
    }
  }

  if (strikeAnalysis.totalStrikes > 0) {
    keyFindings.push(
      `Analisis Strike (WSR): ${strikeAnalysis.totalStrikes} insiden tercatat (${strikeAnalysis.damageStrikes} dengan indikasi kerusakan), ${strikeAnalysis.matchedStrikes} tertaut cuaca WIII.`
    );
  }

  const now = new Date(nowMs);
  return {
    airportIcao: 'WIII',
    generatedAtUtc: now.toISOString(),
    generatedAtWib: formatWibString(now),
    filtersApplied: filters,
    datasetStats: {
      totalEventsEvaluated: evaluatedEvents.length,
      weatherMatchedEvents: matchedEvents.length,
      matchedActualCount,
      matchedModelCount,
      unmatchedEventsCount: evaluatedEvents.length - matchedEvents.length,
      totalIndividualsEvaluated: evaluatedEvents.reduce((s, e) => s + (e.count || 0), 0),
      hourlyWeatherSlotsEvaluated: hourlyBuckets.length
    },
    parameterCorrelations,
    regimeBreakdowns,
    speciesSensitivity,
    zonePatterns,
    strikeAnalysis,
    keyFindings
  };
}
