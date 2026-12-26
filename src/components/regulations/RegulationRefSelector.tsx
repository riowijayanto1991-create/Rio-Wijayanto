import React, { useMemo, useState } from 'react';
import { BookOpen, Check, ChevronDown, ChevronUp, AlertTriangle, Plus, X, Search } from 'lucide-react';
import type {
  RegulationDoc,
  RegulationModuleTag,
  SelectedRegulationRef
} from '../../types/regulations';
import { isRegulationVerificationStale } from '../../services/regulationService';

interface RegulationRefSelectorProps {
  regulations: RegulationDoc[];
  selectedRefs: SelectedRegulationRef[];
  onChange: (next: SelectedRegulationRef[]) => void;
  defaultModuleTag?: RegulationModuleTag;
  staleVerificationMonths?: number;
  title?: string;
  helperText?: string;
  readOnly?: boolean;
  onOpenRegulationDetail?: (regId: string) => void;
}

export function toSelectedRegulationRef(doc: RegulationDoc): SelectedRegulationRef {
  return {
    regId: doc.id,
    judulResmi: doc.judulResmi,
    nomor: doc.nomor,
    tahun: doc.tahun,
    edisiAmandemen: doc.edisiAmandemen,
    jenis: doc.jenis,
    status: doc.status,
    tautanSumberResmi: doc.tautanSumberResmi || '',
    catatan: doc.catatan || '',
    tanggalVerifikasi: doc.tanggalVerifikasi || ''
  };
}

export const RegulationRefSelector: React.FC<RegulationRefSelectorProps> = ({
  regulations,
  selectedRefs,
  onChange,
  defaultModuleTag,
  staleVerificationMonths = 12,
  title = 'Dasar Rujukan Regulasi (Pustaka Regulasi)',
  helperText = 'Pilih regulasi yang menjadi dasar laporan ini. Hanya rujukan yang dipilih di sini yang dicantumkan ke bagian Daftar Pustaka PDF Detail.',
  readOnly = false,
  onOpenRegulationDetail
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllModules, setShowAllModules] = useState(!defaultModuleTag);

  const selectedIds = useMemo(() => new Set(selectedRefs.map((r) => r.regId)), [selectedRefs]);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return regulations.filter((doc) => {
      if (!showAllModules && defaultModuleTag) {
        const hasTag =
          doc.relevansi?.includes(defaultModuleTag) || doc.relevansi?.includes('umum');
        if (!hasTag) return false;
      }
      if (!q) return true;
      const hay = `${doc.judulResmi} ${doc.nomor} ${doc.tahun} ${doc.edisiAmandemen} ${doc.penerbit} ${doc.jenis}`.toLowerCase();
      return hay.includes(q);
    });
  }, [regulations, searchQuery, showAllModules, defaultModuleTag]);

  const toggleDoc = (doc: RegulationDoc) => {
    if (readOnly) return;
    if (selectedIds.has(doc.id)) {
      onChange(selectedRefs.filter((r) => r.regId !== doc.id));
    } else {
      onChange([...selectedRefs, toSelectedRegulationRef(doc)]);
    }
  };

  const removeRef = (regId: string) => {
    if (readOnly) return;
    onChange(selectedRefs.filter((r) => r.regId !== regId));
  };

  const statusTone = (status: string) => {
    switch (status) {
      case 'Berlaku':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
      case 'Diubah':
        return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
      case 'Dicabut':
        return 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800';
      default:
        return 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-700';
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h4>
            <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              {selectedRefs.length} dipilih
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">{helperText}</p>
        </div>

        {!readOnly && (
          <button
            type="button"
            onClick={() => setIsOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:border-sky-500 hover:text-sky-700 dark:hover:text-sky-300 transition cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isOpen ? 'Tutup Daftar Regulasi' : 'Pilih Dasar Rujukan'}</span>
            {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {/* Selected references summary */}
      {selectedRefs.length > 0 ? (
        <div className="space-y-2">
          {selectedRefs.map((ref) => {
            const liveDoc = regulations.find((d) => d.id === ref.regId);
            const currentStatus = liveDoc?.status || ref.status;
            const stale = liveDoc
              ? isRegulationVerificationStale(liveDoc, staleVerificationMonths)
              : false;
            const hasWarning = currentStatus !== 'Berlaku' || stale;

            return (
              <div
                key={ref.regId}
                className="flex items-start justify-between gap-2.5 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {liveDoc?.judulResmi || ref.judulResmi}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${statusTone(currentStatus)}`}>
                      {currentStatus}
                    </span>
                    {stale && (
                      <span className="px-1.5 py-0.5 rounded border text-[10px] font-semibold bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300">
                        Verifikasi Kedaluwarsa
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {liveDoc?.nomor || ref.nomor} • Tahun {liveDoc?.tahun || ref.tahun} • {liveDoc?.edisiAmandemen || ref.edisiAmandemen}
                  </p>
                  {hasWarning && (
                    <p className="flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span>
                        {currentStatus === 'Dicabut'
                          ? `Perhatian: Regulasi berstatus Dicabut${liveDoc?.digantikanOleh ? ` (digantikan oleh: ${liveDoc.digantikanOleh})` : ''}.`
                          : currentStatus === 'Diubah'
                          ? 'Perhatian: Regulasi berstatus Diubah — pastikan membaca edisi perubahan terbaru.'
                          : currentStatus === 'Perlu dicek'
                          ? 'Perhatian: Status regulasi masih Perlu dicek / belum diverifikasi Administrator.'
                          : 'Perhatian: Tanggal verifikasi regulasi melewati batas peninjauan berkala.'}
                      </span>
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {onOpenRegulationDetail && (
                    <button
                      type="button"
                      onClick={() => onOpenRegulationDetail(ref.regId)}
                      className="px-2 py-1 rounded text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition cursor-pointer"
                    >
                      Lihat
                    </button>
                  )}
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => removeRef(ref.regId)}
                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                      aria-label={`Hapus rujukan ${ref.judulResmi}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs italic text-slate-500 dark:text-slate-400">
          Belum ada dasar rujukan dipilih. Bagian Daftar Pustaka pada PDF Detail tidak akan dicetak sampai rujukan dipilih.
        </p>
      )}

      {/* Picker Dropdown Panel */}
      {isOpen && !readOnly && (
        <div className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-3 space-y-2.5 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari judul, nomor peraturan, atau penerbit..."
                className="w-full pl-8 pr-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
            {defaultModuleTag && (
              <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showAllModules}
                  onChange={(e) => setShowAllModules(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span>Tampilkan semua modul ({regulations.length})</span>
              </label>
            )}
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 pr-1">
            {filteredDocs.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">
                Tidak ada dokumen yang cocok dengan pencarian Anda.
              </p>
            ) : (
              filteredDocs.map((doc) => {
                const isSelected = selectedIds.has(doc.id);
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => toggleDoc(doc)}
                    className={`w-full text-left py-2 px-2.5 flex items-start gap-2.5 transition cursor-pointer ${
                      isSelected
                        ? 'bg-sky-50/70 dark:bg-sky-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-sky-600 border-sky-600 text-white'
                          : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                          {doc.judulResmi}
                        </span>
                        <span className={`px-1.5 py-0.2 rounded border text-[10px] font-semibold ${statusTone(doc.status)}`}>
                          {doc.status}
                        </span>
                        <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-600 dark:text-slate-300">
                          {doc.jenis}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {doc.nomor} • {doc.tahun} • {doc.edisiAmandemen}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
