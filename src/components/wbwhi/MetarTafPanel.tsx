import React, { useState } from 'react';
import {
  Plane,
  Copy,
  Check,
  Clock,
  Info,
  AlertTriangle,
  Wind,
  Eye,
  Cloud,
  Thermometer,
  Gauge
} from 'lucide-react';
import { WeatherForecastRecord, WeatherObservationRecord } from '../../types/wbwhi';
import { formatUtcDateTime, formatWibDateTime } from '../../utils/wbwhiChartUtils';

interface MetarTafPanelProps {
  latestActualMetar: WeatherObservationRecord | null;
  metarHistory: WeatherObservationRecord[];
  tafPeriods: WeatherForecastRecord[];
  loading?: boolean;
}

export const MetarTafPanel: React.FC<MetarTafPanelProps> = ({
  latestActualMetar,
  metarHistory,
  tafPeriods,
  loading = false
}) => {
  const [copiedMetar, setCopiedMetar] = useState(false);
  const [copiedTaf, setCopiedTaf] = useState(false);

  const rawTafText = tafPeriods.find((p) => p.rawTaf)?.rawTaf || null;

  const handleCopy = async (text: string, which: 'metar' | 'taf') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'metar') {
        setCopiedMetar(true);
        setTimeout(() => setCopiedMetar(false), 1800);
      } else {
        setCopiedTaf(true);
        setTimeout(() => setCopiedTaf(false), 1800);
      }
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  if (loading && !latestActualMetar && tafPeriods.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 animate-pulse space-y-4">
        <div className="h-6 w-56 bg-slate-200 dark:bg-slate-800 rounded" />
        <div className="h-24 bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
        <div className="h-48 bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Section 1: Latest METAR WIII */}
      <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">Observasi Aktual Bandara</span>
              <span aria-hidden="true">·</span>
              <span>ICAO: WIII (Soekarno-Hatta)</span>
              {latestActualMetar?.flightCategory && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {latestActualMetar.flightCategory}
                  </span>
                </>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5 flex items-center gap-2">
              <Plane className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>METAR WIII Terkini &amp; Terdekode</span>
            </h2>
          </div>

          {latestActualMetar && (
            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <div>{formatWibDateTime(latestActualMetar.observationTimestampUtc)}</div>
              <div className="text-[11px]">{formatUtcDateTime(latestActualMetar.observationTimestampUtc)}</div>
            </div>
          )}
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          {latestActualMetar ? (
            <>
              {/* Raw METAR Box */}
              <div className="rounded-lg bg-slate-950 text-emerald-300 border border-slate-800 p-3.5 flex items-start justify-between gap-3">
                <code className="font-mono text-xs sm:text-sm leading-relaxed break-all select-all">
                  {latestActualMetar.rawReport || 'Raw METAR tidak tersedia'}
                </code>
                {latestActualMetar.rawReport && (
                  <button
                    type="button"
                    onClick={() => handleCopy(latestActualMetar.rawReport || '', 'metar')}
                    className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition"
                  >
                    {copiedMetar ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedMetar ? 'Disalin' : 'Salin'}</span>
                  </button>
                )}
              </div>

              {/* Decoded METAR Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Wind className="w-3.5 h-3.5 text-sky-500" />
                    <span>Angin Permukaan</span>
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                    {latestActualMetar.windDirectionCardinal === 'VRB'
                      ? 'VRB'
                      : latestActualMetar.windDirectionDeg !== null
                      ? `${String(Math.round(latestActualMetar.windDirectionDeg)).padStart(3, '0')}° (${latestActualMetar.windDirectionCardinal})`
                      : '--'}{' '}
                    / {latestActualMetar.windSpeedKt ?? '--'} kt
                  </div>
                  {latestActualMetar.windGustKt !== null && (
                    <div className="text-[11px] text-amber-600 dark:text-amber-400 font-mono mt-0.5">
                      Gust {latestActualMetar.windGustKt} kt
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Eye className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Visibilitas</span>
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                    {latestActualMetar.visibilityM !== null
                      ? `${latestActualMetar.visibilityM.toLocaleString('id-ID')} m`
                      : '--'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {latestActualMetar.weatherDescription}
                  </div>
                </div>

                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Cloud className="w-3.5 h-3.5 text-sky-500" />
                    <span>Awan &amp; Ceiling</span>
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                    {latestActualMetar.cloudCoverageOktas !== null
                      ? `${latestActualMetar.cloudCoverageOktas}/8 okta (${latestActualMetar.cloudCoveragePct}%)`
                      : '--'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                    Ceiling: {latestActualMetar.cloudCeilingFt !== null ? `${latestActualMetar.cloudCeilingFt.toLocaleString('id-ID')} ft` : 'Tidak ada BKN/OVC'}
                  </div>
                </div>

                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Thermometer className="w-3.5 h-3.5 text-rose-500" />
                    <span>Suhu / Dew Point</span>
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                    {latestActualMetar.temperatureC ?? '--'}°C / {latestActualMetar.dewPointC ?? '--'}°C
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                    Spread:{' '}
                    {latestActualMetar.temperatureC !== null && latestActualMetar.dewPointC !== null
                      ? `${(latestActualMetar.temperatureC - latestActualMetar.dewPointC).toFixed(1)}°C`
                      : '--'}
                  </div>
                </div>

                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Gauge className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Altimeter (QNH)</span>
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                    {latestActualMetar.atmosphericPressureHpa !== null
                      ? `${latestActualMetar.atmosphericPressureHpa} hPa`
                      : '--'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Status: {latestActualMetar.dataQualityStatus}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
              Belum ada METAR WIII yang tersimpan.
            </div>
          )}
        </div>
      </section>

      {/* Section 2: TAF WIII (Strictly Labeled as Forecast) */}
      <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400 font-semibold">
              <Info className="w-3.5 h-3.5" />
              <span>PRAKIRAAN PENERBANGAN (FORECAST) · BUKAN OBSERVASI AKTUAL</span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>TAF WIII — Terminal Aerodrome Forecast</span>
            </h2>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {tafPeriods.length} periode prakiraan aktif
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {rawTafText && (
            <div className="rounded-lg bg-slate-950 text-amber-300 border border-slate-800 p-3.5 flex items-start justify-between gap-3">
              <code className="font-mono text-xs leading-relaxed break-all select-all">
                {rawTafText}
              </code>
              <button
                type="button"
                onClick={() => handleCopy(rawTafText, 'taf')}
                className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition"
              >
                {copiedTaf ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedTaf ? 'Disalin' : 'Salin'}</span>
              </button>
            </div>
          )}

          {tafPeriods.length > 0 ? (
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Indikator</th>
                    <th className="py-2.5 px-3 font-semibold">Berlaku (WIB)</th>
                    <th className="py-2.5 px-3 font-semibold">Angin</th>
                    <th className="py-2.5 px-3 font-semibold">Visibilitas</th>
                    <th className="py-2.5 px-3 font-semibold">Awan / Ceiling</th>
                    <th className="py-2.5 px-3 font-semibold">Fenomena Cuaca</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {tafPeriods.map((period) => (
                    <tr key={period.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-mono font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">
                        {period.changeIndicator || 'BASE'}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        <div>{formatWibDateTime(period.validFromUtc)}</div>
                        <div className="text-[11px] text-slate-400">
                          s/d {formatWibDateTime(period.validToUtc, { timeOnly: true })}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {period.windDirectionCardinal} ({period.windDirectionDeg ?? '--'}°) / {period.windSpeedKt ?? '--'} kt
                        {period.windGustKt ? ` G${period.windGustKt}` : ''}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {period.visibilityM !== null ? `${period.visibilityM.toLocaleString('id-ID')} m` : '--'}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {period.cloudCoverageOktas !== null ? `${period.cloudCoverageOktas}/8 okta` : '--'}
                        {period.cloudCeilingFt !== null ? ` · ${period.cloudCeilingFt.toLocaleString('id-ID')} ft` : ''}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                        <span className={period.thunderstorm ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''}>
                          {period.weatherDescription}
                        </span>
                        {period.weatherPhenomena && (
                          <span className="ml-1.5 font-mono text-[11px] text-slate-400">
                            ({period.weatherPhenomena})
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-6 text-center text-sm text-slate-500 dark:text-slate-400 flex flex-col items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
              <span>Belum ada periode TAF WIII yang aktif saat ini.</span>
            </div>
          )}
        </div>
      </section>

      {/* Section 3: Recent METAR Feed (24h Stored) */}
      <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Riwayat Siklus METAR WIII Tersimpan ({metarHistory.length} entri)
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">Urut terbaru · Waktu WIB</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Waktu Obs (WIB)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Suhu</th>
                <th className="py-2.5 px-3 font-semibold text-right">Td</th>
                <th className="py-2.5 px-3 font-semibold">Angin</th>
                <th className="py-2.5 px-3 font-semibold text-right">Visibilitas</th>
                <th className="py-2.5 px-3 font-semibold text-right">QNH</th>
                <th className="py-2.5 px-3 font-semibold">Raw METAR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {metarHistory.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500 dark:text-slate-400">
                    Belum ada riwayat METAR WIII dalam rentang waktu ini.
                  </td>
                </tr>
              ) : (
                metarHistory.slice(0, 24).map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatWibDateTime(row.observationTimestampUtc)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-900 dark:text-white font-semibold">
                      {row.temperatureC !== null ? `${row.temperatureC}°C` : '--'}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-600 dark:text-slate-400">
                      {row.dewPointC !== null ? `${row.dewPointC}°C` : '--'}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {row.windDirectionCardinal} ({row.windDirectionDeg ?? '--'}°) / {row.windSpeedKt ?? '--'} kt
                      {row.windGustKt ? ` G${row.windGustKt}` : ''}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                      {row.visibilityM !== null ? `${row.visibilityM.toLocaleString('id-ID')} m` : '--'}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                      {row.atmosphericPressureHpa !== null ? `${row.atmosphericPressureHpa}` : '--'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300 max-w-md truncate" title={row.rawReport || ''}>
                      {row.rawReport || '--'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
