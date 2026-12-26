import React, { useState, useEffect } from 'react';
import {
  Cloud,
  Sun,
  CloudSun,
  CloudRain,
  CloudLightning,
  CloudDrizzle,
  CloudFog,
  Wind,
  Droplets,
  Gauge,
  Eye,
  AlertTriangle,
  RefreshCw,
  Clock,
  HelpCircle,
  ArrowUpRight,
  Plane
} from 'lucide-react';
import {
  AirportWeatherResponse,
  UnitSystem
} from '../types/weather';
import {
  calculateHeatIndex,
  calculateThermalHeight,
  degreesToCompass,
  formatAirportTime,
  formatTemperature,
  formatWindSpeed,
  formatVisibility,
  formatPressure,
  formatHeight,
  interpretWmoCode
} from '../utils/weatherCalculations';
import { authFetch, isJsonApiResponse } from '../utils/apiClient';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { getTimezoneSuffix } from '../utils/i18nFormat';

interface WeatherBirdActivityWidgetProps {
  airportId?: string;
  onRefresh?: () => void;
  onOpenWeatherIntelligence?: () => void;
  className?: string;
}

interface ClientWeatherCacheEntry {
  data: AirportWeatherResponse;
  cachedAtMs: number;
}

const CLIENT_CACHE_TTL_MS = 5 * 60 * 1000;
const CLIENT_MIN_FORCE_INTERVAL_MS = 15 * 1000;
const DEFAULT_CLIENT_429_COOLDOWN_MS = 60 * 1000;

const clientWeatherCache = new Map<string, ClientWeatherCacheEntry>();
const inflightClientFetches = new Map<string, Promise<AirportWeatherResponse>>();
const clientRateLimitUntil = new Map<string, number>();

function getWeatherStorageKey(airportId: string): string {
  return `whms_cached_weather_v2_${airportId.toUpperCase().trim() || 'WIII'}`;
}

function readCachedWeather(airportId: string): ClientWeatherCacheEntry | null {
  const key = airportId.toUpperCase().trim() || 'WIII';
  const mem = clientWeatherCache.get(key);
  if (mem) return mem;

  try {
    const raw = localStorage.getItem(getWeatherStorageKey(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClientWeatherCacheEntry;
    if (parsed && parsed.data && typeof parsed.cachedAtMs === 'number') {
      clientWeatherCache.set(key, parsed);
      return parsed;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function writeCachedWeather(airportId: string, data: AirportWeatherResponse): void {
  const key = airportId.toUpperCase().trim() || 'WIII';
  const entry: ClientWeatherCacheEntry = { data, cachedAtMs: Date.now() };
  clientWeatherCache.set(key, entry);
  try {
    localStorage.setItem(getWeatherStorageKey(key), JSON.stringify(entry));
  } catch {
    // Ignore quota errors
  }
}

export const WeatherBirdActivityWidget: React.FC<WeatherBirdActivityWidgetProps> = ({
  airportId = 'WIII',
  onOpenWeatherIntelligence,
  className = ''
}) => {
  const { user } = useAuth();
  const { lang, t } = useI18n();
  const tzSuffix = getTimezoneSuffix(lang);
  const normAirportId = airportId.toUpperCase().trim() || 'WIII';
  const initialCached = readCachedWeather(normAirportId);

  const [weather, setWeather] = useState<AirportWeatherResponse | null>(() => initialCached?.data ?? null);
  const [loading, setLoading] = useState<boolean>(() => !initialCached?.data);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Unit system setting: 'aviation' (default) | 'metric' | 'imperial'
  const [unitSystem, setUnitSystem] = useState<UnitSystem>(() => {
    try {
      const saved = localStorage.getItem('whms_weather_unit_system');
      if (saved === 'metric' || saved === 'imperial' || saved === 'aviation') {
        return saved;
      }
    } catch {}
    return 'aviation';
  });

  // Wind unit preference for metric: 'kmh' or 'ms'
  const [metricWindUnit, setMetricWindUnit] = useState<'kmh' | 'ms'>('kmh');

  // Active view tab: 'current' | 'forecast'
  const [activeTab, setActiveTab] = useState<'current' | 'forecast'>('current');

  const [showThermalTooltip, setShowThermalTooltip] = useState<boolean>(false);

  // Persist unit preference
  const handleUnitSystemChange = (system: UnitSystem) => {
    setUnitSystem(system);
    try {
      localStorage.setItem('whms_weather_unit_system', system);
    } catch {}
  };

  const fetchWeatherData = async (force: boolean = false) => {
    const cached = readCachedWeather(normAirportId);
    const now = Date.now();

    if (cached) {
      const ageMs = now - cached.cachedAtMs;
      if ((!force && ageMs < CLIENT_CACHE_TTL_MS) || (force && ageMs < CLIENT_MIN_FORCE_INTERVAL_MS)) {
        setWeather(cached.data);
        setLoading(false);
        setRefreshing(false);
        setError(null);
        return;
      }
    }

    const cooldownUntil = clientRateLimitUntil.get(normAirportId) || 0;
    if (now < cooldownUntil) {
      const waitSec = Math.max(1, Math.ceil((cooldownUntil - now) / 1000));
      const msg = t('weatherWidget.rateLimitWait', { seconds: waitSec });
      if (cached?.data) {
        setWeather(cached.data);
        setNotice(t('weatherWidget.rateLimitCached', { msg }));
        setError(null);
      } else {
        setError(msg);
      }
      setLoading(false);
      setRefreshing(false);
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const offlineMsg = t('errors.API_OFFLINE');
      if (cached?.data) {
        setWeather(cached.data);
        setNotice(t('weatherWidget.rateLimitCached', { msg: offlineMsg }));
        setError(null);
      } else {
        setError(offlineMsg);
      }
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      if (force) setRefreshing(true);
      else if (!weather && !cached?.data) setLoading(true);
      setError(null);

      let requestPromise = inflightClientFetches.get(normAirportId);
      if (!requestPromise) {
        const url = `/api/weather/${encodeURIComponent(normAirportId)}${force ? '?refresh=true' : ''}`;
        const fetchDirectOpenMeteo = async (): Promise<AirportWeatherResponse> => {
          const omUrl =
            'https://api.open-meteo.com/v1/forecast?latitude=-6.1256&longitude=106.6559' +
            '&current=temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,precipitation,rain,weather_code,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility,uv_index' +
            '&hourly=temperature_2m,precipitation_probability,weather_code,wind_speed_10m,wind_direction_10m&forecast_hours=12&timezone=Asia%2FJakarta';
          const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
          const timer = controller ? window.setTimeout(() => controller.abort(), 12000) : undefined;
          let omRes: Response;
          try {
            omRes = await fetch(omUrl, { signal: controller?.signal });
          } finally {
            if (timer !== undefined) window.clearTimeout(timer);
          }
          if (omRes.status === 429) {
            clientRateLimitUntil.set(normAirportId, Date.now() + DEFAULT_CLIENT_429_COOLDOWN_MS);
            const err: any = new Error(t('weatherWidget.rateLimitWait', { seconds: DEFAULT_CLIENT_429_COOLDOWN_MS / 1000 }));
            err.isRateLimited = true;
            throw err;
          }
          if (!omRes.ok) {
            throw new Error(t('weatherWidget.fetchHttpError', { status: omRes.status }));
          }
          const omJson = await omRes.json();
          const cur = omJson?.current || {};
          const tempC = cur.temperature_2m ?? null;
          const dewC = cur.dew_point_2m ?? null;
          const rhPct = cur.relative_humidity_2m ?? null;
          const windKmh = cur.wind_speed_10m ?? null;
          const windDirDeg = cur.wind_direction_10m ?? null;
          const windGustKmh = cur.wind_gusts_10m ?? null;
          const visMeters = cur.visibility ?? null;
          const pressureHpa = cur.surface_pressure ?? null;
          const weatherCode = cur.weather_code ?? 0;
          const wmo = interpretWmoCode(weatherCode, lang);
          const thermalInfo = calculateThermalHeight(tempC, dewC, lang);
          const heatIndexC = calculateHeatIndex(tempC, rhPct);
          const nowDate = new Date();
          const hourly = omJson?.hourly || {};
          const forecast12h: AirportWeatherResponse['forecast12h'] = [];
          if (Array.isArray(hourly.time)) {
            const maxItems = Math.min(12, hourly.time.length);
            for (let i = 0; i < maxItems; i++) {
              const d = new Date(hourly.time[i]);
              const hourStr = formatAirportTime(d, 'Asia/Jakarta', { lang });
              const hCode = hourly.weather_code?.[i] ?? 0;
              const hWindKmh = hourly.wind_speed_10m?.[i] ?? 0;
              forecast12h.push({
                timeWib: hourStr,
                hourLabel: hourStr.replace(/\s*WIB(?:\s*\(UTC\+7\))?/, ''),
                temp_c: Math.round(hourly.temperature_2m?.[i] ?? 30),
                precipitationProbability_pct: hourly.precipitation_probability?.[i] ?? 0,
                weatherCode: hCode,
                conditionText: interpretWmoCode(hCode, lang).label,
                windSpeed_kt: Math.round(hWindKmh * 0.539957),
                windDirection_compass: degreesToCompass(hourly.wind_direction_10m?.[i] ?? 0)
              });
            }
          }
          return {
            airport: {
              id: normAirportId,
              icao: normAirportId,
              iata: 'CGK',
              name: 'Soekarno-Hatta International Airport',
              city: 'Tangerang',
              province: 'Banten',
              country: 'Indonesia',
              coordinates: {
                latitude: -6.1256,
                longitude: 106.6559,
                aipVerification: 'AIP Indonesia WIII AD 2.2 ARP'
              },
              elevation_m: 10.4,
              elevation_ft: 34,
              timezone: 'Asia/Jakarta',
              timezoneLabel: 'WIB',
              utcOffsetHours: 7,
              sources: {
                primary: 'Open-Meteo Numerical Weather Prediction Model',
                primaryDisclaimer: t('weatherWidget.modelDisclaimer'),
                secondary: 'METAR WIII',
                cacheTtlMinutes: 10,
                staleThresholdMinutes: 30
              }
            },
            current: {
              temperature_c: tempC !== null ? Math.round(tempC * 10) / 10 : null,
              feelsLike_c: cur.apparent_temperature !== undefined ? Math.round(cur.apparent_temperature * 10) / 10 : null,
              humidity_pct: rhPct,
              dewPoint_c: dewC !== null ? Math.round(dewC * 10) / 10 : null,
              pressure_hpa: pressureHpa !== null ? Math.round(pressureHpa) : null,
              windSpeed_kt: windKmh !== null ? Math.round(windKmh * 0.539957) : null,
              windSpeed_kmh: windKmh !== null ? Math.round(windKmh) : null,
              windSpeed_ms: windKmh !== null ? parseFloat((windKmh / 3.6).toFixed(1)) : null,
              windDirection_deg: windDirDeg,
              windDirection_compass: degreesToCompass(windDirDeg),
              windGust_kt: windGustKmh !== null ? Math.round(windGustKmh * 0.539957) : null,
              visibility_km: visMeters !== null ? parseFloat((visMeters / 1000).toFixed(1)) : null,
              visibility_m: visMeters,
              uvIndex: cur.uv_index !== undefined ? Math.round(cur.uv_index * 10) / 10 : null,
              heatIndex_c: heatIndexC,
              precipitation_mm: cur.precipitation ?? 0,
              precipitationProbability_pct: forecast12h[0]?.precipitationProbability_pct ?? null,
              isThunderstorm: wmo.isThunderstorm,
              weatherCode,
              conditionText: wmo.label,
              thermalHeight_m: thermalInfo.height_m,
              thermalHeightIsEstimated: thermalInfo.isEstimated,
              thermalHeightFormulaNote: thermalInfo.note
            },
            metar: null,
            forecast12h,
            meta: {
              fetchedAtUtc: nowDate.toISOString(),
              fetchedAtWib: formatAirportTime(nowDate, 'Asia/Jakarta', { showDate: true, showSeconds: true, lang }),
              lastUpdatedFormattedWib: formatAirportTime(nowDate, 'Asia/Jakarta', { lang }),
              isStale: false,
              ageMinutes: 0,
              primarySource: 'Open-Meteo NWP (Direct Client)',
              secondarySource: 'METAR WIII',
              disclaimer: t('weatherWidget.modelDisclaimer')
            }
          };
        };

        requestPromise = (async () => {
          try {
            let res: Response;
            try {
              res = await authFetch(url, { skipAuthErrorEvent: true });
            } catch (authErr: any) {
              // If server is unreachable or restarting while browser is online, fall back cleanly to direct Open-Meteo
              if (
                authErr?.code === 'API_NETWORK_ERROR' &&
                (typeof navigator === 'undefined' || navigator.onLine)
              ) {
                return await fetchDirectOpenMeteo();
              }
              throw authErr;
            }
            if (res.status === 429) {
              const retryHeader = res.headers.get('retry-after');
              const retrySec = retryHeader && /^\d+$/.test(retryHeader.trim())
                ? Math.min(300, Math.max(30, parseInt(retryHeader.trim(), 10)))
                : DEFAULT_CLIENT_429_COOLDOWN_MS / 1000;
              clientRateLimitUntil.set(normAirportId, Date.now() + retrySec * 1000);
              const err: any = new Error(t('weatherWidget.rateLimitCooldown', { seconds: retrySec }));
              err.isRateLimited = true;
              throw err;
            }
            if (res.status === 404 || res.status === 405 || (res.ok && !isJsonApiResponse(res))) {
              return await fetchDirectOpenMeteo();
            }
            if (!res.ok) {
              throw new Error(t('weatherWidget.fetchHttpError', { status: res.status }));
            }
            return (await res.json()) as AirportWeatherResponse;
          } finally {
            inflightClientFetches.delete(normAirportId);
          }
        })();

        inflightClientFetches.set(normAirportId, requestPromise);
      }

      const data = await requestPromise;
      writeCachedWeather(normAirportId, data);
      setWeather(data);
      setNotice(null);
      setError(null);
    } catch (err: any) {
      const fallback = readCachedWeather(normAirportId);
      const errMsg = err?.message || t('weatherWidget.fetchFallbackError');
      if (fallback?.data) {
        setWeather(fallback.data);
        setNotice(t('weatherWidget.rateLimitCached', { msg: errMsg }));
        setError(null);
      } else {
        setError(errMsg);
      }
      if (err?.isRateLimited) {
        console.warn('Weather fetch rate-limited (handled with fallback):', errMsg);
      } else {
        console.warn('Weather fetch error:', errMsg);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    void fetchWeatherData(false);
    const handleOnline = () => {
      void fetchWeatherData(false);
    };
    window.addEventListener('online', handleOnline);
    // Poll every 5 minutes
    const interval = setInterval(() => {
      void fetchWeatherData(false);
    }, 5 * 60 * 1000);
    return () => {
      window.removeEventListener('online', handleOnline);
      clearInterval(interval);
    };
  }, [normAirportId, user?.id]);

  // Weather Icon Component
  const renderWeatherIcon = (code: number, classNameStr: string = 'w-10 h-10') => {
    if (code === 95 || code === 96 || code === 99) {
      return <CloudLightning className={`${classNameStr} text-amber-500 animate-pulse`} />;
    }
    if (code >= 80 && code <= 82) {
      return <CloudRain className={`${classNameStr} text-blue-500`} />;
    }
    if (code >= 61 && code <= 65) {
      return <CloudRain className={`${classNameStr} text-sky-600`} />;
    }
    if (code >= 51 && code <= 55) {
      return <CloudDrizzle className={`${classNameStr} text-sky-400`} />;
    }
    if (code === 45 || code === 48) {
      return <CloudFog className={`${classNameStr} text-slate-400`} />;
    }
    if (code === 0) {
      return <Sun className={`${classNameStr} text-amber-400`} />;
    }
    if (code === 1 || code === 2) {
      return <CloudSun className={`${classNameStr} text-sky-400`} />;
    }
    return <Cloud className={`${classNameStr} text-slate-400`} />;
  };

  if (loading && !weather) {
    return (
      <div className={`bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm animate-pulse ${className}`}>
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-3 mb-4">
          <div className="h-6 w-48 bg-slate-200 dark:bg-slate-700 rounded-lg"></div>
          <div className="h-6 w-24 bg-slate-200 dark:bg-slate-700 rounded-lg"></div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <div className="h-16 w-32 bg-slate-200 dark:bg-slate-700 rounded-xl"></div>
            <div className="h-24 bg-slate-100 dark:bg-slate-700/60 rounded-xl"></div>
          </div>
          <div className="lg:col-span-5 space-y-3">
            <div className="h-8 bg-slate-100 dark:bg-slate-700/60 rounded-lg"></div>
            <div className="h-8 bg-slate-100 dark:bg-slate-700/60 rounded-lg"></div>
            <div className="h-8 bg-slate-100 dark:bg-slate-700/60 rounded-lg"></div>
          </div>
        </div>
      </div>
    );
  }

  if (error && !weather) {
    return (
      <div className={`bg-white dark:bg-slate-800 rounded-2xl border border-rose-200 dark:border-rose-900/60 p-5 shadow-sm text-center ${className}`}>
        <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto mb-2" />
        <h4 className="font-bold text-slate-900 dark:text-white text-sm">{t('weatherWidget.fetchErrorTitle')}</h4>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">{error}</p>
        <button
          onClick={() => fetchWeatherData(true)}
          className="mt-3.5 px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-sm transition"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{t('weatherWidget.retryBtn')}</span>
        </button>
      </div>
    );
  }

  const cur = weather?.current;
  const metar = weather?.metar;
  const meta = weather?.meta;

  // Formatted values based on active unit system (No mixed units within card)
  const tempFormatted = formatTemperature(cur?.temperature_c ?? null, unitSystem);
  const feelsLikeFormatted = formatTemperature(cur?.feelsLike_c ?? null, unitSystem);
  const dewPointFormatted = formatTemperature(cur?.dewPoint_c ?? null, unitSystem);
  const heatIndexFormatted = formatTemperature(cur?.heatIndex_c ?? null, unitSystem);
  const windFormatted = formatWindSpeed(cur?.windSpeed_kt ?? null, unitSystem, metricWindUnit);
  const windGustFormatted = cur?.windGust_kt ? formatWindSpeed(cur.windGust_kt, unitSystem, metricWindUnit) : null;
  const visFormatted = formatVisibility(cur?.visibility_km ?? null, unitSystem, lang);
  const pressureFormatted = formatPressure(cur?.pressure_hpa ?? null, unitSystem);
  const thermalFormatted = formatHeight(cur?.thermalHeight_m ?? null, unitSystem, lang);
  const localizedConditionText =
    cur?.weatherCode !== undefined && cur?.weatherCode !== null
      ? interpretWmoCode(cur.weatherCode, lang).label
      : cur?.conditionText || t('weatherWidget.defaultCondition');
  const localizedThermalNote =
    calculateThermalHeight(cur?.temperature_c ?? null, cur?.dewPoint_c ?? null, lang).note ||
    t('weatherWidget.thermalDefaultNote');
  const lastUpdatedDisplay = meta?.fetchedAtUtc
    ? formatAirportTime(meta.fetchedAtUtc, weather?.airport.timezone || 'Asia/Jakarta', { lang })
    : meta?.lastUpdatedFormattedWib
    ? meta.lastUpdatedFormattedWib.replace(/\s*WIB(?:\s*\(UTC\+7\))?/, ` ${tzSuffix}`)
    : `--:-- ${tzSuffix}`;
  const metarObsDisplay = metar?.observationTimeWib
    ? metar.observationTimeWib.replace(/\s*WIB(?:\s*\(UTC\+7\))?/, ` ${tzSuffix}`)
    : `--:-- ${tzSuffix}`;

  return (
    <div className={`bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden transition-colors ${className}`}>
      {/* 1. Header Bar: Title, Airport ICAO/IATA, Time in configured timezone (WIB / WIB (UTC+7)), Units Toggle */}
      <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/80">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-blue-600 text-white tracking-wider">
                {weather?.airport.icao || 'WIII'} / {weather?.airport.iata || 'CGK'}
              </span>
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {weather?.airport.name || 'Soekarno-Hatta International Airport'}
              </span>
              <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-medium bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                Elev: {weather?.airport.elevation_m}m ({weather?.airport.elevation_ft}ft)
              </span>
            </div>

            <div className="flex items-center gap-2 mt-1">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                {activeTab === 'current' ? t('weatherWidget.titleCurrent') : t('weatherWidget.titleForecast')}
              </h3>
            </div>
          </div>

          {/* Right Controls: Tabs, Units, Time, Refresh */}
          <div className="flex flex-wrap items-center gap-2">
            {/* View Tabs */}
            <div className="flex items-center bg-slate-200/80 dark:bg-slate-900 p-0.5 rounded-xl text-xs font-bold">
              <button
                onClick={() => setActiveTab('current')}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  activeTab === 'current'
                    ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t('weatherWidget.tabCurrent')}
              </button>
              <button
                onClick={() => setActiveTab('forecast')}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  activeTab === 'forecast'
                    ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t('weatherWidget.tabForecast')}
              </button>
            </div>

            {/* Unit System Toggle (Requirement 1: Never mix units within one card) */}
            <div
              className="flex items-center bg-slate-200/80 dark:bg-slate-900 p-0.5 rounded-xl text-[11px] font-semibold"
              title={t('weatherWidget.unitSystemTooltip')}
            >
              <button
                onClick={() => handleUnitSystemChange('aviation')}
                className={`px-2 py-1 rounded-lg transition cursor-pointer ${
                  unitSystem === 'aviation'
                    ? 'bg-blue-600 text-white font-bold shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t('weatherWidget.unitAviation')}
              </button>
              <button
                onClick={() => handleUnitSystemChange('metric')}
                className={`px-2 py-1 rounded-lg transition cursor-pointer ${
                  unitSystem === 'metric'
                    ? 'bg-blue-600 text-white font-bold shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t('weatherWidget.unitMetric')}
              </button>
              <button
                onClick={() => handleUnitSystemChange('imperial')}
                className={`px-2 py-1 rounded-lg transition cursor-pointer ${
                  unitSystem === 'imperial'
                    ? 'bg-blue-600 text-white font-bold shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t('weatherWidget.unitImperial')}
              </button>
            </div>

            {/* Refresh Button */}
            <button
              onClick={() => fetchWeatherData(true)}
              disabled={refreshing}
              className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 transition cursor-pointer border border-slate-200 dark:border-slate-600"
              title={t('weatherWidget.refreshTitle')}
              aria-label={t('weatherWidget.refreshTitle')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-blue-600' : ''}`} />
            </button>

            {onOpenWeatherIntelligence && (
              <button
                type="button"
                onClick={onOpenWeatherIntelligence}
                className="px-2.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
                title={t('weatherWidget.openFullTitle')}
              >
                <span>{t('weatherWidget.openFullBtn')}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Timestamps & Stale Warning (Requirement 3: Never show stale data silently) */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>
              {t('weatherWidget.airportTimeLabel')}{' '}
              <strong className="text-slate-700 dark:text-slate-200">
                {formatAirportTime(new Date(), weather?.airport.timezone || 'Asia/Jakarta', { lang })}
              </strong>
            </span>
            <span className="text-slate-300 dark:text-slate-600">•</span>
            <span>
              {t('weatherWidget.lastUpdatedLabel')}{' '}
              <strong className="text-slate-700 dark:text-slate-200">{lastUpdatedDisplay}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] bg-slate-100 dark:bg-slate-700/60 px-2 py-0.5 rounded text-slate-600 dark:text-slate-300">
              {t('weatherWidget.modelDisclaimer')}
            </span>
          </div>
        </div>

        {/* Non-blocking Rate-Limit / Fallback Cache Notice */}
        {notice && (
          <div className="mt-3 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <div className="flex-1">{notice}</div>
          </div>
        )}

        {/* Visible Stale Warning Banner if > 30 min old */}
        {meta?.isStale && (
          <div className="mt-3 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2 animate-pulse">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <div className="flex-1">
              {t('weatherWidget.staleWarning', { minutes: meta.ageMinutes })}
            </div>
            <button
              onClick={() => fetchWeatherData(true)}
              className="px-2.5 py-1 bg-amber-600 text-white rounded-lg text-[10px] font-bold hover:bg-amber-700 cursor-pointer shrink-0"
            >
              {t('weatherWidget.forceRefreshBtn')}
            </button>
          </div>
        )}
      </div>

      {/* 2. Main Content: Left Main Conditions + Right "Right Now" Stacked Panel */}
      {activeTab === 'current' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-700/80">
          {/* LEFT PANEL (lg:col-span-7): Main Conditions & Bird Activity Risk Banner */}
          <div className="lg:col-span-7 p-4 sm:p-5 space-y-4">
            {/* Top Primary Temperature & Icon */}
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-baseline gap-2">
                  <span className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white font-mono">
                    {tempFormatted.value}
                  </span>
                  <span className="text-2xl sm:text-3xl font-bold text-slate-500 dark:text-slate-400 font-mono">
                    {tempFormatted.unit}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <span>
                    {t('weatherWidget.feelsLike')}{' '}
                    <strong className="text-slate-800 dark:text-slate-200">{feelsLikeFormatted.value} {feelsLikeFormatted.unit}</strong>
                  </span>
                  <span className="text-slate-300 dark:text-slate-600">•</span>
                  <span>
                    {t('weatherWidget.dewPoint')}{' '}
                    <strong className="text-slate-800 dark:text-slate-200">{dewPointFormatted.value} {dewPointFormatted.unit}</strong>
                  </span>
                </div>
              </div>

              {/* Weather Condition Badge & Icon */}
              <div className="flex flex-col items-end text-right">
                <div className="p-2 rounded-2xl bg-slate-100 dark:bg-slate-700/60 shadow-2xs mb-1">
                  {renderWeatherIcon(cur?.weatherCode ?? 0, 'w-10 h-10 sm:w-12 sm:h-12')}
                </div>
                <span className="font-bold text-xs sm:text-sm text-slate-800 dark:text-slate-200">
                  {localizedConditionText}
                </span>
                <span className="text-[10px] text-slate-400">WMO Code: {cur?.weatherCode}</span>
              </div>
            </div>

            {/* Tropical Wet Season Indicators: Thunderstorm & Precipitation */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Thunderstorm Indicator */}
              <div className={`p-3 rounded-xl border flex items-center gap-2.5 ${
                cur?.isThunderstorm
                  ? 'bg-rose-500/10 border-rose-500/40 text-rose-800 dark:text-rose-200'
                  : 'bg-slate-50 dark:bg-slate-700/30 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}>
                <div className={`p-2 rounded-lg ${cur?.isThunderstorm ? 'bg-rose-600 text-white animate-pulse' : 'bg-slate-200 dark:bg-slate-600 text-slate-500 dark:text-slate-300'}`}>
                  <CloudLightning className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t('weatherWidget.thunderstormLabel')}
                  </div>
                  <div className="text-xs font-bold mt-0.5">
                    {cur?.isThunderstorm ? t('weatherWidget.thunderstormActive') : t('weatherWidget.thunderstormClear')}
                  </div>
                </div>
              </div>

              {/* Rain & Precipitation Probability */}
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-700/30 flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-sky-100 dark:bg-sky-950/60 text-sky-600 dark:text-sky-300">
                  <CloudRain className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t('weatherWidget.precipLabel')}
                  </div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                    {t('weatherWidget.precipChance', {
                      mm: cur?.precipitation_mm ?? 0,
                      pct: cur?.precipitationProbability_pct ?? 0
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Mixing / Thermal Height Card with Tooltip */}
            <div className="p-3.5 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 relative">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-900 dark:text-blue-300">
                    {t('weatherWidget.thermalLabel')}
                  </span>
                  <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-blue-200 dark:bg-blue-900 text-blue-800 dark:text-blue-200">
                    {cur?.thermalHeightIsEstimated ? t('weatherWidget.thermalBadgeEst') : t('weatherWidget.thermalBadgeModel')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowThermalTooltip(!showThermalTooltip)}
                  className="text-blue-600 hover:text-blue-800 dark:text-blue-400 p-0.5 rounded cursor-pointer"
                  aria-label={t('weatherWidget.thermalLabel')}
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-bold font-mono text-blue-950 dark:text-blue-100">
                  {thermalFormatted.value}
                </span>
                <span className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                  {thermalFormatted.unit} AGL
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-2">
                  (Spread T - Td: {cur?.temperature_c && cur?.dewPoint_c ? (cur.temperature_c - cur.dewPoint_c).toFixed(1) : '--'}°C)
                </span>
              </div>

              {/* Explanatory Tooltip / Note */}
              {(showThermalTooltip || true) && (
                <p className="text-[10.5px] text-blue-800/80 dark:text-blue-300/80 mt-1.5 leading-relaxed">
                  {localizedThermalNote}
                </p>
              )}
            </div>
          </div>

          {/* RIGHT PANEL (lg:col-span-5): "Right Now" Panel - Stacked Metrics Separated by Dividers */}
          <div className="lg:col-span-5 p-4 sm:p-5 flex flex-col justify-between space-y-3.5 bg-slate-50/40 dark:bg-slate-800/40">
            <div>
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2 mb-2">
                <h4 className="font-bold text-xs uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Wind className="w-3.5 h-3.5 text-blue-600" />
                  <span>{t('weatherWidget.rightNowTitle')}</span>
                </h4>
                <span className="text-[10px] font-mono text-slate-400">WIII AD 2.2</span>
              </div>

              {/* Stacked Metrics Separated by Dividers */}
              <div className="divide-y divide-slate-100 dark:divide-slate-700/80 text-xs">
                {/* 1. Wind Speed & Direction */}
                <div className="py-2 flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Wind className="w-3.5 h-3.5 text-slate-400" />
                    <span>{t('weatherWidget.surfaceWind')}</span>
                  </span>
                  <div className="text-right">
                    <span className="font-bold text-slate-900 dark:text-white font-mono text-sm">
                      {windFormatted.value} {windFormatted.unit}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-1.5">
                      {cur?.windDirection_deg !== null ? `${cur?.windDirection_deg}° ${cur?.windDirection_compass}` : '--'}
                    </span>
                    {windGustFormatted && (
                      <span className="block text-[10px] text-amber-600 font-semibold font-mono">
                        Gust: {windGustFormatted.value} {windGustFormatted.unit}
                      </span>
                    )}
                  </div>
                </div>

                {/* 2. Humidity % and Dew Point */}
                <div className="py-2 flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Droplets className="w-3.5 h-3.5 text-sky-400" />
                    <span>{t('weatherWidget.humidity')}</span>
                  </span>
                  <div className="text-right">
                    <span className="font-bold text-slate-900 dark:text-white font-mono text-sm">
                      {cur?.humidity_pct ?? '--'}%
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-1.5">
                      (Td: {dewPointFormatted.value} {dewPointFormatted.unit})
                    </span>
                  </div>
                </div>

                {/* 3. Surface Pressure & QNH */}
                <div className="py-2 flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Gauge className="w-3.5 h-3.5 text-slate-400" />
                    <span>{t('weatherWidget.pressure')}</span>
                  </span>
                  <div className="text-right">
                    <span className="font-bold text-slate-900 dark:text-white font-mono text-sm">
                      {pressureFormatted.value} {pressureFormatted.unit}
                    </span>
                    {metar?.qnh_hpa && (
                      <span className="block text-[10px] text-blue-600 dark:text-blue-400 font-semibold font-mono">
                        METAR QNH: {metar.qnh_hpa} hPa
                      </span>
                    )}
                  </div>
                </div>

                {/* 4. Visibility */}
                <div className="py-2 flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{t('weatherWidget.visibility')}</span>
                  </span>
                  <div className="text-right">
                    <span className="font-bold text-slate-900 dark:text-white font-mono text-sm">
                      {visFormatted.value} {visFormatted.unit}
                    </span>
                    {visFormatted.secondary && (
                      <span className="block text-[10px] text-emerald-600 dark:text-emerald-400 font-mono">
                        {visFormatted.secondary}
                      </span>
                    )}
                  </div>
                </div>

                {/* 5. UV Index & Heat Index */}
                <div className="py-2 flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                    <span>{t('weatherWidget.uvHeat')}</span>
                  </span>
                  <div className="text-right">
                    <span className="font-bold text-slate-900 dark:text-white font-mono">
                      UV {cur?.uvIndex ?? '--'}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-1.5">
                      • Heat: {heatIndexFormatted.value} {heatIndexFormatted.unit}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Official Aviation METAR Sub-Card (Secondary Licensed Source) */}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
              <div className="p-3 rounded-xl bg-slate-900 text-white space-y-2 border border-slate-800 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Plane className="w-3.5 h-3.5 text-sky-400" />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                      {t('weatherWidget.metarCardTitle')}
                    </span>
                  </div>
                  {metar?.flightCategory && (
                    <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold font-mono ${
                      metar.flightCategory === 'VFR' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                    }`}>
                      {metar.flightCategory}
                    </span>
                  )}
                </div>

                {/* Raw METAR String */}
                <div className="font-mono text-[10.5px] p-2 rounded bg-slate-950 text-emerald-400 border border-slate-800 break-all select-all">
                  {metar?.raw || t('weatherWidget.metarLoading')}
                </div>

                <div className="flex flex-wrap items-center justify-between text-[10px] text-slate-400 gap-1">
                  <span>{t('weatherWidget.metarSource')}</span>
                  <span>Obs: {metarObsDisplay}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* TAB 2: Hourly Forecast for Next 6-12 Hours (Requirement 2) */
        <div className="p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                {t('weatherWidget.forecastTitle')}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('weatherWidget.forecastSubtitle')}
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-slate-400">
              {t('weatherWidget.intervalLabel')}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {weather?.forecast12h.map((hour, idx) => {
              const hTemp = formatTemperature(hour.temp_c, unitSystem);
              const hWind = formatWindSpeed(hour.windSpeed_kt, unitSystem, metricWindUnit);
              const hourCond = interpretWmoCode(hour.weatherCode ?? 0, lang).label || hour.conditionText;

              return (
                <div
                  key={idx}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-700/20 hover:border-blue-300 dark:hover:border-blue-600 transition flex flex-col justify-between text-center space-y-2"
                >
                  <div>
                    <span className="font-bold text-xs text-slate-700 dark:text-slate-300 font-mono block">
                      {hour.hourLabel} {tzSuffix}
                    </span>
                    <div className="my-2 flex justify-center">
                      {renderWeatherIcon(hour.weatherCode, 'w-8 h-8')}
                    </div>
                    <div className="text-base font-extrabold text-slate-900 dark:text-white font-mono">
                      {hTemp.value}{hTemp.unit}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {hourCond}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/60 space-y-1 text-[10.5px]">
                    <div className="flex items-center justify-between text-slate-500">
                      <span>{t('weatherWidget.rainChance')}</span>
                      <strong className="text-sky-600">{hour.precipitationProbability_pct}%</strong>
                    </div>
                    <div className="flex items-center justify-between text-slate-500">
                      <span>{t('weatherWidget.windLabel')}</span>
                      <strong className="text-slate-700 dark:text-slate-200">{hWind.value} {hWind.unit}</strong>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
