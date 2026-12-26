import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Clock,
  Edit3,
  ExternalLink,
  FileCheck2,
  FileText,
  History,
  Link2,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import type {
  RegulationAuditEntry,
  RegulationChunk,
  RegulationDoc,
  RegulationLibraryConfig,
  RegulationModuleTag,
  RegulationStatus,
  RegulationType
} from '../../types/regulations';
import { cloneDefaultRegulationsSeed } from '../../config/defaultRegulationsSeed';
import {
  deleteRegulationDoc,
  fetchRegulationChunksForDoc,
  isRegulationVerificationStale,
  saveRegulationLibraryConfig,
  saveRegulationMetadata,
  searchRegulationsApi,
  seedInitialRegulationsIfMissing,
  uploadAndProcessRegulationPdf,
  verifyRegulationDoc,
  type RegulationSearchResponse
} from '../../services/regulationService';
import { useAuth } from '../../context/AuthContext';

interface RegulationLibraryPageProps {
  regulations: RegulationDoc[];
  auditLogs: RegulationAuditEntry[];
  libraryConfig: RegulationLibraryConfig;
  onOpenAskRegulation: (moduleFilter?: RegulationModuleTag | 'ALL') => void;
  focusRequest?: { regId?: string; page?: number; key?: number } | null;
}

const ALL_MODULES: RegulationModuleTag[] = [
  'WOR',
  'WHR',
  'WSR',
  'Strike Rate',
  'Zona',
  'KKOP',
  'SOP',
  'umum'
];

const EMPTY_FORM: Partial<RegulationDoc> = {
  jenis: 'Nasional',
  judulResmi: '',
  nomor: '',
  tahun: '',
  edisiAmandemen: '',
  penerbit: '',
  relevansi: ['umum'],
  digantikanOleh: '',
  digantikanOlehId: '',
  tautanSumberResmi: '',
  catatan: '',
  isLicensedDoc: false
};

export const RegulationLibraryPage: React.FC<RegulationLibraryPageProps> = ({
  regulations,
  auditLogs,
  libraryConfig,
  onOpenAskRegulation,
  focusRequest
}) => {
  const { user, isAdmin } = useAuth();
  const actor = {
    uid: user?.id,
    email: user?.email,
    fullName: user?.fullName,
    role: user?.role
  };

  // Catalog filters
  const [searchTerm, setSearchTerm] = useState('');
  const [jenisFilter, setJenisFilter] = useState<RegulationType | 'ALL'>('ALL');
  const [relevansiFilter, setRelevansiFilter] = useState<RegulationModuleTag | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<RegulationStatus | 'ALL'>('ALL');
  const [textFilter, setTextFilter] = useState<'ALL' | 'Tersedia' | 'Belum diunggah'>('ALL');

  // Content chunk search panel
  const [contentQuery, setContentQuery] = useState('');
  const [isSearchingContent, setIsSearchingContent] = useState(false);
  const [contentSearchResult, setContentSearchResult] = useState<RegulationSearchResponse | null>(null);
  const [contentSearchError, setContentSearchError] = useState<string | null>(null);

  // Action feedback
  const [bannerMsg, setBannerMsg] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);

  // Detail / Text Inspector modal
  const [detailDoc, setDetailDoc] = useState<RegulationDoc | null>(null);
  const [detailChunks, setDetailChunks] = useState<RegulationChunk[]>([]);
  const [isLoadingChunks, setIsLoadingChunks] = useState(false);
  const [highlightPage, setHighlightPage] = useState<number | null>(null);

  // Create / Edit Metadata modal (Admin)
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<RegulationDoc | null>(null);
  const [formState, setFormState] = useState<Partial<RegulationDoc>>(EMPTY_FORM);
  const [isSavingMeta, setIsSavingMeta] = useState(false);

  // Verify modal (Admin)
  const [verifyDocTarget, setVerifyDocTarget] = useState<RegulationDoc | null>(null);
  const [verifyStatus, setVerifyStatus] = useState<RegulationStatus>('Berlaku');
  const [verifyReplacedBy, setVerifyReplacedBy] = useState('');
  const [verifyReplacedById, setVerifyReplacedById] = useState('');
  const [verifyNote, setVerifyNote] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);

  // Upload PDF modal (Admin)
  const [uploadTarget, setUploadTarget] = useState<RegulationDoc | null>(null);
  const [selectedPdfFile, setSelectedPdfFile] = useState<File | null>(null);
  const [allowOcrFallback, setAllowOcrFallback] = useState(true);
  const [uploadProgress, setUploadProgress] = useState<string>('');
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);

  // Stale config modal (Admin)
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [staleMonthsInput, setStaleMonthsInput] = useState<number>(libraryConfig.staleVerificationMonths || 12);
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  // Audit Drawer
  const [showGlobalAudit, setShowGlobalAudit] = useState(false);

  // Missing seed count
  const missingSeedCount = useMemo(() => {
    const seed = cloneDefaultRegulationsSeed();
    const existingIds = new Set(regulations.map((r) => r.id));
    return seed.filter((s) => !existingIds.has(s.id)).length;
  }, [regulations]);

  // Open detail modal automatically when requested via deep-link (Strike Rate / Patrol / Q&A citation)
  useEffect(() => {
    if (!focusRequest?.regId) return;
    const found = regulations.find((r) => r.id === focusRequest.regId);
    if (found) {
      void openDetailModal(found, focusRequest.page || null);
    }
  }, [focusRequest?.regId, focusRequest?.page, focusRequest?.key]);

  const openDetailModal = async (reg: RegulationDoc, targetPage: number | null = null) => {
    setDetailDoc(reg);
    setHighlightPage(targetPage);
    setDetailChunks([]);
    if (reg.textStatus === 'Tersedia') {
      setIsLoadingChunks(true);
      try {
        const chunks = await fetchRegulationChunksForDoc(reg.id);
        setDetailChunks(chunks);
      } catch (err: any) {
        setBannerMsg({ type: 'error', text: err?.message || 'Gagal memuat potongan teks regulasi.' });
      } finally {
        setIsLoadingChunks(false);
      }
    }
  };

  const filteredRegulations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return regulations.filter((doc) => {
      if (jenisFilter !== 'ALL' && doc.jenis !== jenisFilter) return false;
      if (statusFilter !== 'ALL' && doc.status !== statusFilter) return false;
      if (textFilter !== 'ALL' && doc.textStatus !== textFilter) return false;
      if (relevansiFilter !== 'ALL' && !(doc.relevansi || []).includes(relevansiFilter)) return false;
      if (q) {
        const hay = `${doc.judulResmi} ${doc.nomor} ${doc.tahun} ${doc.edisiAmandemen} ${doc.penerbit} ${doc.catatan || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [regulations, searchTerm, jenisFilter, statusFilter, textFilter, relevansiFilter]);

  const stats = useMemo(() => {
    let available = 0;
    let verified = 0;
    let needsCheck = 0;
    let stale = 0;
    for (const r of regulations) {
      if (r.textStatus === 'Tersedia') available++;
      if (r.status === 'Perlu dicek') needsCheck++;
      else if (r.status === 'Berlaku') verified++;
      if (isRegulationVerificationStale(r, libraryConfig.staleVerificationMonths)) stale++;
    }
    return { total: regulations.length, available, verified, needsCheck, stale };
  }, [regulations, libraryConfig.staleVerificationMonths]);

  const handleSeedCatalog = async () => {
    if (!isAdmin) return;
    setIsSeeding(true);
    try {
      const added = await seedInitialRegulationsIfMissing(regulations, actor);
      setBannerMsg({
        type: 'success',
        text:
          added > 0
            ? `Berhasil menginisialisasi ${added} dokumen katalog awal ke Firestore dengan status "Perlu dicek".`
            : 'Seluruh 25 dokumen katalog awal sudah tersimpan di Firestore.'
      });
    } catch (err: any) {
      setBannerMsg({ type: 'error', text: err?.message || 'Gagal menginisialisasi katalog awal.' });
    } finally {
      setIsSeeding(false);
    }
  };

  const handleContentSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = contentQuery.trim();
    if (!q) {
      setContentSearchResult(null);
      return;
    }
    setIsSearchingContent(true);
    setContentSearchError(null);
    try {
      const result = await searchRegulationsApi({
        query: q,
        filters: {
          jenis: jenisFilter,
          relevansi: relevansiFilter,
          status: statusFilter
        },
        regulations
      });
      setContentSearchResult(result);
    } catch (err: any) {
      setContentSearchError(err?.message || 'Pencarian isi dokumen gagal.');
    } finally {
      setIsSearchingContent(false);
    }
  };

  const openCreateModal = () => {
    setEditingDoc(null);
    setFormState({ ...EMPTY_FORM });
    setEditModalOpen(true);
  };

  const openEditModal = (reg: RegulationDoc) => {
    setEditingDoc(reg);
    setFormState({
      ...reg,
      relevansi: [...(reg.relevansi || ['umum'])]
    });
    setEditModalOpen(true);
  };

  const toggleModuleTag = (tag: RegulationModuleTag) => {
    const current = new Set(formState.relevansi || []);
    if (current.has(tag)) current.delete(tag);
    else current.add(tag);
    if (current.size === 0) current.add('umum');
    setFormState({ ...formState, relevansi: Array.from(current) });
  };

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.judulResmi?.trim()) {
      setBannerMsg({ type: 'error', text: 'Judul resmi regulasi wajib diisi.' });
      return;
    }
    setIsSavingMeta(true);
    try {
      await saveRegulationMetadata({
        docInput: {
          ...formState,
          id: editingDoc?.id,
          judulResmi: formState.judulResmi.trim()
        },
        existingDoc: editingDoc || undefined,
        actor
      });
      setEditModalOpen(false);
      setBannerMsg({
        type: 'success',
        text: editingDoc
          ? `Metadata "${formState.judulResmi}" berhasil diperbarui.`
          : `Dokumen "${formState.judulResmi}" berhasil ditambahkan dengan status awal "Perlu dicek".`
      });
    } catch (err: any) {
      setBannerMsg({ type: 'error', text: err?.message || 'Gagal menyimpan metadata regulasi.' });
    } finally {
      setIsSavingMeta(false);
    }
  };

  const openVerifyModal = (reg: RegulationDoc) => {
    setVerifyDocTarget(reg);
    setVerifyStatus(reg.status === 'Perlu dicek' ? 'Berlaku' : reg.status);
    setVerifyReplacedBy(reg.digantikanOleh || '');
    setVerifyReplacedById(reg.digantikanOlehId || '');
    setVerifyNote(reg.catatan || '');
  };

  const handleConfirmVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyDocTarget) return;
    setIsVerifying(true);
    try {
      const updated = await verifyRegulationDoc({
        reg: verifyDocTarget,
        status: verifyStatus,
        catatan: verifyNote,
        digantikanOleh: verifyReplacedBy,
        digantikanOlehId: verifyReplacedById,
        actor
      });
      if (detailDoc?.id === updated.id) setDetailDoc(updated);
      setVerifyDocTarget(null);
      setBannerMsg({
        type: 'success',
        text: `Status verifikasi "${updated.judulResmi}" diperbarui menjadi "${updated.status}".`
      });
    } catch (err: any) {
      setBannerMsg({ type: 'error', text: err?.message || 'Gagal memverifikasi dokumen regulasi.' });
    } finally {
      setIsVerifying(false);
    }
  };

  const openUploadModal = (reg: RegulationDoc) => {
    setUploadTarget(reg);
    setSelectedPdfFile(null);
    setAllowOcrFallback(true);
    setUploadProgress('');
  };

  const handleUploadPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadTarget || !selectedPdfFile) return;
    if (selectedPdfFile.size > 25 * 1024 * 1024) {
      setBannerMsg({ type: 'error', text: 'Ukuran berkas PDF maksimal 25 MB.' });
      return;
    }

    setIsUploadingPdf(true);
    setUploadProgress('Memulai proses ekstraksi...');
    try {
      const result = await uploadAndProcessRegulationPdf({
        reg: uploadTarget,
        file: selectedPdfFile,
        allowOcrFallback,
        allRegulations: regulations,
        actor,
        onProgress: setUploadProgress
      });

      if (detailDoc?.id === result.updatedDoc.id) {
        setDetailDoc(result.updatedDoc);
      }

      const duplicateNotice = result.duplicateWith
        ? ` Peringatan: Hash berkas SHA-256 identik dengan "${result.duplicateWith.judulResmi}".`
        : '';

      setBannerMsg({
        type: result.duplicateWith ? 'warning' : 'success',
        text: `Berhasil mengekstrak ${result.totalPages} halaman (${result.totalChunks} indeks bagian/pasal, kualitas: ${result.textQuality}).${duplicateNotice}`
      });
      setUploadTarget(null);
    } catch (err: any) {
      setBannerMsg({ type: 'error', text: err?.message || 'Gagal mengunggah dan mengekstrak PDF.' });
    } finally {
      setIsUploadingPdf(false);
      setUploadProgress('');
    }
  };

  const handleDeleteReg = async (reg: RegulationDoc) => {
    if (!isAdmin) return;
    const confirmed = window.confirm(
      `Hapus dokumen "${reg.judulResmi}" beserta seluruh indeks halamannya? Tindakan ini tercatat di log audit.`
    );
    if (!confirmed) return;
    try {
      await deleteRegulationDoc(reg, actor);
      if (detailDoc?.id === reg.id) setDetailDoc(null);
      setBannerMsg({ type: 'success', text: `Dokumen "${reg.judulResmi}" telah dihapus.` });
    } catch (err: any) {
      setBannerMsg({ type: 'error', text: err?.message || 'Gagal menghapus dokumen regulasi.' });
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingConfig(true);
    try {
      await saveRegulationLibraryConfig(staleMonthsInput, actor);
      setConfigModalOpen(false);
      setBannerMsg({
        type: 'success',
        text: `Batas kedaluwarsa verifikasi regulasi diatur menjadi ${staleMonthsInput} bulan.`
      });
    } catch (err: any) {
      setBannerMsg({ type: 'error', text: err?.message || 'Gagal menyimpan pengaturan.' });
    } finally {
      setIsSavingConfig(false);
    }
  };

  const statusBadgeClass = (status: RegulationStatus) => {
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
    <div className="space-y-5">
      {/* Page Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Pustaka Regulasi — WHU Operational System (CGK/WIII)
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Repositori resmi regulasi internasional, nasional, dan internal sebagai sumber sitasi terverifikasi untuk laporan WHR, WSR, Strike Rate, Zona, KKOP, SOP, serta asisten Tanya Regulasi.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenAskRegulation(relevansiFilter)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Tanya Regulasi (AI)</span>
            </button>

            <button
              type="button"
              onClick={() => setShowGlobalAudit((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              <History className="w-3.5 h-3.5 text-slate-500" />
              <span>Jejak Audit ({auditLogs.length})</span>
            </button>

            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setStaleMonthsInput(libraryConfig.staleVerificationMonths || 12);
                    setConfigModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-slate-500" />
                  <span>Kedaluwarsa ({libraryConfig.staleVerificationMonths} bln)</span>
                </button>

                {missingSeedCount > 0 && (
                  <button
                    type="button"
                    disabled={isSeeding}
                    onClick={() => void handleSeedCatalog()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 transition cursor-pointer"
                  >
                    {isSeeding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    <span>Simpan {missingSeedCount} Katalog Awal ke Cloud</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Regulasi</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Total Katalog</p>
            <p className="text-lg font-bold text-slate-900 dark:text-white">{stats.total}</p>
          </div>
          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Teks Terunggah</p>
            <p className="text-lg font-bold text-sky-700 dark:text-sky-400">{stats.available}</p>
          </div>
          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Status Berlaku</p>
            <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400">{stats.verified}</p>
          </div>
          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Perlu Dicek</p>
            <p className="text-lg font-bold text-amber-700 dark:text-amber-400">{stats.needsCheck}</p>
          </div>
          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Verifikasi Kedaluwarsa</p>
            <p className="text-lg font-bold text-rose-700 dark:text-rose-400">{stats.stale}</p>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {bannerMsg && (
        <div
          className={`rounded-xl border p-3.5 text-xs flex items-start justify-between gap-3 ${
            bannerMsg.type === 'error'
              ? 'bg-rose-50 border-rose-300 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
              : bannerMsg.type === 'warning'
              ? 'bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200'
              : 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
          }`}
        >
          <span>{bannerMsg.text}</span>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Full-Text Chunk Search */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3">
        <form onSubmit={handleContentSearch} className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={contentQuery}
              onChange={(e) => setContentQuery(e.target.value)}
              placeholder="Cari isi pasal, kata kunci, atau klausul di dalam PDF regulasi terunggah..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
          <button
            type="submit"
            disabled={isSearchingContent}
            className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {isSearchingContent ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            <span>Cari Isi Dokumen</span>
          </button>
          {contentSearchResult && (
            <button
              type="button"
              onClick={() => {
                setContentSearchResult(null);
                setContentQuery('');
              }}
              className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-50 cursor-pointer"
            >
              Reset
            </button>
          )}
        </form>

        {contentSearchError && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{contentSearchError}</p>
        )}

        {contentSearchResult && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Hasil pencarian teks untuk “{contentSearchResult.query}”: {contentSearchResult.totalChunkHits} potongan pasal ditemukan
            </p>
            {contentSearchResult.chunkHits.length === 0 ? (
              <p className="text-xs text-slate-500 italic">
                Tidak ada teks terunggah yang cocok. Pastikan dokumen PDF terkait sudah diunggah oleh Administrator.
              </p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {contentSearchResult.chunkHits.map((hit) => {
                  const parentDoc = regulations.find((r) => r.id === hit.regId);
                  return (
                    <div
                      key={hit.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/50 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {hit.judulResmi} ({hit.nomor} • {hit.edisiAmandemen})
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sky-700 dark:text-sky-300">
                            Halaman {hit.pageNumber}
                          </span>
                          {parentDoc && (
                            <button
                              type="button"
                              onClick={() => void openDetailModal(parentDoc, hit.pageNumber)}
                              className="text-sky-700 dark:text-sky-300 hover:underline font-semibold cursor-pointer"
                            >
                              Buka Halaman
                            </button>
                          )}
                        </div>
                      </div>
                      {hit.sectionTitle && (
                        <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          Bagian: {hit.sectionTitle}
                        </p>
                      )}
                      <p className="text-slate-700 dark:text-slate-300 line-clamp-3">
                        {hit.text}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Global Audit Log Collapsible */}
      {showGlobalAudit && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <History className="w-4 h-4 text-sky-600" />
              Jejak Audit & Riwayat Perubahan Pustaka Regulasi
            </h3>
            <button
              type="button"
              onClick={() => setShowGlobalAudit(false)}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
            >
              Tutup
            </button>
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500 italic">Belum ada aktivitas audit regulasi tercatat.</p>
          ) : (
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-2 flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      [{log.action}] {log.regTitle}
                    </p>
                    <p className="text-slate-600 dark:text-slate-400">{log.details}</p>
                  </div>
                  <div className="text-right text-[11px] text-slate-500 shrink-0">
                    <p>{log.actorName || log.actorEmail}</p>
                    <p className="font-mono">{new Date(log.timestamp).toLocaleString('id-ID')}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Catalog Filters */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Saring judul, nomor, penerbit, atau tahun..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <select
            value={jenisFilter}
            onChange={(e) => setJenisFilter(e.target.value as RegulationType | 'ALL')}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
          >
            <option value="ALL">Jenis: Semua</option>
            <option value="Internasional">Internasional</option>
            <option value="Nasional">Nasional</option>
            <option value="Internal">Internal</option>
          </select>

          <select
            value={relevansiFilter}
            onChange={(e) => setRelevansiFilter(e.target.value as RegulationModuleTag | 'ALL')}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
          >
            <option value="ALL">Relevansi: Semua</option>
            {ALL_MODULES.map((m) => (
              <option key={m} value={m}>
                Modul: {m}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as RegulationStatus | 'ALL')}
              className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
            >
              <option value="ALL">Status: Semua</option>
              <option value="Berlaku">Berlaku</option>
              <option value="Diubah">Diubah</option>
              <option value="Dicabut">Dicabut</option>
              <option value="Perlu dicek">Perlu dicek</option>
            </select>

            <select
              value={textFilter}
              onChange={(e) => setTextFilter(e.target.value as 'ALL' | 'Tersedia' | 'Belum diunggah')}
              className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
            >
              <option value="ALL">Teks: Semua</option>
              <option value="Tersedia">Teks Tersedia</option>
              <option value="Belum diunggah">Belum Diunggah</option>
            </select>
          </div>
        </div>

        {/* Regulations List */}
        <div className="space-y-2.5 pt-1">
          {filteredRegulations.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Tidak ada dokumen regulasi sesuai filter yang dipilih.
            </div>
          ) : (
            filteredRegulations.map((doc) => {
              const stale = isRegulationVerificationStale(doc, libraryConfig.staleVerificationMonths);
              const needsOcrCheck = doc.textQuality === 'OCR Pindai (Perlu Cek)';
              return (
                <div
                  key={doc.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/80 p-3.5 hover:border-sky-300 dark:hover:border-sky-800 transition space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-200">
                          {doc.jenis}
                        </span>
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${statusBadgeClass(doc.status)}`}>
                          {doc.status}
                        </span>
                        {stale && (
                          <span className="px-2 py-0.5 rounded border bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 text-[10px] font-semibold inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            Perlu Tinjau Ulang (&gt;{libraryConfig.staleVerificationMonths} bln)
                          </span>
                        )}
                        {doc.isLicensedDoc && (
                          <span className="px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold inline-flex items-center gap-1">
                            <Lock className="w-3 h-3" />
                            Berlisensi (Tanpa Unduhan)
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                        {doc.judulResmi}
                      </h3>

                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{doc.nomor}</span> • Tahun{' '}
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{doc.tahun}</span> • Edisi/Amandemen:{' '}
                        <span>{doc.edisiAmandemen}</span> • Penerbit: <span>{doc.penerbit}</span>
                      </p>

                      {doc.digantikanOleh && (
                        <p className="text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                          <Link2 className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Digantikan oleh: <strong>{doc.digantikanOleh}</strong>
                            {doc.digantikanOlehId && (
                              <button
                                type="button"
                                onClick={() => {
                                  const target = regulations.find((r) => r.id === doc.digantikanOlehId);
                                  if (target) void openDetailModal(target);
                                }}
                                className="ml-1.5 text-sky-700 dark:text-sky-300 underline cursor-pointer"
                              >
                                Buka Pengganti
                              </button>
                            )}
                          </span>
                        </p>
                      )}
                    </div>

                    {/* Text availability & Verification block */}
                    <div className="flex flex-col items-start sm:items-end gap-1.5 shrink-0 text-xs">
                      {doc.textStatus === 'Tersedia' ? (
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold ${
                            needsOcrCheck
                              ? 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                          }`}
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          <span>
                            Teks Tersedia ({doc.totalPages || 0} hal • {doc.textQuality || 'Teks Native'})
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          <FileText className="w-3.5 h-3.5 text-slate-400" />
                          <span>Teks belum diunggah</span>
                        </span>
                      )}

                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {doc.diverifikasiOleh && doc.tanggalVerifikasi
                          ? `Diverifikasi: ${doc.diverifikasiOleh} (${new Date(doc.tanggalVerifikasi).toLocaleDateString('id-ID')})`
                          : 'Belum diverifikasi Administrator'}
                      </p>
                    </div>
                  </div>

                  {/* Relevance modules & actions row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10px] font-semibold text-slate-400 uppercase mr-1">Relevansi:</span>
                      {(doc.relevansi || []).map((tag) => (
                        <span
                          key={tag}
                          className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-medium text-slate-700 dark:text-slate-300"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {doc.tautanSumberResmi && (
                        <a
                          href={doc.tautanSumberResmi}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-sky-400 transition"
                        >
                          <span>Sumber Resmi</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => void openDetailModal(doc)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-100 transition cursor-pointer"
                      >
                        <BookOpen className="w-3 h-3" />
                        <span>Detail & Cek Isi</span>
                      </button>

                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => openUploadModal(doc)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-800 dark:text-slate-100 hover:border-sky-500 transition cursor-pointer"
                          >
                            <Upload className="w-3 h-3 text-sky-600" />
                            <span>Unggah PDF</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openVerifyModal(doc)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 transition cursor-pointer"
                          >
                            <ShieldCheck className="w-3 h-3" />
                            <span>Verifikasi</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditModal(doc)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] text-slate-600 dark:text-slate-300 hover:text-slate-900 transition cursor-pointer"
                            title="Edit Metadata"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleDeleteReg(doc)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-800 text-[11px] text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                            title="Hapus Dokumen"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* DETAIL & PAGE TEXT INSPECTOR MODAL */}
      {detailDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-200">
                    {detailDoc.jenis}
                  </span>
                  <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${statusBadgeClass(detailDoc.status)}`}>
                    {detailDoc.status}
                  </span>
                  {detailDoc.isLicensedDoc && (
                    <span className="px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold">
                      Dokumen Berlisensi — Tidak Diunduh Bebas
                    </span>
                  )}
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {detailDoc.judulResmi}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailDoc(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {/* Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30">
                <div>
                  <span className="text-slate-500 block">Nomor Dokumen</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{detailDoc.nomor}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Tahun & Edisi/Amandemen</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {detailDoc.tahun} • {detailDoc.edisiAmandemen}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Penerbit</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{detailDoc.penerbit}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Verifikasi Administrator</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {detailDoc.diverifikasiOleh
                      ? `${detailDoc.diverifikasiOleh} (${detailDoc.tanggalVerifikasi ? new Date(detailDoc.tanggalVerifikasi).toLocaleString('id-ID') : '-'})`
                      : 'Belum diverifikasi'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Berkas & Hash SHA-256</span>
                  <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 break-all">
                    {detailDoc.berkasPdf?.fileName
                      ? `${detailDoc.berkasPdf.fileName} (${detailDoc.totalPages || 0} hal) • ${detailDoc.hashBerkas || '-'}`
                      : 'Belum ada PDF diunggah'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Pengunggah & Tautan Resmi</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">{detailDoc.pengunggah || '-'}</span>
                    {detailDoc.tautanSumberResmi && (
                      <a
                        href={detailDoc.tautanSumberResmi}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300 underline"
                      >
                        Buka Tautan Resmi <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
                {detailDoc.catatan && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-500 block">Catatan</span>
                    <span className="text-slate-800 dark:text-slate-200">{detailDoc.catatan}</span>
                  </div>
                )}
              </div>

              {detailDoc.isLicensedDoc && (
                <div className="rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 p-3 text-indigo-900 dark:text-indigo-200 flex items-start gap-2">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                  <p>
                    Dokumen berlisensi internasional tidak disediakan untuk unduhan berkas PDF bebas. Pengguna masuk hanya dapat menelusuri indeks halaman dan membaca ringkasan atau kutipan singkat yang terverifikasi.
                  </p>
                </div>
              )}

              {/* Indexed Page Texts */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-sky-600" />
                    Teks Terindeks Per Halaman ({detailDoc.totalChunks || detailChunks.length} bagian)
                  </h4>
                  {highlightPage && (
                    <span className="px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-900 text-sky-800 dark:text-sky-200 font-semibold">
                      Menyorot Halaman {highlightPage}
                    </span>
                  )}
                </div>

                {detailDoc.textStatus !== 'Tersedia' ? (
                  <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200">
                    Dokumen ada di daftar pustaka, tetapi teksnya belum diunggah, sehingga isinya belum dapat dikutip oleh AI.
                  </div>
                ) : isLoadingChunks ? (
                  <div className="py-6 flex items-center justify-center gap-2 text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Memuat teks terindeks...</span>
                  </div>
                ) : detailChunks.length === 0 ? (
                  <p className="text-slate-500 italic">Tidak ada potongan teks ditemukan.</p>
                ) : (
                  <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                    {detailChunks.map((chunk) => {
                      const isHighlighted = highlightPage === chunk.pageNumber;
                      return (
                        <div
                          key={chunk.id}
                          className={`p-3 rounded-lg border space-y-1.5 ${
                            isHighlighted
                              ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/40 ring-2 ring-sky-300 dark:ring-sky-700'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/50'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-sky-700 dark:text-sky-300">
                              Halaman {chunk.pageNumber} {chunk.sectionTitle ? `• ${chunk.sectionTitle}` : ''}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {chunk.textQuality} • {chunk.charCount} karakter
                            </span>
                          </div>
                          {chunk.clauseRefs && chunk.clauseRefs.length > 0 && (
                            <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              Pasal/Klausul terbaca: {chunk.clauseRefs.join(', ')}
                            </p>
                          )}
                          <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                            {chunk.text}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Revision & Audit History for this doc */}
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <History className="w-4 h-4 text-slate-500" />
                  Riwayat Perubahan Dokumen
                </h4>
                {(detailDoc.revisionHistory || []).length === 0 ? (
                  <p className="text-slate-500 italic">Belum ada riwayat perubahan.</p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {(detailDoc.revisionHistory || []).map((rev) => (
                      <div
                        key={rev.id}
                        className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 flex flex-wrap justify-between gap-2"
                      >
                        <div>
                          <span className="font-bold text-slate-800 dark:text-slate-100">[{rev.action}]</span>{' '}
                          <span className="text-slate-700 dark:text-slate-300">{rev.summary}</span>
                        </div>
                        <span className="text-[11px] text-slate-500 font-mono">
                          {rev.editedBy} • {new Date(rev.editedAt).toLocaleString('id-ID')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ADMIN: CREATE / EDIT METADATA MODAL */}
      {editModalOpen && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-5">
          <form
            onSubmit={handleSaveMetadata}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingDoc ? 'Edit Metadata Regulasi' : 'Tambah Dokumen ke Pustaka Regulasi'}
              </h3>
              <button type="button" onClick={() => setEditModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Jenis Regulasi *</label>
                  <select
                    value={formState.jenis || 'Nasional'}
                    onChange={(e) => {
                      const nextJenis = e.target.value as RegulationType;
                      setFormState({
                        ...formState,
                        jenis: nextJenis,
                        isLicensedDoc: nextJenis === 'Internasional' ? true : formState.isLicensedDoc
                      });
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Internasional">Internasional</option>
                    <option value="Nasional">Nasional</option>
                    <option value="Internal">Internal</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Tahun *</label>
                  <input
                    type="text"
                    required
                    value={formState.tahun || ''}
                    onChange={(e) => setFormState({ ...formState, tahun: e.target.value })}
                    placeholder="cth: 2024 atau [ISI]"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Judul Resmi *</label>
                <input
                  type="text"
                  required
                  value={formState.judulResmi || ''}
                  onChange={(e) => setFormState({ ...formState, judulResmi: e.target.value })}
                  placeholder="Nama resmi dokumen peraturan/standar..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Nomor Dokumen *</label>
                  <input
                    type="text"
                    required
                    value={formState.nomor || ''}
                    onChange={(e) => setFormState({ ...formState, nomor: e.target.value })}
                    placeholder="cth: Doc 9137 Part 3 / UU No. 1 Tahun 2009"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Edisi / Amandemen *</label>
                  <input
                    type="text"
                    required
                    value={formState.edisiAmandemen || ''}
                    onChange={(e) => setFormState({ ...formState, edisiAmandemen: e.target.value })}
                    placeholder="cth: Fifth Edition (2020)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Penerbit / Otoritas *</label>
                <input
                  type="text"
                  required
                  value={formState.penerbit || ''}
                  onChange={(e) => setFormState({ ...formState, penerbit: e.target.value })}
                  placeholder="cth: ICAO / Kementerian Perhubungan RI / PT Angkasa Pura Indonesia"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Relevansi Modul</label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_MODULES.map((tag) => {
                    const active = (formState.relevansi || []).includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleModuleTag(tag)}
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition ${
                          active
                            ? 'bg-sky-600 border-sky-600 text-white'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Tautan Sumber Resmi</label>
                <input
                  type="url"
                  value={formState.tautanSumberResmi || ''}
                  onChange={(e) => setFormState({ ...formState, tautanSumberResmi: e.target.value })}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Digantikan Oleh (Opsional)</label>
                <input
                  type="text"
                  value={formState.digantikanOleh || ''}
                  onChange={(e) => setFormState({ ...formState, digantikanOleh: e.target.value })}
                  placeholder="Judul/nomor dokumen pengganti bila Diubah atau Dicabut"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Catatan</label>
                <textarea
                  rows={2}
                  value={formState.catatan || ''}
                  onChange={(e) => setFormState({ ...formState, catatan: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(formState.isLicensedDoc)}
                  onChange={(e) => setFormState({ ...formState, isLicensedDoc: e.target.checked })}
                />
                <span>Dokumen berlisensi (tidak diizinkan untuk unduhan bebas PDF; hanya sitasi singkat & indeks internal)</span>
              </label>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingMeta}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isSavingMeta && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan Metadata</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ADMIN: VERIFY MODAL */}
      {verifyDocTarget && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-5">
          <form
            onSubmit={handleConfirmVerify}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Verifikasi Status Regulasi
              </h3>
              <button type="button" onClick={() => setVerifyDocTarget(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <p className="font-bold text-slate-900 dark:text-white">{verifyDocTarget.judulResmi}</p>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Status Keberlakuan</label>
                <select
                  value={verifyStatus}
                  onChange={(e) => setVerifyStatus(e.target.value as RegulationStatus)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Berlaku">Berlaku</option>
                  <option value="Diubah">Diubah</option>
                  <option value="Dicabut">Dicabut</option>
                  <option value="Perlu dicek">Perlu dicek (kosongkan stempel verifikasi)</option>
                </select>
              </div>

              {(verifyStatus === 'Diubah' || verifyStatus === 'Dicabut') && (
                <div className="space-y-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Digantikan / Diubah Oleh (Pilih dari Katalog atau Tulis Manual)
                  </label>
                  <select
                    value={verifyReplacedById}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setVerifyReplacedById(nextId);
                      const target = regulations.find((r) => r.id === nextId);
                      if (target) setVerifyReplacedBy(`${target.judulResmi} (${target.edisiAmandemen})`);
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">-- Pilih dokumen pengganti di pustaka (opsional) --</option>
                    {regulations
                      .filter((r) => r.id !== verifyDocTarget.id)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.judulResmi} ({r.nomor})
                        </option>
                      ))}
                  </select>
                  <input
                    type="text"
                    value={verifyReplacedBy}
                    onChange={(e) => setVerifyReplacedBy(e.target.value)}
                    placeholder="Keterangan dokumen pengganti..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Catatan Verifikasi</label>
                <textarea
                  rows={3}
                  value={verifyNote}
                  onChange={(e) => setVerifyNote(e.target.value)}
                  placeholder="Catatan sumber resmi, nomor edisi/amandemen yang dicek..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setVerifyDocTarget(null)} className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer">
                Batal
              </button>
              <button
                type="submit"
                disabled={isVerifying}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isVerifying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan Verifikasi</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ADMIN: UPLOAD PDF & OCR EXTRACT MODAL */}
      {uploadTarget && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-5">
          <form
            onSubmit={handleUploadPdf}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Upload className="w-4 h-4 text-sky-600" />
                Unggah & Ekstrak Teks PDF Regulasi
              </h3>
              <button type="button" onClick={() => !isUploadingPdf && setUploadTarget(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <p className="font-bold text-slate-900 dark:text-white">{uploadTarget.judulResmi}</p>
              <p className="text-slate-600 dark:text-slate-400">
                Sistem akan mengekstrak teks per halaman, memisahkan per bab/pasal, menghitung hash SHA-256 untuk deteksi duplikat, dan mengindeksnya agar dapat dikutip beserta edisi dan nomor halaman.
              </p>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Pilih Berkas PDF (maks. 25 MB)
                </label>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  required
                  disabled={isUploadingPdf}
                  onChange={(e) => setSelectedPdfFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-700 dark:text-slate-200 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 file:bg-slate-50 file:text-xs file:font-semibold hover:file:bg-slate-100"
                />
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowOcrFallback}
                  disabled={isUploadingPdf}
                  onChange={(e) => setAllowOcrFallback(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Aktifkan OCR otomatis untuk halaman PDF hasil pindai (hasil OCR akan diberi penanda <strong>“OCR Pindai (Perlu Cek)”</strong>).
                </span>
              </label>

              {uploadProgress && (
                <div className="p-3 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 text-sky-800 dark:text-sky-200 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>{uploadProgress}</span>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                disabled={isUploadingPdf}
                onClick={() => setUploadTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isUploadingPdf || !selectedPdfFile}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isUploadingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                <span>Proses & Indeks PDF</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ADMIN: STALE VERIFICATION CONFIG MODAL */}
      {configModalOpen && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-5">
          <form
            onSubmit={handleSaveConfig}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Pengaturan Kedaluwarsa Verifikasi Regulasi
              </h3>
              <button type="button" onClick={() => setConfigModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600 dark:text-slate-400">
                Jika tanggal verifikasi dokumen melebihi batas bulan di bawah ini, sistem akan menampilkan peringatan pada Tanya Regulasi dan daftar rujukan agar Administrator meninjau ulang keberlakuan dokumen.
              </p>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Batas Umur Verifikasi (Bulan, 1–120)
                </label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  required
                  value={staleMonthsInput}
                  onChange={(e) => setStaleMonthsInput(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setConfigModalOpen(false)} className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer">
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingConfig}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isSavingConfig && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
