import React, { useEffect, useMemo, useState } from 'react';
import {
  History,
  Download,
  RefreshCw,
  Database,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  ComposedChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import {
  WeatherDataSourceStatus,
  WeatherIngestionLog,
  WeatherObservationRecord
} from '../../types/wbwhi';
import {
  computeHistorySummaryStats,
  filterObservationsByRange,
  formatWibDateTime,
  HistoryTimePreset
} from '../../utils/wbwhiChartUtils';

interface WeatherHistoryPanelProps {
  observations: WeatherObservationRecord[];
  sources: WeatherDataSourceStatus[];
  logs: WeatherIngestionLog[];
  loading?: boolean;
  onRequestExtendedHistory?: (preset: HistoryTimePreset, startDate?: string, endDate?: string) => void;
}

export const WeatherHistoryPanel: React.FC<WeatherHistoryPanelProps> = ({
  observations,
  sources,
  logs,
  loading = false,
  onRequestExtendedHistory
}) => {
  const [preset, setPreset] = useState<HistoryTimePreset>('24h');
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'METAR_WIII' | 'OPEN_METEO'>('ALL');
  const [page, setPage] = useState<number>(1);
  const pageSize = 20;

  useEffect(() => {
    setPage(1);
  }, [preset, customStart, customEnd, sourceFilter]);

  const handlePresetSelect = (next: HistoryTimePreset) => {
    setPreset(next);
    if (onRequestExtendedHistory && next !== 'custom') {
      onRequestExtendedHistory(next);
    }
  };

  const filteredObservations = useMemo(() => {
    const bySource =
      sourceFilter === 'ALL' ? observations : observations.filter((o) => o.source === sourceFilter);
    return filterObservationsByRange(bySource, preset, customStart, customEnd);
  }, [observations, sourceFilter, preset, customStart, customEnd]);

  const stats = useMemo(() => computeHistorySummaryStats(filteredObservations), [filteredObservations]);

  const chartSeries = useMemo(
    () =>
      filteredObservations.map((o) => ({
        label:
          preset === '24h'
            ? formatWibDateTime(o.observationTimestampUtc, { timeOnly: true }).replace(' WIB', '')
            : formatWibDateTime(o.observationTimestampUtc).replace(' WIB', ''),
        fullWib: formatWibDateTime(o.observationTimestampUtc),
        source: o.source,
        tempC: o.temperatureC,
        dewPointC: o.dewPointC,
        rhPct: o.relativeHumidityPct,
        windKt: o.windSpeedKt,
        gustKt: o.windGustKt,
        rainMm: o.rainfallMm ?? 0,
        visKm: o.visibilityM !== null ? Math.round((o.visibilityM / 1000) * 10) / 10 : null
      })),
    [filteredObservations, preset]
  );

  const sortedTableRows = useMemo(
    () => [...filteredObservations].reverse(),
    [filteredObservations]
  );

  const totalPages = Math.max(1, Math.ceil(sortedTableRows.length / pageSize));
  const pagedRows = sortedTableRows.slice((page - 1) * pageSize, page * pageSize);

  const handleExportCsv = () => {
    if (sortedTableRows.length === 0) return;
    const headers = [
      'Observation_UTC',
      'Observation_WIB',
      'Source',
      'Data_Type',
      'Temp_C',
      'DewPoint_C',
      'RH_Pct',
      'Wind_Deg',
      'Wind_Cardinal',
      'Wind_Kt',
      'Gust_Kt',
      'Rainfall_mm',
      'Visibility_m',
      'Cloud_Oktas',
      'Ceiling_ft',
      'QNH_hPa',
      'Thunderstorm',
      'Quality',
      'Raw_Report'
    ];
    const escapeCsv = (val: unknown) => {
      const s = val === null || val === undefined ? '' : String(val);
      return `"${s.replace(/"/g, '""')}"`;
    };
    const lines = [
      headers.join(','),
      ...sortedTableRows.map((r) =>
        [
          r.observationTimestampUtc,
          r.observationTimestampWib,
          r.source,
          r.dataType,
          r.temperatureC,
          r.dewPointC,
          r.relativeHumidityPct,
          r.windDirectionDeg,
          r.windDirectionCardinal,
          r.windSpeedKt,
          r.windGustKt,
          r.rainfallMm,
          r.visibilityM,
          r.cloudCoverageOktas,
          r.cloudCeilingFt,
          r.atmosphericPressureHpa,
          r.thunderstorm,
          r.dataQualityStatus,
          r.rawReport || ''
        ]
          .map(escapeCsv)
          .join(',')
      )
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `WIII_Weather_History_${preset}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Filter Controls */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <History className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>Riwayat Observasi Cuaca &amp; Log Ingesti (WIII)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Arsip historis append-only tanpa menimpa observasi terdahulu.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {([
                { id: '24h', label: '24 Jam Terakhir' },
                { id: '7d', label: '7 Hari' },
                { id: '30d', label: '30 Hari' },
                { id: 'custom', label: 'Rentang Kustom' }
              ] as const).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePresetSelect(item.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition ${
                    preset === item.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(['ALL', 'METAR_WIII', 'OPEN_METEO'] as const).map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setSourceFilter(src)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition ${
                    sourceFilter === src
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {src === 'ALL' ? 'Semua' : src === 'METAR_WIII' ? 'METAR WIII' : 'Open-Meteo'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={sortedTableRows.length === 0}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Ekspor CSV</span>
            </button>
          </div>
        </div>

        {preset === 'custom' && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-end gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Tanggal Mulai (WIB)
              </label>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Tanggal Akhir (WIB)
              </label>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
              />
            </div>
            {onRequestExtendedHistory && (
              <button
                type="button"
                onClick={() => onRequestExtendedHistory('custom', customStart, customEnd)}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Muat Rentang</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Summary Statistics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 font-mono tabular-nums">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-sans block">Total Rekaman</span>
          <span className="text-lg font-bold text-slate-900 dark:text-white">{stats.totalSamples}</span>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-sans block">Suhu Min / Rata / Maks</span>
          <span className="text-sm font-bold text-slate-900 dark:text-white">
            {stats.tempMin ?? '--'}° / {stats.tempAvg ?? '--'}° / {stats.tempMax ?? '--'}°C
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-sans block">Rata-rata RH</span>
          <span className="text-lg font-bold text-slate-900 dark:text-white">
            {stats.humidityAvg !== null ? `${stats.humidityAvg}%` : '--'}
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-sans block">Angin Rata / Gust Maks</span>
          <span className="text-sm font-bold text-slate-900 dark:text-white">
            {stats.windAvgKt ?? '--'} kt / {stats.gustMaxKt ?? stats.windMaxKt ?? '--'} kt
          </span>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-sans block">Akumulasi Hujan</span>
          <span className="text-lg font-bold text-sky-700 dark:text-sky-400">{stats.rainfallTotalMm} mm</span>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-sans block">Visibilitas Minimum</span>
          <span className="text-sm font-bold text-slate-900 dark:text-white">
            {stats.visibilityMinM !== null ? `${stats.visibilityMinM.toLocaleString('id-ID')} m` : '--'}
          </span>
        </div>
      </div>

      {/* Multi-Parameter Charts */}
      {loading && chartSeries.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
          Memuat grafik historis...
        </div>
      ) : chartSeries.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Tidak ada data observasi dalam filter rentang waktu dan sumber yang dipilih.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Chart 1: Temperature, Dew Point & Humidity */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Tren Suhu (°C), Dew Point (°C) &amp; Kelembapan (%)
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartSeries} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} minTickGap={20} />
                  <YAxis yAxisId="temp" tick={{ fontSize: 10 }} unit="°" />
                  <YAxis yAxisId="rh" orientation="right" tick={{ fontSize: 10 }} unit="%" domain={[0, 100]} />
                  <Tooltip labelFormatter={(_, payload) => payload?.[0]?.payload?.fullWib || ''} contentStyle={{ fontSize: '12px', borderRadius: '8px' }} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line yAxisId="temp" type="monotone" dataKey="tempC" name="Suhu (°C)" stroke="#ef4444" strokeWidth={2} dot={false} connectNulls />
                  <Line yAxisId="temp" type="monotone" dataKey="dewPointC" name="Dew Point (°C)" stroke="#0ea5e9" strokeWidth={1.8} dot={false} connectNulls />
                  <Line yAxisId="rh" type="monotone" dataKey="rhPct" name="RH (%)" stroke="#10b981" strokeWidth={1.8} dot={false} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Chart 2: Rainfall & Visibility */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Curah Hujan (mm) &amp; Jarak Pandang (km)
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartSeries} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} minTickGap={20} />
                  <YAxis yAxisId="rain" tick={{ fontSize: 10 }} unit="mm" />
                  <YAxis yAxisId="vis" orientation="right" tick={{ fontSize: 10 }} unit="km" domain={[0, 12]} />
                  <Tooltip labelFormatter={(_, payload) => payload?.[0]?.payload?.fullWib || ''} contentStyle={{ fontSize: '12px', borderRadius: '8px' }} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar yAxisId="rain" dataKey="rainMm" name="Hujan (mm)" fill="#0284c7" radius={[3, 3, 0, 0]} />
                  <Line yAxisId="vis" type="monotone" dataKey="visKm" name="Visibilitas (km)" stroke="#f59e0b" strokeWidth={2} dot={false} connectNulls />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Historical Observations Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Tabel Observasi Tersimpan ({sortedTableRows.length} rekaman)
          </h3>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Waktu Obs (WIB)</th>
                <th className="py-2.5 px-3 font-semibold">Sumber</th>
                <th className="py-2.5 px-3 font-semibold text-right">Suhu</th>
                <th className="py-2.5 px-3 font-semibold text-right">RH</th>
                <th className="py-2.5 px-3 font-semibold">Angin</th>
                <th className="py-2.5 px-3 font-semibold text-right">Hujan</th>
                <th className="py-2.5 px-3 font-semibold text-right">Visibilitas</th>
                <th className="py-2.5 px-3 font-semibold text-right">QNH</th>
                <th className="py-2.5 px-3 font-semibold">Kualitas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
              {pagedRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center font-sans text-slate-500 dark:text-slate-400">
                    Tidak ada rekaman untuk ditampilkan.
                  </td>
                </tr>
              ) : (
                pagedRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatWibDateTime(row.observationTimestampUtc)}
                    </td>
                    <td className="py-2 px-3 font-sans text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {row.source}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-900 dark:text-white font-semibold">
                      {row.temperatureC !== null ? `${row.temperatureC}°C` : '--'}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-400">
                      {row.relativeHumidityPct !== null ? `${row.relativeHumidityPct}%` : '--'}
                    </td>
                    <td className="py-2 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {row.windDirectionCardinal} / {row.windSpeedKt ?? '--'} kt
                      {row.windGustKt ? ` G${row.windGustKt}` : ''}
                    </td>
                    <td className="py-2 px-3 text-right text-sky-700 dark:text-sky-400">
                      {row.rainfallMm !== null ? `${row.rainfallMm} mm` : '--'}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                      {row.visibilityM !== null ? `${row.visibilityM.toLocaleString('id-ID')} m` : '--'}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                      {row.atmosphericPressureHpa ?? '--'}
                    </td>
                    <td className="py-2 px-3 font-sans text-slate-600 dark:text-slate-300">
                      {row.dataQualityStatus}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sources & Ingestion Audit Logs */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <Database className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Log Ingesti &amp; Koneksi Sumber Data Meteorologi
          </h3>
        </div>

        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 border-b border-slate-200 dark:border-slate-800">
          {sources.map((src) => (
            <div key={src.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-white truncate">{src.name}</span>
                {src.connectionStatus === 'CONNECTED' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                )}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300">
                Status: <strong>{src.connectionStatus}</strong> · {src.recordsStored} rekaman
              </div>
              <div className="text-[10.5px] font-mono text-slate-400">
                Sukses terakhir: {formatWibDateTime(src.lastSuccessUtc)}
              </div>
            </div>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2 px-3 font-semibold">Waktu (WIB)</th>
                <th className="py-2 px-3 font-semibold">Pemicu</th>
                <th className="py-2 px-3 font-semibold">Status</th>
                <th className="py-2 px-3 font-semibold text-right">Masuk Baru</th>
                <th className="py-2 px-3 font-semibold text-right">Dedup</th>
                <th className="py-2 px-3 font-semibold text-right">Durasi</th>
                <th className="py-2 px-3 font-semibold">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
              {logs.slice(0, 15).map((log) => (
                <tr key={log.id}>
                  <td className="py-2 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {formatWibDateTime(log.timestampUtc)}
                  </td>
                  <td className="py-2 px-3 font-sans text-slate-700 dark:text-slate-300">{log.trigger}</td>
                  <td className="py-2 px-3 font-sans font-semibold text-slate-900 dark:text-white">{log.status}</td>
                  <td className="py-2 px-3 text-right text-emerald-700 dark:text-emerald-400">{log.insertedCount}</td>
                  <td className="py-2 px-3 text-right text-slate-500">{log.dedupedCount}</td>
                  <td className="py-2 px-3 text-right text-slate-500">{log.durationMs} ms</td>
                  <td className="py-2 px-3 font-sans text-slate-600 dark:text-slate-400 max-w-md truncate" title={log.message}>
                    {log.message}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
