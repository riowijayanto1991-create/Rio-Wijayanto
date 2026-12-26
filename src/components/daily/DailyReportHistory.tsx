import React, { useMemo, useState } from 'react';
import {
  CopyPlus,
  Edit3,
  Eye,
  FileDown,
  Plus,
  Search,
  Trash2,
  X
} from 'lucide-react';
import { DailyActivityReport, DailyMasterConfig } from '../../types/dailyReport';
import {
  calculatePeakCount,
  formatDailyIndonesianDate
} from '../../utils/dailyReportCalculator';
import { exportDailyActivityPDF } from '../../utils/dailyReportPdf';

interface DailyReportHistoryProps {
  reports: DailyActivityReport[];
  masterConfig: DailyMasterConfig;
  currentUserId: string;
  isAdmin: boolean;
  onCreateNew: () => void;
  onPreview: (report: DailyActivityReport) => void;
  onEdit: (report: DailyActivityReport) => void;
  onDuplicate: (report: DailyActivityReport) => void;
  onDelete: (id: string, reportNumber: string) => void;
}

export const DailyReportHistory: React.FC<DailyReportHistoryProps> = ({
  reports,
  masterConfig,
  currentUserId,
  isAdmin,
  onCreateNew,
  onPreview,
  onEdit,
  onDuplicate,
  onDelete
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterPleton, setFilterPleton] = useState('');
  const [filterDinas, setFilterDinas] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return reports.filter((r) => {
      if (filterDate && r.tanggal !== filterDate) return false;
      if (filterPleton && r.peleton !== filterPleton) return false;
      if (filterDinas && r.dinas !== filterDinas) return false;
      if (q) {
        const hay = [
          r.reportNumber,
          r.tanggal,
          r.hari,
          r.peleton,
          r.dinas,
          ...(r.personel || []),
          r.ringkasan
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reports, searchTerm, filterDate, filterPleton, filterDinas]);

  const hasFilters = Boolean(searchTerm || filterDate || filterPleton || filterDinas);

  return (
    <div className="space-y-4">
      {/* Filter Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari nomor, personel, ringkasan..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            aria-label="Filter tanggal"
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          />

          <select
            value={filterPleton}
            onChange={(e) => setFilterPleton(e.target.value)}
            aria-label="Filter peleton"
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          >
            <option value="">Semua Pleton</option>
            {masterConfig.pleton.map((pl) => (
              <option key={pl.id} value={pl.nama}>
                {pl.nama}
              </option>
            ))}
          </select>

          <select
            value={filterDinas}
            onChange={(e) => setFilterDinas(e.target.value)}
            aria-label="Filter dinas"
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          >
            <option value="">Semua Dinas</option>
            <option value="Pagi 08.00–20.00">Pagi 08.00–20.00</option>
            <option value="Malam 20.00–08.00">Malam 20.00–08.00</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="tabular-nums">
            Menampilkan {filtered.length} dari {reports.length} laporan harian
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setFilterDate('');
                setFilterPleton('');
                setFilterDinas('');
              }}
              className="min-h-[36px] px-2.5 rounded-lg text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 font-semibold flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Reset Filter</span>
            </button>
          )}
        </div>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {reports.length === 0
              ? 'Belum ada Laporan Harian yang tersimpan.'
              : 'Tidak ada laporan yang cocok dengan filter.'}
          </p>
          <button
            type="button"
            onClick={onCreateNew}
            className="min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Laporan Harian</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((rep) => {
            const peak = calculatePeakCount(rep.patroli || [], masterConfig);
            const canEdit = isAdmin || !rep.createdByUid || rep.createdByUid === currentUserId;
            const isDeleting = confirmDeleteId === rep.id;

            return (
              <div
                key={rep.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3"
              >
                {/* Top Metadata Row */}
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {rep.reportNumber}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span
                        className={`font-bold ${
                          rep.isDraft
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {rep.isDraft ? 'Draf' : 'Resmi'}
                      </span>
                      {rep.syncStatus === 'pending_offline' && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="text-amber-600 dark:text-amber-400 font-semibold">
                            Menunggu Sinkron
                          </span>
                        </>
                      )}
                    </div>

                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      {rep.tanggal ? formatDailyIndonesianDate(rep.tanggal) : 'Tanggal belum diisi'}
                    </h3>

                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {rep.dinas || 'Dinas belum dipilih'} · {rep.peleton || 'Pleton belum dipilih'} ·{' '}
                      {(rep.personel || []).length > 0
                        ? rep.personel.join(', ')
                        : 'Personel belum diisi'}
                    </p>
                  </div>

                  {/* Numeric KPI summary (tabular-nums) */}
                  <div className="flex items-center gap-4 text-xs shrink-0 pt-1 sm:pt-0">
                    <div>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Sesi Patroli
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                        {(rep.patroli || []).length} sesi
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Peak Count
                      </span>
                      <span className="font-bold text-sky-700 dark:text-sky-300 tabular-nums">
                        {peak.grandTotal} ekor
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Occurrence
                      </span>
                      <span
                        className={`font-bold ${
                          rep.kejadianOccurrence === 'Ada'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {rep.kejadianOccurrence || 'Belum dipilih'}
                      </span>
                    </div>
                  </div>
                </div>

                {rep.ringkasan && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                    {rep.ringkasan}
                  </p>
                )}

                {/* Actions */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onPreview(rep)}
                    className="min-h-[44px] px-3 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/50 dark:hover:bg-sky-950 text-sky-700 dark:text-sky-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-4 h-4" />
                    <span>Pratinjau / WA</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => exportDailyActivityPDF(rep, masterConfig)}
                    className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <FileDown className="w-4 h-4" />
                    <span>PDF</span>
                  </button>

                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onEdit(rep)}
                      className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Edit3 className="w-4 h-4" />
                      <span>Edit</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onDuplicate(rep)}
                    className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    title="Buat laporan baru dengan susunan dinas tanpa menyalin data pengamatan"
                  >
                    <CopyPlus className="w-4 h-4" />
                    <span>Duplikasi</span>
                  </button>

                  {isAdmin && !isDeleting && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(rep.id)}
                      className="min-h-[44px] px-3 rounded-xl border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ml-auto"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Hapus</span>
                    </button>
                  )}

                  {isAdmin && isDeleting && (
                    <div className="flex items-center gap-1.5 ml-auto bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 rounded-xl px-2.5 py-1">
                      <span className="text-xs font-semibold text-rose-700 dark:text-rose-200">
                        Hapus permanen?
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDelete(rep.id, rep.reportNumber);
                        }}
                        className="min-h-[36px] px-2.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                      >
                        Hapus
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[36px] px-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
