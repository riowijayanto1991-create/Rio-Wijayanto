import React, { useMemo, useState } from 'react';
import {
  Database,
  RefreshCw,
  Download,
  Search,
  CheckCircle2,
  CloudRain,
  AlertCircle,
  Clock,
  Layers,
  Info
} from 'lucide-react';
import {
  WildlifeEventRecord,
  WildlifeIntegrationSummary,
  WildlifeSourceReportType,
  WildlifeSpeciesCategory,
  WildlifeTimeOfDayBucket
} from '../../types/wbwhi';
import { TIME_BUCKET_LABELS } from '../../utils/wbwhiWildlifeNormalizer';

interface WildlifeDatabaseIntegrationPanelProps {
  events: WildlifeEventRecord[];
  summary: WildlifeIntegrationSummary | null;
  syncing: boolean;
  loading: boolean;
  syncError: string | null;
  onSyncNow: () => void;
}

const CATEGORY_LABELS: Record<WildlifeSpeciesCategory, string> = {
  WATERBIRD: 'Burung Air',
  RAPTOR: 'Raptor / Pemangsa',
  FLOCKING_SONGBIRD: 'Burung Kawanan / Terestrial',
  SHOREBIRD: 'Burung Pantai',
  MAMMAL: 'Mamalia',
  REPTILE: 'Reptil',
  OTHER: 'Lainnya'
};

export const WildlifeDatabaseIntegrationPanel: React.FC<WildlifeDatabaseIntegrationPanelProps> = ({
  events,
  summary,
  syncing,
  loading,
  syncError,
  onSyncNow
}) => {
  const [filterSource, setFilterSource] = useState<'ALL' | WildlifeSourceReportType>('ALL');
  const [filterZone, setFilterZone] = useState<'ALL' | number>('ALL');
  const [filterBucket, setFilterBucket] = useState<'ALL' | WildlifeTimeOfDayBucket>('ALL');
  const [filterMatch, setFilterMatch] = useState<'ALL' | 'MATCHED_ACTUAL' | 'MATCHED_MODEL' | 'NO_MATCH_IN_WINDOW'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const PAGE_SIZE = 25;

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (filterSource !== 'ALL' && ev.sourceReportType !== filterSource) return false;
      if (filterZone !== 'ALL' && ev.zoneId !== filterZone) return false;
      if (filterBucket !== 'ALL' && ev.timeBucket !== filterBucket) return false;
      if (filterMatch !== 'ALL' && ev.weatherMatchStatus !== filterMatch) return false;
      if (q) {
        const hay = `${ev.speciesCanonical} ${ev.speciesRaw} ${ev.speciesLatin || ''} ${ev.reportNumber} ${ev.runwayOrGrid || ''} ${ev.subAreaName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, filterSource, filterZone, filterBucket, filterMatch, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredEvents.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedEvents = filteredEvents.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleExportCsv = () => {
    if (filteredEvents.length === 0) return;
    const headers = [
      'Event ID',
      'Sumber Laporan',
      'No Laporan',
      'Waktu Kejadian (WIB)',
      'Waktu Kejadian (UTC)',
      'Periode Waktu',
      'Spesies (Kanonik)',
      'Nama Latin',
      'Kategori',
      'Risk Tier WHMP',
      'Jumlah (Ekor)',
      'Zona ID',
      'Nama Zona',
      'Sub-Area / Lokasi',
      'Runway / Grid',
      'Perilaku / Fase',
      'Kerusakan (WSR)',
      'Status Tautan Cuaca',
      'Sumber Cuaca',
      'Delta Waktu (Menit)',
      'Suhu (C)',
      'RH (%)',
      'Angin (kt)',
      'Arah Angin (deg)',
      'Curah Hujan (mm)',
      'Visibilitas (m)',
      'Tekanan QNH (hPa)',
      'Thunderstorm',
      'Catatan Suplementasi'
    ];

    const escapeCsv = (val: unknown) => {
      const s = val === null || val === undefined ? '' : String(val);
      return `"${s.replace(/"/g, '""')}"`;
    };

    const rows = filteredEvents.map((ev) => [
      ev.id,
      ev.sourceReportType,
      ev.reportNumber,
      ev.eventTimestampWib,
      ev.eventTimestampUtc,
      ev.timeBucket,
      ev.speciesCanonical,
      ev.speciesLatin ?? '',
      ev.speciesCategory,
      ev.whmpRiskTier ?? '',
      ev.count,
      ev.zoneId ?? '',
      ev.zoneName,
      ev.subAreaName ?? '',
      ev.runwayOrGrid ?? '',
      ev.behaviorOrPhase ?? '',
      ev.hasDamage === true ? 'Ada Kerusakan' : ev.hasDamage === false ? 'Tidak Ada' : '',
      ev.weatherMatchStatus,
      ev.matchedWeather?.source ?? '',
      ev.matchedWeather?.deltaMinutes ?? '',
      ev.matchedWeather?.temperatureC ?? '',
      ev.matchedWeather?.relativeHumidityPct ?? '',
      ev.matchedWeather?.windSpeedKt ?? '',
      ev.matchedWeather?.windDirectionDeg ?? '',
      ev.matchedWeather?.rainfallMm ?? '',
      ev.matchedWeather?.visibilityM ?? '',
      ev.matchedWeather?.atmosphericPressureHpa ?? '',
      ev.matchedWeather ? (ev.matchedWeather.thunderstorm ? 'YA' : 'TIDAK') : '',
      ev.matchedWeather?.supplementalNotes ?? ''
    ]);

    const csv = [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wbwhi_wildlife_weather_linked_wiii_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalEvents = summary?.totalEvents ?? events.length;
  const totalIndividuals =
    summary?.totalIndividuals ?? events.reduce((acc, e) => acc + (e.count || 0), 0);
  const matchedActual =
    summary?.matchedActualCount ?? events.filter((e) => e.weatherMatchStatus === 'MATCHED_ACTUAL').length;
  const matchedModel =
    summary?.matchedModelCount ?? events.filter((e) => e.weatherMatchStatus === 'MATCHED_MODEL').length;
  const unmatched =
    summary?.unmatchedCount ?? events.filter((e) => e.weatherMatchStatus === 'NO_MATCH_IN_WINDOW').length;
  const totalMatched = matchedActual + matchedModel;
  const matchRatePct = totalEvents > 0 ? Math.round((totalMatched / totalEvents) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Header & Integration Controls */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-sky-700 dark:text-sky-400">
              Phase 4 · Integrasi Basis Data Satwa Liar &amp; Sinkronisasi Cuaca (±90 Menit)
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Database className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <span>Dataset Terpadu WOR · WHR · WSR &amp; Observasi Cuaca WIII</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-3xl">
              Menyatukan catatan temuan patroli (WOR per Zona 1–6), kejadian bahaya satwa (WHR), dan insiden strike (WSR) secara read-only terhadap database operasional, lalu menautkannya dengan observasi METAR WIII dan Open-Meteo terdekat dalam jendela ±90 menit.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onSyncNow}
              disabled={syncing || loading}
              className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Menyinkronkan...' : 'Sinkronkan Dataset Satwa & Cuaca'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredEvents.length === 0}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Ekspor CSV ({filteredEvents.length})</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums pt-2 border-t border-slate-100 dark:border-slate-800">
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            <span>Sinkronisasi Terakhir: {summary?.lastSyncedAtWib || 'Belum disinkronkan'}</span>
          </span>
          {summary?.syncedBy && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-sans">Oleh: {summary.syncedBy}</span>
            </>
          )}
        </div>

        {syncError && (
          <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{syncError}</span>
          </div>
        )}

        {/* 4 Summary KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono tabular-nums">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
            <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 block">
              Total Event Satwa Terintegrasi
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-bold text-slate-900 dark:text-white">{totalEvents}</span>
              <span className="text-xs font-sans text-slate-500 dark:text-slate-400">event</span>
            </div>
            <span className="text-[11px] font-sans text-slate-600 dark:text-slate-300 mt-0.5 block">
              Total populasi tercatat: <strong>{totalIndividuals.toLocaleString('id-ID')}</strong> ekor
            </span>
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
            <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 block">
              Komposisi Sumber Laporan
            </span>
            <div className="mt-1 space-y-0.5 text-xs text-slate-800 dark:text-slate-200">
              <div className="flex justify-between">
                <span className="font-sans">WOR (Patroli Zona 1–6)</span>
                <span className="font-bold">
                  {summary?.byReportType.WOR.events ?? events.filter((e) => e.sourceReportType === 'WOR').length} ev
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans">WHR (Hazard Occurrence)</span>
                <span className="font-bold">
                  {summary?.byReportType.WHR.events ?? events.filter((e) => e.sourceReportType === 'WHR').length} ev
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans">WSR (Wildlife Strike)</span>
                <span className="font-bold text-rose-600 dark:text-rose-400">
                  {summary?.byReportType.WSR.events ?? events.filter((e) => e.sourceReportType === 'WSR').length} ev
                </span>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
            <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 block">
              Taksonomi &amp; Cakupan Spasial
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-bold text-slate-900 dark:text-white">
                {summary?.uniqueSpeciesCount ?? new Set(events.map((e) => e.speciesCanonical)).size}
              </span>
              <span className="text-xs font-sans text-slate-500 dark:text-slate-400">spesies unik</span>
            </div>
            <span className="text-[11px] font-sans text-slate-600 dark:text-slate-300 mt-0.5 block">
              {(summary?.byZone.filter((z) => z.zoneId !== null && z.events > 0).length ?? 0)} dari 6 Zona CGK aktif terekam
            </span>
          </div>

          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
            <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 block">
              Tautan Observasi Cuaca (±90 m)
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">{matchRatePct}%</span>
              <span className="text-xs font-sans text-slate-500 dark:text-slate-400">
                ({totalMatched}/{totalEvents})
              </span>
            </div>
            <span className="text-[11px] font-sans text-slate-600 dark:text-slate-300 mt-0.5 block">
              {matchedActual} METAR · {matchedModel} Model · {unmatched} di luar jendela
            </span>
          </div>
        </div>
      </div>

      {/* Aggregation Tables: Zone 1-6, Species Category, Time of Day */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Zone 1-6 Aggregation */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>Agregasi Zona 1–6 CGK</span>
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Unit: Event &amp; Ekor</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-1.5 text-left font-medium">Zona</th>
                  <th className="py-1.5 text-right font-medium">Event</th>
                  <th className="py-1.5 text-right font-medium">Total Ekor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {(summary?.byZone || []).map((z) => (
                  <tr key={z.zoneLabel} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-1.5 font-sans text-slate-800 dark:text-slate-200">{z.zoneLabel}</td>
                    <td className="py-1.5 text-right text-slate-700 dark:text-slate-300">{z.events}</td>
                    <td className="py-1.5 text-right font-semibold text-slate-900 dark:text-white">
                      {z.individuals.toLocaleString('id-ID')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Top Species Aggregation */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Spesies Teratas (Terklasifikasi)</h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Katalog WHMP</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-1.5 text-left font-medium">Spesies</th>
                  <th className="py-1.5 text-left font-medium">Kategori</th>
                  <th className="py-1.5 text-right font-medium">Ekor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {(summary?.bySpecies || []).slice(0, 7).map((sp) => (
                  <tr key={sp.speciesCanonical} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-1.5 font-sans font-medium text-slate-800 dark:text-slate-200 truncate max-w-[140px]">
                      {sp.speciesCanonical}
                    </td>
                    <td className="py-1.5 font-sans text-[11px] text-slate-500 dark:text-slate-400">
                      {CATEGORY_LABELS[sp.speciesCategory]}
                    </td>
                    <td className="py-1.5 text-right font-semibold text-slate-900 dark:text-white">
                      {sp.individuals.toLocaleString('id-ID')}
                    </td>
                  </tr>
                ))}
                {(!summary || summary.bySpecies.length === 0) && (
                  <tr>
                    <td colSpan={3} className="py-6 text-center font-sans text-slate-400">
                      Belum ada rekaman spesies terintegrasi.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Time-of-Day Distribution */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Distribusi Waktu Kejadian (WIB)</h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Asia/Jakarta</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-1.5 text-left font-medium">Periode</th>
                  <th className="py-1.5 text-right font-medium">Event</th>
                  <th className="py-1.5 text-right font-medium">Total Ekor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {(summary?.byTimeBucket || []).map((tb) => (
                  <tr key={tb.bucket} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-1.5 font-sans text-slate-800 dark:text-slate-200">{tb.label}</td>
                    <td className="py-1.5 text-right text-slate-700 dark:text-slate-300">{tb.events}</td>
                    <td className="py-1.5 text-right font-semibold text-slate-900 dark:text-white">
                      {tb.individuals.toLocaleString('id-ID')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Filter & Linked Event-Weather Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Tabel Dataset Event Satwa &amp; Tautan Kondisi Cuaca
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Menampilkan event dengan penautan cuaca riil dalam rentang ±90 menit. Baris tanpa observasi tersimpan pada rentang tersebut tetap ditandai <span className="font-mono">NO_MATCH_IN_WINDOW</span> tanpa data tiruan.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
            Menampilkan {pagedEvents.length} dari {filteredEvents.length} event
          </div>
        </div>

        {/* Filter Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Cari spesies, no. laporan..."
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          <select
            value={filterSource}
            onChange={(e) => {
              setFilterSource(e.target.value as 'ALL' | WildlifeSourceReportType);
              setPage(1);
            }}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          >
            <option value="ALL">Semua Sumber (WOR/WHR/WSR)</option>
            <option value="WOR">WOR — Patroli Satwa</option>
            <option value="WHR">WHR — Hazard Occurrence</option>
            <option value="WSR">WSR — Wildlife Strike</option>
          </select>

          <select
            value={filterZone === 'ALL' ? 'ALL' : String(filterZone)}
            onChange={(e) => {
              setFilterZone(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value));
              setPage(1);
            }}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          >
            <option value="ALL">Semua Zona (1–6)</option>
            <option value="1">Zona 1</option>
            <option value="2">Zona 2</option>
            <option value="3">Zona 3</option>
            <option value="4">Zona 4</option>
            <option value="5">Zona 5</option>
            <option value="6">Zona 6</option>
          </select>

          <select
            value={filterBucket}
            onChange={(e) => {
              setFilterBucket(e.target.value as 'ALL' | WildlifeTimeOfDayBucket);
              setPage(1);
            }}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          >
            <option value="ALL">Semua Waktu (WIB)</option>
            {Object.entries(TIME_BUCKET_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <select
            value={filterMatch}
            onChange={(e) => {
              setFilterMatch(e.target.value as 'ALL' | 'MATCHED_ACTUAL' | 'MATCHED_MODEL' | 'NO_MATCH_IN_WINDOW');
              setPage(1);
            }}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          >
            <option value="ALL">Semua Status Cuaca</option>
            <option value="MATCHED_ACTUAL">Tertaut METAR WIII (Actual)</option>
            <option value="MATCHED_MODEL">Tertaut Open-Meteo (Model)</option>
            <option value="NO_MATCH_IN_WINDOW">Di Luar Jendela ±90m</option>
          </select>
        </div>

        {/* Event Table */}
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Waktu WIB &amp; Sumber</th>
                <th className="py-2.5 px-3 font-semibold">Spesies &amp; Jumlah</th>
                <th className="py-2.5 px-3 font-semibold">Zona &amp; Sub-Area</th>
                <th className="py-2.5 px-3 font-semibold">Status Tautan Cuaca</th>
                <th className="py-2.5 px-3 font-semibold">Suhu / RH / Angin / Hujan / Vis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pagedEvents.map((ev) => {
                const mw = ev.matchedWeather;
                const isActual = ev.weatherMatchStatus === 'MATCHED_ACTUAL';
                const isModel = ev.weatherMatchStatus === 'MATCHED_MODEL';
                return (
                  <tr key={ev.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 align-top">
                    <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-slate-900 dark:text-white">{ev.eventTimestampWib}</div>
                      <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-sans">
                        <span
                          className={`px-1.5 py-0.5 rounded border font-semibold ${
                            ev.sourceReportType === 'WSR'
                              ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                              : ev.sourceReportType === 'WHR'
                              ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                              : 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300'
                          }`}
                        >
                          {ev.sourceReportType}
                        </span>
                        <span className="text-slate-600 dark:text-slate-400 font-mono">{ev.reportNumber}</span>
                      </div>
                    </td>

                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {ev.speciesCanonical}{' '}
                        <span className="font-mono tabular-nums text-sky-700 dark:text-sky-400">
                          ({ev.count} ekor)
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {CATEGORY_LABELS[ev.speciesCategory]}
                        {ev.speciesLatin ? ` · ${ev.speciesLatin}` : ''}
                        {ev.whmpRiskTier ? ` · Risk: ${ev.whmpRiskTier}` : ''}
                      </div>
                      {ev.behaviorOrPhase && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Aktivitas: {ev.behaviorOrPhase}
                          {ev.hasDamage === true ? ' · Ada Kerusakan Pesawat' : ''}
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-800 dark:text-slate-200">{ev.zoneName}</div>
                      {ev.subAreaName && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{ev.subAreaName}</div>
                      )}
                      {ev.runwayOrGrid && (
                        <div className="text-[11px] font-mono text-slate-400">{ev.runwayOrGrid}</div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {isActual ? (
                        <div className="text-emerald-700 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>METAR WIII Actual</span>
                        </div>
                      ) : isModel ? (
                        <div className="text-sky-700 dark:text-sky-400 font-semibold inline-flex items-center gap-1">
                          <CloudRain className="w-3.5 h-3.5" />
                          <span>Open-Meteo Model</span>
                        </div>
                      ) : (
                        <div className="text-slate-500 dark:text-slate-400 font-medium inline-flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>Belum Ada Data ±90m</span>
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
                            Hujan: {mw.rainfallMm ?? '--'} mm · Vis: {mw.visibilityM ?? '--'} m
                            {mw.thunderstorm ? ' · TS' : ''}
                          </div>
                          {mw.supplementalNotes && (
                            <div className="text-[10px] font-sans text-sky-700 dark:text-sky-400">
                              * {mw.supplementalNotes}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="font-sans text-[11px] text-slate-400">
                          {ev.reportedWeatherText ? `Catatan form: ${ev.reportedWeatherText}` : 'Tidak ada rekaman cuaca tersimpan pada waktu tersebut'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}

              {pagedEvents.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    {loading || syncing
                      ? 'Memuat dan menyinkronkan dataset satwa & observasi cuaca...'
                      : 'Tidak ada data event satwa yang cocok dengan filter saat ini.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 pt-1">
            <span>
              Halaman {safePage} dari {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Phase 5 Handoff Readiness Notice */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
        <div>
          <strong>Kesiapan Tahap Berikutnya (Phase 5 — Correlation Engine &amp; Strike Analysis):</strong>{' '}
          Dataset terpadu pada halaman ini siap digunakan sebagai input analisis korelasi statistik antara parameter cuaca WIII (suhu, kelembapan, hujan, angin, jarak pandang, tutupan awan) dengan intensitas aktivitas satwa liar serta kondisi meteorologis saat insiden <em>wildlife strike</em>.
        </div>
      </div>
    </div>
  );
};
