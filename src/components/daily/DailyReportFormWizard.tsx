import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  FileDown,
  Fuel,
  MessageCircle,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Truck
} from 'lucide-react';
import {
  DailyActivityReport,
  DailyMasterConfig,
  DailyPatrolSession,
  DailyShiftType,
  DailyVehicleCheckItemCondition,
  DailyVehicleOperationalCondition
} from '../../types/dailyReport';
import {
  createDailyReportId,
  createEmptyPatrolSession
} from '../../config/defaultDailyMasterConfig';
import {
  calculatePeakCount,
  calculateSessionSummary,
  findDuplicateDailyReport,
  formatDailyIndonesianDate,
  formatDailyReportWhatsApp,
  generateAutoSummaryAndFollowUp,
  getIndonesianDayName,
  sortTimelineItems,
  validateDailyReport
} from '../../utils/dailyReportCalculator';
import { exportDailyActivityPDF } from '../../utils/dailyReportPdf';
import { VehicleCheckReport } from '../../types';
import {
  applyVehicleChecksToDailyReport,
  findMatchingVehicleChecksForShift
} from '../../utils/vehicleCheckEngine';

interface DailyReportFormWizardProps {
  report: DailyActivityReport;
  isEditMode: boolean;
  existingReports: DailyActivityReport[];
  vehicleReports?: VehicleCheckReport[];
  masterConfig: DailyMasterConfig;
  isSaving: boolean;
  onChangeReport: (updater: (prev: DailyActivityReport) => DailyActivityReport) => void;
  onSaveDraft: (report: DailyActivityReport) => Promise<void>;
  onSaveFinal: (report: DailyActivityReport) => Promise<void>;
  onCancelEdit: () => void;
}

const STEPS = [
  { id: 1, shortLabel: 'Dinas', title: '1. Data Dinas' },
  { id: 2, shortLabel: 'Timeline', title: '2. Timeline Kegiatan' },
  { id: 3, shortLabel: 'Patroli', title: '3. Patroli & Hitung' },
  { id: 4, shortLabel: 'Kendaraan', title: '4. Kendaraan' },
  { id: 5, shortLabel: 'Ringkasan', title: '5. Occurrence & Ringkasan' },
  { id: 6, shortLabel: 'Pratinjau', title: '6. Pratinjau & Simpan' }
];

const UNOBSERVED_REASON_PRESETS = [
  'Cuaca / hujan lebat',
  'Lalu lintas runway padat (tanpa clearance ATC)',
  'Akses area ditutup / pemeliharaan',
  'Keterbatasan waktu shift'
];

export const DailyReportFormWizard: React.FC<DailyReportFormWizardProps> = ({
  report,
  isEditMode,
  existingReports,
  vehicleReports = [],
  masterConfig,
  isSaving,
  onChangeReport,
  onSaveDraft,
  onSaveFinal,
  onCancelEdit
}) => {
  const [step, setStep] = useState<number>(1);
  const [activeSessionIdx, setActiveSessionIdx] = useState<number>(0);
  const [showAllErrors, setShowAllErrors] = useState<boolean>(false);
  const [copiedWa, setCopiedWa] = useState<boolean>(false);
  const [lastAutoSyncKey, setLastAutoSyncKey] = useState<string>('');

  const matchingVehicleChecks = useMemo(
    () => findMatchingVehicleChecksForShift(report.tanggal, report.dinas, vehicleReports),
    [report.tanggal, report.dinas, vehicleReports]
  );

  React.useEffect(() => {
    if (!report.tanggal || !report.dinas || matchingVehicleChecks.length === 0) return;
    const syncKey = `${report.id}|${report.tanggal}|${report.dinas}|${matchingVehicleChecks.map((v) => `${v.id}:${v.updatedAt || v.createdAt}`).join(',')}`;
    if (syncKey === lastAutoSyncKey) return;
    setLastAutoSyncKey(syncKey);
    onChangeReport((prev) => applyVehicleChecksToDailyReport(prev, matchingVehicleChecks, masterConfig).updated);
  }, [report.id, report.tanggal, report.dinas, matchingVehicleChecks, masterConfig, lastAutoSyncKey, onChangeReport]);

  const activePleton = useMemo(
    () => masterConfig.pleton.filter((p) => p.aktif),
    [masterConfig.pleton]
  );
  const activePersonel = useMemo(
    () => masterConfig.personel.filter((p) => p.aktif),
    [masterConfig.personel]
  );
  const activeZones = useMemo(
    () => [...masterConfig.zona].filter((z) => z.aktif).sort((a, b) => a.id - b.id),
    [masterConfig.zona]
  );
  const activeSpecies = useMemo(() => {
    const seen = new Set<string>();
    return [...masterConfig.jenisSatwa]
      .filter((s) => {
        if (!s.aktif) return false;
        const k = s.nama.trim().toLowerCase();
        if (!k || seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id-ID'));
  }, [masterConfig.jenisSatwa]);

  const draftValidation = useMemo(
    () => validateDailyReport(report, 'draft', existingReports),
    [report, existingReports]
  );

  const finalValidation = useMemo(
    () => validateDailyReport(report, 'final', existingReports),
    [report, existingReports]
  );

  const duplicateConflict = useMemo(
    () => findDuplicateDailyReport(report, existingReports),
    [report, existingReports]
  );

  const sessionSummaries = useMemo(
    () => (report.patroli || []).map((s) => calculateSessionSummary(s, masterConfig)),
    [report.patroli, masterConfig]
  );

  const peakCount = useMemo(
    () => calculatePeakCount(report.patroli || [], masterConfig),
    [report.patroli, masterConfig]
  );

  const whatsappPreview = useMemo(
    () => formatDailyReportWhatsApp(report, masterConfig),
    [report, masterConfig]
  );

  const goToStep = (nextStep: number) => {
    // Auto-sort timeline cleanly when leaving step 2 or entering step 6
    if (step === 2 || nextStep === 6) {
      onChangeReport((prev) => ({
        ...prev,
        timeline: sortTimelineItems(prev.timeline, prev.dinas)
      }));
    }
    // Deterministically draft summary/tindakLanjut on entering Step 5 if user hasn't manually edited it
    if (nextStep === 5 && !report.ringkasanDieditManual && !report.ringkasan.trim() && !report.tindakLanjut.trim()) {
      const auto = generateAutoSummaryAndFollowUp(report, masterConfig);
      onChangeReport((prev) => ({
        ...prev,
        ringkasan: auto.ringkasan,
        tindakLanjut: auto.tindakLanjut
      }));
    }
    setStep(Math.max(1, Math.min(6, nextStep)));
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleTogglePersonel = (nama: string) => {
    onChangeReport((prev) => {
      const exists = prev.personel.includes(nama);
      return {
        ...prev,
        personel: exists ? prev.personel.filter((p) => p !== nama) : [...prev.personel, nama]
      };
    });
  };

  const handleSelectPletonTeam = () => {
    if (!report.peleton) return;
    const teamNames = activePersonel
      .filter((p) => p.pleton.toLowerCase() === report.peleton.toLowerCase())
      .map((p) => p.nama);
    if (teamNames.length === 0) return;
    onChangeReport((prev) => ({
      ...prev,
      personel: Array.from(new Set([...prev.personel, ...teamNames]))
    }));
  };

  const handleGenerateAutoSummary = () => {
    const auto = generateAutoSummaryAndFollowUp(report, masterConfig);
    onChangeReport((prev) => ({
      ...prev,
      ringkasan: auto.ringkasan,
      tindakLanjut: auto.tindakLanjut,
      ringkasanDieditManual: false
    }));
  };

  const handleAttemptSaveDraft = async () => {
    const sorted = {
      ...report,
      timeline: sortTimelineItems(report.timeline, report.dinas),
      isDraft: true
    };
    const check = validateDailyReport(sorted, 'draft', existingReports);
    if (!check.isValid) {
      setShowAllErrors(true);
      return;
    }
    setShowAllErrors(false);
    await onSaveDraft(sorted);
  };

  const handleAttemptSaveFinal = async () => {
    const sorted = {
      ...report,
      timeline: sortTimelineItems(report.timeline, report.dinas),
      isDraft: false
    };
    const check = validateDailyReport(sorted, 'final', existingReports);
    if (!check.isValid) {
      setShowAllErrors(true);
      setStep(6);
      return;
    }
    setShowAllErrors(false);
    await onSaveFinal(sorted);
  };

  const handleCopyWhatsApp = async () => {
    try {
      await navigator.clipboard.writeText(whatsappPreview);
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 2500);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = whatsappPreview;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try {
        document.execCommand('copy');
        setCopiedWa(true);
        setTimeout(() => setCopiedWa(false), 2500);
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  const resolveErrorStep = (errKey: string): number => {
    if (errKey.startsWith('tanggal') || errKey.startsWith('peleton') || errKey.startsWith('dinas') || errKey.startsWith('personel') || errKey.startsWith('tidakHadir')) return 1;
    if (errKey.startsWith('timeline')) return 2;
    if (errKey.startsWith('patroli')) return 3;
    if (errKey.startsWith('pemeriksaanKendaraan') || errKey.startsWith('statusKendaraan')) return 4;
    if (errKey.startsWith('kejadianOccurrence') || errKey.startsWith('ringkasan') || errKey.startsWith('tindakLanjut')) return 5;
    return 6;
  };

  const updatePatrolSession = (index: number, updater: (s: DailyPatrolSession) => DailyPatrolSession) => {
    onChangeReport((prev) => ({
      ...prev,
      patroli: prev.patroli.map((s, i) => (i === index ? updater(s) : s))
    }));
  };

  const currentSession = report.patroli[activeSessionIdx] || null;
  const currentSessionSummary = sessionSummaries[activeSessionIdx] || null;

  const activeValidation = showAllErrors ? finalValidation : draftValidation;
  const fieldErr = (key: string) => activeValidation.errors[key];
  const inputErrClass = (key: string) =>
    fieldErr(key)
      ? 'border-rose-500 dark:border-rose-500 ring-1 ring-rose-500/30'
      : 'border-slate-300 dark:border-slate-700';

  return (
    <div className="space-y-4 pb-24 sm:pb-6">
      {/* Top Edit / Draft Banner */}
      {isEditMode && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-amber-800 dark:text-amber-200">
            Mengedit Laporan: <span className="font-mono">{report.reportNumber}</span>
          </span>
          <button
            type="button"
            onClick={onCancelEdit}
            className="min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 font-semibold cursor-pointer"
          >
            Batal Edit
          </button>
        </div>
      )}

      {/* Duplicate Tanggal + Dinas Warning */}
      {duplicateConflict && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 rounded-xl p-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Laporan dengan Tanggal &amp; Dinas yang sama sudah ada</p>
            <p className="mt-0.5">
              Terdeteksi laporan <span className="font-mono font-semibold">{duplicateConflict.reportNumber}</span> ({duplicateConflict.isDraft ? 'Draf' : 'Resmi'}) pada{' '}
              {formatDailyIndonesianDate(duplicateConflict.tanggal)} · {duplicateConflict.dinas}. Pastikan tidak terjadi pelaporan ganda.
            </p>
          </div>
        </div>
      )}

      {/* Mobile-First Stepper */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-2 shadow-xs">
        <div className="flex items-center justify-between px-2 pt-1 pb-2 text-xs">
          <span className="font-bold text-slate-900 dark:text-white">
            {STEPS[step - 1].title}
          </span>
          <span className="text-slate-500 dark:text-slate-400 tabular-nums">
            Langkah {step} / {STEPS.length}
          </span>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {STEPS.map((s) => {
            const isActive = step === s.id;
            const hasStepErrors =
              showAllErrors &&
              Object.keys(finalValidation.errors).some((k) => resolveErrorStep(k) === s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => goToStep(s.id)}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 border ${
                  isActive
                    ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                    : hasStepErrors
                    ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                    : 'bg-slate-50 dark:bg-slate-950/50 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="font-mono text-[11px]">{s.id}.</span>
                <span>{s.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline Global Validation Banner (when triggered) */}
      {showAllErrors && !finalValidation.isValid && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-2xl p-3.5 space-y-2">
          <p className="text-xs font-bold text-rose-800 dark:text-rose-200">
            Periksa {finalValidation.errorList.length} kolom yang perlu dilengkapi atau diperbaiki:
          </p>
          <ul className="space-y-1">
            {Object.entries(finalValidation.errors).map(([errKey, errMsg]) => (
              <li key={errKey}>
                <button
                  type="button"
                  onClick={() => goToStep(resolveErrorStep(errKey))}
                  className="text-left text-xs text-rose-700 dark:text-rose-300 underline hover:text-rose-900 dark:hover:text-white cursor-pointer"
                >
                  • {errMsg}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* =====================================================================
          STEP 1: DATA DINAS
          ===================================================================== */}
      {step === 1 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-5 shadow-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Tanggal & Hari Otomatis */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Tanggal Dinas <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={report.tanggal}
                onChange={(e) => {
                  const val = e.target.value;
                  onChangeReport((prev) => ({
                    ...prev,
                    tanggal: val,
                    hari: getIndonesianDayName(val)
                  }));
                }}
                className={`w-full px-3 py-2.5 rounded-xl border bg-white dark:bg-slate-950 text-sm ${inputErrClass('tanggal')}`}
              />
              {report.tanggal && (
                <p className="text-xs text-sky-700 dark:text-sky-300 font-semibold mt-1">
                  Hari otomatis: {getIndonesianDayName(report.tanggal)} ({formatDailyIndonesianDate(report.tanggal)})
                </p>
              )}
              {fieldErr('tanggal') && (
                <p className="text-xs text-rose-600 mt-1">{fieldErr('tanggal')}</p>
              )}
            </div>

            {/* Pleton */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Pleton <span className="text-rose-500">*</span>
              </label>
              <select
                value={report.peleton}
                onChange={(e) =>
                  onChangeReport((prev) => ({ ...prev, peleton: e.target.value }))
                }
                className={`w-full px-3 py-2.5 rounded-xl border bg-white dark:bg-slate-950 text-sm ${inputErrClass('peleton')}`}
              >
                <option value="">-- Pilih Pleton --</option>
                {activePleton.map((pl) => (
                  <option key={pl.id} value={pl.nama}>
                    {pl.nama}
                  </option>
                ))}
              </select>
              {fieldErr('peleton') && (
                <p className="text-xs text-rose-600 mt-1">{fieldErr('peleton')}</p>
              )}
            </div>
          </div>

          {/* Dinas Pagi / Malam (Tanpa Default) */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
              Dinas <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(['Pagi 08.00–20.00', 'Malam 20.00–08.00'] as DailyShiftType[]).map((shiftOpt) => {
                const selected = report.dinas === shiftOpt;
                return (
                  <button
                    key={shiftOpt}
                    type="button"
                    onClick={() =>
                      onChangeReport((prev) => ({
                        ...prev,
                        dinas: shiftOpt,
                        timeline: sortTimelineItems(prev.timeline, shiftOpt)
                      }))
                    }
                    className={`min-h-[48px] px-4 rounded-xl border text-sm font-bold flex items-center justify-between transition cursor-pointer ${
                      selected
                        ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                        : fieldErr('dinas')
                        ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-400 text-slate-800 dark:text-slate-200'
                        : 'bg-slate-50 dark:bg-slate-950/60 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{shiftOpt}</span>
                    {selected && <Check className="w-4 h-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
            {fieldErr('dinas') && (
              <p className="text-xs text-rose-600 mt-1">{fieldErr('dinas')}</p>
            )}
          </div>

          {/* Personel Multi-Select */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Personel Bertugas ({report.personel.length} dipilih) <span className="text-rose-500">*</span>
              </label>
              {report.peleton && (
                <button
                  type="button"
                  onClick={handleSelectPletonTeam}
                  className="min-h-[38px] px-3 rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-xs font-semibold cursor-pointer"
                >
                  Pilih Anggota {report.peleton}
                </button>
              )}
            </div>

            <div
              className={`grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 rounded-xl border ${
                fieldErr('personel')
                  ? 'border-rose-400 bg-rose-50/30 dark:bg-rose-950/10'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/30'
              }`}
            >
              {activePersonel.map((pers) => {
                const checked = report.personel.includes(pers.nama);
                return (
                  <button
                    key={pers.id}
                    type="button"
                    onClick={() => handleTogglePersonel(pers.nama)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                      checked
                        ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-500 text-sky-900 dark:text-sky-100'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{pers.nama}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {pers.pleton} {pers.nik ? `· ${pers.nik}` : ''}
                      </p>
                    </div>
                    <div
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        checked
                          ? 'bg-sky-600 border-sky-600 text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5" />}
                    </div>
                  </button>
                );
              })}
            </div>
            {fieldErr('personel') && (
              <p className="text-xs text-rose-600">{fieldErr('personel')}</p>
            )}
          </div>

          {/* Personel Tidak Hadir + Alasan */}
          <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Personel Tidak Hadir + Alasan (Opsional)
              </label>
              <button
                type="button"
                onClick={() =>
                  onChangeReport((prev) => ({
                    ...prev,
                    tidakHadir: [
                      ...prev.tidakHadir,
                      { id: createDailyReportId('abs'), nama: '', alasan: '' }
                    ]
                  }))
                }
                className="min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Tidak Hadir</span>
              </button>
            </div>

            {report.tidakHadir.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tidak ada catatan personel berhalangan hadir.
              </p>
            ) : (
              <div className="space-y-2">
                {report.tidakHadir.map((abs, idx) => (
                  <div
                    key={abs.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800"
                  >
                    <select
                      value={abs.nama}
                      onChange={(e) =>
                        onChangeReport((prev) => ({
                          ...prev,
                          tidakHadir: prev.tidakHadir.map((it, i) =>
                            i === idx ? { ...it, nama: e.target.value } : it
                          )
                        }))
                      }
                      className={`sm:col-span-5 px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-900 text-sm ${inputErrClass(`tidakHadir.${idx}.nama`)}`}
                    >
                      <option value="">-- Pilih Personel --</option>
                      {activePersonel.map((pers) => (
                        <option key={pers.id} value={pers.nama}>
                          {pers.nama}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      placeholder="Alasan (Cuti / Sakit / Izin / Diklat)"
                      value={abs.alasan}
                      onChange={(e) =>
                        onChangeReport((prev) => ({
                          ...prev,
                          tidakHadir: prev.tidakHadir.map((it, i) =>
                            i === idx ? { ...it, alasan: e.target.value } : it
                          )
                        }))
                      }
                      className={`sm:col-span-6 px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-900 text-sm ${inputErrClass(`tidakHadir.${idx}.alasan`)}`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onChangeReport((prev) => ({
                          ...prev,
                          tidakHadir: prev.tidakHadir.filter((_, i) => i !== idx)
                        }))
                      }
                      className="sm:col-span-1 min-h-[44px] rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"
                      aria-label="Hapus baris tidak hadir"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          STEP 2: TIMELINE KEGIATAN
          ===================================================================== */}
      {step === 2 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Timeline Kegiatan Harian
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mendukung dinas yang melewati tengah malam ({report.dinas || 'Pagi / Malam'}). Format jam: HH:MM.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {report.timeline.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeReport((prev) => ({
                      ...prev,
                      timeline: sortTimelineItems(prev.timeline, prev.dinas)
                    }))
                  }
                  className="min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Clock className="w-4 h-4" />
                  <span>Urutkan Otomatis</span>
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  onChangeReport((prev) => ({
                    ...prev,
                    timeline: [
                      ...prev.timeline,
                      {
                        id: createDailyReportId('tl'),
                        jamMulai: '',
                        jamSelesai: '',
                        namaKegiatan: '',
                        uraian: ''
                      }
                    ]
                  }))
                }
                className="min-h-[42px] px-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Kegiatan</span>
              </button>
            </div>
          </div>

          {report.timeline.length === 0 ? (
            <div className="p-6 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 space-y-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Belum ada baris timeline kegiatan. Klik Tambah Kegiatan jika ingin mencatat linimasa dinas.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {report.timeline.map((row, idx) => (
                <div
                  key={row.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/30 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      Kegiatan #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeReport((prev) => ({
                          ...prev,
                          timeline: prev.timeline.filter((_, i) => i !== idx)
                        }))
                      }
                      className="min-h-[38px] px-2.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Jam Mulai (HH:MM)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="20:00"
                        value={row.jamMulai}
                        onBlur={() =>
                          onChangeReport((prev) => ({
                            ...prev,
                            timeline: sortTimelineItems(prev.timeline, prev.dinas)
                          }))
                        }
                        onChange={(e) =>
                          onChangeReport((prev) => ({
                            ...prev,
                            timeline: prev.timeline.map((it, i) =>
                              i === idx ? { ...it, jamMulai: e.target.value } : it
                            )
                          }))
                        }
                        className={`w-full px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-900 text-sm font-mono ${inputErrClass(`timeline.${idx}.jamMulai`)}`}
                      />
                      {fieldErr(`timeline.${idx}.jamMulai`) && (
                        <p className="text-[11px] text-rose-600 mt-0.5">
                          {fieldErr(`timeline.${idx}.jamMulai`)}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Jam Selesai (HH:MM)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="21:30"
                        value={row.jamSelesai}
                        onBlur={() =>
                          onChangeReport((prev) => ({
                            ...prev,
                            timeline: sortTimelineItems(prev.timeline, prev.dinas)
                          }))
                        }
                        onChange={(e) =>
                          onChangeReport((prev) => ({
                            ...prev,
                            timeline: prev.timeline.map((it, i) =>
                              i === idx ? { ...it, jamSelesai: e.target.value } : it
                            )
                          }))
                        }
                        className={`w-full px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-900 text-sm font-mono ${inputErrClass(`timeline.${idx}.jamSelesai`)}`}
                      />
                      {fieldErr(`timeline.${idx}.jamSelesai`) && (
                        <p className="text-[11px] text-rose-600 mt-0.5">
                          {fieldErr(`timeline.${idx}.jamSelesai`)}
                        </p>
                      )}
                    </div>

                    <div className="col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Nama Kegiatan
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: Patroli WHU Sesi 1 / Apel Serah Terima"
                        value={row.namaKegiatan}
                        onChange={(e) =>
                          onChangeReport((prev) => ({
                            ...prev,
                            timeline: prev.timeline.map((it, i) =>
                              i === idx ? { ...it, namaKegiatan: e.target.value } : it
                            )
                          }))
                        }
                        className={`w-full px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-900 text-sm ${inputErrClass(`timeline.${idx}.namaKegiatan`)}`}
                      />
                      {fieldErr(`timeline.${idx}.namaKegiatan`) && (
                        <p className="text-[11px] text-rose-600 mt-0.5">
                          {fieldErr(`timeline.${idx}.namaKegiatan`)}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Uraian Kegiatan (Opsional)
                    </label>
                    <input
                      type="text"
                      placeholder="Rincian pelaksanaan atau keterangan lokasi"
                      value={row.uraian}
                      onChange={(e) =>
                        onChangeReport((prev) => ({
                          ...prev,
                          timeline: prev.timeline.map((it, i) =>
                            i === idx ? { ...it, uraian: e.target.value } : it
                          )
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          STEP 3: PATROLI MULTI-SESI + HITUNG OTOMATIS
          ===================================================================== */}
      {step === 3 && (
        <div className="space-y-4">
          {/* Session selector & add session */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {report.patroli.map((sesi, idx) => (
                  <button
                    key={sesi.id}
                    type="button"
                    onClick={() => setActiveSessionIdx(idx)}
                    className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                      activeSessionIdx === idx
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-slate-50 dark:bg-slate-950/40 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    Sesi {sesi.sesiKe} ({sessionSummaries[idx]?.totalEkor || 0} ekor)
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  const nextKe = report.patroli.length + 1;
                  onChangeReport((prev) => ({
                    ...prev,
                    patroli: [...prev.patroli, createEmptyPatrolSession(nextKe)]
                  }));
                  setActiveSessionIdx(report.patroli.length);
                }}
                className="min-h-[42px] px-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Sesi Patroli</span>
              </button>
            </div>

            {report.patroli.length === 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                Belum ada sesi patroli ditambahkan. Tekan "Tambah Sesi Patroli" untuk mencatat pengamatan satwa, cuaca, dan zona.
              </p>
            )}
          </div>

          {/* Active Session Form */}
          {currentSession && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-5 shadow-xs">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Detail Patroli Sesi {currentSession.sesiKe}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    onChangeReport((prev) => ({
                      ...prev,
                      patroli: prev.patroli
                        .filter((_, i) => i !== activeSessionIdx)
                        .map((s, i) => ({ ...s, sesiKe: i + 1 }))
                    }));
                    setActiveSessionIdx((prev) => Math.max(0, prev - 1));
                  }}
                  className="min-h-[38px] px-2.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Sesi</span>
                </button>
              </div>

              {/* Jam Mulai / Selesai */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Jam Mulai (HH:MM) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="08:30"
                    value={currentSession.jamMulai}
                    onChange={(e) =>
                      updatePatrolSession(activeSessionIdx, (s) => ({ ...s, jamMulai: e.target.value }))
                    }
                    className={`w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-950 text-sm font-mono ${inputErrClass(`patroli.${activeSessionIdx}.jamMulai`)}`}
                  />
                  {fieldErr(`patroli.${activeSessionIdx}.jamMulai`) && (
                    <p className="text-xs text-rose-600 mt-1">
                      {fieldErr(`patroli.${activeSessionIdx}.jamMulai`)}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Jam Selesai (HH:MM)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="09:30"
                    value={currentSession.jamSelesai}
                    onChange={(e) =>
                      updatePatrolSession(activeSessionIdx, (s) => ({ ...s, jamSelesai: e.target.value }))
                    }
                    className={`w-full px-3 py-2 rounded-xl border bg-white dark:bg-slate-950 text-sm font-mono ${inputErrClass(`patroli.${activeSessionIdx}.jamSelesai`)}`}
                  />
                  {fieldErr(`patroli.${activeSessionIdx}.jamSelesai`) && (
                    <p className="text-xs text-rose-600 mt-1">
                      {fieldErr(`patroli.${activeSessionIdx}.jamSelesai`)}
                    </p>
                  )}
                </div>
              </div>

              {/* Pengamatan Satwa per Baris */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Pengamatan Satwa (Dropdown Data Master)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updatePatrolSession(activeSessionIdx, (s) => ({
                        ...s,
                        pengamatan: [
                          ...s.pengamatan,
                          {
                            id: createDailyReportId('obs'),
                            jenisSatwa: '',
                            zona: activeZones[0]?.id || 1,
                            jumlah: 0
                          }
                        ]
                      }))
                    }
                    className="min-h-[40px] px-3 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Tambah Pengamatan</span>
                  </button>
                </div>

                {currentSession.pengamatan.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Belum ada baris pengamatan pada sesi ini (jumlah di zona teramati dihitung 0).
                  </p>
                ) : (
                  <div className="space-y-2">
                    {currentSession.pengamatan.map((obs, oIdx) => (
                      <div
                        key={obs.id}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800"
                      >
                        <div className="sm:col-span-6">
                          <select
                            value={obs.jenisSatwa}
                            onChange={(e) =>
                              updatePatrolSession(activeSessionIdx, (s) => ({
                                ...s,
                                pengamatan: s.pengamatan.map((it, i) =>
                                  i === oIdx ? { ...it, jenisSatwa: e.target.value } : it
                                )
                              }))
                            }
                            aria-label="Jenis Satwa"
                            className={`w-full px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-900 text-sm ${inputErrClass(`patroli.${activeSessionIdx}.pengamatan.${oIdx}.jenisSatwa`)}`}
                          >
                            <option value="">-- Pilih Jenis Satwa --</option>
                            {activeSpecies.map((sp) => (
                              <option key={sp.id} value={sp.nama}>
                                {sp.nama}{sp.isPredator ? ' [Predator]' : ''}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-3">
                          <select
                            value={obs.zona}
                            onChange={(e) =>
                              updatePatrolSession(activeSessionIdx, (s) => ({
                                ...s,
                                pengamatan: s.pengamatan.map((it, i) =>
                                  i === oIdx ? { ...it, zona: Number(e.target.value) } : it
                                )
                              }))
                            }
                            aria-label="Zona"
                            className={`w-full px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-900 text-sm ${inputErrClass(`patroli.${activeSessionIdx}.pengamatan.${oIdx}.zona`)}`}
                          >
                            {activeZones.map((z) => (
                              <option key={z.id} value={z.id}>
                                Zona {z.id}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <input
                            type="number"
                            min={0}
                            inputMode="numeric"
                            placeholder="Ekor"
                            value={Number.isFinite(obs.jumlah) ? obs.jumlah : ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const num = raw === '' ? 0 : Number(raw);
                              updatePatrolSession(activeSessionIdx, (s) => ({
                                ...s,
                                pengamatan: s.pengamatan.map((it, i) =>
                                  i === oIdx ? { ...it, jumlah: num } : it
                                )
                              }));
                            }}
                            aria-label="Jumlah ekor"
                            className={`w-full px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-900 text-sm tabular-nums ${inputErrClass(`patroli.${activeSessionIdx}.pengamatan.${oIdx}.jumlah`)}`}
                          />
                        </div>

                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              updatePatrolSession(activeSessionIdx, (s) => ({
                                ...s,
                                pengamatan: s.pengamatan.filter((_, i) => i !== oIdx)
                              }))
                            }
                            className="min-h-[44px] w-full sm:w-auto px-2 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"
                            aria-label="Hapus pengamatan"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Zona Tidak Diamati + Alasan */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Zona Tidak Diamati + Alasan (Akan tampil sebagai "tidak diamati", bukan 0)
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {activeZones.map((z) => {
                    const isUnobserved = currentSession.zonaTidakDiamati.some((u) => u.zona === z.id);
                    return (
                      <button
                        key={z.id}
                        type="button"
                        onClick={() =>
                          updatePatrolSession(activeSessionIdx, (s) => {
                            const exists = s.zonaTidakDiamati.some((u) => u.zona === z.id);
                            return {
                              ...s,
                              zonaTidakDiamati: exists
                                ? s.zonaTidakDiamati.filter((u) => u.zona !== z.id)
                                : [...s.zonaTidakDiamati, { zona: z.id, alasan: '' }].sort(
                                    (a, b) => a.zona - b.zona
                                  )
                            };
                          })
                        }
                        className={`min-h-[42px] px-2 rounded-xl border text-xs font-bold cursor-pointer ${
                          isUnobserved
                            ? 'bg-amber-100 dark:bg-amber-950/60 border-amber-400 text-amber-900 dark:text-amber-200'
                            : 'bg-slate-50 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Zona {z.id}
                      </button>
                    );
                  })}
                </div>

                {currentSession.zonaTidakDiamati.length > 0 && (
                  <div className="space-y-2 pt-1">
                    {currentSession.zonaTidakDiamati.map((uz, uIdx) => (
                      <div key={uz.zona} className="space-y-1.5 p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                            Alasan Zona {uz.zona} tidak diamati <span className="text-rose-500">*</span>
                          </span>
                        </div>
                        <input
                          type="text"
                          placeholder="Tuliskan alasan zona tidak diamati..."
                          value={uz.alasan}
                          onChange={(e) =>
                            updatePatrolSession(activeSessionIdx, (s) => ({
                              ...s,
                              zonaTidakDiamati: s.zonaTidakDiamati.map((item, i) =>
                                i === uIdx ? { ...item, alasan: e.target.value } : item
                              )
                            }))
                          }
                          className={`w-full px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-900 text-sm ${inputErrClass(`patroli.${activeSessionIdx}.zonaTidakDiamati.${uIdx}.alasan`)}`}
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {UNOBSERVED_REASON_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() =>
                                updatePatrolSession(activeSessionIdx, (s) => ({
                                  ...s,
                                  zonaTidakDiamati: s.zonaTidakDiamati.map((item, i) =>
                                    i === uIdx ? { ...item, alasan: preset } : item
                                  )
                                }))
                              }
                              className="px-2 py-1 rounded-md bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-[11px] text-amber-900 dark:text-amber-200 cursor-pointer"
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Pemotongan Rumput, Selective Lethal Control, Temuan Penting */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Lokasi Pemotongan Rumput (Opsional)
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Bahu RWY 07R / Infield Selatan"
                    value={currentSession.lokasiPemotonganRumput}
                    onChange={(e) =>
                      updatePatrolSession(activeSessionIdx, (s) => ({
                        ...s,
                        lokasiPemotonganRumput: e.target.value
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Selective Lethal Control
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['Nihil', 'Ada'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          updatePatrolSession(activeSessionIdx, (s) => ({
                            ...s,
                            selectiveLethalStatus: opt,
                            selectiveLethalItems:
                              opt === 'Nihil'
                                ? []
                                : s.selectiveLethalItems.length > 0
                                ? s.selectiveLethalItems
                                : [{ id: createDailyReportId('sl'), jenisSatwa: '', jumlah: 1 }]
                          }))
                        }
                        className={`min-h-[42px] rounded-xl border text-xs font-bold cursor-pointer ${
                          currentSession.selectiveLethalStatus === opt
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-slate-50 dark:bg-slate-950/40 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {currentSession.selectiveLethalStatus === 'Ada' && (
                <div className="space-y-2 p-3 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-rose-800 dark:text-rose-200">
                      Rincian Selective Lethal Control
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updatePatrolSession(activeSessionIdx, (s) => ({
                          ...s,
                          selectiveLethalItems: [
                            ...s.selectiveLethalItems,
                            { id: createDailyReportId('sl'), jenisSatwa: '', jumlah: 1 }
                          ]
                        }))
                      }
                      className="min-h-[36px] px-2.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                    >
                      + Tambah Satwa
                    </button>
                  </div>
                  {currentSession.selectiveLethalItems.map((li, lIdx) => (
                    <div key={li.id} className="grid grid-cols-12 gap-2">
                      <select
                        value={li.jenisSatwa}
                        onChange={(e) =>
                          updatePatrolSession(activeSessionIdx, (s) => ({
                            ...s,
                            selectiveLethalItems: s.selectiveLethalItems.map((it, i) =>
                              i === lIdx ? { ...it, jenisSatwa: e.target.value } : it
                            )
                          }))
                        }
                        className="col-span-7 px-2.5 py-2 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-sm"
                      >
                        <option value="">-- Pilih Satwa --</option>
                        {activeSpecies.map((sp) => (
                          <option key={sp.id} value={sp.nama}>
                            {sp.nama}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={0}
                        value={li.jumlah}
                        onChange={(e) =>
                          updatePatrolSession(activeSessionIdx, (s) => ({
                            ...s,
                            selectiveLethalItems: s.selectiveLethalItems.map((it, i) =>
                              i === lIdx ? { ...it, jumlah: Number(e.target.value) } : it
                            )
                          }))
                        }
                        className="col-span-3 px-2.5 py-2 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updatePatrolSession(activeSessionIdx, (s) => ({
                            ...s,
                            selectiveLethalItems: s.selectiveLethalItems.filter((_, i) => i !== lIdx)
                          }))
                        }
                        className="col-span-2 min-h-[40px] rounded-lg text-rose-700 hover:bg-rose-100 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Temuan Penting Sesi Ini (Opsional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Contoh: Genangan di taxiway N1, pagar perimeter sektor barat, sarang di tiang PAPI..."
                  value={currentSession.temuanPenting}
                  onChange={(e) =>
                    updatePatrolSession(activeSessionIdx, (s) => ({
                      ...s,
                      temuanPenting: e.target.value
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>

              {/* Cuaca Sesi */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Data Cuaca Saat Patroli
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Awan</label>
                    <input
                      type="text"
                      placeholder="FEW / SCT / BKN"
                      value={currentSession.cuaca.awan}
                      onChange={(e) =>
                        updatePatrolSession(activeSessionIdx, (s) => ({
                          ...s,
                          cuaca: { ...s.cuaca, awan: e.target.value }
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Fenomena</label>
                    <input
                      type="text"
                      placeholder="Cerah / Hujan / Kabut"
                      value={currentSession.cuaca.fenomena}
                      onChange={(e) =>
                        updatePatrolSession(activeSessionIdx, (s) => ({
                          ...s,
                          cuaca: { ...s.cuaca, fenomena: e.target.value }
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Suhu (°C)</label>
                    <input
                      type="number"
                      step="0.1"
                      placeholder="°C"
                      value={currentSession.cuaca.suhuC ?? ''}
                      onChange={(e) =>
                        updatePatrolSession(activeSessionIdx, (s) => ({
                          ...s,
                          cuaca: {
                            ...s.cuaca,
                            suhuC: e.target.value === '' ? null : Number(e.target.value)
                          }
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Arah Angin</label>
                    <input
                      type="text"
                      placeholder="090° / Timur / VRB"
                      value={currentSession.cuaca.arahAngin}
                      onChange={(e) =>
                        updatePatrolSession(activeSessionIdx, (s) => ({
                          ...s,
                          cuaca: { ...s.cuaca, arahAngin: e.target.value }
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Kec. Angin (kt)</label>
                    <input
                      type="number"
                      min={0}
                      placeholder="kt"
                      value={currentSession.cuaca.kecepatanAnginKt ?? ''}
                      onChange={(e) =>
                        updatePatrolSession(activeSessionIdx, (s) => ({
                          ...s,
                          cuaca: {
                            ...s.cuaca,
                            kecepatanAnginKt: e.target.value === '' ? null : Number(e.target.value)
                          }
                        }))
                      }
                      className={`w-full px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-950 text-sm ${inputErrClass(`patroli.${activeSessionIdx}.cuaca.kecepatanAnginKt`)}`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Visibilitas (km)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.1"
                      placeholder="km"
                      value={currentSession.cuaca.visibilitasKm ?? ''}
                      onChange={(e) =>
                        updatePatrolSession(activeSessionIdx, (s) => ({
                          ...s,
                          cuaca: {
                            ...s.cuaca,
                            visibilitasKm: e.target.value === '' ? null : Number(e.target.value)
                          }
                        }))
                      }
                      className={`w-full px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-950 text-sm ${inputErrClass(`patroli.${activeSessionIdx}.cuaca.visibilitasKm`)}`}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Live Auto-Calculation Summary (Per Session & Peak Count) */}
          {report.patroli.length > 0 && (
            <div className="bg-slate-900 dark:bg-slate-900/90 text-white rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                    Hitung Otomatis
                  </p>
                  <h4 className="text-sm font-bold">
                    Peak Count Gabungan: <span className="tabular-nums text-sky-300">{peakCount.grandTotal} ekor</span>
                  </h4>
                </div>
                {currentSessionSummary && (
                  <p className="text-xs text-slate-300 tabular-nums">
                    Sesi {currentSessionSummary.sesiKe}: {currentSessionSummary.totalEkor} ekor ·{' '}
                    {currentSessionSummary.jumlahJenis} jenis
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {peakCount.totalPerZona.map((z) => (
                  <div
                    key={z.zona}
                    className="rounded-xl bg-slate-800/80 border border-slate-700/80 px-3 py-2 text-xs"
                  >
                    <span className="block text-slate-400">Zona {z.zona}</span>
                    {z.status === 'tidak_diamati' ? (
                      <span className="font-semibold text-amber-300">tidak diamati</span>
                    ) : (
                      <span className="font-bold text-white tabular-nums">{z.total} ekor</span>
                    )}
                  </div>
                ))}
              </div>

              {peakCount.totalPerJenis.length > 0 && (
                <div className="pt-2 border-t border-slate-800 text-xs space-y-1">
                  <p className="font-semibold text-slate-300">Peak Count per Jenis Satwa:</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-200 tabular-nums">
                    {peakCount.totalPerJenis.map((sp) => (
                      <span key={sp.jenisSatwa}>
                        {sp.jenisSatwa}
                        {sp.isPredator ? ' [Predator]' : ''}: <strong>{sp.total}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          STEP 4: PEMERIKSAAN KENDARAAN (OPSIONAL) & STATUS KENDARAAN
          ===================================================================== */}
      {step === 4 && (
        <div className="space-y-4">
          {matchingVehicleChecks.length > 0 && (
            <div className="rounded-2xl border border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="text-xs text-teal-900 dark:text-teal-200">
                <p className="font-bold">
                  Terhubung dengan {matchingVehicleChecks.length} Berita Acara Pengecekan Kendaraan ({matchingVehicleChecks.map((v) => v.nomorLambung).join(', ')})
                </p>
                <p className="text-[11px] opacity-90">
                  Status unit &amp; checklist pemeriksaan kendaraan diisi otomatis dari pengecekan kendaraan dinas yang sama.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeReport((prev) =>
                    applyVehicleChecksToDailyReport(prev, matchingVehicleChecks, masterConfig).updated
                  )
                }
                className="min-h-[40px] px-3 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sinkronkan Ulang</span>
              </button>
            </div>
          )}

          {/* Status Kendaraan BST 1 & BST 2 */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-sky-600 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Status Kendaraan Operasional
              </h3>
            </div>

            <div className="space-y-3">
              {report.statusKendaraan.map((veh, vIdx) => {
                const isLowFuel =
                  veh.bbmPersen !== null && veh.bbmPersen !== undefined && veh.bbmPersen < 25;
                return (
                  <div
                    key={veh.vehicleId}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/30 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {veh.kode} {veh.platNomor ? `(${veh.platNomor})` : ''}
                        </p>
                      </div>
                      {isLowFuel && (
                        <span className="text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                          <Fuel className="w-3.5 h-3.5" />
                          <span>BBM &lt; 25%</span>
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Pemakaian <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: Patroli area operasi Sesi 1 & 2"
                          value={veh.pemakaian}
                          onChange={(e) =>
                            onChangeReport((prev) => ({
                              ...prev,
                              statusKendaraan: prev.statusKendaraan.map((it, i) =>
                                i === vIdx ? { ...it, pemakaian: e.target.value } : it
                              )
                            }))
                          }
                          className={`w-full px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-900 text-sm ${inputErrClass(`statusKendaraan.${vIdx}.pemakaian`)}`}
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Kondisi <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={veh.kondisi}
                          onChange={(e) =>
                            onChangeReport((prev) => ({
                              ...prev,
                              statusKendaraan: prev.statusKendaraan.map((it, i) =>
                                i === vIdx
                                  ? {
                                      ...it,
                                      kondisi: e.target.value as DailyVehicleOperationalCondition | ''
                                    }
                                  : it
                              )
                            }))
                          }
                          className={`w-full px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-900 text-sm ${inputErrClass(`statusKendaraan.${vIdx}.kondisi`)}`}
                        >
                          <option value="">-- Pilih Kondisi --</option>
                          <option value="Serviceable">Serviceable</option>
                          <option value="Serviceable (Catatan)">Serviceable (Catatan)</option>
                          <option value="Unserviceable">Unserviceable</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          BBM (%) <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          inputMode="numeric"
                          placeholder="0 - 100"
                          value={veh.bbmPersen ?? ''}
                          onChange={(e) =>
                            onChangeReport((prev) => ({
                              ...prev,
                              statusKendaraan: prev.statusKendaraan.map((it, i) =>
                                i === vIdx
                                  ? {
                                      ...it,
                                      bbmPersen:
                                        e.target.value === '' ? null : Number(e.target.value)
                                    }
                                  : it
                              )
                            }))
                          }
                          className={`w-full px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-900 text-sm tabular-nums ${inputErrClass(`statusKendaraan.${vIdx}.bbmPersen`)}`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pemeriksaan Kendaraan (Opsional) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Pemeriksaan Kendaraan (Opsional)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Aktifkan hanya jika pemeriksaan teknis/serah terima kendaraan dilakukan pada dinas ini.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeReport((prev) => ({
                    ...prev,
                    pemeriksaanKendaraan: {
                      ...prev.pemeriksaanKendaraan,
                      enabled: !prev.pemeriksaanKendaraan.enabled
                    }
                  }))
                }
                className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold border transition cursor-pointer shrink-0 ${
                  report.pemeriksaanKendaraan.enabled
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                }`}
              >
                {report.pemeriksaanKendaraan.enabled ? 'Aktif' : 'Nonaktif'}
              </button>
            </div>

            {report.pemeriksaanKendaraan.enabled && (
              <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Jam (HH:MM) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="08:05"
                      value={report.pemeriksaanKendaraan.jam}
                      onChange={(e) =>
                        onChangeReport((prev) => ({
                          ...prev,
                          pemeriksaanKendaraan: {
                            ...prev.pemeriksaanKendaraan,
                            jam: e.target.value
                          }
                        }))
                      }
                      className={`w-full px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-950 text-sm font-mono ${inputErrClass('pemeriksaanKendaraan.jam')}`}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Pemeriksa <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Nama pemeriksa"
                      value={report.pemeriksaanKendaraan.pemeriksa}
                      onChange={(e) =>
                        onChangeReport((prev) => ({
                          ...prev,
                          pemeriksaanKendaraan: {
                            ...prev.pemeriksaanKendaraan,
                            pemeriksa: e.target.value
                          }
                        }))
                      }
                      className={`w-full px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-950 text-sm ${inputErrClass('pemeriksaanKendaraan.pemeriksa')}`}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Perusahaan
                    </label>
                    <input
                      type="text"
                      placeholder="Nama vendor / instansi"
                      value={report.pemeriksaanKendaraan.perusahaan}
                      onChange={(e) =>
                        onChangeReport((prev) => ({
                          ...prev,
                          pemeriksaanKendaraan: {
                            ...prev.pemeriksaanKendaraan,
                            perusahaan: e.target.value
                          }
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Penerima <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Nama penerima"
                      value={report.pemeriksaanKendaraan.penerima}
                      onChange={(e) =>
                        onChangeReport((prev) => ({
                          ...prev,
                          pemeriksaanKendaraan: {
                            ...prev.pemeriksaanKendaraan,
                            penerima: e.target.value
                          }
                        }))
                      }
                      className={`w-full px-2.5 py-2 rounded-lg border bg-white dark:bg-slate-950 text-sm ${inputErrClass('pemeriksaanKendaraan.penerima')}`}
                    />
                  </div>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {report.pemeriksaanKendaraan.items.map((item, idx) => (
                    <div
                      key={item.itemId}
                      className="p-3 flex flex-col sm:flex-row sm:items-center gap-2.5 bg-white dark:bg-slate-900"
                    >
                      <span className="sm:w-36 text-xs font-bold text-slate-800 dark:text-slate-200 shrink-0">
                        {item.nama}
                      </span>
                      <div className="flex gap-1.5 shrink-0">
                        {(['Baik', 'Perlu Perhatian', 'Rusak'] as DailyVehicleCheckItemCondition[]).map(
                          (st) => {
                            const active = item.status === st;
                            return (
                              <button
                                key={st}
                                type="button"
                                onClick={() =>
                                  onChangeReport((prev) => ({
                                    ...prev,
                                    pemeriksaanKendaraan: {
                                      ...prev.pemeriksaanKendaraan,
                                      items: prev.pemeriksaanKendaraan.items.map((it, i) =>
                                        i === idx ? { ...it, status: active ? '' : st } : it
                                      )
                                    }
                                  }))
                                }
                                className={`min-h-[38px] px-2.5 rounded-lg text-[11px] font-bold border cursor-pointer whitespace-nowrap ${
                                  active
                                    ? st === 'Rusak'
                                      ? 'bg-rose-600 text-white border-rose-600'
                                      : st === 'Perlu Perhatian'
                                      ? 'bg-amber-500 text-white border-amber-500'
                                      : 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-slate-50 dark:bg-slate-950/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {st}
                              </button>
                            );
                          }
                        )}
                      </div>
                      <input
                        type="text"
                        placeholder="Keterangan (opsional)"
                        value={item.keterangan}
                        onChange={(e) =>
                          onChangeReport((prev) => ({
                            ...prev,
                            pemeriksaanKendaraan: {
                              ...prev.pemeriksaanKendaraan,
                              items: prev.pemeriksaanKendaraan.items.map((it, i) =>
                                i === idx ? { ...it, keterangan: e.target.value } : it
                              )
                            }
                          }))
                        }
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          STEP 5: KEJADIAN OCCURRENCE & RINGKASAN / TINDAK LANJUT
          ===================================================================== */}
      {step === 5 && (
        <div className="space-y-4">
          {/* Mandatory Occurrence Choice (No Pre-selected Default) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3 shadow-xs">
            <label className="block text-sm font-bold text-slate-900 dark:text-white">
              Kejadian Wildlife Hazard Occurrence <span className="text-rose-500">*</span>
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Wajib dipilih secara manual (tidak ada nilai bawaan).
            </p>
            <div className="grid grid-cols-2 gap-3">
              {(['Nihil', 'Ada'] as const).map((choice) => {
                const selected = report.kejadianOccurrence === choice;
                return (
                  <button
                    key={choice}
                    type="button"
                    onClick={() =>
                      onChangeReport((prev) => ({ ...prev, kejadianOccurrence: choice }))
                    }
                    className={`min-h-[52px] px-4 rounded-xl border text-sm font-bold flex items-center justify-between transition cursor-pointer ${
                      selected
                        ? choice === 'Ada'
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-emerald-600 text-white border-emerald-600'
                        : fieldErr('kejadianOccurrence')
                        ? 'bg-rose-50/40 border-rose-400 text-slate-800 dark:text-slate-200'
                        : 'bg-slate-50 dark:bg-slate-950/40 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <span>{choice}</span>
                    {selected && <Check className="w-4 h-4" />}
                  </button>
                );
              })}
            </div>
            {fieldErr('kejadianOccurrence') && (
              <p className="text-xs text-rose-600">{fieldErr('kejadianOccurrence')}</p>
            )}

            {report.kejadianOccurrence === 'Ada' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Catatan Singkat Kejadian (Opsional)
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Kawanan tekukur di threshold RWY 25R pukul 14:20"
                  value={report.catatanOccurrence}
                  onChange={(e) =>
                    onChangeReport((prev) => ({ ...prev, catatanOccurrence: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            )}
          </div>

          {/* Auto-generated Deterministic Summary & Follow-up */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Ringkasan &amp; Tindak Lanjut
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Disusun otomatis berbasis aturan dari data yang Anda input, dan tetap dapat diedit bebas.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateAutoSummary}
                className="min-h-[42px] px-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-950 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Susun Otomatis</span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Ringkasan Kegiatan <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={4}
                placeholder="Ringkasan kegiatan patroli, spesies dominan, zona terpadat, predator, dan kondisi armada..."
                value={report.ringkasan}
                onChange={(e) =>
                  onChangeReport((prev) => ({
                    ...prev,
                    ringkasan: e.target.value,
                    ringkasanDieditManual: true
                  }))
                }
                className={`w-full px-3 py-2.5 rounded-xl border bg-white dark:bg-slate-950 text-sm leading-relaxed ${inputErrClass('ringkasan')}`}
              />
              {fieldErr('ringkasan') && (
                <p className="text-xs text-rose-600 mt-1">{fieldErr('ringkasan')}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Tindak Lanjut <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                placeholder="Rekomendasi tindak lanjut operasional..."
                value={report.tindakLanjut}
                onChange={(e) =>
                  onChangeReport((prev) => ({
                    ...prev,
                    tindakLanjut: e.target.value,
                    ringkasanDieditManual: true
                  }))
                }
                className={`w-full px-3 py-2.5 rounded-xl border bg-white dark:bg-slate-950 text-sm leading-relaxed ${inputErrClass('tindakLanjut')}`}
              />
              {fieldErr('tindakLanjut') && (
                <p className="text-xs text-rose-600 mt-1">{fieldErr('tindakLanjut')}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          STEP 6: PRATINJAU WHATSAPP & SIMPAN
          ===================================================================== */}
      {step === 6 && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-sky-600" />
                  <span>Pratinjau Pesan WhatsApp</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Format teks polos siap kirim sesuai tata naskah Unit Wildlife Hazard CGK/WIII.
                </p>
              </div>
              {finalValidation.isValid && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Siap Simpan Resmi</span>
                </span>
              )}
            </div>

            <pre className="whitespace-pre-wrap break-words font-mono text-[12px] sm:text-[13px] leading-relaxed text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4 max-h-[420px] overflow-y-auto">
              {whatsappPreview}
            </pre>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyWhatsApp}
                className="min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                {copiedWa ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>{copiedWa ? 'Teks Tersalin' : 'Salin Teks'}</span>
              </button>

              <a
                href={`https://wa.me/?text=${encodeURIComponent(whatsappPreview)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Bagikan ke WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={() => exportDailyActivityPDF(report, masterConfig)}
                className="min-h-[44px] px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <FileDown className="w-4 h-4" />
                <span>Unduh PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          STICKY MOBILE-FIRST ACTION BAR
          ===================================================================== */}
      <div className="sticky bottom-2 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200 dark:border-slate-800 rounded-2xl p-2.5 shadow-lg flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {step > 1 && (
            <button
              type="button"
              onClick={() => goToStep(step - 1)}
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Kembali</span>
            </button>
          )}

          <button
            type="button"
            disabled={isSaving}
            onClick={handleAttemptSaveDraft}
            className="min-h-[44px] px-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>Simpan Draf</span>
          </button>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          {step < 6 ? (
            <button
              type="button"
              onClick={() => goToStep(step + 1)}
              className="min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>Berikutnya</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={isSaving}
              onClick={handleAttemptSaveFinal}
              className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Resmi'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
