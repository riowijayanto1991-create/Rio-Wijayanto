/**
 * Source-Specific Weather Data Adapters for Soekarno-Hatta International Airport (WIII / CGK)
 *
 * Strict Data Integrity Rules:
 * - Never invent API endpoints or fabricate actual observations.
 * - Never use Gemini/LLM output as meteorological observations.
 * - Identify every record's source, source timestamp (UTC & WIB), and retrieval timestamp.
 * - Clearly distinguish actual airport observations (METAR WIII), forecasts (TAF WIII, BMKG 3-hourly),
 *   and numerical weather prediction model outputs (Open-Meteo).
 */

import {
  WeatherDataQualityStatus,
  WeatherForecastRecord,
  WeatherObservationRecord
} from '../../../src/types/wbwhi';
import {
  degreesToCompass,
  formatAirportTime,
  interpretWmoCode
} from '../../../src/utils/weatherCalculations';
import {
  getOpenMeteoCooldownRemainingSec,
  markOpenMeteoRateLimited,
  recordOpenMeteoFreshSync
} from '../openMeteoCooldown';

const USER_AGENT = 'WHU-Operational-System-WIII/1.0 (PT Angkasa Pura Indonesia; CGK Wildlife Hazard Unit)';
const WIII_LAT = -6.1256;
const WIII_LON = 106.6559;

export interface AdapterResult<T> {
  records: T[];
  attempts: number;
  sourceTimestampUtc: string | null;
  metadataNote?: string;
}

async function fetchJsonWithRetry(url: string, maxRetries: number = 3): Promise<{ data: any; attempts: number }> {
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);

    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json'
        }
      });
      clearTimeout(timeoutId);

      if (res.status === 204) {
        return { data: [], attempts: attempt };
      }

      if (res.status === 429) {
        const retryAfter = res.headers.get('retry-after');
        if (url.includes('open-meteo.com')) {
          markOpenMeteoRateLimited(retryAfter);
        }
        const err: any = new Error(
          `HTTP 429 Too Many Requests${retryAfter ? ` (Retry-After: ${retryAfter}s)` : ''}`
        );
        err.noRetry = true;
        throw err;
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }

      const data = await res.json();
      return { data, attempts: attempt };
    } catch (err: any) {
      clearTimeout(timeoutId);
      lastError = err instanceof Error ? err : new Error(String(err));
      if (err?.noRetry) {
        break;
      }
      if (attempt < maxRetries) {
        const delayMs = attempt * 1000;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  throw lastError || new Error('Gagal menghubungi penyedia data cuaca');
}

function normalizeIsoTimestamp(value: unknown, unixSecondsFallback?: unknown): string | null {
  if (typeof value === 'string' && value.trim()) {
    const clean = value.trim().includes('T') ? value.trim() : `${value.trim().replace(' ', 'T')}Z`;
    const d = new Date(clean);
    if (!isNaN(d.getTime())) {
      return d.toISOString();
    }
  }
  if (typeof unixSecondsFallback === 'number' && Number.isFinite(unixSecondsFallback)) {
    const ms = unixSecondsFallback > 1e12 ? unixSecondsFallback : unixSecondsFallback * 1000;
    const d = new Date(ms);
    if (!isNaN(d.getTime())) {
      return d.toISOString();
    }
  }
  return null;
}

function parseMetarVisibilityMeters(visib: unknown): number | null {
  if (visib === null || visib === undefined) return null;
  if (typeof visib === 'number' && Number.isFinite(visib)) {
    // AviationWeather JSON returns statute miles (e.g. 4.97 mi -> ~8000 m, 6.21 mi -> ~10000 m)
    const meters = Math.round(visib * 1609.34);
    // Clean rounding for standard ICAO 50m/100m steps when close to 8000/9999/10000
    if (meters >= 9900 && meters <= 10100) return 10000;
    return meters;
  }
  if (typeof visib === 'string') {
    const clean = visib.trim();
    if (clean === '10+' || clean === '10') return 16093;
    const num = parseFloat(clean.replace('+', ''));
    if (Number.isFinite(num)) {
      return Math.round(num * 1609.34);
    }
  }
  return null;
}

function parseCloudsSummary(clouds: any, fallbackCover?: string | null): {
  oktas: number | null;
  pct: number | null;
  ceilingFt: number | null;
} {
  const coverMap: Record<string, { oktas: number; pct: number }> = {
    SKC: { oktas: 0, pct: 0 },
    CLR: { oktas: 0, pct: 0 },
    NSC: { oktas: 0, pct: 0 },
    CAVOK: { oktas: 0, pct: 0 },
    FEW: { oktas: 2, pct: 25 },
    SCT: { oktas: 4, pct: 50 },
    BKN: { oktas: 6, pct: 75 },
    OVC: { oktas: 8, pct: 100 },
    VV: { oktas: 8, pct: 100 }
  };

  let maxOktas: number | null = null;
  let maxPct: number | null = null;
  let ceilingFt: number | null = null;

  if (Array.isArray(clouds) && clouds.length > 0) {
    for (const c of clouds) {
      const code = String(c?.cover || '').toUpperCase().trim();
      const mapped = coverMap[code];
      if (mapped) {
        if (maxOktas === null || mapped.oktas > maxOktas) {
          maxOktas = mapped.oktas;
          maxPct = mapped.pct;
        }
      }
      if ((code === 'BKN' || code === 'OVC' || code === 'VV') && typeof c?.base === 'number') {
        if (ceilingFt === null || c.base < ceilingFt) {
          ceilingFt = c.base;
        }
      }
    }
  } else if (fallbackCover) {
    const code = String(fallbackCover).toUpperCase().trim();
    const mapped = coverMap[code];
    if (mapped) {
      maxOktas = mapped.oktas;
      maxPct = mapped.pct;
    }
  }

  return { oktas: maxOktas, pct: maxPct, ceilingFt };
}

function decodeWxStringDescription(wxString: string | null, cloudOktas: number | null): {
  description: string;
  thunderstorm: boolean;
} {
  const wx = (wxString || '').trim();
  const isTs = /\b(TS|VCTS|TSRA|\+TSRA|-TSRA|TSGR|TSGS)\b/i.test(wx);

  if (isTs) {
    return { description: `Badai Petir / Konvektif (${wx})`, thunderstorm: true };
  }
  if (/\+RA/i.test(wx)) return { description: `Hujan Lebat (${wx})`, thunderstorm: false };
  if (/-RA|RA|SHRA/i.test(wx)) return { description: `Hujan (${wx})`, thunderstorm: false };
  if (/DZ/i.test(wx)) return { description: `Gerimis (${wx})`, thunderstorm: false };
  if (/FG/i.test(wx)) return { description: `Kabut (${wx})`, thunderstorm: false };
  if (/HZ|BR|FU/i.test(wx)) return { description: `Kabut Tipis / Haze (${wx})`, thunderstorm: false };
  if (wx) return { description: wx, thunderstorm: false };

  if (cloudOktas === 0) return { description: 'Cerah / CAVOK', thunderstorm: false };
  if (cloudOktas !== null && cloudOktas <= 2) return { description: 'Cerah Berawan Ringan (FEW)', thunderstorm: false };
  if (cloudOktas !== null && cloudOktas <= 4) return { description: 'Berawan Sebagian (SCT)', thunderstorm: false };
  if (cloudOktas !== null && cloudOktas <= 7) return { description: 'Berawan Tebal (BKN)', thunderstorm: false };
  if (cloudOktas === 8) return { description: 'Mendung Penuh (OVC)', thunderstorm: false };
  return { description: 'Observasi METAR WIII', thunderstorm: false };
}

export function validateObservation(obs: WeatherObservationRecord): WeatherObservationRecord {
  const notes: string[] = [];

  if (obs.temperatureC !== null && (obs.temperatureC < -10 || obs.temperatureC > 55)) {
    notes.push(`Suhu di luar rentang wajar (${obs.temperatureC}°C)`);
    obs.temperatureC = null;
  }
  if (obs.relativeHumidityPct !== null && (obs.relativeHumidityPct < 0 || obs.relativeHumidityPct > 100)) {
    notes.push(`Kelembapan di luar rentang 0-100% (${obs.relativeHumidityPct}%)`);
    obs.relativeHumidityPct = null;
  }
  if (obs.windSpeedKt !== null && (obs.windSpeedKt < 0 || obs.windSpeedKt > 150)) {
    notes.push(`Kecepatan angin tidak wajar (${obs.windSpeedKt} kt)`);
    obs.windSpeedKt = null;
  }
  if (obs.windDirectionDeg !== null && (obs.windDirectionDeg < 0 || obs.windDirectionDeg > 360)) {
    notes.push(`Arah angin tidak valid (${obs.windDirectionDeg}°)`);
    obs.windDirectionDeg = null;
  }
  if (obs.atmosphericPressureHpa !== null && (obs.atmosphericPressureHpa < 850 || obs.atmosphericPressureHpa > 1085)) {
    notes.push(`Tekanan udara tidak wajar (${obs.atmosphericPressureHpa} hPa)`);
    obs.atmosphericPressureHpa = null;
  }
  if (obs.visibilityM !== null && obs.visibilityM < 0) {
    notes.push(`Visibilitas negatif (${obs.visibilityM} m)`);
    obs.visibilityM = null;
  }

  const missingCore = [
    obs.temperatureC,
    obs.windSpeedKt,
    obs.visibilityM,
    obs.atmosphericPressureHpa
  ].filter((v) => v === null).length;

  let quality: WeatherDataQualityStatus = 'VALID';
  if (notes.length > 0 || missingCore >= 2) {
    quality = 'PARTIAL';
  }

  return {
    ...obs,
    dataQualityStatus: quality,
    validationNotes: notes.length > 0 ? notes : undefined
  };
}

/**
 * Derive Relative Humidity (%) from Temperature and Dew Point using Magnus-Tetens formula
 */
function computeRelativeHumidityFromTempDew(tempC: number | null, dewC: number | null): number | null {
  if (tempC === null || dewC === null) return null;
  const a = 17.625;
  const b = 243.04;
  const rh = 100 * (Math.exp((a * dewC) / (b + dewC)) / Math.exp((a * tempC) / (b + tempC)));
  return Math.max(0, Math.min(100, Math.round(rh)));
}

/**
 * ADAPTER 1: Official METAR WIII (AviationWeather.gov / NOAA ICAO Feed)
 * Fetches up to last 24 hours of official WIII airport meteorological reports.
 */
export async function fetchMetarWiiiAdapter(hoursLookback: number = 24): Promise<AdapterResult<WeatherObservationRecord>> {
  const safeHours = Math.max(1, Math.min(72, Math.round(hoursLookback)));
  const url = `https://aviationweather.gov/api/data/metar?ids=WIII&format=json&hours=${safeHours}`;
  const { data, attempts } = await fetchJsonWithRetry(url, 3);

  const items = Array.isArray(data) ? data : [];
  const retrievedAtUtc = new Date().toISOString();
  const records: WeatherObservationRecord[] = [];

  for (const m of items) {
    const obsUtc = normalizeIsoTimestamp(m?.reportTime, m?.obsTime) || normalizeIsoTimestamp(m?.receiptTime);
    if (!obsUtc) continue;

    const rawWdir = m?.wdir;
    const isVariableWind = typeof rawWdir === 'string' && rawWdir.toUpperCase() === 'VRB';
    const windDirDeg = typeof rawWdir === 'number' && Number.isFinite(rawWdir) ? rawWdir : null;
    const windDirCardinal = isVariableWind ? 'VRB' : degreesToCompass(windDirDeg);

    const tempC = typeof m?.temp === 'number' ? Math.round(m.temp * 10) / 10 : null;
    const dewC = typeof m?.dewp === 'number' ? Math.round(m.dewp * 10) / 10 : null;
    const cloudStats = parseCloudsSummary(m?.clouds, m?.cover);
    const wxString = typeof m?.wxString === 'string' && m.wxString.trim() ? m.wxString.trim() : null;
    const decodedWx = decodeWxStringDescription(wxString, cloudStats.oktas);

    // Check raw METAR string too in case TS appears outside wxString
    const rawReport = typeof m?.rawOb === 'string' ? m.rawOb : null;
    const rawHasTs = Boolean(rawReport && /\s(VCTS|\+?TSRA|-?TS|TSGR)\b/i.test(rawReport));

    const record: WeatherObservationRecord = validateObservation({
      id: `METAR_WIII_${obsUtc}`,
      airportIcao: 'WIII',
      airportIata: 'CGK',
      source: 'METAR_WIII',
      sourceName: 'AviationWeather.gov / ICAO Official METAR (WIII)',
      dataType: 'ACTUAL_OBSERVATION',
      observationTimestampUtc: obsUtc,
      observationTimestampWib: formatAirportTime(obsUtc, 'Asia/Jakarta', { showDate: true }),
      retrievedAtUtc,
      createdAt: retrievedAtUtc,
      updatedAt: retrievedAtUtc,
      temperatureC: tempC,
      relativeHumidityPct: computeRelativeHumidityFromTempDew(tempC, dewC),
      windSpeedKt: typeof m?.wspd === 'number' ? Math.round(m.wspd) : null,
      windDirectionDeg: windDirDeg,
      windDirectionCardinal: windDirCardinal,
      windGustKt: typeof m?.wgst === 'number' ? Math.round(m.wgst) : null,
      rainfallMm: null, // Standard METAR does not report mm totals directly unless RMK P-group present
      visibilityM: parseMetarVisibilityMeters(m?.visib),
      cloudCoverageOktas: cloudStats.oktas,
      cloudCoveragePct: cloudStats.pct,
      cloudCeilingFt: cloudStats.ceilingFt,
      atmosphericPressureHpa: typeof m?.altim === 'number' ? Math.round(m.altim) : null,
      dewPointC: dewC,
      weatherPhenomena: wxString || (m?.cover ? String(m.cover) : null),
      weatherDescription: decodedWx.description,
      thunderstorm: decodedWx.thunderstorm || rawHasTs,
      rawReport,
      flightCategory: typeof m?.fltCat === 'string' ? m.fltCat : null,
      dataQualityStatus: 'VALID'
    });

    records.push(record);
  }

  records.sort((a, b) => new Date(b.observationTimestampUtc).getTime() - new Date(a.observationTimestampUtc).getTime());

  return {
    records,
    attempts,
    sourceTimestampUtc: records[0]?.observationTimestampUtc || null
  };
}

/**
 * ADAPTER 2: Official TAF WIII (AviationWeather.gov / NOAA ICAO Feed)
 */
export async function fetchTafWiiiAdapter(): Promise<AdapterResult<WeatherForecastRecord>> {
  const url = 'https://aviationweather.gov/api/data/taf?ids=WIII&format=json';
  const { data, attempts } = await fetchJsonWithRetry(url, 3);

  const items = Array.isArray(data) ? data : [];
  const retrievedAtUtc = new Date().toISOString();
  const records: WeatherForecastRecord[] = [];

  for (const t of items) {
    const issuedAtUtc =
      normalizeIsoTimestamp(t?.issueTime) ||
      normalizeIsoTimestamp(t?.bulletinTime) ||
      retrievedAtUtc;
    const rawTaf = typeof t?.rawTAF === 'string' ? t.rawTAF : null;
    const fcsts = Array.isArray(t?.fcsts) ? t.fcsts : [];

    for (let idx = 0; idx < fcsts.length; idx++) {
      const f = fcsts[idx];
      const validFromUtc = normalizeIsoTimestamp(null, f?.timeFrom);
      const validToUtc = normalizeIsoTimestamp(null, f?.timeTo);
      if (!validFromUtc || !validToUtc) continue;

      const rawWdir = f?.wdir;
      const isVrb = typeof rawWdir === 'string' && rawWdir.toUpperCase() === 'VRB';
      const windDirDeg = typeof rawWdir === 'number' && Number.isFinite(rawWdir) ? rawWdir : null;
      const windDirCardinal = isVrb ? 'VRB' : degreesToCompass(windDirDeg);
      const cloudStats = parseCloudsSummary(f?.clouds, null);
      const wxString = typeof f?.wxString === 'string' && f.wxString.trim() ? f.wxString.trim() : null;
      const decodedWx = decodeWxStringDescription(wxString, cloudStats.oktas);

      records.push({
        id: `TAF_WIII_${issuedAtUtc}_${validFromUtc}_${idx}`,
        airportIcao: 'WIII',
        airportIata: 'CGK',
        source: 'TAF_WIII',
        sourceName: 'AviationWeather.gov / ICAO Official TAF (WIII)',
        attribution: 'NOAA Aviation Weather Center / ICAO TAF WIII',
        forecastHorizon: 'TAF_PERIOD',
        issuedAtUtc,
        validFromUtc,
        validToUtc,
        validFromWib: formatAirportTime(validFromUtc, 'Asia/Jakarta', { showDate: true }),
        retrievedAtUtc,
        createdAt: retrievedAtUtc,
        updatedAt: retrievedAtUtc,
        temperatureC: null,
        relativeHumidityPct: null,
        windSpeedKt: typeof f?.wspd === 'number' ? Math.round(f.wspd) : null,
        windDirectionDeg: windDirDeg,
        windDirectionCardinal: windDirCardinal,
        windGustKt: typeof f?.wgst === 'number' ? Math.round(f.wgst) : null,
        rainfallMm: null,
        precipitationProbabilityPct: typeof f?.probability === 'number' ? f.probability : null,
        visibilityM: parseMetarVisibilityMeters(f?.visib),
        cloudCoverageOktas: cloudStats.oktas,
        cloudCoveragePct: cloudStats.pct,
        cloudCeilingFt: cloudStats.ceilingFt,
        atmosphericPressureHpa: typeof f?.altim === 'number' ? Math.round(f.altim) : null,
        weatherPhenomena: wxString,
        weatherDescription: decodedWx.description,
        thunderstorm: decodedWx.thunderstorm,
        changeIndicator: typeof f?.fcstChange === 'string' ? f.fcstChange : 'BASE',
        rawTaf,
        dataQualityStatus: 'VALID'
      });
    }
  }

  return {
    records,
    attempts,
    sourceTimestampUtc: records[0]?.issuedAtUtc || null
  };
}

/**
 * ADAPTER 3: BMKG Open Data Public Forecast (ADM4 Kec. Benda / Perimeter CGK)
 * Provides 3-hourly official Indonesian meteorological forecasts for 3 days.
 * Attribution to BMKG is mandatory per Open Data license.
 */
export async function fetchBmkgForecastAdapter(adm4Code: string = '36.71.04.1003'): Promise<AdapterResult<WeatherForecastRecord>> {
  const cleanAdm4 = /^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(adm4Code.trim()) ? adm4Code.trim() : '36.71.04.1003';
  const url = `https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=${encodeURIComponent(cleanAdm4)}`;
  const { data, attempts } = await fetchJsonWithRetry(url, 3);

  const retrievedAtUtc = new Date().toISOString();
  const records: WeatherForecastRecord[] = [];
  const dataArr = Array.isArray(data?.data) ? data.data : [];
  const lokasi = data?.lokasi || dataArr[0]?.lokasi || {};
  const locationText = [lokasi?.desa, lokasi?.kecamatan, lokasi?.kotkab].filter(Boolean).join(', ') || cleanAdm4;

  for (const block of dataArr) {
    const cuacaDays = Array.isArray(block?.cuaca) ? block.cuaca : [];
    for (const dayEntries of cuacaDays) {
      if (!Array.isArray(dayEntries)) continue;
      for (const item of dayEntries) {
        const validFromUtc = normalizeIsoTimestamp(item?.datetime || item?.utc_datetime);
        if (!validFromUtc) continue;
        const validToUtc = new Date(new Date(validFromUtc).getTime() + 3 * 3600 * 1000).toISOString();
        const issuedAtUtc = normalizeIsoTimestamp(item?.analysis_date) || retrievedAtUtc;

        const wsKmh = typeof item?.ws === 'number' ? item.ws : null;
        const wsKt = wsKmh !== null ? Math.round(wsKmh * 0.539957) : null;
        const windDirDeg = typeof item?.wd_deg === 'number' ? Math.round(item.wd_deg) : null;
        const tccPct = typeof item?.tcc === 'number' ? Math.max(0, Math.min(100, Math.round(item.tcc))) : null;
        const oktas = tccPct !== null ? Math.round((tccPct / 100) * 8) : null;
        const bmkgCode = item?.weather !== undefined && item?.weather !== null ? String(item.weather) : null;
        const desc = String(item?.weather_desc || item?.weather_desc_en || 'Prakiraan BMKG');
        const isTs =
          bmkgCode === '95' ||
          bmkgCode === '96' ||
          bmkgCode === '97' ||
          bmkgCode === '99' ||
          /petir|thunder/i.test(desc);

        let visM: number | null = null;
        if (typeof item?.vs === 'number' && Number.isFinite(item.vs)) {
          visM = Math.round(item.vs);
        } else if (typeof item?.vs_text === 'string') {
          const m = item.vs_text.match(/(\d+(?:\.\d+)?)/);
          if (m) {
            const val = parseFloat(m[1]);
            visM = item.vs_text.toLowerCase().includes('km') ? Math.round(val * 1000) : Math.round(val);
          }
        }

        records.push({
          id: `BMKG_${cleanAdm4}_${validFromUtc}`,
          airportIcao: 'WIII',
          airportIata: 'CGK',
          source: 'BMKG_FORECAST',
          sourceName: `BMKG Prakiraan Cuaca (${locationText})`,
          attribution: 'Sumber Data: BMKG (Badan Meteorologi, Klimatologi, dan Geofisika)',
          forecastHorizon: 'BMKG_3H',
          issuedAtUtc,
          validFromUtc,
          validToUtc,
          validFromWib: formatAirportTime(validFromUtc, 'Asia/Jakarta', { showDate: true }),
          retrievedAtUtc,
          createdAt: retrievedAtUtc,
          updatedAt: retrievedAtUtc,
          temperatureC: typeof item?.t === 'number' ? Math.round(item.t * 10) / 10 : null,
          relativeHumidityPct: typeof item?.hu === 'number' ? Math.round(item.hu) : null,
          windSpeedKt: wsKt,
          windDirectionDeg: windDirDeg,
          windDirectionCardinal: typeof item?.wd === 'string' && item.wd ? item.wd : degreesToCompass(windDirDeg),
          windGustKt: null,
          rainfallMm: typeof item?.tp === 'number' ? Math.round(item.tp * 10) / 10 : null,
          precipitationProbabilityPct: null,
          visibilityM: visM,
          cloudCoverageOktas: oktas,
          cloudCoveragePct: tccPct,
          cloudCeilingFt: null,
          atmosphericPressureHpa: null,
          weatherPhenomena: bmkgCode ? `BMKG-${bmkgCode}` : null,
          weatherDescription: desc,
          thunderstorm: isTs,
          changeIndicator: null,
          rawTaf: null,
          dataQualityStatus: 'VALID'
        });
      }
    }
  }

  return {
    records,
    attempts,
    sourceTimestampUtc: records[0]?.issuedAtUtc || retrievedAtUtc,
    metadataNote: locationText
  };
}

/**
 * ADAPTER 4: Open-Meteo Numerical Weather Prediction Model (Fallback/Supplementary at WIII ARP)
 * Provides current model parameters (rainfall, humidity, cloud %, pressure) + 24h hourly & 7-day forecasts.
 * Strictly tagged as MODEL_OBSERVATION / Forecast — never disguised as an airport sensor reading.
 */
export async function fetchOpenMeteoWiiiAdapter(): Promise<{
  currentModelObservation: WeatherObservationRecord | null;
  hourlyForecasts: WeatherForecastRecord[];
  dailyForecasts: WeatherForecastRecord[];
  attempts: number;
  sourceTimestampUtc: string | null;
}> {
  const cooldownSec = getOpenMeteoCooldownRemainingSec();
  if (cooldownSec > 0) {
    throw new Error(`Open-Meteo cooldown aktif (${cooldownSec} detik); arsip tersimpan tetap digunakan`);
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${WIII_LAT}&longitude=${WIII_LON}` +
    `&current=temperature_2m,relative_humidity_2m,dew_point_2m,precipitation,rain,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility` +
    `&hourly=temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant` +
    `&forecast_days=7&wind_speed_unit=kn&timezone=UTC`;

  const { data, attempts } = await fetchJsonWithRetry(url, 3);
  recordOpenMeteoFreshSync();
  const retrievedAtUtc = new Date().toISOString();

  let currentModelObservation: WeatherObservationRecord | null = null;
  const cur = data?.current;
  if (cur) {
    const obsUtc = normalizeIsoTimestamp(cur.time) || retrievedAtUtc;
    const wmoCode = typeof cur.weather_code === 'number' ? cur.weather_code : 0;
    const wmo = interpretWmoCode(wmoCode);
    const windDeg = typeof cur.wind_direction_10m === 'number' ? Math.round(cur.wind_direction_10m) : null;
    const cloudPct = typeof cur.cloud_cover === 'number' ? Math.round(cur.cloud_cover) : null;
    const oktas = cloudPct !== null ? Math.round((cloudPct / 100) * 8) : null;

    currentModelObservation = validateObservation({
      id: `OPEN_METEO_${obsUtc}`,
      airportIcao: 'WIII',
      airportIata: 'CGK',
      source: 'OPEN_METEO',
      sourceName: 'Open-Meteo NWP Model (WIII ARP -6.1256, 106.6559)',
      dataType: 'MODEL_OBSERVATION',
      observationTimestampUtc: obsUtc,
      observationTimestampWib: formatAirportTime(obsUtc, 'Asia/Jakarta', { showDate: true }),
      retrievedAtUtc,
      createdAt: retrievedAtUtc,
      updatedAt: retrievedAtUtc,
      temperatureC: typeof cur.temperature_2m === 'number' ? Math.round(cur.temperature_2m * 10) / 10 : null,
      relativeHumidityPct: typeof cur.relative_humidity_2m === 'number' ? Math.round(cur.relative_humidity_2m) : null,
      windSpeedKt: typeof cur.wind_speed_10m === 'number' ? Math.round(cur.wind_speed_10m) : null,
      windDirectionDeg: windDeg,
      windDirectionCardinal: degreesToCompass(windDeg),
      windGustKt: typeof cur.wind_gusts_10m === 'number' ? Math.round(cur.wind_gusts_10m) : null,
      rainfallMm: typeof cur.precipitation === 'number' ? Math.round(cur.precipitation * 10) / 10 : null,
      visibilityM: typeof cur.visibility === 'number' ? Math.round(cur.visibility) : null,
      cloudCoverageOktas: oktas,
      cloudCoveragePct: cloudPct,
      cloudCeilingFt: null,
      atmosphericPressureHpa: typeof cur.surface_pressure === 'number' ? Math.round(cur.surface_pressure) : null,
      dewPointC: typeof cur.dew_point_2m === 'number' ? Math.round(cur.dew_point_2m * 10) / 10 : null,
      weatherPhenomena: `WMO-${wmoCode}`,
      weatherDescription: wmo.label,
      thunderstorm: wmo.isThunderstorm,
      rawReport: null,
      flightCategory: null,
      dataQualityStatus: 'VALID'
    });
  }

  // Hourly 48h forecast (covers next 24h & hourly tab cleanly)
  const hourlyForecasts: WeatherForecastRecord[] = [];
  const h = data?.hourly || {};
  if (Array.isArray(h.time)) {
    const nowMs = Date.now() - 3600 * 1000; // keep from current hour forward
    const limit = Math.min(h.time.length, 48);
    for (let i = 0; i < limit; i++) {
      const validFromUtc = normalizeIsoTimestamp(h.time[i]);
      if (!validFromUtc) continue;
      if (new Date(validFromUtc).getTime() < nowMs) continue;
      const validToUtc = new Date(new Date(validFromUtc).getTime() + 3600 * 1000).toISOString();
      const wmoCode = typeof h.weather_code?.[i] === 'number' ? h.weather_code[i] : 0;
      const wmo = interpretWmoCode(wmoCode);
      const windDeg = typeof h.wind_direction_10m?.[i] === 'number' ? Math.round(h.wind_direction_10m[i]) : null;
      const cloudPct = typeof h.cloud_cover?.[i] === 'number' ? Math.round(h.cloud_cover[i]) : null;

      hourlyForecasts.push({
        id: `OPEN_METEO_HOURLY_${validFromUtc}`,
        airportIcao: 'WIII',
        airportIata: 'CGK',
        source: 'OPEN_METEO',
        sourceName: 'Open-Meteo NWP Hourly Forecast (WIII ARP)',
        attribution: 'Open-Meteo Numerical Weather Prediction (NWP)',
        forecastHorizon: 'HOURLY',
        issuedAtUtc: currentModelObservation?.observationTimestampUtc || retrievedAtUtc,
        validFromUtc,
        validToUtc,
        validFromWib: formatAirportTime(validFromUtc, 'Asia/Jakarta', { showDate: true }),
        retrievedAtUtc,
        createdAt: retrievedAtUtc,
        updatedAt: retrievedAtUtc,
        temperatureC: typeof h.temperature_2m?.[i] === 'number' ? Math.round(h.temperature_2m[i] * 10) / 10 : null,
        relativeHumidityPct: typeof h.relative_humidity_2m?.[i] === 'number' ? Math.round(h.relative_humidity_2m[i]) : null,
        windSpeedKt: typeof h.wind_speed_10m?.[i] === 'number' ? Math.round(h.wind_speed_10m[i]) : null,
        windDirectionDeg: windDeg,
        windDirectionCardinal: degreesToCompass(windDeg),
        windGustKt: typeof h.wind_gusts_10m?.[i] === 'number' ? Math.round(h.wind_gusts_10m[i]) : null,
        rainfallMm: typeof h.precipitation?.[i] === 'number' ? Math.round(h.precipitation[i] * 10) / 10 : null,
        precipitationProbabilityPct: typeof h.precipitation_probability?.[i] === 'number' ? Math.round(h.precipitation_probability[i]) : null,
        visibilityM: typeof h.visibility?.[i] === 'number' ? Math.round(h.visibility[i]) : null,
        cloudCoverageOktas: cloudPct !== null ? Math.round((cloudPct / 100) * 8) : null,
        cloudCoveragePct: cloudPct,
        cloudCeilingFt: null,
        atmosphericPressureHpa: null,
        weatherPhenomena: `WMO-${wmoCode}`,
        weatherDescription: wmo.label,
        thunderstorm: wmo.isThunderstorm,
        changeIndicator: null,
        rawTaf: null,
        dataQualityStatus: 'VALID'
      });
    }
  }

  // Daily 7-day forecast
  const dailyForecasts: WeatherForecastRecord[] = [];
  const d = data?.daily || {};
  if (Array.isArray(d.time)) {
    for (let i = 0; i < Math.min(d.time.length, 7); i++) {
      const dateStr = String(d.time[i]);
      const validFromUtc = normalizeIsoTimestamp(`${dateStr}T00:00:00Z`);
      if (!validFromUtc) continue;
      const validToUtc = new Date(new Date(validFromUtc).getTime() + 24 * 3600 * 1000).toISOString();
      const wmoCode = typeof d.weather_code?.[i] === 'number' ? d.weather_code[i] : 0;
      const wmo = interpretWmoCode(wmoCode);
      const windDeg = typeof d.wind_direction_10m_dominant?.[i] === 'number' ? Math.round(d.wind_direction_10m_dominant[i]) : null;
      const tMax = typeof d.temperature_2m_max?.[i] === 'number' ? Math.round(d.temperature_2m_max[i] * 10) / 10 : null;
      const tMin = typeof d.temperature_2m_min?.[i] === 'number' ? Math.round(d.temperature_2m_min[i] * 10) / 10 : null;
      const tMid = tMax !== null && tMin !== null ? Math.round(((tMax + tMin) / 2) * 10) / 10 : tMax ?? tMin;

      dailyForecasts.push({
        id: `OPEN_METEO_DAILY_${dateStr}`,
        airportIcao: 'WIII',
        airportIata: 'CGK',
        source: 'OPEN_METEO',
        sourceName: 'Open-Meteo NWP 7-Day Outlook (WIII ARP)',
        attribution: 'Open-Meteo Numerical Weather Prediction (NWP)',
        forecastHorizon: 'DAILY_7D',
        issuedAtUtc: currentModelObservation?.observationTimestampUtc || retrievedAtUtc,
        validFromUtc,
        validToUtc,
        validFromWib: `${dateStr} (WIB)`,
        retrievedAtUtc,
        createdAt: retrievedAtUtc,
        updatedAt: retrievedAtUtc,
        temperatureC: tMid,
        tempMinC: tMin,
        tempMaxC: tMax,
        relativeHumidityPct: null,
        windSpeedKt: typeof d.wind_speed_10m_max?.[i] === 'number' ? Math.round(d.wind_speed_10m_max[i]) : null,
        windDirectionDeg: windDeg,
        windDirectionCardinal: degreesToCompass(windDeg),
        windGustKt: typeof d.wind_gusts_10m_max?.[i] === 'number' ? Math.round(d.wind_gusts_10m_max[i]) : null,
        rainfallMm: typeof d.precipitation_sum?.[i] === 'number' ? Math.round(d.precipitation_sum[i] * 10) / 10 : null,
        precipitationProbabilityPct: typeof d.precipitation_probability_max?.[i] === 'number' ? Math.round(d.precipitation_probability_max[i]) : null,
        visibilityM: null,
        cloudCoverageOktas: null,
        cloudCoveragePct: null,
        cloudCeilingFt: null,
        atmosphericPressureHpa: null,
        weatherPhenomena: `WMO-${wmoCode}`,
        weatherDescription: wmo.label,
        thunderstorm: wmo.isThunderstorm,
        changeIndicator: null,
        rawTaf: null,
        dataQualityStatus: 'VALID'
      });
    }
  }

  return {
    currentModelObservation,
    hourlyForecasts,
    dailyForecasts,
    attempts,
    sourceTimestampUtc: currentModelObservation?.observationTimestampUtc || null
  };
}
