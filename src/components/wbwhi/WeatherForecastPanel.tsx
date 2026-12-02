import React, { useMemo, useState } from 'react';
import {
  CloudRain,
  Wind,
  AlertTriangle,
  Calendar,
  Clock,
  Info,
  CloudLightning
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { WeatherForecastRecord } from '../../types/wbwhi';
import { formatWibDateTime } from '../../utils/wbwhiChartUtils';

interface WeatherForecastPanelProps {
  forecasts: WeatherForecastRecord[];
  bmkgLocationLabel?: string;
  bmkgAdm4Code?: string;
  loading?: boolean;
}

type ForecastTab = '24h_bmkg' | 'hourly_48h' | 'daily_7d';

export const WeatherForecastPanel: React.FC<WeatherForecastPanelProps> = ({
  forecasts,
  bmkgLocationLabel = 'Kel. Benda, Kec. Benda, Kota Tangerang (Perimeter CGK)',
  bmkgAdm4Code = '36.71.04.1003',
  loading = false
}) => {
  const [activeSubTab, setActiveSubTab] = useState<ForecastTab>('24h_bmkg');

  const bmkg3h = useMemo(
    () =>
      forecasts
        .filter((f) => f.forecastHorizon === 'BMKG_3H')
        .sort((a, b) => new Date(a.validFromUtc).getTime() - new Date(b.validFromUtc).getTime()),
    [forecasts]
  );

  const hourlyForecasts = useMemo(
    () =>
      forecasts
        .filter((f) => f.forecastHorizon === 'HOURLY')
        .sort((a, b) => new Date(a.validFromUtc).getTime() - new Date(b.validFromUtc).getTime()),
    [forecasts]
  );

  const hourly24h = useMemo(() => hourlyForecasts.slice(0, 24), [hourlyForecasts]);

  const daily7d = useMemo(
    () =>
      forecasts
        .filter((f) => f.forecastHorizon === 'DAILY_7D')
        .sort((a, b) => new Date(a.validFromUtc).getTime() - new Date(b.validFromUtc).getTime()),
    [forecasts]
  );

  const hourlyChartData = useMemo(
    () =>
      hourlyForecasts.map((f) => ({
        timeLabel: formatWibDateTime(f.validFromUtc, { timeOnly: true }).replace(' WIB', ''),
        fullWib: formatWibDateTime(f.validFromUtc),
        tempC: f.temperatureC,
        precipProbPct: f.precipitationProbabilityPct ?? 0,
        rainfallMm: f.rainfallMm ?? 0,
        windKt: f.windSpeedKt ?? 0
      })),
    [hourlyForecasts]
  );

  if (loading && forecasts.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 animate-pulse space-y-4">
        <div className="h-6 w-72 bg-slate-200 dark:bg-slate-800 rounded" />
        <div className="h-64 bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Strict Forecast Separation Notice */}
      <div className="rounded-xl border border-amber-300 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 px-4 py-3 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
        <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-bold">Prakiraan Cuaca (Forecast) — Dipisahkan dari Observasi Aktual.</span>{' '}
          Data pada halaman ini berasal dari model prakiraan (BMKG 3-jaman &amp; Open-Meteo NWP untuk koordinat WIII) dan bukan pembacaan sensor AWOS atau METAR aktual.
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
            Prakiraan Cuaca Bandara Soekarno-Hatta (WIII / CGK)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Cakupan per jam, interval 3-jam BMKG, hingga outlook 7 hari.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveSubTab('24h_bmkg')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition ${
              activeSubTab === '24h_bmkg'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Prakiraan 24 Jam &amp; BMKG
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('hourly_48h')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition ${
              activeSubTab === 'hourly_48h'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Prakiraan Per Jam (48 Jam)
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('daily_7d')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition ${
              activeSubTab === 'daily_7d'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Outlook 7 Hari
          </button>
        </div>
      </div>

      {/* TAB 1: BMKG 3-Hourly + 24h Forecast */}
      {activeSubTab === '24h_bmkg' && (
        <div className="space-y-5">
          {/* BMKG Block with Mandatory Attribution */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Prakiraan 3-Jaman BMKG — Perimeter CGK
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Lokasi: {bmkgLocationLabel} (ADM4: <span className="font-mono">{bmkgAdm4Code}</span>) · Sumber Resmi:{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    BMKG (Badan Meteorologi, Klimatologi, dan Geofisika)
                  </strong>
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {bmkg3h.length} slot 3-jam
              </span>
            </div>

            {bmkg3h.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                Belum ada slot prakiraan BMKG yang tersimpan.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4">
                {bmkg3h.slice(0, 8).map((slot) => (
                  <div
                    key={slot.id}
                    className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {formatWibDateTime(slot.validFromUtc)}
                      </span>
                      {slot.thunderstorm && <CloudLightning className="w-4 h-4 text-amber-500 shrink-0" />}
                    </div>
                    <div className="flex items-baseline justify-between">
                      <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {slot.temperatureC !== null ? `${slot.temperatureC}°C` : '--'}
                      </span>
                      <span className="text-xs text-slate-600 dark:text-slate-300 truncate max-w-[140px]">
                        {slot.weatherDescription}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                      <div>RH: {slot.relativeHumidityPct ?? '--'}%</div>
                      <div>Angin: {slot.windSpeedKt ?? '--'} kt {slot.windDirectionCardinal}</div>
                      <div>Awan: {slot.cloudCoveragePct ?? '--'}%</div>
                      <div>Vis: {slot.visibilityM !== null ? `${(slot.visibilityM / 1000).toFixed(1)} km` : '--'}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Open-Meteo 24h Table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Prakiraan 24 Jam Mendatang Per Jam (Koordinat WIII)
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">Open-Meteo NWP</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Waktu (WIB)</th>
                    <th className="py-2.5 px-3 font-semibold">Kondisi</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Suhu</th>
                    <th className="py-2.5 px-3 font-semibold text-right">RH</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Peluang Hujan</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Curah Hujan</th>
                    <th className="py-2.5 px-3 font-semibold">Angin / Gust</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {hourly24h.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-500 dark:text-slate-400">
                        Belum ada data prakiraan 24 jam.
                      </td>
                    </tr>
                  ) : (
                    hourly24h.map((h) => (
                      <tr key={h.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatWibDateTime(h.validFromUtc)}
                        </td>
                        <td className="py-2 px-3 text-slate-800 dark:text-slate-200">{h.weatherDescription}</td>
                        <td className="py-2 px-3 font-mono tabular-nums text-right font-semibold text-slate-900 dark:text-white">
                          {h.temperatureC !== null ? `${h.temperatureC}°C` : '--'}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-600 dark:text-slate-400">
                          {h.relativeHumidityPct ?? '--'}%
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-right text-sky-700 dark:text-sky-400">
                          {h.precipitationProbabilityPct ?? 0}%
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                          {h.rainfallMm ?? 0} mm
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {h.windSpeedKt ?? '--'} kt ({h.windDirectionCardinal})
                          {h.windGustKt ? ` · G${h.windGustKt}` : ''}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: 48-Hour Hourly Chart */}
      {activeSubTab === 'hourly_48h' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>Grafik Prakiraan Per Jam (48 Jam — WIII)</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Suhu (°C), kecepatan angin (kt), peluang hujan (%), dan curah hujan prakiraan (mm).
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {hourlyChartData.length} titik jam
            </span>
          </div>

          {hourlyChartData.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Belum ada data prakiraan per jam tersimpan.
            </div>
          ) : (
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={hourlyChartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="timeLabel" tick={{ fontSize: 11 }} minTickGap={16} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11 }} unit="°C" />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} unit="%" domain={[0, 100]} />
                  <Tooltip
                    labelFormatter={(_, payload) => payload?.[0]?.payload?.fullWib || ''}
                    contentStyle={{ fontSize: '12px', borderRadius: '8px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar yAxisId="right" dataKey="precipProbPct" name="Peluang Hujan (%)" fill="#38bdf8" fillOpacity={0.45} radius={[3, 3, 0, 0]} />
                  <Line yAxisId="left" type="monotone" dataKey="tempC" name="Suhu (°C)" stroke="#f97316" strokeWidth={2} dot={false} />
                  <Line yAxisId="left" type="monotone" dataKey="windKt" name="Angin (kt)" stroke="#0284c7" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: 7-Day Outlook */}
      {activeSubTab === 'daily_7d' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Outlook Cuaca 7 Hari Mendatang (WIII / CGK)
              </h3>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Open-Meteo NWP</span>
          </div>

          {daily7d.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400 flex flex-col items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
              <span>Belum ada data outlook 7 hari tersimpan.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {daily7d.map((day) => (
                <div
                  key={day.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="space-y-0.5">
                    <div className="font-semibold text-sm text-slate-900 dark:text-white">
                      {formatWibDateTime(day.validFromUtc, { dateOnly: true })}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                      <span>{day.weatherDescription}</span>
                      {day.thunderstorm && (
                        <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                          <CloudLightning className="w-3.5 h-3.5" />
                          Potensi TS
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-mono tabular-nums">
                    <div>
                      <span className="text-slate-400 block text-[10.5px]">Suhu Min/Maks</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {day.tempMinC ?? '--'}° / {day.tempMaxC ?? '--'}°C
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10.5px]">Curah Hujan</span>
                      <span className="font-semibold text-sky-700 dark:text-sky-400 inline-flex items-center gap-1">
                        <CloudRain className="w-3.5 h-3.5" />
                        {day.rainfallMm ?? 0} mm ({day.precipitationProbabilityPct ?? 0}%)
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10.5px]">Angin Maks</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1">
                        <Wind className="w-3.5 h-3.5 text-slate-400" />
                        {day.windSpeedKt ?? '--'} kt {day.windDirectionCardinal}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10.5px]">Gust Maks</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {day.windGustKt !== null ? `${day.windGustKt} kt` : '--'}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
