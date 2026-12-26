import React from 'react';
import {
  Thermometer,
  Droplets,
  Wind,
  Compass,
  CloudRain,
  Eye,
  Cloud,
  Gauge,
  CloudLightning,
  AlertTriangle,
  CheckCircle2,
  Info,
  Clock
} from 'lucide-react';
import { WeatherObservationRecord } from '../../types/wbwhi';
import { formatUtcDateTime, formatWibDateTime } from '../../utils/wbwhiChartUtils';

interface CurrentWeatherPanelProps {
  latestActualMetar: WeatherObservationRecord | null;
  latestModelObservation: WeatherObservationRecord | null;
  loading?: boolean;
  onManualRefresh?: () => void;
}

interface MetricResolution<T> {
  value: T | null;
  sourceLabel: string;
  isActual: boolean;
  timestampWib: string;
  quality: string;
}

function resolveMetric<T>(
  metar: WeatherObservationRecord | null,
  model: WeatherObservationRecord | null,
  getter: (r: WeatherObservationRecord) => T | null | undefined
): MetricResolution<T> {
  if (metar) {
    const val = getter(metar);
    if (val !== null && val !== undefined) {
      return {
        value: val,
        sourceLabel: 'METAR WIII (Observasi Aktual)',
        isActual: true,
        timestampWib: formatWibDateTime(metar.observationTimestampUtc),
        quality: metar.dataQualityStatus
      };
    }
  }
  if (model) {
    const val = getter(model);
    if (val !== null && val !== undefined) {
      return {
        value: val,
        sourceLabel: 'Open-Meteo NWP (Suplemen Model)',
        isActual: false,
        timestampWib: formatWibDateTime(model.observationTimestampUtc),
        quality: model.dataQualityStatus
      };
    }
  }
  return {
    value: null,
    sourceLabel: 'Belum tersedia',
    isActual: false,
    timestampWib: '--',
    quality: 'PARTIAL'
  };
}

export const CurrentWeatherPanel: React.FC<CurrentWeatherPanelProps> = ({
  latestActualMetar,
  latestModelObservation,
  loading = false,
  onManualRefresh
}) => {
  if (loading && !latestActualMetar && !latestModelObservation) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 animate-pulse">
        <div className="h-5 w-64 bg-slate-200 dark:bg-slate-800 rounded" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="h-24 bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (!latestActualMetar && !latestModelObservation) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          Belum Ada Observasi Cuaca Tersimpan untuk WIII
        </h3>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
          Klik tombol refresh di atas untuk menarik data METAR WIII dan parameter atmosfer pelengkap dari Open-Meteo.
        </p>
        {onManualRefresh && (
          <button
            type="button"
            onClick={onManualRefresh}
            className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition cursor-pointer"
          >
            Tarik Observasi Sekarang
          </button>
        )}
      </div>
    );
  }

  const temp = resolveMetric(latestActualMetar, latestModelObservation, (r) => r.temperatureC);
  const rh = resolveMetric(latestActualMetar, latestModelObservation, (r) => r.relativeHumidityPct);
  const windSpd = resolveMetric(latestActualMetar, latestModelObservation, (r) => r.windSpeedKt);
  const windDir = resolveMetric(latestActualMetar, latestModelObservation, (r) => r.windDirectionDeg);
  const windCardinal =
    latestActualMetar?.windSpeedKt !== null && latestActualMetar?.windSpeedKt !== undefined
      ? latestActualMetar.windDirectionCardinal
      : latestModelObservation?.windDirectionCardinal || '--';
  const gust = resolveMetric(latestActualMetar, latestModelObservation, (r) => r.windGustKt);
  const rain = resolveMetric(latestActualMetar, latestModelObservation, (r) => r.rainfallMm);
  const visibility = resolveMetric(latestActualMetar, latestModelObservation, (r) => r.visibilityM);
  const cloudOktas = resolveMetric(latestActualMetar, latestModelObservation, (r) => r.cloudCoverageOktas);
  const cloudPct = resolveMetric(latestActualMetar, latestModelObservation, (r) => r.cloudCoveragePct);
  const ceiling = resolveMetric(latestActualMetar, latestModelObservation, (r) => r.cloudCeilingFt);
  const pressure = resolveMetric(latestActualMetar, latestModelObservation, (r) => r.atmosphericPressureHpa);
  const dewPoint = resolveMetric(latestActualMetar, latestModelObservation, (r) => r.dewPointC);

  const activeWx = latestActualMetar?.weatherPhenomena
    ? {
        code: latestActualMetar.weatherPhenomena,
        desc: latestActualMetar.weatherDescription,
        source: 'METAR WIII (Observasi Aktual)',
        isActual: true
      }
    : latestModelObservation
    ? {
        code: latestModelObservation.weatherPhenomena || '--',
        desc: latestModelObservation.weatherDescription,
        source: latestActualMetar ? 'METAR WIII (NSC/Clear) · Open-Meteo' : 'Open-Meteo NWP (Suplemen Model)',
        isActual: false
      }
    : { code: '--', desc: 'Tidak tersedia', source: '--', isActual: false };

  const isThunderstorm = Boolean(latestActualMetar?.thunderstorm || latestModelObservation?.thunderstorm);
  const thunderstormSource = latestActualMetar?.thunderstorm
    ? 'METAR WIII (TS Terdeteksi)'
    : latestModelObservation?.thunderstorm
    ? 'Open-Meteo NWP (TS Terdeteksi)'
    : latestActualMetar
    ? 'METAR WIII & Open-Meteo (Tidak ada TS)'
    : 'Open-Meteo NWP';

  const parameterCards: Array<{
    key: string;
    label: string;
    primaryValue: string;
    secondaryValue?: string;
    sourceLabel: string;
    isActual: boolean;
    timestampWib: string;
    icon: React.ComponentType<{ className?: string }>;
    highlightTone?: 'danger' | 'warn' | 'normal';
  }> = [
    {
      key: 'temp',
      label: 'Temperatur Udara',
      primaryValue: temp.value !== null ? `${temp.value} °C` : '-- °C',
      secondaryValue:
        dewPoint.value !== null ? `Titik Embun (Dew Point): ${dewPoint.value} °C` : 'Titik embun tidak tersedia',
      sourceLabel: temp.sourceLabel,
      isActual: temp.isActual,
      timestampWib: temp.timestampWib,
      icon: Thermometer
    },
    {
      key: 'rh',
      label: 'Kelembapan Relatif (RH)',
      primaryValue: rh.value !== null ? `${rh.value} %` : '-- %',
      secondaryValue:
        temp.value !== null && dewPoint.value !== null
          ? `Spread T-Td: ${(temp.value - dewPoint.value).toFixed(1)} °C`
          : undefined,
      sourceLabel: rh.sourceLabel,
      isActual: rh.isActual,
      timestampWib: rh.timestampWib,
      icon: Droplets
    },
    {
      key: 'wind',
      label: 'Kecepatan & Arah Angin',
      primaryValue: windSpd.value !== null ? `${windSpd.value} kt` : '-- kt',
      secondaryValue:
        windCardinal === 'VRB'
          ? 'Arah Variabel (VRB)'
          : windDir.value !== null
          ? `Dari ${String(Math.round(windDir.value)).padStart(3, '0')}° (${windCardinal})`
          : `Arah: ${windCardinal}`,
      sourceLabel: windSpd.sourceLabel,
      isActual: windSpd.isActual,
      timestampWib: windSpd.timestampWib,
      icon: Wind
    },
    {
      key: 'gust',
      label: 'Hembusan Angin (Gust)',
      primaryValue: gust.value !== null ? `${gust.value} kt` : 'Tidak Ada Gust',
      secondaryValue:
        gust.value !== null && windSpd.value !== null
          ? `Selisih +${(gust.value - windSpd.value).toFixed(1)} kt dari rata-rata`
          : 'Tidak dilaporkan pada observasi terkini',
      sourceLabel: gust.value !== null ? gust.sourceLabel : latestActualMetar ? 'METAR WIII (Observasi Aktual)' : gust.sourceLabel,
      isActual: gust.value !== null ? gust.isActual : Boolean(latestActualMetar),
      timestampWib: gust.value !== null ? gust.timestampWib : formatWibDateTime(latestActualMetar?.observationTimestampUtc),
      icon: Compass,
      highlightTone: gust.value !== null && gust.value >= 20 ? 'warn' : 'normal'
    },
    {
      key: 'rain',
      label: 'Curah Hujan (Rainfall)',
      primaryValue: rain.value !== null ? `${rain.value} mm` : '-- mm',
      secondaryValue: rain.value !== null && rain.value > 0 ? 'Permukaan berpotensi basah / genangan' : 'Tidak terdeteksi presipitasi terukur',
      sourceLabel: rain.sourceLabel,
      isActual: rain.isActual,
      timestampWib: rain.timestampWib,
      icon: CloudRain,
      highlightTone: rain.value !== null && rain.value > 2 ? 'warn' : 'normal'
    },
    {
      key: 'vis',
      label: 'Jarak Pandang (Visibility)',
      primaryValue: visibility.value !== null ? `${visibility.value.toLocaleString('id-ID')} m` : '-- m',
      secondaryValue:
        visibility.value !== null
          ? `${(visibility.value / 1000).toFixed(1)} km · ${visibility.value < 5000 ? 'Jarak pandang terbatas' : 'Memenuhi VMC'}`
          : undefined,
      sourceLabel: visibility.sourceLabel,
      isActual: visibility.isActual,
      timestampWib: visibility.timestampWib,
      icon: Eye,
      highlightTone: visibility.value !== null && visibility.value < 3000 ? 'warn' : 'normal'
    },
    {
      key: 'clouds',
      label: 'Tutupan Awan & Ceiling',
      primaryValue:
        cloudOktas.value !== null
          ? `${cloudOktas.value}/8 okta (${cloudPct.value ?? Math.round((cloudOktas.value / 8) * 100)}%)`
          : cloudPct.value !== null
          ? `${cloudPct.value} %`
          : '--',
      secondaryValue:
        ceiling.value !== null ? `Cloud Ceiling: ${ceiling.value.toLocaleString('id-ID')} ft AGL` : 'Tidak ada ceiling BKN/OVC di bawah 5.000 ft',
      sourceLabel: cloudOktas.sourceLabel,
      isActual: cloudOktas.isActual,
      timestampWib: cloudOktas.timestampWib,
      icon: Cloud
    },
    {
      key: 'qnh',
      label: 'Tekanan Atmosfer (QNH)',
      primaryValue: pressure.value !== null ? `${pressure.value} hPa` : '-- hPa',
      secondaryValue:
        pressure.value !== null ? `${(pressure.value * 0.02953).toFixed(2)} inHg · Sea Level` : undefined,
      sourceLabel: pressure.sourceLabel,
      isActual: pressure.isActual,
      timestampWib: pressure.timestampWib,
      icon: Gauge
    },
    {
      key: 'dewpoint',
      label: 'Titik Embun (Dew Point)',
      primaryValue: dewPoint.value !== null ? `${dewPoint.value} °C` : '-- °C',
      secondaryValue:
        temp.value !== null && dewPoint.value !== null && temp.value - dewPoint.value <= 2
          ? 'Spread ≤ 2°C (risiko kabut/embun tinggi)'
          : 'Indikator kelembapan massa udara',
      sourceLabel: dewPoint.sourceLabel,
      isActual: dewPoint.isActual,
      timestampWib: dewPoint.timestampWib,
      icon: Thermometer
    },
    {
      key: 'wx',
      label: 'Fenomena Cuaca',
      primaryValue: activeWx.desc,
      secondaryValue: `Kode: ${activeWx.code}`,
      sourceLabel: activeWx.source,
      isActual: activeWx.isActual,
      timestampWib: formatWibDateTime(
        latestActualMetar?.observationTimestampUtc || latestModelObservation?.observationTimestampUtc
      ),
      icon: Cloud
    },
    {
      key: 'ts',
      label: 'Badai Petir (Thunderstorm)',
      primaryValue: isThunderstorm ? 'Ya — Aktif (TS)' : 'Tidak Terdeteksi',
      secondaryValue: isThunderstorm
        ? 'Waspadai penghentian aktivitas area operasi & pergerakan burung pra-badai'
        : 'Kondisi tanpa konveksi petir aktif',
      sourceLabel: thunderstormSource,
      isActual: Boolean(latestActualMetar),
      timestampWib: formatWibDateTime(
        latestActualMetar?.observationTimestampUtc || latestModelObservation?.observationTimestampUtc
      ),
      icon: CloudLightning,
      highlightTone: isThunderstorm ? 'danger' : 'normal'
    }
  ];

  return (
    <div className="space-y-5">
      {/* Primary Observation Reference Strip */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-sky-700 dark:text-sky-400">Observasi Lapangan Bandara WIII</span>
              <span aria-hidden="true">·</span>
              <span>ARP -6.1256, 106.6559</span>
              {latestActualMetar?.flightCategory && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                    Kategori Penerbangan: {latestActualMetar.flightCategory}
                  </span>
                </>
              )}
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Kondisi Cuaca Terkini Soekarno-Hatta (CGK / WIII)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Parameter utama diprioritaskan dari <strong className="text-slate-800 dark:text-slate-200">METAR WIII Aktual</strong>;
              parameter yang tidak diterbitkan di METAR (seperti RH &amp; curah hujan mm) dilengkapi secara transparan dari suplemen model NWP Open-Meteo pada koordinat WIII.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 shrink-0 text-xs">
            <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>METAR WIII Aktual</span>
              </div>
              <div className="mt-1 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {latestActualMetar ? formatWibDateTime(latestActualMetar.observationTimestampUtc) : 'Belum ada data'}
              </div>
              <div className="font-mono tabular-nums text-[11px] text-slate-400">
                {latestActualMetar ? formatUtcDateTime(latestActualMetar.observationTimestampUtc) : '--'}
              </div>
            </div>

            <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>Open-Meteo NWP (WIII)</span>
              </div>
              <div className="mt-1 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {latestModelObservation ? formatWibDateTime(latestModelObservation.observationTimestampUtc) : 'Belum ada data'}
              </div>
              <div className="font-mono tabular-nums text-[11px] text-slate-400">
                {latestModelObservation ? `Kualitas: ${latestModelObservation.dataQualityStatus}` : '--'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 11-Parameter Weather Telemetry Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {parameterCards.map((card) => {
          const Icon = card.icon;
          const borderTone =
            card.highlightTone === 'danger'
              ? 'border-rose-300 dark:border-rose-800 bg-rose-50/40 dark:bg-rose-950/20'
              : card.highlightTone === 'warn'
              ? 'border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900';

          return (
            <div
              key={card.key}
              className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${borderTone}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {card.label}
                </div>
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    card.highlightTone === 'danger'
                      ? 'text-rose-600 dark:text-rose-400'
                      : card.highlightTone === 'warn'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-sky-600 dark:text-sky-400'
                  }`}
                />
              </div>

              <div>
                <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white tracking-tight">
                  {card.primaryValue}
                </div>
                {card.secondaryValue && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-snug">
                    {card.secondaryValue}
                  </p>
                )}
              </div>

              <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`font-semibold ${
                      card.isActual
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-sky-700 dark:text-sky-400'
                    }`}
                  >
                    {card.sourceLabel}
                  </span>
                </div>
                <div className="font-mono tabular-nums text-[10.5px] text-slate-400 dark:text-slate-500">
                  Obs: {card.timestampWib}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Transparency Notice */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 px-4 py-3 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
        <p>
          Semua angka di atas bersumber langsung dari rekaman tersimpan pada periode pengamatan terkait tanpa interpolasi fiktif.
          Raw METAR string asli: <code className="font-mono text-slate-800 dark:text-slate-200">{latestActualMetar?.rawReport || 'Belum tersedia'}</code>
        </p>
      </div>
    </div>
  );
};
