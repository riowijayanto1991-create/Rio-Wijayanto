import { WeatherObservationRecord } from '../types/wbwhi';

export const COMPASS_16_SECTORS = [
  'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
  'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'
] as const;

export type Compass16Sector = (typeof COMPASS_16_SECTORS)[number];

export interface WindRoseSectorBin {
  sector: Compass16Sector;
  centerAngleDeg: number;
  b0_5: number;     // 0 - 5 kt
  b6_10: number;    // 6 - 10 kt
  b11_15: number;   // 11 - 15 kt
  bOver15: number;  // > 15 kt
  total: number;
  pct: number;
}

export interface WindRoseSummary {
  sectors: WindRoseSectorBin[];
  totalRecords: number;
  totalDirectionalSamples: number;
  calmCount: number;
  vrbCount: number;
  missingCount: number;
  maxSectorCount: number;
  dominantSector: string | null;
  dominantPct: number;
  meanSpeedKt: number | null;
  maxGustKt: number | null;
}

export interface RunwayWindComponent {
  runwayId: string;
  runwayPair: string;
  trueHeadingDeg: number;
  headwindKt: number; // positive = headwind, negative = tailwind
  crosswindKt: number; // absolute magnitude
  crosswindFrom: 'Kiri' | 'Kanan' | 'Sejajar';
  windStatus: 'Favorable' | 'Crosswind Ringan' | 'Crosswind Sedang' | 'Crosswind Kuat';
}

export type HistoryTimePreset = '24h' | '7d' | '30d' | 'custom';

export interface HistorySummaryStats {
  totalSamples: number;
  tempMin: number | null;
  tempAvg: number | null;
  tempMax: number | null;
  humidityAvg: number | null;
  windAvgKt: number | null;
  windMaxKt: number | null;
  gustMaxKt: number | null;
  rainfallTotalMm: number;
  visibilityMinM: number | null;
  thunderstormCount: number;
}

export function formatWibDateTime(
  input: string | number | Date | null | undefined,
  options?: { withSeconds?: boolean; timeOnly?: boolean; dateOnly?: boolean }
): string {
  if (!input) return '--';
  try {
    const date = new Date(input);
    if (isNaN(date.getTime())) return '--';

    if (options?.dateOnly) {
      return new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      }).format(date);
    }

    const timeStr = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: options?.withSeconds ? '2-digit' : undefined,
      hour12: false
    })
      .format(date)
      .replace(/\./g, ':');

    if (options?.timeOnly) {
      return `${timeStr} WIB`;
    }

    const dateStr = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    }).format(date);

    return `${dateStr}, ${timeStr} WIB`;
  } catch {
    return '--';
  }
}

export function formatUtcDateTime(input: string | number | Date | null | undefined): string {
  if (!input) return '--';
  try {
    const date = new Date(input);
    if (isNaN(date.getTime())) return '--';
    const d = date.getUTCDate().toString().padStart(2, '0');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const m = months[date.getUTCMonth()];
    const y = date.getUTCFullYear();
    const hh = date.getUTCHours().toString().padStart(2, '0');
    const mm = date.getUTCMinutes().toString().padStart(2, '0');
    return `${d} ${m} ${y} ${hh}:${mm} UTC`;
  } catch {
    return '--';
  }
}

export function degreesToSector16(deg: number | null | undefined): Compass16Sector | null {
  if (deg === null || deg === undefined || !Number.isFinite(deg)) return null;
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 22.5) % 16;
  return COMPASS_16_SECTORS[idx];
}

export function computeWindRoseData(observations: WeatherObservationRecord[]): WindRoseSummary {
  const sectors: WindRoseSectorBin[] = COMPASS_16_SECTORS.map((sector, idx) => ({
    sector,
    centerAngleDeg: idx * 22.5,
    b0_5: 0,
    b6_10: 0,
    b11_15: 0,
    bOver15: 0,
    total: 0,
    pct: 0
  }));

  let calmCount = 0;
  let vrbCount = 0;
  let missingCount = 0;
  let totalDirectionalSamples = 0;
  let speedSum = 0;
  let speedCount = 0;
  let maxGustKt: number | null = null;

  for (const obs of observations) {
    const spd = obs.windSpeedKt;
    const gust = obs.windGustKt;

    if (spd !== null && spd !== undefined && Number.isFinite(spd)) {
      speedSum += spd;
      speedCount++;
      if (maxGustKt === null || spd > maxGustKt) {
        maxGustKt = spd;
      }
    }
    if (gust !== null && gust !== undefined && Number.isFinite(gust)) {
      if (maxGustKt === null || gust > maxGustKt) {
        maxGustKt = gust;
      }
    }

    if (spd === null || spd === undefined || !Number.isFinite(spd)) {
      missingCount++;
      continue;
    }

    if (spd === 0) {
      calmCount++;
      continue;
    }

    if (obs.windDirectionCardinal === 'VRB' || obs.windDirectionDeg === null || obs.windDirectionDeg === undefined) {
      vrbCount++;
      continue;
    }

    const sectorName = degreesToSector16(obs.windDirectionDeg);
    if (!sectorName) {
      missingCount++;
      continue;
    }

    const idx = COMPASS_16_SECTORS.indexOf(sectorName);
    const bin = sectors[idx];
    if (spd <= 5) bin.b0_5++;
    else if (spd <= 10) bin.b6_10++;
    else if (spd <= 15) bin.b11_15++;
    else bin.bOver15++;

    bin.total++;
    totalDirectionalSamples++;
  }

  let maxSectorCount = 0;
  let dominantSector: string | null = null;
  let dominantPct = 0;

  for (const bin of sectors) {
    bin.pct = totalDirectionalSamples > 0 ? Math.round((bin.total / totalDirectionalSamples) * 1000) / 10 : 0;
    if (bin.total > maxSectorCount) {
      maxSectorCount = bin.total;
      dominantSector = bin.sector;
      dominantPct = bin.pct;
    }
  }

  return {
    sectors,
    totalRecords: observations.length,
    totalDirectionalSamples,
    calmCount,
    vrbCount,
    missingCount,
    maxSectorCount,
    dominantSector,
    dominantPct,
    meanSpeedKt: speedCount > 0 ? Math.round((speedSum / speedCount) * 10) / 10 : null,
    maxGustKt: maxGustKt !== null ? Math.round(maxGustKt * 10) / 10 : null
  };
}

/**
 * CGK / WIII Runways (AIP Indonesia WIII AD 2.12 true bearings: 068.3° / 248.3°)
 */
export const CGK_RUNWAY_ENDS = [
  { runwayId: '07R', runwayPair: '07R/25L (Selatan)', trueHeadingDeg: 68.3 },
  { runwayId: '25L', runwayPair: '07R/25L (Selatan)', trueHeadingDeg: 248.3 },
  { runwayId: '07L', runwayPair: '07L/25R (Tengah)', trueHeadingDeg: 68.3 },
  { runwayId: '25R', runwayPair: '07L/25R (Tengah)', trueHeadingDeg: 248.3 },
  { runwayId: '06', runwayPair: '06/24 (Utara)', trueHeadingDeg: 68.3 },
  { runwayId: '24', runwayPair: '06/24 (Utara)', trueHeadingDeg: 248.3 }
] as const;

export function computeRunwayWindComponents(
  windDirectionDeg: number | null | undefined,
  windSpeedKt: number | null | undefined
): RunwayWindComponent[] {
  if (
    windDirectionDeg === null ||
    windDirectionDeg === undefined ||
    !Number.isFinite(windDirectionDeg) ||
    windSpeedKt === null ||
    windSpeedKt === undefined ||
    !Number.isFinite(windSpeedKt)
  ) {
    return [];
  }

  return CGK_RUNWAY_ENDS.map((rwy) => {
    const diffDeg = ((windDirectionDeg - rwy.trueHeadingDeg + 540) % 360) - 180;
    const rad = (diffDeg * Math.PI) / 180;
    const headwindKt = Math.round(windSpeedKt * Math.cos(rad) * 10) / 10;
    const rawCross = windSpeedKt * Math.sin(rad);
    const crosswindKt = Math.round(Math.abs(rawCross) * 10) / 10;
    const crosswindFrom: 'Kiri' | 'Kanan' | 'Sejajar' =
      crosswindKt < 0.5 ? 'Sejajar' : rawCross > 0 ? 'Kanan' : 'Kiri';

    let windStatus: RunwayWindComponent['windStatus'] = 'Favorable';
    if (crosswindKt >= 15) windStatus = 'Crosswind Kuat';
    else if (crosswindKt >= 10) windStatus = 'Crosswind Sedang';
    else if (crosswindKt >= 5 || headwindKt < 0) windStatus = 'Crosswind Ringan';

    return {
      runwayId: rwy.runwayId,
      runwayPair: rwy.runwayPair,
      trueHeadingDeg: rwy.trueHeadingDeg,
      headwindKt,
      crosswindKt,
      crosswindFrom,
      windStatus
    };
  });
}

export function filterObservationsByRange(
  observations: WeatherObservationRecord[],
  preset: HistoryTimePreset,
  customStartDate?: string,
  customEndDate?: string,
  nowMs: number = Date.now()
): WeatherObservationRecord[] {
  let startMs: number;
  let endMs: number = nowMs;

  if (preset === '24h') {
    startMs = nowMs - 24 * 60 * 60 * 1000;
  } else if (preset === '7d') {
    startMs = nowMs - 7 * 24 * 60 * 60 * 1000;
  } else if (preset === '30d') {
    startMs = nowMs - 30 * 24 * 60 * 60 * 1000;
  } else {
    startMs = customStartDate ? new Date(`${customStartDate}T00:00:00+07:00`).getTime() : 0;
    endMs = customEndDate ? new Date(`${customEndDate}T23:59:59+07:00`).getTime() : nowMs;
  }

  return observations
    .filter((obs) => {
      const ts = new Date(obs.observationTimestampUtc).getTime();
      if (!Number.isFinite(ts)) return false;
      if (Number.isFinite(startMs) && ts < startMs) return false;
      if (Number.isFinite(endMs) && ts > endMs) return false;
      return true;
    })
    .sort((a, b) => new Date(a.observationTimestampUtc).getTime() - new Date(b.observationTimestampUtc).getTime());
}

export function computeHistorySummaryStats(observations: WeatherObservationRecord[]): HistorySummaryStats {
  const temps = observations.map((o) => o.temperatureC).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const rhs = observations.map((o) => o.relativeHumidityPct).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const winds = observations.map((o) => o.windSpeedKt).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const gusts = observations.map((o) => o.windGustKt).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const vis = observations.map((o) => o.visibilityM).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const rainSum = observations.reduce((acc, o) => acc + (typeof o.rainfallMm === 'number' && Number.isFinite(o.rainfallMm) ? o.rainfallMm : 0), 0);
  const tsCount = observations.filter((o) => o.thunderstorm).length;

  const avg = (arr: number[]) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null);

  return {
    totalSamples: observations.length,
    tempMin: temps.length ? Math.round(Math.min(...temps) * 10) / 10 : null,
    tempAvg: avg(temps),
    tempMax: temps.length ? Math.round(Math.max(...temps) * 10) / 10 : null,
    humidityAvg: avg(rhs),
    windAvgKt: avg(winds),
    windMaxKt: winds.length ? Math.round(Math.max(...winds) * 10) / 10 : null,
    gustMaxKt: gusts.length ? Math.round(Math.max(...gusts) * 10) / 10 : null,
    rainfallTotalMm: Math.round(rainSum * 10) / 10,
    visibilityMinM: vis.length ? Math.round(Math.min(...vis)) : null,
    thunderstormCount: tsCount
  };
}
