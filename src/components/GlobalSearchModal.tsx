import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  Search,
  X,
  FileText,
  ShieldAlert,
  Plane,
  Truck,
  ClipboardList,
  ArrowRight,
  Calendar
} from 'lucide-react';
import {
  PatrolReport,
  OccurrenceReport,
  WildlifeStrikeReport,
  VehicleCheckReport
} from '../types';
import { DailyActivityReport } from '../types/dailyReport';
import { DashboardDataMode, filterDatasetByDataMode } from '../utils/dashboardMetrics';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  patrols: PatrolReport[];
  occurrences: OccurrenceReport[];
  strikes: WildlifeStrikeReport[];
  vehicles: VehicleCheckReport[];
  dailyReports: DailyActivityReport[];
  dataMode: DashboardDataMode;
  onSelectPreview: (type: 'patrol' | 'occurrence' | 'strike' | 'vehicle', id: string) => void;
  onOpenDailyReportTab: () => void;
}

interface SearchResultItem {
  id: string;
  kind: 'patrol' | 'occurrence' | 'strike' | 'vehicle' | 'daily';
  typeLabel: string;
  reportNumber: string;
  title: string;
  subtitle: string;
  dateText: string;
  statusText: string;
  searchBlob: string;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  patrols,
  occurrences,
  strikes,
  vehicles,
  dailyReports,
  dataMode,
  onSelectPreview,
  onOpenDailyReportTab
}) => {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'patrol' | 'occurrence' | 'strike' | 'vehicle' | 'daily'>('ALL');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 60);
    } else {
      setQuery('');
      setTypeFilter('ALL');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const indexItems = useMemo<SearchResultItem[]>(() => {
    const items: SearchResultItem[] = [];

    filterDatasetByDataMode(patrols, dataMode).forEach((p) => {
      const zoneSpecies = (p.zoneFindings || []).map((f) => f.speciesNama).join(' ');
      const legacySpecies = (p.temuanSatwa || []).map((s) => s.spesies).join(' ');
      const speciesSummary = [zoneSpecies, legacySpecies].filter(Boolean).join(', ');
      items.push({
        id: p.id,
        kind: 'patrol',
        typeLabel: 'WOR',
        reportNumber: p.reportNumber || p.id,
        title: p.rutePatroli || 'Patroli Sisi Udara',
        subtitle: speciesSummary ? `Spesies: ${speciesSummary}` : p.situasiOperasional || '-',
        dateText: p.hariTanggal || p.createdAt.slice(0, 10),
        statusText: p.isDraft ? 'Draft' : p.reportStatusCode === 'VALIDATED' ? 'Disahkan' : 'Diajukan',
        searchBlob: `${p.reportNumber} ${p.hariTanggal} ${p.pleton} ${p.rutePatroli} ${speciesSummary} ${p.gridLocation || ''}`.toLowerCase()
      });
    });

    filterDatasetByDataMode(occurrences, dataMode).forEach((o) => {
      items.push({
        id: o.id,
        kind: 'occurrence',
        typeLabel: 'WHR',
        reportNumber: o.reportNumber || o.id,
        title: `${o.jenisSatwa || 'Satwa'} — ${o.lokasi || '-'}`,
        subtitle: o.jenisPotensiHazard || o.status || '-',
        dateText: o.hariTanggal || o.createdAt.slice(0, 10),
        statusText: o.isDraft ? 'Draft' : o.status || 'Terbuka',
        searchBlob: `${o.reportNumber} ${o.hariTanggal} ${o.jenisSatwa} ${o.lokasi} ${o.runwayTaxiwayArea} ${o.jenisOccurrence} ${o.gridLocation || ''}`.toLowerCase()
      });
    });

    filterDatasetByDataMode(strikes, dataMode).forEach((s) => {
      items.push({
        id: s.id,
        kind: 'strike',
        typeLabel: 'WSR',
        reportNumber: s.reportNumber || s.id,
        title: `${s.flightNumber || '-'} · ${s.jenisWildlife || 'Satwa'}`,
        subtitle: `${s.operatorAirline || '-'} · ${s.lokasi || '-'}`,
        dateText: s.hariTanggal || s.createdAt.slice(0, 10),
        statusText: s.isDraft ? 'Draft' : s.statusLaporan || 'Final',
        searchBlob: `${s.reportNumber} ${s.hariTanggal} ${s.jenisWildlife} ${s.flightNumber} ${s.operatorAirline} ${s.lokasi} ${s.runwayTaxiway}`.toLowerCase()
      });
    });

    filterDatasetByDataMode(vehicles, dataMode).forEach((v) => {
      const unitLabel = [v.nomorLambung, v.merkModel].filter(Boolean).join(' · ') || 'Kendaraan';
      items.push({
        id: v.id,
        kind: 'vehicle',
        typeLabel: 'Kendaraan',
        reportNumber: v.reportNumber || v.id,
        title: `${unitLabel} (${v.platNomor || '-'})`,
        subtitle: `${v.dinas || '-'} · ${v.statusKelayakan || '-'}`,
        dateText: v.hariTanggal || v.createdAt.slice(0, 10),
        statusText: v.isDraft ? 'Draft' : v.reportStatusCode === 'VALIDATED' ? 'Disahkan' : 'Tersimpan',
        searchBlob: `${v.reportNumber} ${v.hariTanggal} ${v.nomorLambung} ${v.merkModel} ${v.platNomor} ${v.pleton}`.toLowerCase()
      });
    });

    filterDatasetByDataMode(dailyReports, dataMode).forEach((d) => {
      items.push({
        id: d.id,
        kind: 'daily',
        typeLabel: 'LKH',
        reportNumber: d.reportNumber || d.id,
        title: `Laporan Harian ${d.peleton || ''}`.trim(),
        subtitle: `${d.dinas || '-'} · ${d.ringkasan ? d.ringkasan.slice(0, 60) : 'Rekap Harian'}`,
        dateText: d.tanggal || d.createdAt.slice(0, 10),
        statusText: d.isDraft ? 'Draft' : 'Final',
        searchBlob: `${d.reportNumber} ${d.tanggal} ${d.hari} ${d.peleton} ${d.dinas} ${d.ringkasan}`.toLowerCase()
      });
    });

    return items;
  }, [patrols, occurrences, strikes, vehicles, dailyReports, dataMode]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return indexItems
      .filter((item) => (typeFilter === 'ALL' ? true : item.kind === typeFilter))
      .filter((item) => (!q ? true : item.searchBlob.includes(q)))
      .slice(0, 30);
  }, [indexItems, query, typeFilter]);

  if (!isOpen) return null;

  const iconForKind = (kind: SearchResultItem['kind']) => {
    switch (kind) {
      case 'patrol':
        return <FileText className="w-4 h-4 text-[var(--accent-text)]" />;
      case 'occurrence':
        return <ShieldAlert className="w-4 h-4 text-[var(--status-yellow-text)]" />;
      case 'strike':
        return <Plane className="w-4 h-4 text-[var(--status-red-text)]" />;
      case 'vehicle':
        return <Truck className="w-4 h-4 text-[var(--accent-text)]" />;
      case 'daily':
        return <ClipboardList className="w-4 h-4 text-[var(--text-secondary)]" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:pt-16 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Pencarian Laporan Cepat"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border-color)]">
          <Search className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nomor laporan, spesies satwa, lokasi, atau tanggal..."
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-hidden"
          />
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] cursor-pointer"
            aria-label="Tutup pencarian"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Interactive Filter Tabs */}
        <div className="px-4 py-2 bg-[var(--bg-muted)] border-b border-[var(--border-color)] flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'ALL', label: 'Semua' },
              { id: 'patrol', label: 'WOR' },
              { id: 'occurrence', label: 'WHR' },
              { id: 'strike', label: 'WSR' },
              { id: 'vehicle', label: 'Kendaraan' },
              { id: 'daily', label: 'LKH' }
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-compact-btn="true"
              onClick={() => setTypeFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                typeFilter === tab.id
                  ? 'bg-[var(--accent-primary)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
          <span className="ml-auto text-[11px] text-[var(--text-muted)] whitespace-nowrap shrink-0 pl-2">
            Mode: {dataMode === 'simulation' ? 'Simulasi' : 'Live'}
          </span>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
          {filtered.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-1.5">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Tidak ada laporan yang cocok
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Coba kata kunci lain seperti nomor laporan (WOR/WHR/WSR), nama spesies, atau tanggal (mis. 2026-12).
              </p>
            </div>
          ) : (
            filtered.map((item) => (
              <button
                key={`${item.kind}-${item.id}`}
                type="button"
                onClick={() => {
                  onClose();
                  if (item.kind === 'daily') {
                    onOpenDailyReportTab();
                  } else {
                    onSelectPreview(item.kind, item.id);
                  }
                }}
                className="w-full px-4 py-3 text-left hover:bg-[var(--bg-muted)] transition flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-0.5 p-2 rounded-xl bg-[var(--bg-muted)] shrink-0">
                    {iconForKind(item.kind)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] flex-wrap">
                      <span className="font-bold text-[var(--text-primary)] font-mono tabular-nums">
                        {item.reportNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.typeLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.statusText}</span>
                    </div>
                    <p className="text-sm font-semibold text-[var(--text-primary)] truncate mt-0.5">
                      {item.title}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] truncate">
                      {item.subtitle}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-xs text-[var(--text-muted)]">
                  <span className="hidden sm:inline-flex items-center gap-1 font-mono tabular-nums">
                    <Calendar className="w-3.5 h-3.5" />
                    {item.dateText}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
