import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Database,
  Download,
  Info,
  Plane,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Clock
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend
} from 'recharts';
import {
  WbwhiCorrelationAnalysisResponse,
  WeatherObservationRecord,
  WeatherRegimeBinStat,
  WildlifeEventRecord,
  WildlifeIntegrationSummary,
  WildlifeSourceReportType,
  WildlifeSpeciesCategory
} from '../../types/wbwhi';
import { fetchWbwhiCorrelationAnalysis } from '../../services/wbwhiService';
import { computeWbwhiCorrelationAnalysis } from '../../utils/wbwhiCorrelationEngine';
import { TIME_BUCKET_LABELS } from '../../utils/wbwhiWildlifeNormalizer';
import { WildlifeDatabaseIntegrationPanel } from './WildlifeDatabaseIntegrationPanel';

interface CorrelationStrikePanelProps {
  events: WildlifeEventRecord[];
  observations: WeatherObservationRecord[];
  wildlifeSummary: WildlifeIntegrationSummary | null;
  syncingWildlife: boolean;
  loadingWeather: boolean;
  syncError: string | null;
  onSyncWildlifeNow: () => void;
}

type SubView = 'correlation' | 'strike' | 'dataset';
type RegimeGroupKey = WeatherRegimeBinStat['regimeGroup'];

const REGIME_OPTIONS: Array<{ id: RegimeGroupKey; label: string }> = [
  { id: 'RAINFALL', label: 'Curah Hujan' },
  { id: 'WIND', label: 'Kecepatan Angin' },
  { id: 'VISIBILITY', label: 'Jarak Pandang' },
  { id: 'HUMIDITY', label: 'Kelembapan Relatif' },
  { id: 'TEMPERATURE', label: 'Suhu Udara' },
  { id: 'THUNDERSTORM', label: 'Badai Petir (TS)' }
];

const SUFFICIENCY_LABEL: Record<string, string> = {
  SUFFICIENT: 'Cukup (n ≥ 10)',
  LOW_SAMPLE: 'Terbatas (5–9)',
  INSUFFICIENT: 'Belum Cukup (< 5)'
};

export const CorrelationStrikePanel: React.FC<CorrelationStrikePanelProps> = ({
  events,
  observations,
  wildlifeSummary,
  syncingWildlife,
  loadingWeather,
  syncError,
  onSyncWildlifeNow
}) => {
  const [subView, setSubView] = useState<SubView>('correlation');
  const [filterSource, setFilterSource] = useState<'ALL' | WildlifeSourceReportType>('ALL');
  const [filterZone, setFilterZone] = useState<'ALL' | number>('ALL');
  const [filterCategory, setFilterCategory] = useState<'ALL' | WildlifeSpeciesCategory>('ALL');
  const [filterDays, setFilterDays] = useState<'ALL' | number>('ALL');
  const [selectedRegime, setSelectedRegime] = useState<RegimeGroupKey>('RAINFALL');

  const [serverAnalysis, setServerAnalysis] = useState<WbwhiCorrelationAnalysisResponse | null>(null);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const loadCorrelationFromServer = useCallback(async () => {
    try {
      setAnalyzing(true);
      setAnalysisError(null);
      const res = await fetchWbwhiCorrelationAnalysis({
        sourceType: filterSource,
        zoneId: filterZone === 'ALL' ? null : filterZone,
        speciesCategory: filterCategory,
        days: filterDays === 'ALL' ? null : filterDays
      });
      setServerAnalysis(res);
    } catch (err: any) {
      setAnalysisError(err?.message || 'Gagal memuat analisis korelasi dari server.');
    } finally {
      setAnalyzing(false);
    }
  }, [filterSource, filterZone, filterCategory, filterDays]);

  useEffect(() => {
    loadCorrelationFromServer();
  }, [loadCorrelationFromServer, events.length, observations.length]);

  // Fallback / immediate client calculation using real synchronized records while server refreshes
  const localAnalysis = useMemo(
    () =>
      computeWbwhiCorrelationAnalysis({
        events,
        observations,
        filters: {
          sourceType: filterSource,
          zoneId: filterZone === 'ALL' ? null : filterZone,
          speciesCategory: filterCategory,
          days: filterDays === 'ALL' ? null : filterDays
        }
      }),
    [events, observations, filterSource, filterZone, filterCategory, filterDays]
  );

  const analysis =
    serverAnalysis && serverAnalysis.datasetStats.totalEventsEvaluated >= 0
      ? serverAnalysis
      : localAnalysis;

  const activeRegimeBins = useMemo(
    () => analysis.regimeBreakdowns.filter((b) => b.regimeGroup === selectedRegime),
    [analysis.regimeBreakdowns, selectedRegime]
  );

  const handleExportCorrelationCsv = () => {
    const escapeCsv = (val: unknown) => {
      const s = val === null || val === undefined ? '' : String(val);
      return `"${s.replace(/"/g, '""')}"`;
    };

    const lines: string[] = [];
    lines.push('BAGIAN 1: KORELASI PARAMETER METEOROLOGI WIII');
    lines.push(
      [
        'Parameter',
        'Satuan',
        'N Berpasangan (Event)',
        'N Slot Jam',
        'Pearson r (Event)',
        'Spearman rho (Event)',
        'Pearson r (Per Jam)',
        'Spearman rho (Per Jam)',
        'Kecukupan Sampel',
        'Arah',
        'Kekuatan',
        'Rata-rata di Event',
        'Min',
        'Max',
        'Interpretasi'
      ]
        .map(escapeCsv)
        .join(',')
    );

    for (const m of analysis.parameterCorrelations) {
      lines.push(
        [
          m.label,
          m.unit,
          m.sampleSize,
          m.hourlySlotSampleSize,
          m.eventPearsonR ?? '',
          m.eventSpearmanRho ?? '',
          m.hourlyPearsonR ?? '',
          m.hourlySpearmanRho ?? '',
          SUFFICIENCY_LABEL[m.sufficiency] || m.sufficiency,
          m.direction,
          m.strength,
          m.meanAtEvents ?? '',
          m.minAtEvents ?? '',
          m.maxAtEvents ?? '',
          m.interpretation
        ]
          .map(escapeCsv)
          .join(',')
      );
    }

    lines.push('');
    lines.push('BAGIAN 2: BREAKDOWN REZIM CUACA');
    lines.push(
      ['Kelompok Rezim', 'Kategori Kondisi', 'Jumlah Event', 'Total Ekor', 'Jumlah Strike (WSR)', 'Rata-rata Ekor/Event', 'Porsi Event (%)']
        .map(escapeCsv)
        .join(',')
    );
    for (const b of analysis.regimeBreakdowns) {
      lines.push(
        [
          b.regimeLabel,
          b.binLabel,
          b.eventsCount,
          b.individualsCount,
          b.strikeCount,
          b.avgIndividualsPerEvent ?? '',
          b.shareOfMatchedEventsPct
        ]
          .map(escapeCsv)
          .join(',')
      );
    }

    lines.push('');
    lines.push('BAGIAN 3: DOSSIER METEOROLOGIS STRIKE (WSR)');
    lines.push(
      [
        'No Laporan',
        'Waktu WIB',
        'Maskapai / Flight / Pesawat',
        'Spesies',
        'Jumlah Ekor',
        'Zona',
        'Fase Penerbangan',
        'Kerusakan',
        'Status Cuaca',
        'Suhu (C)',
        'RH (%)',
        'Angin (kt)',
        'Hujan (mm)',
        'Visibilitas (m)',
        'Thunderstorm'
      ]
        .map(escapeCsv)
        .join(',')
    );
    for (const st of analysis.strikeAnalysis.strikeEvents) {
      lines.push(
        [
          st.reportNumber,
          st.eventTimestampWib,
          `${st.airline || ''} ${st.flightNumber || ''} ${st.aircraftType || ''}`.trim(),
          st.speciesCanonical,
          st.count,
          st.zoneName,
          st.behaviorOrPhase || '',
          st.hasDamage === true ? 'Ada Kerusakan' : st.hasDamage === false ? 'Tidak Ada' : 'Belum Diketahui',
          st.weatherMatchStatus,
          st.matchedWeather?.temperatureC ?? '',
          st.matchedWeather?.relativeHumidityPct ?? '',
          st.matchedWeather?.windSpeedKt ?? '',
          st.matchedWeather?.rainfallMm ?? '',
          st.matchedWeather?.visibilityM ?? '',
          st.matchedWeather ? (st.matchedWeather.thunderstorm ? 'YA' : 'TIDAK') : ''
        ]
          .map(escapeCsv)
          .join(',')
      );
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wbwhi_correlation_strike_wiii_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Top Workspace Sub-Navigation & Controls */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-sky-700 dark:text-sky-400">
                Mesin Korelasi Cuaca &amp; Analisis Strike
              </span>
              <span aria-hidden="true">·</span>
              <span>Bandara Soekarno-Hatta (WIII)</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{analysis.generatedAtWib}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
              Korelasi Kondisi Meteorologi, Aktivitas Satwa &amp; Forensik Wildlife Strike
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadCorrelationFromServer}
              disabled={analyzing || syncingWildlife}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${analyzing ? 'animate-spin' : ''}`} />
              <span>{analyzing ? 'Menghitung...' : 'Hitung Ulang Korelasi'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportCorrelationCsv}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Laporan CSV</span>
            </button>
          </div>
        </div>

        {/* Sub-View Switcher (Correlation | Strike Analysis | Integrated Dataset Phase 4) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setSubView('correlation')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                subView === 'correlation'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-semibold shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Korelasi &amp; Pola Cuaca</span>
            </button>

            <button
              type="button"
              onClick={() => setSubView('strike')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                subView === 'strike'
                  ? 'bg-white dark:bg-slate-700 text-rose-700 dark:text-rose-300 font-semibold shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Plane className="w-3.5 h-3.5" />
              <span>Analisis Strike ({analysis.strikeAnalysis.totalStrikes})</span>
            </button>

            <button
              type="button"
              onClick={() => setSubView('dataset')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                subView === 'dataset'
                  ? 'bg-white dark:bg-slate-700 text-sky-700 dark:text-sky-300 font-semibold shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>Dataset Terpadu ({events.length})</span>
            </button>
          </div>

          {/* Filter Strip (shown for Correlation and Strike subviews) */}
          {subView !== 'dataset' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {subView === 'correlation' && (
                <select
                  value={filterSource}
                  onChange={(e) => setFilterSource(e.target.value as 'ALL' | WildlifeSourceReportType)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="ALL">Semua Sumber (WOR/WHR/WSR)</option>
                  <option value="WOR">WOR — Patroli Satwa</option>
                  <option value="WHR">WHR — Hazard Occurrence</option>
                  <option value="WSR">WSR — Wildlife Strike</option>
                </select>
              )}

              <select
                value={filterZone === 'ALL' ? 'ALL' : String(filterZone)}
                onChange={(e) =>
                  setFilterZone(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="ALL">Semua Zona (1–6)</option>
                <option value="1">Zona 1 (07R/25L)</option>
                <option value="2">Zona 2 (07L/25R)</option>
                <option value="3">Zona 3 (06/24)</option>
                <option value="4">Zona 4 (Taxiway/Apron)</option>
                <option value="5">Zona 5 (Fasilitas Operasional WHU)</option>
                <option value="6">Zona 6 (Terminal/Buffer)</option>
              </select>

              <select
                value={filterCategory}
                onChange={(e) =>
                  setFilterCategory(e.target.value as 'ALL' | WildlifeSpeciesCategory)
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="ALL">Semua Kategori Satwa</option>
                <option value="WATERBIRD">Burung Air</option>
                <option value="RAPTOR">Raptor / Pemangsa</option>
                <option value="FLOCKING_SONGBIRD">Burung Kawanan</option>
                <option value="SHOREBIRD">Burung Pantai</option>
                <option value="MAMMAL">Mamalia</option>
                <option value="REPTILE">Reptil</option>
              </select>

              <select
                value={filterDays === 'ALL' ? 'ALL' : String(filterDays)}
                onChange={(e) =>
                  setFilterDays(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="ALL">Seluruh Riwayat</option>
                <option value="7">7 Hari Terakhir</option>
                <option value="30">30 Hari Terakhir</option>
                <option value="90">90 Hari Terakhir</option>
              </select>
            </div>
          )}
        </div>

        {analysisError && (
          <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{analysisError} Menampilkan perhitungan lokal dari dataset aktif.</span>
          </div>
        )}
      </div>

      {/* SUBVIEW 3: PHASE 4 INTEGRATED DATASET */}
      {subView === 'dataset' && (
        <WildlifeDatabaseIntegrationPanel
          events={events}
          summary={wildlifeSummary}
          syncing={syncingWildlife}
          loading={loadingWeather}
          syncError={syncError}
          onSyncNow={onSyncWildlifeNow}
        />
      )}

      {/* SUBVIEW 1: CORRELATION & WEATHER PATTERNS */}
      {subView === 'correlation' && (
        <div className="space-y-5">
          {/* Dataset Scope KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono tabular-nums">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 block">
                Kejadian Satwa Dievaluasi
              </span>
              <span className="text-2xl font-bold text-slate-900 dark:text-white mt-1 block">
                {analysis.datasetStats.totalEventsEvaluated}
              </span>
              <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
                Total individu: {analysis.datasetStats.totalIndividualsEvaluated.toLocaleString('id-ID')} ekor
              </span>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 block">
                Sampel Tertaut Cuaca (±90 m)
              </span>
              <span className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 block">
                {analysis.datasetStats.weatherMatchedEvents}
              </span>
              <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
                {analysis.datasetStats.matchedActualCount} METAR WIII · {analysis.datasetStats.matchedModelCount} Open-Meteo
              </span>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 block">
                Slot Jam Cuaca Tersedia
              </span>
              <span className="text-2xl font-bold text-slate-900 dark:text-white mt-1 block">
                {analysis.datasetStats.hourlyWeatherSlotsEvaluated}
              </span>
              <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
                Basis analisis laju per jam WIII
              </span>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 block">
                Insiden Wildlife Strike (WSR)
              </span>
              <span className="text-2xl font-bold text-rose-700 dark:text-rose-400 mt-1 block">
                {analysis.strikeAnalysis.totalStrikes}
              </span>
              <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
                {analysis.strikeAnalysis.damageStrikes} berkerusakan · {analysis.strikeAnalysis.matchedStrikes} tertaut cuaca
              </span>
            </div>
          </div>

          {/* Factual Key Findings */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Info className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>Ringkasan Temuan Statistik (Berbasis Data Terukur)</span>
            </h3>
            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-5">
              {analysis.keyFindings.map((finding, idx) => (
                <li key={idx}>{finding}</li>
              ))}
            </ul>
          </div>

          {/* Statistical Correlation Matrix Table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Matriks Korelasi Parameter Meteorologi terhadap Aktivitas Satwa
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Menghitung koefisien korelasi linear Pearson (<em>r</em>) dan korelasi peringkat Spearman (<em>ρ</em>) pada tingkat kejadian serta slot waktu per jam. Nilai hanya dihitung jika n ≥ 5 dengan varians valid.
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Rentang r / ρ: −1.000 s.d. +1.000
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Parameter Cuaca</th>
                    <th className="py-2.5 px-3 font-semibold text-right">n (Event / Jam)</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Rata-rata (Min–Max)</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Pearson r (Event)</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Spearman ρ (Event)</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Pearson r (Per Jam)</th>
                    <th className="py-2.5 px-3 font-semibold">Status &amp; Arah</th>
                    <th className="py-2.5 px-3 font-semibold">Interpretasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {analysis.parameterCorrelations.map((row) => {
                    const isPositive = row.direction === 'POSITIF';
                    const isNegative = row.direction === 'NEGATIF';
                    return (
                      <tr key={row.parameter} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                          {row.label} <span className="text-slate-400">({row.unit})</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {row.sampleSize} / {row.hourlySlotSampleSize}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {row.meanAtEvents !== null
                            ? `${row.meanAtEvents} (${row.minAtEvents}–${row.maxAtEvents})`
                            : '--'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                          {row.eventPearsonR !== null ? row.eventPearsonR.toFixed(3) : '--'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {row.eventSpearmanRho !== null ? row.eventSpearmanRho.toFixed(3) : '--'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {row.hourlyPearsonR !== null ? row.hourlyPearsonR.toFixed(3) : '--'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="text-[11px] font-semibold">
                            {row.sufficiency === 'SUFFICIENT' ? (
                              <span className="text-emerald-700 dark:text-emerald-400">Cukup (n ≥ 10)</span>
                            ) : row.sufficiency === 'LOW_SAMPLE' ? (
                              <span className="text-amber-700 dark:text-amber-400">Sampel Terbatas</span>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400">Belum Cukup (&lt; 5)</span>
                            )}
                          </div>
                          {row.direction !== 'TIDAK_TERSEDIA' && (
                            <div
                              className={`text-[11px] ${
                                isPositive
                                  ? 'text-sky-700 dark:text-sky-400'
                                  : isNegative
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {row.direction} · {row.strength}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-600 dark:text-slate-400 min-w-[240px]">
                          {row.interpretation}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Regime Stratification Charts + Interactive Selector */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <BarChart3 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <span>Stratifikasi Kondisi Cuaca</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Perbandingan jumlah kejadian &amp; total ekor di setiap kelas kondisi cuaca.
                  </p>
                </div>

                <select
                  value={selectedRegime}
                  onChange={(e) => setSelectedRegime(e.target.value as RegimeGroupKey)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                >
                  {REGIME_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="h-56 w-full">
                {activeRegimeBins.some((b) => b.eventsCount > 0) ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={activeRegimeBins} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                      <XAxis dataKey="binLabel" tick={{ fontSize: 11 }} />
                      <YAxis yAxisId="left" tick={{ fontSize: 11 }} allowDecimals={false} />
                      <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} allowDecimals={false} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar
                        yAxisId="left"
                        dataKey="eventsCount"
                        name="Kejadian (Event)"
                        fill="#0284c7"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        yAxisId="right"
                        dataKey="individualsCount"
                        name="Total Ekor"
                        fill="#10b981"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                    Belum ada kejadian tertaut parameter {REGIME_OPTIONS.find((r) => r.id === selectedRegime)?.label} pada filter ini.
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-1.5 text-left font-medium">Kondisi</th>
                      <th className="py-1.5 text-right font-medium">Event (%)</th>
                      <th className="py-1.5 text-right font-medium">Total Ekor</th>
                      <th className="py-1.5 text-right font-medium">Rata Ekor/Ev</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {activeRegimeBins.map((b) => (
                      <tr key={b.binId}>
                        <td className="py-1.5 font-sans text-slate-800 dark:text-slate-200">{b.binLabel}</td>
                        <td className="py-1.5 text-right text-slate-700 dark:text-slate-300">
                          {b.eventsCount} ({b.shareOfMatchedEventsPct}%)
                        </td>
                        <td className="py-1.5 text-right font-semibold text-slate-900 dark:text-white">
                          {b.individualsCount.toLocaleString('id-ID')}
                        </td>
                        <td className="py-1.5 text-right text-slate-600 dark:text-slate-400">
                          {b.avgIndividualsPerEvent ?? '--'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Zone 1-6 Weather Chart & Table */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Pola Spasial Zona 1–6 &amp; Kondisi Cuaca Dominan
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Distribusi populasi, rata-rata angin/visibilitas, dan rasio kejadian saat hujan per zona CGK.
                </p>
              </div>

              <div className="h-56 w-full">
                {analysis.zonePatterns.some((z) => z.eventsCount > 0) ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={analysis.zonePatterns.map((z) => ({
                        ...z,
                        shortZone: z.zoneId !== null ? `Z${z.zoneId}` : 'N/A'
                      }))}
                      margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                      <XAxis dataKey="shortZone" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar dataKey="totalIndividuals" name="Total Ekor" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="strikeCount" name="Strike (WSR)" fill="#e11d48" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                    Belum ada kejadian Zona 1–6 pada rentang filter ini.
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-1.5 text-left font-medium">Zona</th>
                      <th className="py-1.5 text-right font-medium">Ekor (Ev)</th>
                      <th className="py-1.5 text-right font-medium">Angin / Vis</th>
                      <th className="py-1.5 text-right font-medium">Saat Hujan</th>
                      <th className="py-1.5 text-left font-medium pl-2">Spesies Dominan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {analysis.zonePatterns.map((z) => (
                      <tr key={z.zoneLabel}>
                        <td className="py-1.5 font-sans text-slate-800 dark:text-slate-200">{z.zoneLabel}</td>
                        <td className="py-1.5 text-right font-semibold text-slate-900 dark:text-white">
                          {z.totalIndividuals} ({z.eventsCount})
                        </td>
                        <td className="py-1.5 text-right text-slate-600 dark:text-slate-400">
                          {z.avgWindSpeedKt ?? '--'}kt · {z.avgVisibilityM ?? '--'}m
                        </td>
                        <td className="py-1.5 text-right text-slate-600 dark:text-slate-400">
                          {z.rainyEventPct !== null ? `${z.rainyEventPct}%` : '--'}
                        </td>
                        <td className="py-1.5 font-sans text-slate-700 dark:text-slate-300 pl-2 truncate max-w-[130px]">
                          {z.dominantSpecies || '--'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Species Category Weather Sensitivity Matrix */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Profil Sensitivitas Cuaca per Kategori Spesies
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Rata-rata suhu, kelembapan, kecepatan angin, persentase aktivitas saat hujan, dan waktu puncak WIB untuk tiap kelompok taksonomi satwa.
              </p>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 px-3 font-semibold">Kelompok Spesies</th>
                    <th className="py-2 px-3 font-semibold text-right">Event (Tertaut)</th>
                    <th className="py-2 px-3 font-semibold text-right">Total Ekor</th>
                    <th className="py-2 px-3 font-semibold text-right">Suhu Rata</th>
                    <th className="py-2 px-3 font-semibold text-right">RH Rata</th>
                    <th className="py-2 px-3 font-semibold text-right">Angin Rata</th>
                    <th className="py-2 px-3 font-semibold text-right">Saat Hujan</th>
                    <th className="py-2 px-3 font-semibold">Waktu Puncak &amp; Zona</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  {analysis.speciesSensitivity.map((sp) => (
                    <tr key={sp.speciesCategory} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2 px-3 font-sans font-semibold text-slate-900 dark:text-white">
                        {sp.categoryLabel}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {sp.eventsCount} ({sp.matchedEventsCount})
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-slate-900 dark:text-white">
                        {sp.totalIndividuals.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {sp.avgTempC !== null ? `${sp.avgTempC}°C` : '--'}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {sp.avgHumidityPct !== null ? `${sp.avgHumidityPct}%` : '--'}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {sp.avgWindSpeedKt !== null ? `${sp.avgWindSpeedKt} kt` : '--'}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {sp.rainyEventPct !== null ? `${sp.rainyEventPct}% (${sp.rainyEventsCount})` : '--'}
                      </td>
                      <td className="py-2 px-3 font-sans text-slate-600 dark:text-slate-400">
                        {sp.peakTimeBucket ? TIME_BUCKET_LABELS[sp.peakTimeBucket] : '--'}
                        {sp.dominantZoneId ? ` · Zona ${sp.dominantZoneId}` : ''}
                      </td>
                    </tr>
                  ))}
                  {analysis.speciesSensitivity.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-6 text-center font-sans text-slate-400">
                        Belum ada data kategori satwa untuk dianalisis pada filter ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBVIEW 2: WILDLIFE STRIKE METEOROLOGICAL ANALYSIS (WSR) */}
      {subView === 'strike' && (
        <div className="space-y-5">
          {/* Strike KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono tabular-nums">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 block">
                Total Wildlife Strike (WSR)
              </span>
              <span className="text-2xl font-bold text-slate-900 dark:text-white mt-1 block">
                {analysis.strikeAnalysis.totalStrikes}
              </span>
              <span className="text-[11px] font-sans text-rose-600 dark:text-rose-400">
                {analysis.strikeAnalysis.damageStrikes} berindikasi kerusakan pesawat
              </span>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 block">
                Strike Tertaut Cuaca (±90 m)
              </span>
              <span className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 block">
                {analysis.strikeAnalysis.matchedStrikes}
              </span>
              <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
                {analysis.strikeAnalysis.unmatchedStrikes} belum ada observasi ±90m
              </span>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 block">
                Faktor Cuaca Buruk Saat Strike
              </span>
              <div className="mt-1 space-y-0.5 text-xs text-slate-800 dark:text-slate-200">
                <div className="flex justify-between">
                  <span className="font-sans">Saat Hujan (&gt;0 mm)</span>
                  <span className="font-bold">{analysis.strikeAnalysis.strikesInRain}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans">Visibilitas &lt; 5.000 m</span>
                  <span className="font-bold">{analysis.strikeAnalysis.strikesLowVisibility}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans">Angin &gt; 10 kt / TS</span>
                  <span className="font-bold">
                    {analysis.strikeAnalysis.strikesWindOver10Kt} / {analysis.strikeAnalysis.strikesThunderstorm}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 block">
                Profil Cuaca Rata-rata Saat Strike
              </span>
              <div className="mt-1 space-y-0.5 text-xs text-slate-800 dark:text-slate-200">
                <div className="flex justify-between">
                  <span className="font-sans">Suhu / RH</span>
                  <span className="font-bold">
                    {analysis.strikeAnalysis.avgTempAtStrikeC ?? '--'}°C ·{' '}
                    {analysis.strikeAnalysis.avgHumidityAtStrikePct ?? '--'}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans">Kecepatan Angin</span>
                  <span className="font-bold">{analysis.strikeAnalysis.avgWindAtStrikeKt ?? '--'} kt</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans">Visibilitas</span>
                  <span className="font-bold">{analysis.strikeAnalysis.avgVisibilityAtStrikeM ?? '--'} m</span>
                </div>
              </div>
            </div>
          </div>

          {/* Flight Phase Weather Matrix */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Distribusi Strike per Fase Penerbangan &amp; Kondisi Cuaca
            </h3>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 px-3 font-semibold">Fase Penerbangan</th>
                    <th className="py-2 px-3 font-semibold text-right">Jumlah Strike</th>
                    <th className="py-2 px-3 font-semibold text-right">Berkerusakan</th>
                    <th className="py-2 px-3 font-semibold text-right">Terjadi Saat Hujan</th>
                    <th className="py-2 px-3 font-semibold text-right">Rata Angin (kt)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  {analysis.strikeAnalysis.byFlightPhase.map((fp) => (
                    <tr key={fp.phase}>
                      <td className="py-2 px-3 font-sans font-medium text-slate-900 dark:text-white">
                        {fp.phase}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-slate-900 dark:text-white">
                        {fp.strikes}
                      </td>
                      <td className="py-2 px-3 text-right text-rose-700 dark:text-rose-400">
                        {fp.damageCount}
                      </td>
                      <td className="py-2 px-3 text-right text-sky-700 dark:text-sky-400">
                        {fp.inRainCount}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {fp.avgWindKt ?? '--'}
                      </td>
                    </tr>
                  ))}
                  {analysis.strikeAnalysis.byFlightPhase.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center font-sans text-slate-400">
                        Belum ada laporan Wildlife Strike (WSR) tercatat pada filter ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Individual WSR Strike Weather Dossier */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Dossier Kondisi Meteorologis Insiden Wildlife Strike (WSR)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Rekam jejak meteorologi WIII (±90 menit) pada setiap insiden strike yang dilaporkan.
              </p>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Laporan &amp; Waktu WIB</th>
                    <th className="py-2.5 px-3 font-semibold">Pesawat &amp; Fase</th>
                    <th className="py-2.5 px-3 font-semibold">Satwa &amp; Zona</th>
                    <th className="py-2.5 px-3 font-semibold">Status Cuaca Tertaut</th>
                    <th className="py-2.5 px-3 font-semibold">Parameter Cuaca WIII</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {analysis.strikeAnalysis.strikeEvents.map((st) => {
                    const mw = st.matchedWeather;
                    return (
                      <tr key={st.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 align-top">
                        <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-slate-900 dark:text-white">{st.reportNumber}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {st.eventTimestampWib}
                          </div>
                        </td>

                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900 dark:text-white">
                            {st.airline || '--'} {st.flightNumber ? `(${st.flightNumber})` : ''}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {st.aircraftType || '--'} · Fase: {st.behaviorOrPhase || '--'}
                          </div>
                          {st.hasDamage === true && (
                            <div className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                              Indikasi kerusakan pesawat: YA
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {st.speciesCanonical}{' '}
                            <span className="font-mono tabular-nums text-sky-700 dark:text-sky-400">
                              ({st.count} ekor)
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {st.zoneName}
                            {st.runwayOrGrid ? ` · ${st.runwayOrGrid}` : ''}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {mw ? (
                            <div className="text-emerald-700 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>
                                {st.weatherMatchStatus === 'MATCHED_ACTUAL' ? 'METAR WIII Actual' : 'Open-Meteo Model'}
                              </span>
                            </div>
                          ) : (
                            <div className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              <span>Belum Ada Observasi ±90m</span>
                            </div>
                          )}
                          {mw && (
                            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                              {mw.observationTimestampWib} (Δ {mw.deltaMinutes >= 0 ? `+${mw.deltaMinutes}` : mw.deltaMinutes}m)
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {mw ? (
                            <div className="space-y-0.5">
                              <div>
                                {mw.temperatureC ?? '--'}°C · {mw.relativeHumidityPct ?? '--'}% RH ·{' '}
                                {mw.windDirectionCardinal} {mw.windSpeedKt ?? '--'} kt
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                Hujan: {mw.rainfallMm ?? '--'} mm · Vis: {mw.visibilityM ?? '--'} m · QNH:{' '}
                                {mw.atmosphericPressureHpa ?? '--'} hPa
                                {mw.thunderstorm ? ' · BADAI PETIR (TS)' : ''}
                              </div>
                            </div>
                          ) : (
                            <span className="font-sans text-[11px] text-slate-400">
                              Belum ada rekaman meteorologi tersimpan pada jendela kejadian ini.
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}

                  {analysis.strikeAnalysis.strikeEvents.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                        Belum ada insiden Wildlife Strike (WSR) untuk dianalisis.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
