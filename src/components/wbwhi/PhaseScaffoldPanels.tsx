import React from 'react';
import {
  Activity,
  BellRing,
  BarChart3,
  Database,
  Info,
  ArrowRight
} from 'lucide-react';
import { WbwhiWeatherSummaryResponse, WeatherObservationRecord, WildlifeIntegrationSummary } from '../../types/wbwhi';
import { computeHistorySummaryStats, formatWibDateTime } from '../../utils/wbwhiChartUtils';

interface PhaseScaffoldProps {
  mode: 'correlation' | 'early-warning' | 'analytics';
  summary: WbwhiWeatherSummaryResponse | null;
  observations: WeatherObservationRecord[];
  wildlifeCounts: {
    patrols: number;
    occurrences: number;
    strikes: number;
  };
  wildlifeSummary?: WildlifeIntegrationSummary | null;
  onNavigateSection: (section: 'current' | 'history' | 'wind') => void;
}

export const PhaseScaffoldPanels: React.FC<PhaseScaffoldProps> = ({
  mode,
  summary,
  observations,
  wildlifeCounts,
  wildlifeSummary,
  onNavigateSection
}) => {
  const stats = computeHistorySummaryStats(observations);
  const totalWildlifeReports = wildlifeCounts.patrols + wildlifeCounts.occurrences + wildlifeCounts.strikes;
  const totalEventsIntegrated = wildlifeSummary?.totalEvents ?? 0;
  const totalMatchedWeather = (wildlifeSummary?.matchedActualCount ?? 0) + (wildlifeSummary?.matchedModelCount ?? 0);

  const meta =
    mode === 'correlation'
      ? {
          icon: Activity,
          title: 'Weather & Wildlife Correlation',
          subtitle: 'Korelasi statistik antara kondisi meteorologi WIII dengan laporan observasi satwa (WOR), bahaya (WHR), dan insiden strike (WSR).',
          phaseLabel: 'Dataset Phase 4 Terintegrasi · Mesin Korelasi Statistik dijadwalkan di Phase 5',
          description:
            'Modul ini menghubungkan setiap laporan WOR/WHR/WSR dengan observasi cuaca pada timestamp terdekat (±90 menit).'
        }
      : mode === 'early-warning'
      ? {
          icon: BellRing,
          title: 'Wildlife Hazard Early Warning System',
          subtitle: 'Peringatan dini berbasis ambang batas meteorologi WIII yang dapat dikonfigurasi untuk kesiapsiagaan tim airside.',
          phaseLabel: 'Terjadwal untuk Phase 6 (Mesin Aturan & Alert Operasional)',
          description:
            'Sistem peringatan dini akan mengevaluasi observasi METAR/Open-Meteo dan prakiraan TAF/BMKG secara otomatis berdasarkan aturan ambang batas dan korelasi tervalidasi pada Phase 5–6.'
        }
      : {
          icon: BarChart3,
          title: 'Weather Analytics & Executive Summaries',
          subtitle: 'Ringkasan analitik meteorologi sisi udara CGK untuk evaluasi keselamatan penerbangan.',
          phaseLabel: 'Dataset Cuaca & Satwa Phase 4 Aktif · Analitik Lanjutan & GIS Terpadu di Phase 7',
          description:
            'Statistik di bawah dihitung langsung dari rekaman observasi cuaca WIII serta dataset satwa terintegrasi (WOR/WHR/WSR) yang saat ini tersimpan di server.'
        };

  const Icon = meta.icon;

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-sky-700 dark:text-sky-400">{meta.phaseLabel}</div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Icon className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <span>{meta.title}</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-3xl">{meta.subtitle}</p>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-4 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
          <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
          <p>{meta.description}</p>
        </div>

        {/* Real Connected Dataset Readiness Counters (Zero Fabricated Metrics) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono tabular-nums">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 block">
              Observasi Cuaca Tersimpan
            </span>
            <span className="text-xl font-bold text-slate-900 dark:text-white mt-0.5 block">
              {summary?.totalObservationsStored ?? observations.length}
            </span>
            <span className="text-[11px] font-sans text-slate-400">
              Update: {formatWibDateTime(summary?.lastRefreshUtc)}
            </span>
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 block">
              Event Satwa Tertaut Cuaca
            </span>
            <span className="text-xl font-bold text-slate-900 dark:text-white mt-0.5 block">
              {totalMatchedWeather} / {totalEventsIntegrated}
            </span>
            <span className="text-[11px] font-sans text-slate-400">
              {wildlifeSummary ? `${wildlifeSummary.totalIndividuals.toLocaleString('id-ID')} ekor terintegrasi` : 'Menunggu sinkronisasi'}
            </span>
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 block">
              Laporan Satwa Sumber
            </span>
            <span className="text-xl font-bold text-slate-900 dark:text-white mt-0.5 block">
              {totalWildlifeReports}
            </span>
            <span className="text-[11px] font-sans text-slate-400">
              {wildlifeCounts.patrols} WOR · {wildlifeCounts.occurrences} WHR · {wildlifeCounts.strikes} WSR
            </span>
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 block">
              Statistik Sampel Tersedia
            </span>
            <span className="text-sm font-bold text-slate-900 dark:text-white mt-1 block">
              Suhu rata {stats.tempAvg ?? '--'}°C · Angin {stats.windAvgKt ?? '--'} kt
            </span>
            <span className="text-[11px] font-sans text-slate-400">
              Hujan kumulatif: {stats.rainfallTotalMm} mm
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => onNavigateSection('current')}
            className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <Database className="w-3.5 h-3.5" />
            <span>Lihat Current Weather</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('wind')}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium cursor-pointer transition"
          >
            Buka Wind Monitoring &amp; Wind Rose
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('history')}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium cursor-pointer transition"
          >
            Buka Weather History
          </button>
        </div>
      </div>
    </div>
  );
};
