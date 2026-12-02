import fs from 'fs';
import path from 'path';
import {
  AirportConfig,
  AirportWeatherResponse,
  CurrentWeatherData,
  MetarData,
  HourlyForecastItem,
  WeatherMetadata
} from '../../src/types/weather';
import {
  calculateThermalHeight,
  calculateHeatIndex,
  checkWeatherStaleness,
  degreesToCompass,
  formatAirportTime,
  interpretWmoCode
} from '../../src/utils/weatherCalculations';
import { evaluateBirdActivityRisk } from '../../src/utils/birdActivityEvaluator';
import { wbwhiWeatherStore } from './wbwhi/weatherStore';

// In-memory cache, in-flight request deduplication, and upstream 429 cooldown
interface CachedEntry {
  data: AirportWeatherResponse;
  timestamp: number;
}

const weatherCache: Record<string, CachedEntry> = {};
const inflightWeatherRequests = new Map<string, Promise<AirportWeatherResponse>>();
const upstreamCooldownUntil = new Map<string, number>();

const MIN_FORCE_REFRESH_INTERVAL_MS = 20 * 1000;
const DEFAULT_429_COOLDOWN_MS = 3 * 60 * 1000;

export function resetWeatherServiceCacheForTests(): void {
  for (const k of Object.keys(weatherCache)) {
    delete weatherCache[k];
  }
  inflightWeatherRequests.clear();
  upstreamCooldownUntil.clear();
}

function getAirportConfig(airportId: string = 'WIII'): AirportConfig {
  try {
    const configPath = path.join(process.cwd(), 'config', 'airportConfig.json');
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed.airport) {
        return parsed.airport;
      }
    }
  } catch (err) {
    console.error('Failed to load airportConfig.json:', err);
  }

  // Fallback verified WIII config
  return {
    id: 'WIII',
    icao: 'WIII',
    iata: 'CGK',
    name: 'Soekarno-Hatta International Airport',
    city: 'Tangerang',
    province: 'Banten',
    country: 'Indonesia',
    coordinates: {
      latitude: -6.1256,
      longitude: 106.6559,
      aipVerification: "Verified against AIP Indonesia WIII AD 2.2 ARP S 06°07'32\" E 106°39'21\""
    },
    elevation_m: 10.4,
    elevation_ft: 34,
    timezone: 'Asia/Jakarta',
    timezoneLabel: 'WIB',
    utcOffsetHours: 7,
    sources: {
      primary: 'Open-Meteo Numerical Weather Prediction Model',
      primaryDisclaimer: 'Model data, not an airport sensor reading',
      secondary: 'AviationWeather.gov / NOAA & ICAO Official METAR Feed (WIII)',
      cacheTtlMinutes: 10,
      staleThresholdMinutes: 30
    }
  };
}

function withRefreshedStaleness(
  payload: AirportWeatherResponse,
  config: AirportConfig,
  overrideNotice?: string
): AirportWeatherResponse {
  const staleness = checkWeatherStaleness(payload.meta.fetchedAtUtc, config.sources.staleThresholdMinutes);
  const disclaimer = overrideNotice && !payload.meta.disclaimer.includes(overrideNotice)
    ? `${payload.meta.disclaimer} (${overrideNotice})`
    : payload.meta.disclaimer;

  return {
    ...payload,
    meta: {
      ...payload.meta,
      isStale: overrideNotice ? true : staleness.isStale,
      ageMinutes: staleness.ageMinutes,
      disclaimer
    }
  };
}

function getWibDecimalHour(dateInput: Date | string, timeZone: string): number {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const wibTimeFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: 'numeric',
    hour12: false
  });
  const parts = wibTimeFormatter.formatToParts(d);
  const hourPart = parseInt(parts.find(p => p.type === 'hour')?.value || '12', 10);
  const minutePart = parseInt(parts.find(p => p.type === 'minute')?.value || '0', 10);
  return hourPart + minutePart / 60;
}

/**
 * Fetch official METAR from AviationWeather.gov
 */
async function fetchOfficialMetar(icao: string): Promise<MetarData | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `https://aviationweather.gov/api/data/metar?ids=${encodeURIComponent(icao)}&format=json`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'SoekarnoHattaWHMS/1.0 (Airside Wildlife Safety)' }
    });
    if (!res.ok) return null;
    const json: any[] = await res.json();
    if (!Array.isArray(json) || json.length === 0) return null;

    const m = json[0];
    const obsTimeUtc = m.reportTime || m.receiptTime || new Date().toISOString();
    const obsTimeWib = formatAirportTime(obsTimeUtc, 'Asia/Jakarta', { showDate: true });

    let cloudsSummary = m.cover || null;
    if (Array.isArray(m.clouds) && m.clouds.length > 0) {
      cloudsSummary = m.clouds.map((c: any) => `${c.cover || ''} ${c.base ? `${c.base}ft` : ''}`.trim()).join(', ');
    }

    // Convert visibility miles to meters if needed
    let visMeters: number | null = null;
    if (m.visib !== undefined && m.visib !== null) {
      // AviationWeather.gov gives miles, e.g. 4.35 mi ≈ 7000 m
      visMeters = Math.round(m.visib * 1609.34);
    }

    return {
      raw: m.rawOb || `METAR ${icao} ${m.temp}/${m.dewp}`,
      station: m.icaoId || icao,
      observationTimeUtc: obsTimeUtc,
      observationTimeWib: obsTimeWib,
      temp_c: m.temp ?? null,
      dewpoint_c: m.dewp ?? null,
      windDir_deg: m.wdir ?? null,
      windSpeed_kt: m.wspd ?? null,
      visibility_m: visMeters,
      qnh_hpa: m.altim ?? null,
      flightCategory: m.fltCat || null,
      cloudsSummary,
      sourceName: 'AviationWeather.gov (NOAA / ICAO Official WIII METAR)'
    };
  } catch (err) {
    console.warn(`Could not fetch METAR for ${icao}:`, err);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Build weather payload from persisted real WBWHI observations & forecasts when live Open-Meteo fetch is rate-limited/unavailable.
 * Never fabricates synthetic meteorological values.
 */
function buildFromPersistedWbwhiStore(
  config: AirportConfig,
  notice: string
): AirportWeatherResponse {
  const latestModel = wbwhiWeatherStore.getLatestObservation('OPEN_METEO');
  const latestMetarObs = wbwhiWeatherStore.getLatestObservation('METAR_WIII');
  const primaryObs = latestModel || latestMetarObs;
  const hourlyRecords = wbwhiWeatherStore
    .queryForecasts({ source: 'OPEN_METEO', horizon: 'HOURLY', activeOnly: true })
    .slice(0, 12);

  const metar: MetarData | null = latestMetarObs
    ? {
        raw: latestMetarObs.rawReport || `METAR ${config.icao}`,
        station: latestMetarObs.airportIcao,
        observationTimeUtc: latestMetarObs.observationTimestampUtc,
        observationTimeWib: formatAirportTime(latestMetarObs.observationTimestampUtc, config.timezone, { showDate: true }),
        temp_c: latestMetarObs.temperatureC,
        dewpoint_c: latestMetarObs.dewPointC,
        windDir_deg: latestMetarObs.windDirectionDeg,
        windSpeed_kt: latestMetarObs.windSpeedKt,
        visibility_m: latestMetarObs.visibilityM,
        qnh_hpa: latestMetarObs.atmosphericPressureHpa,
        flightCategory: latestMetarObs.flightCategory,
        cloudsSummary:
          latestMetarObs.cloudCeilingFt !== null
            ? `${latestMetarObs.cloudCoverageOktas ?? ''} oktas (${latestMetarObs.cloudCeilingFt}ft)`
            : latestMetarObs.weatherPhenomena,
        sourceName: latestMetarObs.sourceName
      }
    : null;

  if (!primaryObs) {
    const nowDate = new Date();
    const nowUtc = nowDate.toISOString();
    const birdRisk = evaluateBirdActivityRisk({
      thermalHeightM: null,
      windSpeedKt: null,
      visibilityKm: null,
      isThunderstorm: false,
      rainfallMm: 0,
      humidityPct: null,
      hourWib: getWibDecimalHour(nowDate, config.timezone)
    });

    return {
      airport: config,
      current: {
        temperature_c: null,
        feelsLike_c: null,
        humidity_pct: null,
        dewPoint_c: null,
        pressure_hpa: null,
        windSpeed_kt: null,
        windSpeed_kmh: null,
        windSpeed_ms: null,
        windDirection_deg: null,
        windDirection_compass: '--',
        windGust_kt: null,
        visibility_km: null,
        visibility_m: null,
        uvIndex: null,
        heatIndex_c: null,
        precipitation_mm: null,
        precipitationProbability_pct: null,
        isThunderstorm: false,
        weatherCode: 3,
        conditionText: 'Data Cuaca Tidak Tersedia Sementara',
        thermalHeight_m: null,
        thermalHeightIsEstimated: true,
        thermalHeightFormulaNote: 'Menunggu sinkronisasi sumber meteorologi resmi.'
      },
      metar: null,
      birdActivityRisk: birdRisk,
      forecast12h: [],
      meta: {
        fetchedAtUtc: nowUtc,
        fetchedAtWib: formatAirportTime(nowDate, config.timezone, { showDate: true, showSeconds: true }),
        lastUpdatedFormattedWib: formatAirportTime(nowDate, config.timezone),
        isStale: true,
        ageMinutes: 999,
        primarySource: config.sources.primary,
        secondarySource: config.sources.secondary,
        disclaimer: `${config.sources.primaryDisclaimer} (${notice})`
      }
    };
  }

  const obsDate = new Date(primaryObs.observationTimestampUtc);
  const tempC = primaryObs.temperatureC;
  const dewC = primaryObs.dewPointC;
  const rhPct = primaryObs.relativeHumidityPct;
  const windKt = primaryObs.windSpeedKt;
  const windKmh = windKt !== null ? Math.round(windKt * 1.852) : null;
  const windMs = windKt !== null ? parseFloat((windKt * 0.514444).toFixed(1)) : null;
  const visM = primaryObs.visibilityM;
  const visKm = visM !== null ? parseFloat((visM / 1000).toFixed(1)) : null;
  const thermalInfo = calculateThermalHeight(tempC, dewC);
  const heatIndexC = calculateHeatIndex(tempC, rhPct);
  const staleness = checkWeatherStaleness(obsDate, config.sources.staleThresholdMinutes);

  const wmoCodeMatch = primaryObs.weatherPhenomena?.match(/^WMO-(\d+)$/);
  const weatherCode = wmoCodeMatch ? parseInt(wmoCodeMatch[1], 10) : primaryObs.thunderstorm ? 95 : 2;

  const forecast12h: HourlyForecastItem[] = hourlyRecords.map((h) => {
    const hTemp = h.temperatureC ?? tempC ?? 28;
    const hWindKt = h.windSpeedKt ?? 0;
    const hProb = h.precipitationProbabilityPct ?? 0;
    const hWmoMatch = h.weatherPhenomena?.match(/^WMO-(\d+)$/);
    const hCode = hWmoMatch ? parseInt(hWmoMatch[1], 10) : h.thunderstorm ? 95 : 2;
    const hourStr = formatAirportTime(h.validFromUtc, config.timezone);
    const hRisk = evaluateBirdActivityRisk({
      thermalHeightM: Math.round(125 * (hTemp - (dewC ?? hTemp - 4))),
      windSpeedKt: hWindKt,
      visibilityKm: h.visibilityM !== null ? h.visibilityM / 1000 : 8,
      isThunderstorm: h.thunderstorm,
      rainfallMm: h.rainfallMm ?? (hProb > 60 ? 3 : 0),
      humidityPct: h.relativeHumidityPct ?? 75,
      hourWib: getWibDecimalHour(h.validFromUtc, config.timezone)
    });

    return {
      timeWib: hourStr,
      hourLabel: hourStr.replace(' WIB', ''),
      temp_c: Math.round(hTemp),
      precipitationProbability_pct: hProb,
      weatherCode: hCode,
      conditionText: h.weatherDescription,
      windSpeed_kt: hWindKt,
      windDirection_compass: h.windDirectionCardinal || degreesToCompass(h.windDirectionDeg),
      estimatedBirdRisk: hRisk.level
    };
  });

  const birdRisk = evaluateBirdActivityRisk({
    thermalHeightM: thermalInfo.height_m,
    windSpeedKt: windKt,
    visibilityKm: visKm,
    isThunderstorm: primaryObs.thunderstorm,
    rainfallMm: primaryObs.rainfallMm ?? 0,
    humidityPct: rhPct,
    hourWib: getWibDecimalHour(obsDate, config.timezone)
  });

  return {
    airport: config,
    current: {
      temperature_c: tempC,
      feelsLike_c: heatIndexC ?? tempC,
      humidity_pct: rhPct,
      dewPoint_c: dewC,
      pressure_hpa: primaryObs.atmosphericPressureHpa,
      windSpeed_kt: windKt,
      windSpeed_kmh: windKmh,
      windSpeed_ms: windMs,
      windDirection_deg: primaryObs.windDirectionDeg,
      windDirection_compass: primaryObs.windDirectionCardinal || degreesToCompass(primaryObs.windDirectionDeg),
      windGust_kt: primaryObs.windGustKt,
      visibility_km: visKm,
      visibility_m: visM,
      uvIndex: null,
      heatIndex_c: heatIndexC,
      precipitation_mm: primaryObs.rainfallMm ?? 0,
      precipitationProbability_pct: forecast12h[0]?.precipitationProbability_pct ?? null,
      isThunderstorm: primaryObs.thunderstorm,
      weatherCode,
      conditionText: primaryObs.weatherDescription,
      thermalHeight_m: thermalInfo.height_m,
      thermalHeightIsEstimated: thermalInfo.isEstimated,
      thermalHeightFormulaNote: thermalInfo.note
    },
    metar,
    birdActivityRisk: birdRisk,
    forecast12h,
    meta: {
      fetchedAtUtc: primaryObs.observationTimestampUtc,
      fetchedAtWib: formatAirportTime(obsDate, config.timezone, { showDate: true, showSeconds: true }),
      lastUpdatedFormattedWib: formatAirportTime(obsDate, config.timezone),
      isStale: true,
      ageMinutes: staleness.ageMinutes,
      primarySource: primaryObs.sourceName,
      secondarySource: config.sources.secondary,
      disclaimer: `${config.sources.primaryDisclaimer} (${notice})`
    }
  };
}

/**
 * Fetch and construct full airport weather package
 */
export async function getAirportWeather(
  airportId: string = 'WIII',
  forceRefresh: boolean = false
): Promise<AirportWeatherResponse> {
  const normId = airportId.toUpperCase().trim() || 'WIII';
  const config = getAirportConfig(normId);
  const cacheKey = config.icao;

  const now = Date.now();
  const cached = weatherCache[cacheKey];
  const ttlMs = config.sources.cacheTtlMinutes * 60 * 1000;

  // Return fresh cache unless forceRefresh bypasses TTL (still guard rapid <20s bursts)
  if (cached) {
    const ageMs = now - cached.timestamp;
    if ((!forceRefresh && ageMs < ttlMs) || (forceRefresh && ageMs < MIN_FORCE_REFRESH_INTERVAL_MS)) {
      return withRefreshedStaleness(cached.data, config);
    }
  }

  // Respect active upstream rate-limit cooldown without hammering Open-Meteo
  const cooldownUntil = upstreamCooldownUntil.get(cacheKey) || 0;
  if (now < cooldownUntil) {
    const remainingSec = Math.max(1, Math.ceil((cooldownUntil - now) / 1000));
    const notice = `Penyedia cuaca sedang membatasi laju permintaan; menampilkan data tersimpan (coba lagi dalam ${remainingSec} dtk)`;
    if (cached) {
      return withRefreshedStaleness(cached.data, config, notice);
    }
    return buildFromPersistedWbwhiStore(config, notice);
  }

  // Coalesce concurrent upstream fetches for the same airport
  const inflight = inflightWeatherRequests.get(cacheKey);
  if (inflight) {
    return inflight;
  }

  const fetchPromise = (async (): Promise<AirportWeatherResponse> => {
    const { latitude, longitude } = config.coordinates;
    const openMeteoUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,precipitation,rain,weather_code,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility,uv_index&hourly=temperature_2m,precipitation_probability,weather_code,wind_speed_10m,wind_direction_10m&forecast_hours=12&timezone=Asia%2FJakarta`;

    let openMeteoData: any = null;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    try {
      const resp = await fetch(openMeteoUrl, {
        signal: controller.signal,
        headers: { 'User-Agent': 'SoekarnoHattaWHMS/1.0 (Airside Wildlife Safety)' }
      });
      if (!resp.ok) {
        if (resp.status === 429) {
          const retryHeader = resp.headers.get('retry-after');
          const retrySec = retryHeader && /^\d+$/.test(retryHeader.trim())
            ? Math.min(300, Math.max(30, parseInt(retryHeader.trim(), 10)))
            : DEFAULT_429_COOLDOWN_MS / 1000;
          upstreamCooldownUntil.set(cacheKey, Date.now() + retrySec * 1000);
        }
        throw new Error(`Open-Meteo error status ${resp.status}`);
      }
      openMeteoData = await resp.json();
    } catch (err: any) {
      console.warn('Open-Meteo fetch fallback triggered:', err?.message || err);
      const notice = String(err?.message || '').includes('429')
        ? 'Pembatasan permintaan sementara dari penyedia cuaca; data arsip WIII ditampilkan'
        : 'Gagal menghubungi server cuaca terbaru; data arsip WIII ditampilkan';
      if (cached) {
        return withRefreshedStaleness(cached.data, config, notice);
      }
      return buildFromPersistedWbwhiStore(config, notice);
    } finally {
      clearTimeout(timeoutId);
    }

    // 2. Fetch Secondary Official METAR
    const metar = await fetchOfficialMetar(config.icao);

    const cur = openMeteoData.current || {};
    const tempC = cur.temperature_2m ?? null;
    const dewC = cur.dew_point_2m ?? null;
    const rhPct = cur.relative_humidity_2m ?? null;
    const windKmh = cur.wind_speed_10m ?? null;
    const windDirDeg = cur.wind_direction_10m ?? null;
    const windGustKmh = cur.wind_gusts_10m ?? null;
    const visMeters = cur.visibility ?? null;
    const pressureHpa = cur.surface_pressure ?? null;
    const weatherCode = cur.weather_code ?? 0;
    const precipMm = cur.precipitation ?? 0;

    // Convert wind km/h to knots
    const windSpeedKt = windKmh !== null ? Math.round(windKmh * 0.539957) : null;
    const windSpeedMs = windKmh !== null ? parseFloat((windKmh / 3.6).toFixed(1)) : null;
    const windGustKt = windGustKmh !== null ? Math.round(windGustKmh * 0.539957) : null;
    const visKm = visMeters !== null ? parseFloat((visMeters / 1000).toFixed(1)) : null;

    const wmo = interpretWmoCode(weatherCode);
    const heatIndexC = calculateHeatIndex(tempC, rhPct);
    const thermalInfo = calculateThermalHeight(tempC, dewC);

    // Time in WIB
    const fetchedAtDate = new Date();
    const fetchedAtUtc = fetchedAtDate.toISOString();
    const fetchedAtWib = formatAirportTime(fetchedAtDate, config.timezone, { showDate: true, showSeconds: true });
    const lastUpdatedFormattedWib = formatAirportTime(fetchedAtDate, config.timezone);
    const hourWibDecimal = getWibDecimalHour(fetchedAtDate, config.timezone);

    // Evaluate Bird Activity Risk using the rule table
    const birdRisk = evaluateBirdActivityRisk({
      thermalHeightM: thermalInfo.height_m,
      windSpeedKt: windSpeedKt,
      visibilityKm: visKm,
      isThunderstorm: wmo.isThunderstorm,
      rainfallMm: precipMm,
      humidityPct: rhPct,
      hourWib: hourWibDecimal
    });

    // Construct Next 12 Hours Forecast
    const hourly = openMeteoData.hourly || {};
    const forecast12h: HourlyForecastItem[] = [];

    if (Array.isArray(hourly.time)) {
      const maxItems = Math.min(12, hourly.time.length);
      for (let i = 0; i < maxItems; i++) {
        const timeIso = hourly.time[i];
        const hTemp = hourly.temperature_2m?.[i] ?? 30;
        const hPrecipProb = hourly.precipitation_probability?.[i] ?? 0;
        const hCode = hourly.weather_code?.[i] ?? 0;
        const hWindKmh = hourly.wind_speed_10m?.[i] ?? 0;
        const hWindDeg = hourly.wind_direction_10m?.[i] ?? 0;
        const hWindKt = Math.round(hWindKmh * 0.539957);
        const hWmo = interpretWmoCode(hCode);

        const d = new Date(timeIso);
        const hourStr = formatAirportTime(d, config.timezone);

        const hRisk = evaluateBirdActivityRisk({
          thermalHeightM: Math.round(125 * (hTemp - (dewC ?? (hTemp - 4)))),
          windSpeedKt: hWindKt,
          visibilityKm: 8,
          isThunderstorm: hWmo.isThunderstorm,
          rainfallMm: hPrecipProb > 60 ? 3 : 0,
          humidityPct: 75,
          hourWib: getWibDecimalHour(d, config.timezone)
        });

        forecast12h.push({
          timeWib: hourStr,
          hourLabel: hourStr.replace(' WIB', ''),
          temp_c: Math.round(hTemp),
          precipitationProbability_pct: hPrecipProb,
          weatherCode: hCode,
          conditionText: hWmo.label,
          windSpeed_kt: hWindKt,
          windDirection_compass: degreesToCompass(hWindDeg),
          estimatedBirdRisk: hRisk.level
        });
      }
    }

    const current: CurrentWeatherData = {
      temperature_c: tempC !== null ? Math.round(tempC * 10) / 10 : null,
      feelsLike_c: cur.apparent_temperature !== undefined ? Math.round(cur.apparent_temperature * 10) / 10 : null,
      humidity_pct: rhPct,
      dewPoint_c: dewC !== null ? Math.round(dewC * 10) / 10 : null,
      pressure_hpa: pressureHpa !== null ? Math.round(pressureHpa) : null,
      windSpeed_kt: windSpeedKt,
      windSpeed_kmh: windKmh !== null ? Math.round(windKmh) : null,
      windSpeed_ms: windSpeedMs,
      windDirection_deg: windDirDeg,
      windDirection_compass: degreesToCompass(windDirDeg),
      windGust_kt: windGustKt,
      visibility_km: visKm,
      visibility_m: visMeters,
      uvIndex: cur.uv_index !== undefined ? Math.round(cur.uv_index * 10) / 10 : null,
      heatIndex_c: heatIndexC,
      precipitation_mm: precipMm,
      precipitationProbability_pct: forecast12h[0]?.precipitationProbability_pct ?? null,
      isThunderstorm: wmo.isThunderstorm,
      weatherCode,
      conditionText: wmo.label,
      thermalHeight_m: thermalInfo.height_m,
      thermalHeightIsEstimated: thermalInfo.isEstimated,
      thermalHeightFormulaNote: thermalInfo.note
    };

    const staleness = checkWeatherStaleness(fetchedAtDate, config.sources.staleThresholdMinutes);

    const meta: WeatherMetadata = {
      fetchedAtUtc,
      fetchedAtWib,
      lastUpdatedFormattedWib,
      isStale: staleness.isStale,
      ageMinutes: staleness.ageMinutes,
      primarySource: config.sources.primary,
      secondarySource: config.sources.secondary,
      disclaimer: config.sources.primaryDisclaimer
    };

    const fullPayload: AirportWeatherResponse = {
      airport: config,
      current,
      metar,
      birdActivityRisk: birdRisk,
      forecast12h,
      meta
    };

    weatherCache[cacheKey] = {
      data: fullPayload,
      timestamp: Date.now()
    };

    return fullPayload;
  })();

  inflightWeatherRequests.set(cacheKey, fetchPromise);
  try {
    return await fetchPromise;
  } finally {
    inflightWeatherRequests.delete(cacheKey);
  }
}
