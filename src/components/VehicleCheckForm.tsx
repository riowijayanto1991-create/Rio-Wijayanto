import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileCheck2,
  Fuel,
  Gauge,
  History,
  MessageCircle,
  RotateCcw,
  Save,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Truck,
  UserCheck,
  Wrench
} from 'lucide-react';
import {
  CheckItemStatus,
  VehicleCheckReport
} from '../types';
import { DailyMasterConfig } from '../types/dailyReport';
import { cloneDefaultDailyMasterConfig } from '../config/defaultDailyMasterConfig';
import { DocumentationUpload } from './DocumentationUpload';
import { buildVehiclePdfFile, exportVehiclePDF } from '../utils/pdfExport';
import { generateSequentialReportNumber } from '../utils/reportNumberGenerator';
import { useAuth } from '../context/AuthContext';
import { getUserDraftStorageKey } from '../utils/offlineSyncQueue';
import {
  ALL_VEHICLE_CHECKLIST_ITEMS,
  VEHICLE_INVENTARIS_ITEMS,
  VEHICLE_KELAYAKAN_ITEMS,
  VEHICLE_SHIFT_OPTIONS,
  VEHICLE_STATUS_CHOICES,
  VehicleChecklistFieldKey,
  buildAutoVehicleNotes,
  buildVehicleRevisionEntry,
  computeVehicleWarnings,
  createBlankVehicleCheckReport,
  evaluateVehicleServiceability,
  extractDateYMDFromReport,
  formatFuelDisplay,
  formatVehicleCheckWhatsApp,
  formatVehicleTimeSingleWib,
  fuelPercentToLegacyLevel,
  getSupervisorLeadCandidates,
  isItemGood,
  normalizeCheckItemStatusForForm,
  normalizeVehicleShiftForForm,
  resolveFuelPercent,
  resolveVehicleFromMaster,
  syncVehicleReportDateFields,
  validateVehicleCheckReport
} from '../utils/vehicleCheckEngine';
import { formatDailyIndonesianDate } from '../utils/dailyReportCalculator';

interface VehicleCheckFormProps {
  onSave?: (report: VehicleCheckReport) => Promise<boolean | void> | boolean | void;
  onSaveReport?: (report: VehicleCheckReport) => Promise<boolean | void> | boolean | void;
  onCancel?: () => void;
  onCancelEdit?: () => void;
  initialData?: VehicleCheckReport | null;
  isEditMode?: boolean;
  onOpenBroadcast?: (report: VehicleCheckReport) => void;
  onNavigateToHistory?: () => void;
  onOpenDutyRoster?: () => void;
  existingReports?: VehicleCheckReport[];
  masterConfig?: DailyMasterConfig;
}

function hydrateInitialVehicleReport(
  initialData: VehicleCheckReport | null | undefined,
  existingReports: VehicleCheckReport[],
  masterConfig: DailyMasterConfig
): VehicleCheckReport {
  if (!initialData) {
    const num = generateSequentialReportNumber('VEH', existingReports, new Date().toISOString());
    return createBlankVehicleCheckReport(num);
  }

  const ymd = extractDateYMDFromReport(initialData);
  const dateFields = ymd
    ? syncVehicleReportDateFields(ymd)
    : {
        tanggal: initialData.tanggal || '',
        hari: initialData.hari || '',
        hariTanggal: initialData.hariTanggal || ''
      };
  const bbm = resolveFuelPercent({ bbmPersen: initialData.bbmPersen, levelBBM: initialData.levelBBM });
  const matchedVeh = resolveVehicleFromMaster(
    masterConfig.kendaraan,
    initialData.kendaraanId || initialData.nomorLambung
  );

  const normalizedItems: Partial<VehicleCheckReport> = {};
  for (const def of ALL_VEHICLE_CHECKLIST_ITEMS) {
    normalizedItems[def.key] = normalizeCheckItemStatusForForm(initialData[def.key]);
  }

  return {
    ...createBlankVehicleCheckReport(initialData.reportNumber),
    ...initialData,
    ...dateFields,
    ...normalizedItems,
    dinas: normalizeVehicleShiftForForm(initialData.dinas) || initialData.dinas || '',
    waktuPengecekan: String(initialData.waktuPengecekan || '').replace(/\s*WIB\s*/gi, '').trim(),
    kendaraanId: initialData.kendaraanId || matchedVeh?.id || '',
    nomorLambung: initialData.nomorLambung || matchedVeh?.kode || '',
    platNomor: initialData.platNomor || matchedVeh?.platNomor || '',
    merkModel: (initialData.merkModel || matchedVeh?.merkTipe || '').trim(),
    odometerKM:
      initialData.odometerKM !== null && initialData.odometerKM !== undefined
        ? Number(initialData.odometerKM)
        : null,
    bbmPersen: bbm,
    levelBBM: bbm !== null ? fuelPercentToLegacyLevel(bbm) : initialData.levelBBM || '',
    amunisiFlareButir:
      initialData.amunisiFlareButir !== null && initialData.amunisiFlareButir !== undefined
        ? Number(initialData.amunisiFlareButir)
        : null,
    itemKeterangan: { ...(initialData.itemKeterangan || {}) },
    fotos: Array.isArray(initialData.fotos) ? initialData.fotos : [],
    alasanRevisi: ''
  };
}

export const VehicleCheckForm: React.FC<VehicleCheckFormProps> = ({
  onSave,
  onSaveReport,
  onCancel,
  onCancelEdit,
  initialData,
  isEditMode = false,
  onOpenBroadcast,
  onNavigateToHistory,
  existingReports = [],
  masterConfig: propMasterConfig
}) => {
  const { user } = useAuth();
  const masterConfig = useMemo(
    () => propMasterConfig || cloneDefaultDailyMasterConfig(),
    [propMasterConfig]
  );

  const isRevisingFinal = Boolean(isEditMode && initialData && !initialData.isDraft);
  const draftStorageKey = useMemo(() => getUserDraftStorageKey(user?.id, 'vehicle'), [user?.id]);

  const [subTab, setSubTab] = useState<'form' | 'history'>('form');
  const [vehicleHistoryFilter, setVehicleHistoryFilter] = useState<string>('ALL');

  const [formState, setFormState] = useState<VehicleCheckReport>(() =>
    hydrateInitialVehicleReport(initialData, existingReports, masterConfig)
  );
  const [showErrors, setShowErrors] = useState(false);
  const [confirmMarkAllGood, setConfirmMarkAllGood] = useState(false);
  const [savedReport, setSavedReport] = useState<VehicleCheckReport | null>(null);
  const [draftSavedReport, setDraftSavedReport] = useState<VehicleCheckReport | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copiedWa, setCopiedWa] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);

  // Restore local draft when creating new (not editing)
  useEffect(() => {
    if (initialData || isEditMode) return;
    try {
      const raw = localStorage.getItem(draftStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as VehicleCheckReport;
        if (parsed && typeof parsed === 'object') {
          setFormState((prev) => ({
            ...prev,
            ...parsed,
            reportNumber: generateSequentialReportNumber(
              'VEH',
              existingReports,
              parsed.tanggal || prev.createdAt
            )
          }));
          setDraftRestored(true);
        }
      }
    } catch {
      // ignore invalid storage
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftStorageKey]);

  // Sync when initialData changes
  useEffect(() => {
    if (initialData) {
      setFormState(hydrateInitialVehicleReport(initialData, existingReports, masterConfig));
      setSavedReport(null);
      setShowErrors(false);
      setSubTab('form');
    }
  }, [initialData, existingReports, masterConfig]);

  // Update sequential doc number when creating new and tanggal changes
  useEffect(() => {
    if (initialData || isEditMode) return;
    const baseDate = formState.tanggal ? `${formState.tanggal}T08:00:00+07:00` : formState.createdAt;
    const nextNum = generateSequentialReportNumber('VEH', existingReports, baseDate);
    setFormState((prev) => (prev.reportNumber === nextNum ? prev : { ...prev, reportNumber: nextNum }));
  }, [formState.tanggal, formState.createdAt, existingReports, initialData, isEditMode]);

  // Auto-save local draft while typing a new report
  useEffect(() => {
    if (initialData || isEditMode || savedReport) return;
    try {
      localStorage.setItem(draftStorageKey, JSON.stringify(formState));
    } catch {
      // ignore storage quota
    }
  }, [formState, draftStorageKey, initialData, isEditMode, savedReport]);

  const activeVehicles = useMemo(
    () => (masterConfig.kendaraan || []).filter((v) => v.aktif),
    [masterConfig.kendaraan]
  );
  const activePleton = useMemo(
    () => (masterConfig.pleton || []).filter((p) => p.aktif),
    [masterConfig.pleton]
  );
  const activePersonel = useMemo(
    () => (masterConfig.personel || []).filter((p) => p.aktif),
    [masterConfig.personel]
  );
  const supervisorCandidates = useMemo(
    () => getSupervisorLeadCandidates(masterConfig),
    [masterConfig]
  );

  const serviceabilityEval = useMemo(
    () => evaluateVehicleServiceability(formState),
    [formState]
  );

  const warnings = useMemo(
    () => computeVehicleWarnings(formState, existingReports),
    [formState, existingReports]
  );

  const validation = useMemo(
    () =>
      validateVehicleCheckReport(formState, 'final', existingReports, {
        requireRevisionReason: isRevisingFinal
      }),
    [formState, existingReports, isRevisingFinal]
  );

  const draftValidation = useMemo(
    () => validateVehicleCheckReport(formState, 'draft', existingReports),
    [formState, existingReports]
  );

  const filteredVehicleHistory = useMemo(() => {
    const sorted = [...(existingReports || [])].sort((a, b) => {
      const da = extractDateYMDFromReport(a) || a.createdAt || '';
      const db = extractDateYMDFromReport(b) || b.createdAt || '';
      return db.localeCompare(da) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
    if (vehicleHistoryFilter === 'ALL') return sorted;
    return sorted.filter(
      (r) => String(r.nomorLambung || '').trim().toLowerCase() === vehicleHistoryFilter.toLowerCase()
    );
  }, [existingReports, vehicleHistoryFilter]);

  const handleDateChange = (tanggal: string) => {
    const synced = syncVehicleReportDateFields(tanggal);
    setFormState((prev) => ({
      ...prev,
      tanggal: synced.tanggal || tanggal,
      hari: synced.hari,
      hariTanggal: synced.hariTanggal || tanggal
    }));
  };

  const handleSelectVehicle = (vehicleIdOrCode: string) => {
    const found = resolveVehicleFromMaster(activeVehicles, vehicleIdOrCode);
    if (!found) {
      setFormState((prev) => ({
        ...prev,
        kendaraanId: '',
        nomorLambung: '',
        platNomor: '',
        merkModel: ''
      }));
      return;
    }
    setFormState((prev) => ({
      ...prev,
      kendaraanId: found.id,
      nomorLambung: found.kode,
      platNomor: found.platNomor,
      // Only take merkTipe explicitly set by Admin in Master Data; NEVER auto-fill a default brand/model
      merkModel: (found.merkTipe || '').trim()
    }));
  };

  const handleFuelPercentChange = (raw: string) => {
    if (raw === '') {
      setFormState((prev) => ({ ...prev, bbmPersen: null, levelBBM: '' }));
      return;
    }
    const num = Math.max(0, Math.min(100, Math.round(Number(raw))));
    setFormState((prev) => ({
      ...prev,
      bbmPersen: Number.isFinite(num) ? num : null,
      levelBBM: Number.isFinite(num) ? fuelPercentToLegacyLevel(num) : ''
    }));
  };

  const handleItemStatusChange = (key: VehicleChecklistFieldKey, status: CheckItemStatus) => {
    setFormState((prev) => ({
      ...prev,
      [key]: prev[key] === status ? '' : status
    }));
  };

  const handleItemKeteranganChange = (key: string, value: string) => {
    setFormState((prev) => ({
      ...prev,
      itemKeterangan: {
        ...(prev.itemKeterangan || {}),
        [key]: value
      }
    }));
  };

  const handleConfirmMarkAllGood = () => {
    setFormState((prev) => {
      const next = { ...prev };
      for (const def of ALL_VEHICLE_CHECKLIST_ITEMS) {
        (next as Record<string, unknown>)[def.key] = 'Baik';
      }
      return next;
    });
    setConfirmMarkAllGood(false);
  };

  const handleApplyAutoNotes = () => {
    const auto = buildAutoVehicleNotes(formState, warnings);
    setFormState((prev) => ({
      ...prev,
      catatanKerusakanKendala: auto.defaultDamageNote,
      catatanSerahTerima: auto.defaultHandoverNote
    }));
  };

  const handleResetBlank = () => {
    const nextNum = generateSequentialReportNumber('VEH', existingReports, new Date().toISOString());
    setFormState(createBlankVehicleCheckReport(nextNum));
    setShowErrors(false);
    setConfirmMarkAllGood(false);
    setSavedReport(null);
    setDraftRestored(false);
    try {
      localStorage.removeItem(draftStorageKey);
    } catch {
      // ignore
    }
  };

  const buildPayload = (asDraft: boolean): VehicleCheckReport => {
    const evalNow = evaluateVehicleServiceability(formState);
    const autoNotes = buildAutoVehicleNotes(formState, warnings);
    const dateFallback = formState.tanggal
      ? syncVehicleReportDateFields(formState.tanggal)
      : { tanggal: '', hari: '', hariTanggal: formState.hariTanggal || (asDraft ? 'Draf' : '') };
    const bbm = resolveFuelPercent({ bbmPersen: formState.bbmPersen, levelBBM: formState.levelBBM });
    const nowIso = new Date().toISOString();

    const base: VehicleCheckReport = {
      ...formState,
      tanggal: dateFallback.tanggal,
      hari: dateFallback.hari,
      hariTanggal: dateFallback.hariTanggal || (asDraft ? 'Draf' : '-'),
      waktuPengecekan: String(formState.waktuPengecekan || '').replace(/\s*WIB\s*/gi, '').trim(),
      bbmPersen: bbm,
      levelBBM: bbm !== null ? fuelPercentToLegacyLevel(bbm) : formState.levelBBM || '',
      statusKelayakan: evalNow.status,
      temuanKritis: evalNow.criticalFindings.map((f) => `${f.label}: ${f.status}${f.keterangan ? ` (${f.keterangan})` : ''}`),
      temuanNonKritis: evalNow.nonCriticalFindings.map((f) => `${f.label}: ${f.status}${f.keterangan ? ` (${f.keterangan})` : ''}`),
      catatanKerusakanKendala: asDraft
        ? formState.catatanKerusakanKendala
        : formState.catatanKerusakanKendala.trim() || autoNotes.defaultDamageNote,
      catatanSerahTerima: asDraft
        ? formState.catatanSerahTerima
        : formState.catatanSerahTerima.trim() || autoNotes.defaultHandoverNote,
      isDraft: asDraft,
      isFinal: !asDraft,
      finalizedAt: !asDraft ? formState.finalizedAt || nowIso : formState.finalizedAt,
      updatedAt: nowIso
    };

    if (!asDraft && isRevisingFinal && initialData) {
      const revEntry = buildVehicleRevisionEntry(
        initialData,
        base,
        user?.fullName || user?.email || 'Petugas WHU',
        user?.email,
        formState.alasanRevisi || 'Revisi dokumen final'
      );
      base.revisionNumber = revEntry.revisionNumber;
      base.revisionHistory = [...(initialData.revisionHistory || []), revEntry];
      base.alasanRevisi = revEntry.reason;
    }

    return base;
  };

  const persistReport = async (asDraft: boolean) => {
    if (isSaving) return;
    setSaveError(null);
    setDraftSavedReport(null);

    if (asDraft) {
      if (isRevisingFinal) return;
      if (!draftValidation.isValid) {
        setShowErrors(true);
        return;
      }
    } else {
      if (!validation.isValid) {
        setShowErrors(true);
        return;
      }
    }

    setIsSaving(true);
    try {
      const payload = buildPayload(asDraft);
      const handler = onSaveReport || onSave;
      const result = handler ? await handler(payload) : true;
      if (result === false) {
        setSaveError('Berita Acara Kendaraan gagal disimpan ke server. Periksa ukuran foto atau izin akun Anda lalu coba lagi.');
        return;
      }

      try {
        localStorage.removeItem(draftStorageKey);
      } catch {
        // ignore
      }

      if (asDraft) {
        setDraftSavedReport(payload);
      } else {
        setSavedReport(payload);
      }
      setShowErrors(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan Berita Acara Kendaraan.');
    } finally {
      setIsSaving(false);
    }
  };

  const activePreviewObj = savedReport || formState;
  const whatsappPlainText = useMemo(
    () => formatVehicleCheckWhatsApp(activePreviewObj, { withPdfAttachment: false }),
    [activePreviewObj]
  );
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(whatsappPlainText)}`;

  const handleCopyWhatsApp = async () => {
    try {
      await navigator.clipboard.writeText(whatsappPlainText);
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 2500);
    } catch {
      setShareFeedback('Gagal menyalin otomatis. Gunakan teks pratinjau.');
    }
  };

  const handleSharePdfAndText = async (targetReport: VehicleCheckReport) => {
    setShareFeedback(null);
    try {
      const pdfFile = buildVehiclePdfFile(targetReport);
      const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
      if (typeof nav.share === 'function' && nav.canShare?.({ files: [pdfFile] })) {
        await nav.share({
          title: `Berita Acara Kendaraan ${targetReport.reportNumber}`,
          text: formatVehicleCheckWhatsApp(targetReport, { withPdfAttachment: true }),
          files: [pdfFile]
        });
        return;
      }
      setShareFeedback('Perangkat tidak mendukung lampiran file langsung via Web Share. Unduh PDF lalu kirim manual di WhatsApp.');
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setShareFeedback('Gagal membuka menu berbagi perangkat.');
      }
    }
  };

  const inputErrClass = (errKey: string) =>
    showErrors && validation.errors[errKey]
      ? 'border-rose-500 ring-2 ring-rose-500/20'
      : 'border-slate-300 dark:border-slate-700';

  const selectedMasterVehicle = resolveVehicleFromMaster(
    activeVehicles,
    formState.kendaraanId || formState.nomorLambung
  );

  const selectedCount = ALL_VEHICLE_CHECKLIST_ITEMS.filter(
    (def) => String(formState[def.key] || '').trim().length > 0
  ).length;

  return (
    <div className="max-w-3xl mx-auto pb-28 sm:pb-12 space-y-4">
      {/* Header & Top Navigation */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Truck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-tight">
                Berita Acara Pengecekan Kendaraan Operasional WHU
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                WHU · ARFF Division · Bandara Soekarno-Hatta (CGK/WIII)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-xs font-bold text-slate-800 dark:text-slate-100">
              {formState.reportNumber}
            </span>
          </div>
        </div>

        {/* Sub-Tabs: Formulir vs Riwayat per Kendaraan */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => setSubTab('form')}
            className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 border transition cursor-pointer ${
              subTab === 'form'
                ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                : 'bg-slate-50 dark:bg-slate-950/40 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800'
            }`}
          >
            <FileCheck2 className="w-4 h-4" />
            <span>{isRevisingFinal ? 'Revisi Dokumen' : isEditMode ? 'Edit Draf' : 'Formulir Cek'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 border transition cursor-pointer ${
              subTab === 'history'
                ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                : 'bg-slate-50 dark:bg-slate-950/40 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800'
            }`}
          >
            <History className="w-4 h-4" />
            <span className="tabular-nums">Riwayat Kendaraan ({existingReports.length})</span>
          </button>
        </div>
      </div>

      {/* ====================================================================
          SUB-TAB 2: RIWAYAT PER KENDARAAN (BST 1, BST 2, ...)
         ==================================================================== */}
      {subTab === 'history' && (
        <div className="space-y-3">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-center gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setVehicleHistoryFilter('ALL')}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold border cursor-pointer whitespace-nowrap ${
                vehicleHistoryFilter === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              Semua ({existingReports.length})
            </button>
            {activeVehicles.map((v) => {
              const cnt = existingReports.filter(
                (r) => String(r.nomorLambung || '').toLowerCase() === v.kode.toLowerCase()
              ).length;
              const active = vehicleHistoryFilter.toLowerCase() === v.kode.toLowerCase();
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setVehicleHistoryFilter(v.kode)}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold border cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {v.kode} ({cnt})
                </button>
              );
            })}
          </div>

          {filteredVehicleHistory.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
              Belum ada catatan pengecekan kendaraan{vehicleHistoryFilter !== 'ALL' ? ` untuk ${vehicleHistoryFilter}` : ''}.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredVehicleHistory.map((item) => {
                const evalRes = evaluateVehicleServiceability(item);
                const isUnserv = evalRes.status === 'TIDAK SIAP OPERASI (UNSERVICEABLE)';
                const ymd = extractDateYMDFromReport(item);
                const dateLabel = ymd ? formatDailyIndonesianDate(ymd) : item.hariTanggal || '-';
                return (
                  <div
                    key={item.id}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-extrabold text-slate-900 dark:text-white">
                            {item.reportNumber}
                          </span>
                          {item.isDraft ? (
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-bold">
                              DRAF
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 text-[10px] font-bold">
                              FINAL
                            </span>
                          )}
                          {item.revisionNumber && item.revisionNumber > 0 ? (
                            <span className="px-2 py-0.5 rounded-md bg-sky-100 text-sky-900 text-[10px] font-bold">
                              Rev-{item.revisionNumber}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                          {dateLabel} · {formatVehicleTimeSingleWib(item.waktuPengecekan)} · {item.dinas || '-'}
                        </p>
                      </div>

                      <span
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border ${
                          isUnserv
                            ? 'bg-rose-50 text-rose-800 border-rose-300'
                            : evalRes.allFindings.length > 0
                            ? 'bg-amber-50 text-amber-800 border-amber-300'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        }`}
                      >
                        {evalRes.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-slate-50 dark:bg-slate-950/40 rounded-xl p-2.5 border border-slate-100 dark:border-slate-800">
                      <div>
                        <span className="block text-[10px] text-slate-500">Armada</span>
                        <strong className="text-slate-900 dark:text-white">
                          {item.nomorLambung} ({item.platNomor || '-'})
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-500">Odometer</span>
                        <strong className="font-mono text-slate-900 dark:text-white">
                          {item.odometerKM !== null && item.odometerKM !== undefined
                            ? `${Number(item.odometerKM).toLocaleString('id-ID')} KM`
                            : '-'}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-500">BBM</span>
                        <strong className="text-slate-900 dark:text-white">{formatFuelDisplay(item)}</strong>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-500">Temuan</span>
                        <strong className="text-slate-900 dark:text-white">
                          {evalRes.allFindings.length} item
                        </strong>
                      </div>
                    </div>

                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      Serah terima: <strong>{item.petugasMenyerahkan || '-'}</strong> →{' '}
                      <strong>{item.petugasMenerima || '-'}</strong> · Mengetahui:{' '}
                      <strong>{item.supervisorLead || '-'}</strong>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => exportVehiclePDF(item)}
                        className="min-h-[40px] px-3 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSharePdfAndText(item)}
                        className="min-h-[40px] px-3 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Bagikan PDF</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setFormState(hydrateInitialVehicleReport(item, existingReports, masterConfig));
                          setSavedReport(null);
                          setSubTab('form');
                        }}
                        className="min-h-[40px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>{item.isDraft ? 'Lanjutkan Draf' : 'Muat / Revisi'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          SUB-TAB 1: FORMULIR PENGECEKAN KENDARAAN (MOBILE-FIRST)
         ==================================================================== */}
      {subTab === 'form' && (
        <div className="space-y-4">
          {draftRestored && !isEditMode && (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 p-3.5 flex items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
              <span>Draf lokal terakhir dipulihkan secara otomatis.</span>
              <button
                type="button"
                onClick={handleResetBlank}
                className="min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 font-bold cursor-pointer shrink-0"
              >
                Mulai Kosong
              </button>
            </div>
          )}

          {isRevisingFinal && (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 p-4 space-y-2">
              <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <p className="text-sm font-extrabold">
                  Mode Revisi Dokumen Final (Menuju Revisi #{(initialData?.revisionNumber || 0) + 1})
                </p>
              </div>
              <p className="text-xs text-amber-800 dark:text-amber-300">
                Dokumen final tidak dapat ditimpa diam-diam. Setiap perubahan dicatat lengkap dengan nama penyunting, waktu, dan alasan revisi.
              </p>
              <div>
                <label className="block text-xs font-bold text-amber-950 dark:text-amber-100 mb-1">
                  Alasan Revisi <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  placeholder="Jelaskan alasan revisi dokumen final ini..."
                  value={formState.alasanRevisi || ''}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, alasanRevisi: e.target.value }))
                  }
                  className={`w-full min-h-[44px] px-3 py-2 rounded-xl border bg-white dark:bg-slate-900 text-sm ${inputErrClass('alasanRevisi')}`}
                />
              </div>
            </div>
          )}

          {/* Post-Save Action Card */}
          {savedReport && (
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div>
                    <p className="text-sm font-extrabold">
                      Berita Acara {savedReport.reportNumber} Berhasil Disimpan
                    </p>
                    <p className="text-xs opacity-90">
                      Status: <strong>{savedReport.statusKelayakan}</strong> · Siap dibagikan ke WhatsApp atau PDF.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleResetBlank}
                  className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 text-xs font-bold text-emerald-900 dark:text-emerald-200 cursor-pointer shrink-0"
                >
                  Cek Baru
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={handleCopyWhatsApp}
                  className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedWa ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedWa ? 'Tersalin!' : 'Salin Teks WA'}</span>
                </button>

                <a
                  href={whatsappShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Kirim WhatsApp</span>
                </a>

                <button
                  type="button"
                  onClick={() => exportVehiclePDF(savedReport)}
                  className="min-h-[44px] px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Unduh PDF</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSharePdfAndText(savedReport)}
                  className="min-h-[44px] px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Bagikan PDF + Teks</span>
                </button>
              </div>

              {onOpenBroadcast && (
                <button
                  type="button"
                  onClick={() => onOpenBroadcast(savedReport)}
                  className="text-xs font-bold text-emerald-800 dark:text-emerald-300 underline cursor-pointer"
                >
                  Buka Panel Pratinjau Broadcast WAG Lengkap
                </button>
              )}

              {shareFeedback && (
                <p className="text-xs text-amber-800 dark:text-amber-200 font-medium">{shareFeedback}</p>
              )}
            </div>
          )}

          {/* Live Serviceability & Warnings Banner */}
          <div
            className={`rounded-2xl border p-4 space-y-2 ${
              serviceabilityEval.status === 'TIDAK SIAP OPERASI (UNSERVICEABLE)'
                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-950 dark:text-rose-100'
                : serviceabilityEval.allFindings.length > 0
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-100'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {serviceabilityEval.status === 'TIDAK SIAP OPERASI (UNSERVICEABLE)' ? (
                  <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                )}
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider opacity-75">
                    Status Kelayakan Otomatis
                  </p>
                  <p className="text-sm font-extrabold">{serviceabilityEval.status}</p>
                </div>
              </div>
              <span className="text-xs font-mono font-bold tabular-nums px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                Terisi: {selectedCount}/{ALL_VEHICLE_CHECKLIST_ITEMS.length} item
              </span>
            </div>

            {serviceabilityEval.allFindings.length > 0 && (
              <div className="text-xs space-y-1 pt-1 border-t border-current/10">
                <p className="font-bold">
                  Daftar Temuan ({serviceabilityEval.allFindings.length} item):
                </p>
                <ul className="list-disc pl-5 space-y-0.5">
                  {serviceabilityEval.allFindings.map((f) => (
                    <li key={f.key}>
                      <strong>{f.label}</strong>
                      {f.isCritical ? ' [Kritis]' : ''}: {f.status}
                      {f.keterangan ? ` — ${f.keterangan}` : ' (keterangan wajib diisi)'}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {(warnings.odometerDropWarning || warnings.lowFuelWarning) && (
              <div className="space-y-1.5 pt-1">
                {warnings.odometerDropWarning && (
                  <div className="flex items-start gap-2 rounded-xl bg-amber-100 dark:bg-amber-900/40 border border-amber-300 dark:border-amber-700 px-3 py-2 text-xs text-amber-950 dark:text-amber-100 font-semibold">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>{warnings.odometerDropWarning}</span>
                  </div>
                )}
                {warnings.lowFuelWarning && (
                  <div className="flex items-start gap-2 rounded-xl bg-rose-100 dark:bg-rose-900/40 border border-rose-300 dark:border-rose-700 px-3 py-2 text-xs text-rose-950 dark:text-rose-100 font-semibold">
                    <Fuel className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                    <span>{warnings.lowFuelWarning}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* SECTION A & B: DATA DINAS, WAKTU, PELETON */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-xs">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 text-teal-600" />
              <span>1. Data Dinas &amp; Waktu Pengecekan</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Tanggal Pengecekan <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={formState.tanggal || ''}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className={`w-full min-h-[44px] px-3 py-2 rounded-xl border bg-white dark:bg-slate-950 text-sm ${inputErrClass('tanggal')}`}
                />
                {formState.hariTanggal && (
                  <p className="text-xs text-teal-700 dark:text-teal-300 font-semibold mt-1">
                    {formState.hariTanggal}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Jam Pengecekan (WIB) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Clock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="time"
                    value={formState.waktuPengecekan || ''}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        waktuPengecekan: e.target.value.replace(/\s*WIB\s*/gi, '').trim()
                      }))
                    }
                    className={`w-full min-h-[44px] pl-9 pr-14 py-2 rounded-xl border bg-white dark:bg-slate-950 text-sm font-mono ${inputErrClass('waktuPengecekan')}`}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 pointer-events-none">
                    WIB
                  </span>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Dinas <span className="text-rose-500">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {VEHICLE_SHIFT_OPTIONS.map((opt) => {
                  const active = formState.dinas === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setFormState((prev) => ({ ...prev, dinas: opt }))}
                      className={`min-h-[46px] px-3 py-2 rounded-xl text-xs sm:text-sm font-bold border transition cursor-pointer ${
                        active
                          ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                          : showErrors && validation.errors.dinas
                          ? 'bg-rose-50/50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-rose-400'
                          : 'bg-slate-50 dark:bg-slate-950/40 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Peleton <span className="text-rose-500">*</span>
              </label>
              <select
                value={formState.pleton || ''}
                onChange={(e) => setFormState((prev) => ({ ...prev, pleton: e.target.value }))}
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl border bg-white dark:bg-slate-950 text-sm ${inputErrClass('pleton')}`}
              >
                <option value="">-- Pilih Peleton --</option>
                {activePleton.map((pl) => (
                  <option key={pl.id} value={pl.nama}>
                    {pl.nama}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* SECTION C: IDENTITAS KENDARAAN (SATU TABEL MASTER DENGAN LAPORAN HARIAN) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-xs">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Gauge className="w-4 h-4 text-teal-600" />
              <span>2. Identitas Kendaraan, Odometer &amp; BBM</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Kendaraan Operasional <span className="text-rose-500">*</span>
                </label>
                <select
                  value={selectedMasterVehicle?.id || formState.nomorLambung || ''}
                  onChange={(e) => handleSelectVehicle(e.target.value)}
                  className={`w-full min-h-[44px] px-3 py-2 rounded-xl border bg-white dark:bg-slate-950 text-sm font-bold ${inputErrClass('nomorLambung')}`}
                >
                  <option value="">-- Pilih Kendaraan (BST 1 / BST 2) --</option>
                  {activeVehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.kode} | {v.platNomor}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Nomor Polisi (Otomatis)
                </label>
                <input
                  type="text"
                  readOnly
                  value={formState.platNomor || ''}
                  placeholder="Terisi otomatis setelah memilih kendaraan"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-sm font-mono font-bold text-slate-800 dark:text-slate-200"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Merk / Tipe (Data Master Admin)
              </label>
              <input
                type="text"
                readOnly
                value={formState.merkModel || ''}
                placeholder="Belum diisi Admin di Data Master (tidak diisi otomatis)"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-sm text-slate-700 dark:text-slate-300"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Odometer (KM) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  placeholder="Masukkan angka odometer"
                  value={formState.odometerKM ?? ''}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      odometerKM: e.target.value === '' ? null : Number(e.target.value)
                    }))
                  }
                  className={`w-full min-h-[44px] px-3 py-2 rounded-xl border bg-white dark:bg-slate-950 text-sm font-mono tabular-nums ${inputErrClass('odometerKM')}`}
                />
                {warnings.previousOdometerKM !== null && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Pengecekan terakhir unit ini: {warnings.previousOdometerKM.toLocaleString('id-ID')} KM
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Level BBM (%) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  inputMode="numeric"
                  placeholder="0 – 100%"
                  value={formState.bbmPersen ?? ''}
                  onChange={(e) => handleFuelPercentChange(e.target.value)}
                  className={`w-full min-h-[44px] px-3 py-2 rounded-xl border bg-white dark:bg-slate-950 text-sm font-mono tabular-nums ${inputErrClass('bbmPersen')}`}
                />
                <div className="flex gap-1.5 mt-1.5 flex-wrap">
                  {[100, 75, 50, 25, 15].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => handleFuelPercentChange(String(pct))}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold border cursor-pointer ${
                        formState.bbmPersen === pct
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* TANDAI SEMUA BAIK (DENGAN KONFIRMASI EKSPLISIT) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                  Pengisian Cepat Checklist
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tidak ada item yang otomatis &ldquo;Baik&rdquo;. Periksa fisik lalu pilih status tiap item.
                </p>
              </div>
              {!confirmMarkAllGood ? (
                <button
                  type="button"
                  onClick={() => setConfirmMarkAllGood(true)}
                  className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  <CheckCheck className="w-4 h-4" />
                  <span>Tandai semua baik</span>
                </button>
              ) : (
                <div className="flex items-center gap-2 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 rounded-xl p-2">
                  <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    Konfirmasi tandai semua baik?
                  </span>
                  <button
                    type="button"
                    onClick={handleConfirmMarkAllGood}
                    className="min-h-[38px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Ya, Tandai
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmMarkAllGood(false)}
                    className="min-h-[38px] px-2.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* SECTION D: KELAYAKAN (10 ITEM) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                3. Kelayakan Kendaraan (10 Item)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Item bertanda <span className="text-rose-600 font-bold">Kritis</span> menentukan status TIDAK SIAP OPERASI.
              </p>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {VEHICLE_KELAYAKAN_ITEMS.map((def, idx) => {
                const currentVal = formState[def.key];
                const requiresNote = Boolean(currentVal && !isItemGood(currentVal));
                const ketVal = formState.itemKeterangan?.[def.key] || '';
                const hasSelectionErr = showErrors && Boolean(validation.errors[def.key]);
                const hasNoteErr = showErrors && Boolean(validation.errors[`ket_${def.key}`]);

                return (
                  <div key={def.key} className="p-3.5 sm:p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        <span>{idx + 1}. {def.label}</span>
                        {def.isCritical && (
                          <span className="ml-2 text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                            Kritis
                          </span>
                        )}
                      </div>
                      {hasSelectionErr && (
                        <span className="text-[11px] font-bold text-rose-600 shrink-0">Wajib pilih</span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {VEHICLE_STATUS_CHOICES.map((choice) => {
                        const active = currentVal === choice;
                        const activeStyle =
                          choice === 'Baik'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : choice === 'Rusak'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-amber-600 text-white border-amber-600';
                        return (
                          <button
                            key={choice}
                            type="button"
                            onClick={() => handleItemStatusChange(def.key, choice)}
                            className={`min-h-[44px] px-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                              active
                                ? activeStyle
                                : hasSelectionErr
                                ? 'bg-rose-50/40 dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-rose-400'
                                : 'bg-slate-50 dark:bg-slate-950/40 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {choice}
                          </button>
                        );
                      })}
                    </div>

                    <div>
                      <input
                        type="text"
                        placeholder={
                          requiresNote
                            ? 'Keterangan kerusakan / ketiadaan wajib diisi...'
                            : 'Keterangan (opsional jika Baik)'
                        }
                        value={ketVal}
                        onChange={(e) => handleItemKeteranganChange(def.key, e.target.value)}
                        className={`w-full min-h-[40px] px-3 py-1.5 rounded-xl border bg-white dark:bg-slate-950 text-xs ${
                          hasNoteErr
                            ? 'border-rose-500 ring-2 ring-rose-500/20'
                            : requiresNote
                            ? 'border-amber-400 dark:border-amber-700'
                            : 'border-slate-200 dark:border-slate-800'
                        }`}
                      />
                      {hasNoteErr && (
                        <p className="text-[11px] text-rose-600 font-semibold mt-1">
                          {validation.errors[`ket_${def.key}`]}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* SECTION E: INVENTARIS & PERLENGKAPAN (11 ITEM) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                4. Inventaris &amp; Perlengkapan Operasional WHU (11 Item)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Item <span className="text-rose-600 font-bold">Radio HT VHF</span> dan{' '}
                <span className="text-rose-600 font-bold">APAR</span> bersifat kritis.
              </p>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {VEHICLE_INVENTARIS_ITEMS.slice(0, 4).map((def, idx) => {
                const currentVal = formState[def.key];
                const requiresNote = Boolean(currentVal && !isItemGood(currentVal));
                const ketVal = formState.itemKeterangan?.[def.key] || '';
                const hasSelectionErr = showErrors && Boolean(validation.errors[def.key]);
                const hasNoteErr = showErrors && Boolean(validation.errors[`ket_${def.key}`]);

                return (
                  <div key={def.key} className="p-3.5 sm:p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        <span>{idx + 1}. {def.label}</span>
                        {def.isCritical && (
                          <span className="ml-2 text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                            Kritis
                          </span>
                        )}
                      </div>
                      {hasSelectionErr && (
                        <span className="text-[11px] font-bold text-rose-600 shrink-0">Wajib pilih</span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {VEHICLE_STATUS_CHOICES.map((choice) => {
                        const active = currentVal === choice;
                        const activeStyle =
                          choice === 'Baik'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : choice === 'Rusak'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-amber-600 text-white border-amber-600';
                        return (
                          <button
                            key={choice}
                            type="button"
                            onClick={() => handleItemStatusChange(def.key, choice)}
                            className={`min-h-[44px] px-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                              active
                                ? activeStyle
                                : hasSelectionErr
                                ? 'bg-rose-50/40 dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-rose-400'
                                : 'bg-slate-50 dark:bg-slate-950/40 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {choice}
                          </button>
                        );
                      })}
                    </div>

                    <input
                      type="text"
                      placeholder={
                        requiresNote
                          ? 'Keterangan kerusakan / ketiadaan wajib diisi...'
                          : 'Keterangan (opsional jika Baik)'
                      }
                      value={ketVal}
                      onChange={(e) => handleItemKeteranganChange(def.key, e.target.value)}
                      className={`w-full min-h-[40px] px-3 py-1.5 rounded-xl border bg-white dark:bg-slate-950 text-xs ${
                        hasNoteErr
                          ? 'border-rose-500 ring-2 ring-rose-500/20'
                          : requiresNote
                          ? 'border-amber-400 dark:border-amber-700'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    />
                    {hasNoteErr && (
                      <p className="text-[11px] text-rose-600 font-semibold">
                        {validation.errors[`ket_${def.key}`]}
                      </p>
                    )}
                  </div>
                );
              })}

              {/* Item #5: Sisa Amunisi Flare (butir) */}
              <div className="p-3.5 sm:p-4 space-y-2">
                <label className="block text-sm font-bold text-slate-900 dark:text-white">
                  5. Sisa amunisi flare (butir) <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    placeholder="Jumlah butir (isi 0 jika habis)"
                    value={formState.amunisiFlareButir ?? ''}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        amunisiFlareButir: e.target.value === '' ? null : Number(e.target.value)
                      }))
                    }
                    className={`w-full min-h-[44px] px-3 py-2 rounded-xl border bg-white dark:bg-slate-950 text-sm font-mono tabular-nums ${inputErrClass('amunisiFlareButir')}`}
                  />
                  <input
                    type="text"
                    placeholder="Keterangan amunisi flare (opsional)"
                    value={formState.itemKeterangan?.amunisiFlareButir || ''}
                    onChange={(e) => handleItemKeteranganChange('amunisiFlareButir', e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
              </div>

              {VEHICLE_INVENTARIS_ITEMS.slice(4).map((def, idx) => {
                const currentVal = formState[def.key];
                const requiresNote = Boolean(currentVal && !isItemGood(currentVal));
                const ketVal = formState.itemKeterangan?.[def.key] || '';
                const hasSelectionErr = showErrors && Boolean(validation.errors[def.key]);
                const hasNoteErr = showErrors && Boolean(validation.errors[`ket_${def.key}`]);

                return (
                  <div key={def.key} className="p-3.5 sm:p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        <span>{idx + 6}. {def.label}</span>
                        {def.isCritical && (
                          <span className="ml-2 text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                            Kritis
                          </span>
                        )}
                      </div>
                      {hasSelectionErr && (
                        <span className="text-[11px] font-bold text-rose-600 shrink-0">Wajib pilih</span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {VEHICLE_STATUS_CHOICES.map((choice) => {
                        const active = currentVal === choice;
                        const activeStyle =
                          choice === 'Baik'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : choice === 'Rusak'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-amber-600 text-white border-amber-600';
                        return (
                          <button
                            key={choice}
                            type="button"
                            onClick={() => handleItemStatusChange(def.key, choice)}
                            className={`min-h-[44px] px-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                              active
                                ? activeStyle
                                : hasSelectionErr
                                ? 'bg-rose-50/40 dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-rose-400'
                                : 'bg-slate-50 dark:bg-slate-950/40 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {choice}
                          </button>
                        );
                      })}
                    </div>

                    <input
                      type="text"
                      placeholder={
                        requiresNote
                          ? 'Keterangan kerusakan / ketiadaan wajib diisi...'
                          : 'Keterangan (opsional jika Baik)'
                      }
                      value={ketVal}
                      onChange={(e) => handleItemKeteranganChange(def.key, e.target.value)}
                      className={`w-full min-h-[40px] px-3 py-1.5 rounded-xl border bg-white dark:bg-slate-950 text-xs ${
                        hasNoteErr
                          ? 'border-rose-500 ring-2 ring-rose-500/20'
                          : requiresNote
                          ? 'border-amber-400 dark:border-amber-700'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    />
                    {hasNoteErr && (
                      <p className="text-[11px] text-rose-600 font-semibold">
                        {validation.errors[`ket_${def.key}`]}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* SECTION F: SERAH TERIMA, MENGETAHUI, CATATAN & FOTO */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-xs">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-teal-600" />
              <span>5. Serah Terima &amp; Catatan</span>
            </h2>

            <datalist id="whu-master-personel-list">
              {activePersonel.map((p) => (
                <option key={p.id} value={p.nama}>
                  {p.pleton}{p.jabatan ? ` - ${p.jabatan}` : ''}
                </option>
              ))}
            </datalist>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Petugas Menyerahkan <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  list="whu-master-personel-list"
                  placeholder="Pilih atau ketik nama petugas"
                  value={formState.petugasMenyerahkan || ''}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, petugasMenyerahkan: e.target.value }))
                  }
                  className={`w-full min-h-[44px] px-3 py-2 rounded-xl border bg-white dark:bg-slate-950 text-sm ${inputErrClass('petugasMenyerahkan')}`}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Petugas Menerima <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  list="whu-master-personel-list"
                  placeholder="Pilih atau ketik nama petugas"
                  value={formState.petugasMenerima || ''}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, petugasMenerima: e.target.value }))
                  }
                  className={`w-full min-h-[44px] px-3 py-2 rounded-xl border bg-white dark:bg-slate-950 text-sm ${inputErrClass('petugasMenerima')}`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Mengetahui (Supervisor / Duty Lead dari Data Master) <span className="text-rose-500">*</span>
              </label>
              <select
                value={formState.supervisorLead || ''}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, supervisorLead: e.target.value }))
                }
                className={`w-full min-h-[44px] px-3 py-2 rounded-xl border bg-white dark:bg-slate-950 text-sm ${inputErrClass('supervisorLead')}`}
              >
                <option value="">-- Pilih Supervisor / Duty Lead --</option>
                {supervisorCandidates.map((p) => (
                  <option key={p.id} value={p.nama}>
                    {p.nama}{p.jabatan ? ` (${p.jabatan})` : p.pleton ? ` (${p.pleton})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Catatan Kerusakan &amp; Khusus
              </span>
              <button
                type="button"
                onClick={handleApplyAutoNotes}
                className="min-h-[36px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Ringkas Otomatis dari Temuan
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Catatan Kerusakan / Kendala
              </label>
              <textarea
                rows={3}
                placeholder="Isi catatan kerusakan atau kendala teknis (jika ada)"
                value={formState.catatanKerusakanKendala || ''}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, catatanKerusakanKendala: e.target.value }))
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Catatan Khusus
              </label>
              <textarea
                rows={2}
                placeholder="Catatan khusus serah terima (opsional)"
                value={formState.catatanSerahTerima || ''}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, catatanSerahTerima: e.target.value }))
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <DocumentationUpload
              photos={formState.fotos || []}
              onPhotosChange={(fotos) => setFormState((prev) => ({ ...prev, fotos }))}
              keterangan={formState.keteranganDokumentasi || ''}
              onKeteranganChange={(keteranganDokumentasi) =>
                setFormState((prev) => ({ ...prev, keteranganDokumentasi }))
              }
              maxPhotos={5}
              sectionNumber="6"
              title="Foto Armada / Temuan (Opsional)"
              subtitle="Unggah maksimal 5 foto pendukung pengecekan kendaraan atau temuan kerusakan"
              themeColor="teal"
            />
          </div>

          {/* SAVE ERROR BANNER */}
          {saveError && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-500 p-4 flex items-start gap-2.5 text-xs sm:text-sm font-semibold text-rose-900 dark:text-rose-200">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <span>{saveError}</span>
            </div>
          )}

          {/* DRAFT SAVED CONFIRMATION BANNER */}
          {draftSavedReport && (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-400 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950 dark:text-amber-100">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-amber-600 shrink-0" />
                <div>
                  <p className="font-bold text-sm">Draf Pengecekan Kendaraan Tersimpan</p>
                  <p className="text-xs mt-0.5">
                    No. Dokumen: <span className="font-mono font-semibold">{draftSavedReport.reportNumber}</span> • Tersedia di Arsip Laporan
                  </p>
                </div>
              </div>
              {onNavigateToHistory && (
                <button
                  type="button"
                  onClick={onNavigateToHistory}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  Lihat di Arsip
                </button>
              )}
            </div>
          )}

          {/* VALIDATION ERRORS SUMMARY */}
          {showErrors && !validation.isValid && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 p-4 space-y-1.5 text-xs text-rose-900 dark:text-rose-200">
              <p className="font-extrabold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Lengkapi data wajib berikut ({validation.errorList.length}):</span>
              </p>
              <ul className="list-disc pl-5 space-y-0.5 max-h-40 overflow-y-auto">
                {validation.errorList.map((err, idx) => (
                  <li key={idx}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {/* STICKY MOBILE ACTION BAR */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {(onCancelEdit || onCancel) && isEditMode && (
                <button
                  type="button"
                  onClick={() => {
                    onCancelEdit?.();
                    onCancel?.();
                  }}
                  className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
              )}
              {!isRevisingFinal && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleResetBlank}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
              {!isRevisingFinal && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void persistReport(true)}
                  className="min-h-[44px] px-4 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSaving ? 'Menyimpan...' : 'Simpan Draf'}</span>
                </button>
              )}

              <button
                type="button"
                disabled={isSaving}
                onClick={() => void persistReport(false)}
                className="min-h-[44px] px-5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-extrabold flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
              >
                <FileCheck2 className="w-4 h-4" />
                <span>
                  {isSaving
                    ? 'Menyimpan...'
                    : isRevisingFinal
                    ? 'Simpan Revisi Final'
                    : 'Simpan Berita Acara Final'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
