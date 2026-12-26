import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  ExternalLink,
  FileText,
  Filter,
  Loader2,
  Scale,
  Send,
  ShieldAlert,
  Sparkles,
  X
} from 'lucide-react';
import type {
  RegulationDoc,
  RegulationModuleTag,
  RegulationQaResponse,
  RegulationStatus,
  RegulationType
} from '../../types/regulations';
import { askRegulationApi } from '../../services/regulationService';
import { useAuth } from '../../context/AuthContext';

interface AskRegulationModalProps {
  isOpen: boolean;
  onClose: () => void;
  regulations: RegulationDoc[];
  initialModuleFilter?: RegulationModuleTag | 'ALL';
  onOpenRegulationPage?: (regId?: string, highlightPage?: number) => void;
}

const SUGGESTED_QUESTIONS: Array<{ label: string; query: string }> = [
  {
    label: 'Pelaporan Wildlife Strike',
    query: 'Apa ketentuan pelaporan wildlife strike dan data insiden apa yang wajib didokumentasikan?'
  },
  {
    label: 'Satwa Liar Dilindungi',
    query: 'Bagaimana ketentuan perlindungan satwa liar dilindungi berdasarkan peraturan konservasi yang tersedia di pustaka?'
  },
  {
    label: 'Pengelolaan Habitat & Dispersal',
    query: 'Bagaimana ketentuan pengelolaan daya tarik habitat satwa dan pengendalian populasi burung di bandar udara?'
  },
  {
    label: 'Strike Rate & Evaluasi Risiko',
    query: 'Apa acuan perhitungan strike rate dan penilaian risiko bahaya satwa liar?'
  }
];

export const AskRegulationModal: React.FC<AskRegulationModalProps> = ({
  isOpen,
  onClose,
  regulations,
  initialModuleFilter = 'ALL',
  onOpenRegulationPage
}) => {
  const { user } = useAuth();
  const [question, setQuestion] = useState('');
  const [jenis, setJenis] = useState<RegulationType | 'ALL'>('ALL');
  const [relevansi, setRelevansi] = useState<RegulationModuleTag | 'ALL'>(initialModuleFilter);
  const [statusFilter, setStatusFilter] = useState<RegulationStatus | 'ALL'>('ALL');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [qaResult, setQaResult] = useState<RegulationQaResponse | null>(null);

  if (!isOpen) return null;

  const availableTextCount = regulations.filter((r) => r.textStatus === 'Tersedia').length;

  const handleSubmit = async (customQuery?: string) => {
    const q = (customQuery !== undefined ? customQuery : question).trim();
    if (q.length < 3) {
      setErrorMsg('Tuliskan pertanyaan minimal 3 karakter.');
      return;
    }
    if (customQuery !== undefined) {
      setQuestion(customQuery);
    }

    setErrorMsg(null);
    setIsLoading(true);
    try {
      const response = await askRegulationApi({
        question: q,
        filters: {
          jenis,
          relevansi,
          status: statusFilter
        },
        regulations,
        actor: {
          uid: user?.id,
          email: user?.email,
          fullName: user?.fullName,
          role: user?.role
        }
      });
      setQaResult(response);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses pertanyaan regulasi.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-5">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0">
              <Scale className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                Tanya Regulasi — Asisten Sitasi Pustaka Regulasi
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Hanya mengutip teks yang telah diunggah ke Pustaka ({availableTextCount} dari {regulations.length} dokumen memiliki teks terindeks)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenRegulationPage && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenRegulationPage();
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 text-sky-600" />
                <span>Buka Pustaka Regulasi</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              aria-label="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Principle Banner */}
          <div className="rounded-lg border border-sky-200 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/30 p-3 text-xs text-sky-900 dark:text-sky-200 flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            <p>
              Sistem ini menerapkan prinsip anti-fabrikasi: nomor pasal, bab, atau klausul hanya ditampilkan bila terbaca langsung dari teks dokumen terunggah lengkap dengan edisi dan nomor halaman.
            </p>
          </div>

          {/* Search Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1 flex items-center gap-1">
                <Filter className="w-3 h-3" /> Jenis Regulasi
              </label>
              <select
                value={jenis}
                onChange={(e) => setJenis(e.target.value as RegulationType | 'ALL')}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
              >
                <option value="ALL">Semua Jenis</option>
                <option value="Internasional">Internasional</option>
                <option value="Nasional">Nasional</option>
                <option value="Internal">Internal</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Relevansi Modul
              </label>
              <select
                value={relevansi}
                onChange={(e) => setRelevansi(e.target.value as RegulationModuleTag | 'ALL')}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
              >
                <option value="ALL">Semua Modul</option>
                <option value="WOR">WOR</option>
                <option value="WHR">WHR</option>
                <option value="WSR">WSR</option>
                <option value="Strike Rate">Strike Rate</option>
                <option value="Zona">Zona</option>
                <option value="KKOP">KKOP</option>
                <option value="SOP">SOP</option>
                <option value="umum">Umum</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Status Verifikasi
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as RegulationStatus | 'ALL')}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
              >
                <option value="ALL">Semua Status</option>
                <option value="Berlaku">Berlaku</option>
                <option value="Diubah">Diubah</option>
                <option value="Dicabut">Dicabut</option>
                <option value="Perlu dicek">Perlu dicek</option>
              </select>
            </div>
          </div>

          {/* Question Input */}
          <div className="space-y-2">
            <div className="flex gap-2">
              <textarea
                rows={2}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmit();
                  }
                }}
                placeholder="Tanyakan ketentuan, prosedur, batas, atau isi regulasi tertentu (mis. 'Apa ketentuan pelaporan wildlife strike menurut Doc 9137?')"
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500 resize-none"
              />
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void handleSubmit()}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer shrink-0"
              >
                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>Tanya</span>
              </button>
            </div>

            {/* Suggested queries */}
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTED_QUESTIONS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={isLoading}
                  onClick={() => void handleSubmit(item.query)}
                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-sky-400 text-[11px] font-medium text-slate-700 dark:text-slate-300 transition cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Answer Display */}
          {qaResult && (
            <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
              {/* Pre-answer status / staleness warnings */}
              {qaResult.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                    <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>Peringatan Status & Verifikasi Dokumen Sumber</span>
                  </div>
                  <ul className="space-y-1 text-xs text-amber-800 dark:text-amber-300 list-disc pl-5">
                    {qaResult.warnings.map((w, idx) => (
                      <li key={`${w.regId}-${idx}`}>{w.message}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Answer Card */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                    {qaResult.outcome === 'UNUPLOADED_TEXT'
                      ? 'Dokumen Terdaftar (Teks Belum Diunggah)'
                      : qaResult.outcome === 'NOT_FOUND'
                      ? 'Tidak Ditemukan di Pustaka'
                      : qaResult.outcome === 'CONFLICT_DETECTED'
                      ? 'Jawaban & Perbedaan Sumber'
                      : 'Jawaban Berbasis Pustaka Regulasi'}
                  </span>
                  {qaResult.modelUsed && qaResult.modelUsed !== 'deterministic-gate' && (
                    <span className="text-[11px] font-mono text-slate-400">
                      Model: {qaResult.modelUsed}
                    </span>
                  )}
                </div>

                <div className="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                  {qaResult.answer}
                </div>

                {/* Conflicting sources side-by-side */}
                {qaResult.conflicts && qaResult.conflicts.length > 0 && (
                  <div className="space-y-2.5 pt-2">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                      Perbandingan Sumber yang Berbeda / Bertentangan
                    </h4>
                    {qaResult.conflicts.map((conflict, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20 p-3 space-y-2"
                      >
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          Topik: {conflict.topic}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                          <div className="p-2.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                            <p className="font-bold text-sky-700 dark:text-sky-300 mb-1">
                              Sumber A: {conflict.sourceA}
                            </p>
                            <p className="text-slate-700 dark:text-slate-300">{conflict.positionA}</p>
                          </div>
                          <div className="p-2.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                            <p className="font-bold text-indigo-700 dark:text-indigo-300 mb-1">
                              Sumber B: {conflict.sourceB}
                            </p>
                            <p className="text-slate-700 dark:text-slate-300">{conflict.positionB}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Verifiable Citations */}
                {qaResult.citations.length > 0 && (
                  <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      Sitasi Terverifikasi ({qaResult.citations.length})
                    </h4>
                    <div className="space-y-2">
                      {qaResult.citations.map((cit, idx) => (
                        <div
                          key={`${cit.regId}-${cit.halaman}-${idx}`}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900 p-3 text-xs space-y-1.5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-0.5">
                              <p className="font-bold text-slate-900 dark:text-white">
                                [{idx + 1}] {cit.judulResmi}
                              </p>
                              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                {cit.nomor} • Tahun {cit.tahun} • Edisi: {cit.edisiAmandemen}
                              </p>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${
                                cit.status === 'Berlaku'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                                  : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300'
                              }`}
                            >
                              {cit.status} • {cit.diverifikasiLabel}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                            <span className="inline-flex items-center gap-1">
                              <FileText className="w-3.5 h-3.5" />
                              Halaman {cit.halaman}
                            </span>
                            {cit.babPasal && (
                              <span>Bab/Pasal/Klausul: {cit.babPasal}</span>
                            )}
                            {onOpenRegulationPage && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenRegulationPage(cit.regId, cit.halaman);
                                }}
                                className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                              >
                                <span>Cek Teks Halaman {cit.halaman}</span>
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            )}
                          </div>

                          {cit.quoteSnippet && (
                            <blockquote className="pl-2.5 border-l-2 border-sky-400 text-[11px] italic text-slate-600 dark:text-slate-300">
                              “{cit.quoteSnippet}”
                            </blockquote>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Mandatory Disclaimer */}
                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800 italic">
                  {qaResult.disclaimer}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
