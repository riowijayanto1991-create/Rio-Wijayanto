import {
  CheckItemStatus,
  FuelLevel,
  VehicleCheckReport,
  VehicleRevisionChange,
  VehicleRevisionEntry,
  VehicleServiceability
} from '../types';
import {
  DailyActivityReport,
  DailyMasterConfig,
  DailyMasterPersonel,
  DailyMasterVehicle,
  DailyShiftType,
  DailyVehicleCheckItemCondition,
  DailyVehicleOperationalCondition
} from '../types/dailyReport';
import {
  formatDailyIndonesianDate,
  getIndonesianDayName,
  isValidDateYMD,
  isValidTimeHHMM
} from './dailyReportCalculator';

export type VehicleChecklistFieldKey =
  | 'oliMesinCoolant'
  | 'sistemRemTangan'
  | 'kondisiBanTekanan'
  | 'lampuUtamaJauhDekat'
  | 'lampuRotaryStroboAirside'
  | 'lampuSeinHazardRem'
  | 'wiperAirPembersih'
  | 'klaksonSirineAirside'
  | 'acKabinKelistrikan'
  | 'kebersihanKendaraan'
  | 'radioAirsideHT'
  | 'birdScarerSoundMegaphone'
  | 'laserBirdDisperser'
  | 'pyroFlareGun'
  | 'binokularTeropong'
  | 'senterTaktisSearchlight'
  | 'jaringNetGunHandling'
  | 'aparKendaraan'
  | 'kotakP3K'
  | 'toolKitDongkrak';

export interface VehicleChecklistItemDef {
  key: VehicleChecklistFieldKey;
  label: string;
  section: 'kelayakan' | 'inventaris';
  isCritical: boolean;
  order: number;
}

export const VEHICLE_KELAYAKAN_ITEMS: VehicleChecklistItemDef[] = [
  { key: 'oliMesinCoolant', label: 'Oli mesin & coolant', section: 'kelayakan', isCritical: true, order: 1 },
  { key: 'sistemRemTangan', label: 'Rem kaki & handbrake', section: 'kelayakan', isCritical: true, order: 2 },
  { key: 'kondisiBanTekanan', label: 'Ban 4 roda + serep', section: 'kelayakan', isCritical: true, order: 3 },
  { key: 'lampuUtamaJauhDekat', label: 'Lampu utama & fog', section: 'kelayakan', isCritical: true, order: 4 },
  { key: 'lampuRotaryStroboAirside', label: 'Rotary strobo amber', section: 'kelayakan', isCritical: true, order: 5 },
  { key: 'lampuSeinHazardRem', label: 'Lampu sein, hazard & rem', section: 'kelayakan', isCritical: true, order: 6 },
  { key: 'wiperAirPembersih', label: 'Wiper & air kaca', section: 'kelayakan', isCritical: false, order: 7 },
  { key: 'klaksonSirineAirside', label: 'Klakson & sirine', section: 'kelayakan', isCritical: false, order: 8 },
  { key: 'acKabinKelistrikan', label: 'AC & kelistrikan 12V', section: 'kelayakan', isCritical: false, order: 9 },
  { key: 'kebersihanKendaraan', label: 'Kebersihan', section: 'kelayakan', isCritical: false, order: 10 }
];

export const VEHICLE_INVENTARIS_ITEMS: VehicleChecklistItemDef[] = [
  { key: 'radioAirsideHT', label: 'Radio HT VHF', section: 'inventaris', isCritical: true, order: 1 },
  { key: 'birdScarerSoundMegaphone', label: 'Megaphone bird scarer', section: 'inventaris', isCritical: false, order: 2 },
  { key: 'laserBirdDisperser', label: 'Bird laser', section: 'inventaris', isCritical: false, order: 3 },
  { key: 'pyroFlareGun', label: 'Flare gun', section: 'inventaris', isCritical: false, order: 4 },
  // Item #5 in spec is numeric "Sisa amunisi flare (butir)" (amunisiFlareButir)
  { key: 'binokularTeropong', label: 'Binokular 10x50', section: 'inventaris', isCritical: false, order: 6 },
  { key: 'senterTaktisSearchlight', label: 'Searchlight', section: 'inventaris', isCritical: false, order: 7 },
  { key: 'jaringNetGunHandling', label: 'Jaring & handling gloves', section: 'inventaris', isCritical: false, order: 8 },
  { key: 'aparKendaraan', label: 'APAR', section: 'inventaris', isCritical: true, order: 9 },
  { key: 'kotakP3K', label: 'Kotak P3K', section: 'inventaris', isCritical: false, order: 10 },
  { key: 'toolKitDongkrak', label: 'Tool kit, kunci roda & dongkrak', section: 'inventaris', isCritical: false, order: 11 }
];

export const ALL_VEHICLE_CHECKLIST_ITEMS: VehicleChecklistItemDef[] = [
  ...VEHICLE_KELAYAKAN_ITEMS,
  ...VEHICLE_INVENTARIS_ITEMS
];

export const VEHICLE_STATUS_CHOICES: Array<'Baik' | 'Rusak' | 'Tidak Ada'> = [
  'Baik',
  'Rusak',
  'Tidak Ada'
];

export const VEHICLE_SHIFT_OPTIONS: DailyShiftType[] = [
  'Pagi 08.00–20.00',
  'Malam 20.00–08.00'
];

export function isItemGood(status?: CheckItemStatus | string | null): boolean {
  const s = String(status || '').trim();
  return s === 'Baik' || s === 'Baik / Normal';
}

export function isItemSelected(status?: CheckItemStatus | string | null): boolean {
  return String(status || '').trim().length > 0;
}

export function normalizeCheckItemStatusForForm(status?: CheckItemStatus | string | null): 'Baik' | 'Rusak' | 'Tidak Ada' | '' {
  const s = String(status || '').trim();
  if (!s) return '';
  if (s === 'Baik' || s === 'Baik / Normal') return 'Baik';
  if (s === 'Tidak Ada') return 'Tidak Ada';
  if (s === 'Rusak' || s === 'Kurang / Perhatian' || s === 'Rusak / Mati / Nihil') return 'Rusak';
  return '';
}

export function normalizeShiftCategory(dinas?: string | null): 'PAGI' | 'MALAM' | '' {
  const s = String(dinas || '').toLowerCase();
  if (!s) return '';
  if (
    s.includes('pagi') ||
    s.includes('apme') ||
    s.includes('08.00–20') ||
    s.includes('08.00-20') ||
    s.includes('08:00 - 20') ||
    s.includes('08:00-20')
  ) {
    return 'PAGI';
  }
  if (
    s.includes('malam') ||
    s.includes('apmg') ||
    s.includes('20.00–08') ||
    s.includes('20.00-08') ||
    s.includes('20:00 - 08') ||
    s.includes('20:00-08')
  ) {
    return 'MALAM';
  }
  return '';
}

export function normalizeVehicleShiftForForm(dinas?: string | null): DailyShiftType | '' {
  const cat = normalizeShiftCategory(dinas);
  if (cat === 'PAGI') return 'Pagi 08.00–20.00';
  if (cat === 'MALAM') return 'Malam 20.00–08.00';
  return '';
}

export function fuelPercentToLegacyLevel(bbmPersen: number | null | undefined): FuelLevel {
  if (bbmPersen === null || bbmPersen === undefined || !Number.isFinite(bbmPersen)) return '';
  if (bbmPersen >= 88) return 'Full (1/1)';
  if (bbmPersen >= 63) return '3/4';
  if (bbmPersen >= 38) return '1/2';
  if (bbmPersen >= 20) return '1/4';
  return 'Kritis / Cadangan (E)';
}

export function legacyFuelLevelToPercent(levelBBM?: string | null): number | null {
  const s = String(levelBBM || '').trim().toLowerCase();
  if (!s) return null;
  const pctMatch = s.match(/(\d{1,3})\s*%/);
  if (pctMatch) {
    const val = Number(pctMatch[1]);
    if (Number.isFinite(val) && val >= 0 && val <= 100) return val;
  }
  if (s.includes('full') || s.includes('1/1')) return 100;
  if (s.includes('3/4')) return 75;
  if (s.includes('1/2')) return 50;
  if (s.includes('1/4')) return 25;
  if (s.includes('kritis') || s.includes('cadangan')) return 10;
  return null;
}

export function resolveFuelPercent(report: Pick<VehicleCheckReport, 'bbmPersen' | 'levelBBM'>): number | null {
  if (typeof report.bbmPersen === 'number' && Number.isFinite(report.bbmPersen)) {
    return Math.max(0, Math.min(100, Math.round(report.bbmPersen)));
  }
  return legacyFuelLevelToPercent(report.levelBBM);
}

export function formatFuelDisplay(report: Pick<VehicleCheckReport, 'bbmPersen' | 'levelBBM'>): string {
  const pct = resolveFuelPercent(report);
  if (pct !== null) {
    return `${pct}%`;
  }
  return String(report.levelBBM || '').trim() || '-';
}

export function formatVehicleTimeSingleWib(rawTime?: string | null): string {
  const clean = String(rawTime || '')
    .replace(/\s*WIB\s*/gi, '')
    .trim();
  if (!clean) return '-';
  return `${clean} WIB`;
}

export function extractDateYMDFromReport(report: Pick<VehicleCheckReport, 'tanggal' | 'hariTanggal' | 'createdAt'>): string {
  if (report.tanggal && isValidDateYMD(report.tanggal)) return report.tanggal;
  const ht = String(report.hariTanggal || '').trim();
  if (isValidDateYMD(ht)) return ht;
  const created = String(report.createdAt || '');
  const isoMatch = created.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch && isValidDateYMD(isoMatch[1])) return isoMatch[1];
  return '';
}

export interface VehicleFinding {
  key: VehicleChecklistFieldKey;
  label: string;
  section: 'kelayakan' | 'inventaris';
  status: string;
  isCritical: boolean;
  keterangan: string;
}

export interface VehicleServiceabilityEvaluation {
  status: VehicleServiceability;
  criticalFindings: VehicleFinding[];
  nonCriticalFindings: VehicleFinding[];
  allFindings: VehicleFinding[];
  hasAllItemsSelected: boolean;
  unselectedCount: number;
}

export function evaluateVehicleServiceability(
  report: Partial<VehicleCheckReport>
): VehicleServiceabilityEvaluation {
  const criticalFindings: VehicleFinding[] = [];
  const nonCriticalFindings: VehicleFinding[] = [];
  let unselectedCount = 0;

  for (const def of ALL_VEHICLE_CHECKLIST_ITEMS) {
    const rawVal = report[def.key];
    const statusStr = String(rawVal || '').trim();
    if (!statusStr) {
      unselectedCount += 1;
      continue;
    }
    if (!isItemGood(statusStr)) {
      const finding: VehicleFinding = {
        key: def.key,
        label: def.label,
        section: def.section,
        status: statusStr,
        isCritical: def.isCritical,
        keterangan: String(report.itemKeterangan?.[def.key] || '').trim()
      };
      if (def.isCritical) {
        criticalFindings.push(finding);
      } else {
        nonCriticalFindings.push(finding);
      }
    }
  }

  const allFindings = [...criticalFindings, ...nonCriticalFindings];
  const status: VehicleServiceability =
    criticalFindings.length > 0
      ? 'TIDAK SIAP OPERASI (UNSERVICEABLE)'
      : 'SIAP OPERASI (SERVICEABLE)';

  return {
    status,
    criticalFindings,
    nonCriticalFindings,
    allFindings,
    hasAllItemsSelected: unselectedCount === 0,
    unselectedCount
  };
}

export interface VehicleWarningsResult {
  odometerDropWarning: string | null;
  previousOdometerKM: number | null;
  previousReportNumber: string | null;
  lowFuelWarning: string | null;
}

function getVehicleReportTimestamp(r: Partial<VehicleCheckReport>): number {
  const ymd = extractDateYMDFromReport({
    tanggal: r.tanggal,
    hariTanggal: r.hariTanggal || '',
    createdAt: r.createdAt || ''
  });
  const hm = String(r.waktuPengecekan || '00:00')
    .replace(/\s*WIB/gi, '')
    .trim();
  if (ymd && isValidTimeHHMM(hm)) {
    const parsed = Date.parse(`${ymd}T${hm}:00+07:00`);
    if (Number.isFinite(parsed)) return parsed;
  }
  const createdMs = Date.parse(String(r.createdAt || ''));
  return Number.isFinite(createdMs) ? createdMs : 0;
}

export function findLatestPreviousVehicleReport(
  current: Pick<VehicleCheckReport, 'id' | 'kendaraanId' | 'nomorLambung' | 'tanggal' | 'hariTanggal' | 'waktuPengecekan' | 'createdAt'>,
  existingReports: VehicleCheckReport[]
): VehicleCheckReport | null {
  const unitCode = String(current.nomorLambung || '').trim().toLowerCase();
  const unitId = String(current.kendaraanId || '').trim().toLowerCase();
  if (!unitCode && !unitId) return null;

  const candidates = (existingReports || []).filter((r) => {
    if (!r || r.id === current.id || r.isDraft) return false;
    if (r.odometerKM === null || r.odometerKM === undefined || !Number.isFinite(Number(r.odometerKM))) {
      return false;
    }
    const rId = String(r.kendaraanId || '').trim().toLowerCase();
    const rCode = String(r.nomorLambung || '').trim().toLowerCase();
    return (unitId && rId === unitId) || (unitCode && rCode === unitCode);
  });

  if (candidates.length === 0) return null;

  const currentTs = getVehicleReportTimestamp(current);
  const prior = candidates.filter((r) => {
    const rTs = getVehicleReportTimestamp(r);
    return currentTs > 0 ? rTs <= currentTs : true;
  });

  const pool = prior.length > 0 ? prior : candidates;
  const sorted = [...pool].sort((a, b) => getVehicleReportTimestamp(b) - getVehicleReportTimestamp(a));
  return sorted[0] || null;
}

export function computeVehicleWarnings(
  report: Partial<VehicleCheckReport>,
  existingReports: VehicleCheckReport[] = []
): VehicleWarningsResult {
  const bbm = resolveFuelPercent({ bbmPersen: report.bbmPersen, levelBBM: report.levelBBM || '' });
  const lowFuelWarning =
    bbm !== null && bbm < 25
      ? `Peringatan BBM rendah (${bbm}% < 25%). Segera lakukan pengisian BBM.`
      : null;

  const currentOdo =
    report.odometerKM !== null && report.odometerKM !== undefined && Number.isFinite(Number(report.odometerKM))
      ? Number(report.odometerKM)
      : null;

  const prev = findLatestPreviousVehicleReport(
    {
      id: report.id || '',
      kendaraanId: report.kendaraanId,
      nomorLambung: report.nomorLambung || '',
      tanggal: report.tanggal,
      hariTanggal: report.hariTanggal || '',
      waktuPengecekan: report.waktuPengecekan || '',
      createdAt: report.createdAt || ''
    },
    existingReports
  );

  const prevOdo = prev && prev.odometerKM !== null && prev.odometerKM !== undefined ? Number(prev.odometerKM) : null;
  let odometerDropWarning: string | null = null;
  if (currentOdo !== null && prevOdo !== null && currentOdo < prevOdo) {
    odometerDropWarning = `Peringatan: Odometer (${currentOdo.toLocaleString('id-ID')} KM) lebih kecil dari pengecekan sebelumnya (${prevOdo.toLocaleString('id-ID')} KM pada ${prev?.reportNumber}).`;
  }

  return {
    odometerDropWarning,
    previousOdometerKM: prevOdo,
    previousReportNumber: prev?.reportNumber || null,
    lowFuelWarning
  };
}

export interface VehicleValidationResult {
  isValid: boolean;
  errors: Record<string, string>;
  errorList: string[];
  warnings: VehicleWarningsResult;
}

export function validateVehicleCheckReport(
  report: Partial<VehicleCheckReport>,
  mode: 'draft' | 'final',
  existingReports: VehicleCheckReport[] = [],
  options?: { requireRevisionReason?: boolean }
): VehicleValidationResult {
  const errors: Record<string, string> = {};
  const warnings = computeVehicleWarnings(report, existingReports);

  if (mode === 'draft') {
    if (!String(report.nomorLambung || '').trim() && !String(report.tanggal || '').trim()) {
      errors.draft = 'Pilih minimal tanggal atau kendaraan sebelum menyimpan draf.';
    }
    return {
      isValid: Object.keys(errors).length === 0,
      errors,
      errorList: Object.values(errors),
      warnings
    };
  }

  if (!report.tanggal || !isValidDateYMD(report.tanggal)) {
    errors.tanggal = 'Tanggal pengecekan wajib diisi.';
  }
  const timeClean = String(report.waktuPengecekan || '').replace(/\s*WIB\s*/gi, '').trim();
  if (!timeClean || !isValidTimeHHMM(timeClean)) {
    errors.waktuPengecekan = 'Jam pengecekan wajib diisi dengan format HH:MM (WIB).';
  }
  if (!String(report.dinas || '').trim()) {
    errors.dinas = 'Dinas wajib dipilih (Pagi 08.00–20.00 atau Malam 20.00–08.00).';
  }
  if (!String(report.pleton || '').trim()) {
    errors.pleton = 'Peleton wajib dipilih.';
  }
  if (!String(report.nomorLambung || '').trim()) {
    errors.nomorLambung = 'Kendaraan operasional wajib dipilih.';
  }

  const odo = report.odometerKM;
  if (odo === null || odo === undefined || !Number.isFinite(Number(odo)) || Number(odo) < 0) {
    errors.odometerKM = 'Angka odometer (KM) wajib diisi dengan benar.';
  }

  const bbm = report.bbmPersen;
  if (bbm === null || bbm === undefined || !Number.isFinite(Number(bbm)) || Number(bbm) < 0 || Number(bbm) > 100) {
    errors.bbmPersen = 'Level BBM (%) wajib diisi antara 0–100%.';
  }

  const ammo = report.amunisiFlareButir;
  if (ammo === null || ammo === undefined || !Number.isFinite(Number(ammo)) || Number(ammo) < 0) {
    errors.amunisiFlareButir = 'Sisa amunisi flare (butir) wajib diisi (isi 0 jika habis).';
  }

  for (const def of ALL_VEHICLE_CHECKLIST_ITEMS) {
    const val = String(report[def.key] || '').trim();
    if (!val) {
      errors[def.key] = `Status "${def.label}" wajib dipilih (Baik / Rusak / Tidak Ada).`;
      continue;
    }
    if (!isItemGood(val)) {
      const ket = String(report.itemKeterangan?.[def.key] || '').trim();
      if (!ket) {
        errors[`ket_${def.key}`] = `Keterangan wajib diisi untuk "${def.label}" (${val}).`;
      }
    }
  }

  if (!String(report.petugasMenyerahkan || '').trim()) {
    errors.petugasMenyerahkan = 'Petugas yang menyerahkan wajib diisi.';
  }
  if (!String(report.petugasMenerima || '').trim()) {
    errors.petugasMenerima = 'Petugas yang menerima wajib diisi.';
  }
  if (!String(report.supervisorLead || '').trim()) {
    errors.supervisorLead = 'Mengetahui (Supervisor / Duty Lead) wajib dipilih dari data master.';
  }

  if (options?.requireRevisionReason && !String(report.alasanRevisi || '').trim()) {
    errors.alasanRevisi = 'Alasan revisi wajib diisi saat merevisi dokumen final.';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    errorList: Object.values(errors),
    warnings
  };
}

/**
 * Generates clean handover/damage summary notes.
 * STRICT RULE: NEVER outputs the phrase "lengkap dan prima" when ANY finding exists (or BBM < 25%).
 */
export function buildAutoVehicleNotes(
  report: Partial<VehicleCheckReport>,
  warnings?: VehicleWarningsResult
): {
  defaultDamageNote: string;
  defaultHandoverNote: string;
} {
  const evalResult = evaluateVehicleServiceability(report);
  const bbm = resolveFuelPercent({ bbmPersen: report.bbmPersen, levelBBM: report.levelBBM || '' });
  const hasLowFuel = (bbm !== null && bbm < 25) || Boolean(warnings?.lowFuelWarning);
  const hasAnyIssue = evalResult.allFindings.length > 0 || hasLowFuel;

  if (!hasAnyIssue) {
    return {
      defaultDamageNote: 'Nihil — tidak ada temuan kerusakan maupun kekurangan inventaris.',
      defaultHandoverNote: 'Kendaraan operasional dan inventaris diserahterimakan dalam kondisi baik dan siap operasi.'
    };
  }

  const lines = evalResult.allFindings.map(
    (f) => `- ${f.label}: ${f.status}${f.keterangan ? ` (${f.keterangan})` : ''}`
  );
  if (hasLowFuel && bbm !== null) {
    lines.push(`- Level BBM rendah: ${bbm}% (< 25%)`);
  }

  return {
    defaultDamageNote: lines.join('\n'),
    defaultHandoverNote:
      evalResult.status === 'TIDAK SIAP OPERASI (UNSERVICEABLE)'
        ? `Kendaraan dinyatakan TIDAK SIAP OPERASI (UNSERVICEABLE) karena ditemukan ${evalResult.criticalFindings.length} temuan kritis. Segera tindaklanjuti perbaikan.`
        : `Kendaraan diserahterimakan dengan catatan ${evalResult.allFindings.length + (hasLowFuel ? 1 : 0)} temuan yang memerlukan perhatian/tindak lanjut.`
  };
}

export function createBlankVehicleCheckReport(reportNumber = ''): VehicleCheckReport {
  return {
    id: `veh_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    reportNumber,
    createdAt: new Date().toISOString(),
    isDraft: true,
    isFinal: false,
    tanggal: '',
    hari: '',
    hariTanggal: '',
    dinas: '',
    waktuPengecekan: '',
    pleton: '',
    petugasMenyerahkan: '',
    petugasMenerima: '',
    supervisorLead: '',
    kendaraanId: '',
    nomorLambung: '',
    platNomor: '',
    merkModel: '',
    odometerKM: null,
    bbmPersen: null,
    levelBBM: '',
    oliMesinCoolant: '',
    sistemRemTangan: '',
    kondisiBanTekanan: '',
    lampuUtamaJauhDekat: '',
    lampuRotaryStroboAirside: '',
    lampuSeinHazardRem: '',
    wiperAirPembersih: '',
    klaksonSirineAirside: '',
    acKabinKelistrikan: '',
    kebersihanKendaraan: '',
    radioAirsideHT: '',
    birdScarerSoundMegaphone: '',
    laserBirdDisperser: '',
    pyroFlareGun: '',
    amunisiFlareButir: null,
    binokularTeropong: '',
    senterTaktisSearchlight: '',
    jaringNetGunHandling: '',
    aparKendaraan: '',
    kotakP3K: '',
    toolKitDongkrak: '',
    itemKeterangan: {},
    statusKelayakan: 'SIAP OPERASI (SERVICEABLE)',
    temuanKritis: [],
    temuanNonKritis: [],
    catatanKerusakanKendala: '',
    catatanSerahTerima: '',
    fotos: [],
    keteranganDokumentasi: '',
    revisionNumber: 0,
    revisionHistory: []
  };
}

export function getSupervisorLeadCandidates(masterConfig: DailyMasterConfig): DailyMasterPersonel[] {
  const active = (masterConfig.personel || []).filter((p) => p.aktif);
  const flagged = active.filter(
    (p) =>
      p.isSupervisorLead ||
      /danpleton|supervisor|lead|head|koordinator/i.test(`${p.jabatan || ''} ${p.nama}`)
  );
  return flagged.length > 0 ? flagged : active;
}

export function formatVehicleCheckWhatsApp(
  v: VehicleCheckReport,
  options?: { withPdfAttachment?: boolean }
): string {
  const evalResult = evaluateVehicleServiceability(v);
  const bbm = resolveFuelPercent({ bbmPersen: v.bbmPersen, levelBBM: v.levelBBM });
  const warnings = computeVehicleWarnings(v, []);
  const autoNotes = buildAutoVehicleNotes(v, warnings);

  const dateDisplay = v.tanggal
    ? formatDailyIndonesianDate(v.tanggal)
    : v.hariTanggal || '-';
  const timeDisplay = formatVehicleTimeSingleWib(v.waktuPengecekan);
  const odoStr =
    v.odometerKM !== null && v.odometerKM !== undefined && Number.isFinite(Number(v.odometerKM))
      ? `${Number(v.odometerKM).toLocaleString('id-ID')} KM`
      : '-';
  const bbmStr = formatFuelDisplay({ bbmPersen: bbm, levelBBM: v.levelBBM });
  const flareStr =
    v.amunisiFlareButir !== null && v.amunisiFlareButir !== undefined
      ? `${v.amunisiFlareButir} butir`
      : '-';

  const formatChecklistLine = (def: VehicleChecklistItemDef): string => {
    const val = String(v[def.key] || '').trim() || '-';
    const ket = String(v.itemKeterangan?.[def.key] || '').trim();
    const mark = isItemGood(val) ? '✅' : val === 'Tidak Ada' ? '⚠️' : val === '-' ? '▫️' : '❌';
    return `• ${def.label}: ${mark} *${val}*${ket ? ` — _${ket}_` : ''}`;
  };

  const kelayakanLines = VEHICLE_KELAYAKAN_ITEMS.map(formatChecklistLine).join('\n');
  const inventarisLines = [
    ...VEHICLE_INVENTARIS_ITEMS.slice(0, 4).map(formatChecklistLine),
    `• Sisa amunisi flare: *${flareStr}*`,
    ...VEHICLE_INVENTARIS_ITEMS.slice(4).map(formatChecklistLine)
  ].join('\n');

  const revisionLine =
    v.revisionNumber && v.revisionNumber > 0 ? `\n📝 *Revisi Dokumen:* Rev-${v.revisionNumber}` : '';

  const damageText = (v.catatanKerusakanKendala || '').trim() || autoNotes.defaultDamageNote;
  const handoverText = (v.catatanSerahTerima || '').trim() || autoNotes.defaultHandoverNote;

  const pdfNote = options?.withPdfAttachment ? '\n\n📎 _BUKTI PDF RESMI terlampir._' : '';

  return `*PT ANGKASA PURA INDONESIA*
*ARFF DIVISION - WILDLIFE HAZARD MANAGEMENT UNIT*
*BANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (CGK/WIII)*
━━━━━━━━━━━━━━━━━━━━
🚙 *BERITA ACARA & PENGECEKAN KENDARAAN OPERASIONAL WHU*

📄 *No. Dokumen:* ${v.reportNumber || '-'}
📅 *Hari / Tanggal:* ${dateDisplay}
⏰ *Jam Pengecekan:* ${timeDisplay}
🌗 *Dinas:* ${v.dinas || '-'}
🛡️ *Peleton:* ${v.pleton || '-'}
🚦 *Status:* *${evalResult.status}*${revisionLine}

*I. IDENTITAS ARMADA*
• Unit / Plat Nomor: *${v.nomorLambung || '-'}* (${v.platNomor || '-'})
• Merk / Tipe: ${v.merkModel?.trim() || '-'}
• Odometer: *${odoStr}*
• Level BBM: *${bbmStr}*${bbm !== null && bbm < 25 ? ' ⚠️ *(BBM RENDAH)*' : ''}

*II.A KELAYAKAN KENDARAAN (10 ITEM)*
${kelayakanLines}

*II.B INVENTARIS & PERLENGKAPAN (11 ITEM)*
${inventarisLines}

*III. SERAH TERIMA*
• Petugas Menyerahkan: *${v.petugasMenyerahkan || '-'}*
• Petugas Menerima: *${v.petugasMenerima || '-'}*
• Mengetahui (Supervisor/Duty Lead): *${v.supervisorLead || '-'}*
• Catatan Kerusakan:
${damageText}
• Catatan Khusus:
${handoverText}${pdfNote}`;
}

export function buildVehicleRevisionEntry(
  prev: VehicleCheckReport,
  next: VehicleCheckReport,
  actorName: string,
  actorEmail: string | undefined,
  reason: string
): VehicleRevisionEntry {
  const changes: VehicleRevisionChange[] = [];
  const compare = (field: string, label: string, oldVal: unknown, newVal: unknown) => {
    const a = String(oldVal ?? '').trim();
    const b = String(newVal ?? '').trim();
    if (a !== b) {
      changes.push({ field, label, before: a || '-', after: b || '-' });
    }
  };

  compare('tanggal', 'Tanggal', prev.tanggal || prev.hariTanggal, next.tanggal || next.hariTanggal);
  compare('waktuPengecekan', 'Jam Pengecekan', prev.waktuPengecekan, next.waktuPengecekan);
  compare('dinas', 'Dinas', prev.dinas, next.dinas);
  compare('pleton', 'Peleton', prev.pleton, next.pleton);
  compare('nomorLambung', 'Kendaraan', prev.nomorLambung, next.nomorLambung);
  compare('odometerKM', 'Odometer (KM)', prev.odometerKM, next.odometerKM);
  compare('bbmPersen', 'Level BBM (%)', formatFuelDisplay(prev), formatFuelDisplay(next));
  compare('amunisiFlareButir', 'Sisa Amunisi Flare (butir)', prev.amunisiFlareButir, next.amunisiFlareButir);
  compare('statusKelayakan', 'Status Kelayakan', prev.statusKelayakan, next.statusKelayakan);
  compare('petugasMenyerahkan', 'Petugas Menyerahkan', prev.petugasMenyerahkan, next.petugasMenyerahkan);
  compare('petugasMenerima', 'Petugas Menerima', prev.petugasMenerima, next.petugasMenerima);
  compare('supervisorLead', 'Mengetahui (Supervisor/Duty Lead)', prev.supervisorLead, next.supervisorLead);
  compare('catatanKerusakanKendala', 'Catatan Kerusakan', prev.catatanKerusakanKendala, next.catatanKerusakanKendala);
  compare('catatanSerahTerima', 'Catatan Khusus', prev.catatanSerahTerima, next.catatanSerahTerima);

  for (const def of ALL_VEHICLE_CHECKLIST_ITEMS) {
    compare(def.key, def.label, prev[def.key], next[def.key]);
    compare(
      `itemKeterangan.${def.key}`,
      `Keterangan ${def.label}`,
      prev.itemKeterangan?.[def.key] || '',
      next.itemKeterangan?.[def.key] || ''
    );
  }

  return {
    revisionNumber: (prev.revisionNumber || 0) + 1,
    revisedAt: new Date().toISOString(),
    revisedBy: actorName || 'Petugas WHU',
    revisedByEmail: actorEmail,
    reason: reason.trim(),
    changes
  };
}

// ============================================================================
// INTEGRATION WITH LAPORAN KEGIATAN HARIAN (DAILY ACTIVITY REPORT)
// ============================================================================

export function findMatchingVehicleChecksForShift(
  tanggal: string,
  dinas: string,
  vehicleReports: VehicleCheckReport[]
): VehicleCheckReport[] {
  const targetDate = String(tanggal || '').trim();
  const targetShift = normalizeShiftCategory(dinas);
  if (!targetDate || !targetShift) return [];

  return (vehicleReports || [])
    .filter((v) => {
      if (!v || v.isDraft) return false;
      const vDate = extractDateYMDFromReport(v);
      const vShift = normalizeShiftCategory(v.dinas);
      return vDate === targetDate && vShift === targetShift;
    })
    .sort((a, b) => getVehicleReportTimestamp(b) - getVehicleReportTimestamp(a));
}

function mapVehicleStatusToDailyCondition(status?: CheckItemStatus): DailyVehicleCheckItemCondition | '' {
  const s = String(status || '').trim();
  if (!s) return '';
  if (s === 'Baik' || s === 'Baik / Normal') return 'Baik';
  if (s === 'Kurang / Perhatian') return 'Perlu Perhatian';
  return 'Rusak';
}

function combineWorstDailyCondition(
  ...statuses: Array<CheckItemStatus | undefined>
): DailyVehicleCheckItemCondition | '' {
  const mapped = statuses.map(mapVehicleStatusToDailyCondition).filter(Boolean) as DailyVehicleCheckItemCondition[];
  if (mapped.length === 0) return '';
  if (mapped.includes('Rusak')) return 'Rusak';
  if (mapped.includes('Perlu Perhatian')) return 'Perlu Perhatian';
  return 'Baik';
}

function mapMasterCheckItemFromVehicleCheck(
  masterItemName: string,
  vc: VehicleCheckReport
): { status: DailyVehicleCheckItemCondition | ''; keterangan: string } {
  const lower = masterItemName.toLowerCase();
  const ket = vc.itemKeterangan || {};
  const joinKets = (...keys: VehicleChecklistFieldKey[]) =>
    keys
      .map((k) => String(ket[k] || '').trim())
      .filter(Boolean)
      .join('; ');

  if (lower.includes('oli') || lower.includes('coolant')) {
    return {
      status: mapVehicleStatusToDailyCondition(vc.oliMesinCoolant),
      keterangan: joinKets('oliMesinCoolant')
    };
  }
  if (lower.includes('rem')) {
    return {
      status: mapVehicleStatusToDailyCondition(vc.sistemRemTangan),
      keterangan: joinKets('sistemRemTangan')
    };
  }
  if (lower.includes('ban')) {
    return {
      status: mapVehicleStatusToDailyCondition(vc.kondisiBanTekanan),
      keterangan: joinKets('kondisiBanTekanan')
    };
  }
  if (lower.includes('strobo') || lower.includes('rotary')) {
    return {
      status: mapVehicleStatusToDailyCondition(vc.lampuRotaryStroboAirside),
      keterangan: joinKets('lampuRotaryStroboAirside')
    };
  }
  if (lower.includes('lampu')) {
    return {
      status: combineWorstDailyCondition(vc.lampuUtamaJauhDekat, vc.lampuSeinHazardRem),
      keterangan: joinKets('lampuUtamaJauhDekat', 'lampuSeinHazardRem')
    };
  }
  if (lower.includes('klakson') || lower.includes('sirine')) {
    return {
      status: mapVehicleStatusToDailyCondition(vc.klaksonSirineAirside),
      keterangan: joinKets('klaksonSirineAirside')
    };
  }
  if (lower.includes('ac') || lower.includes('kelistrikan')) {
    return {
      status: mapVehicleStatusToDailyCondition(vc.acKabinKelistrikan),
      keterangan: joinKets('acKabinKelistrikan')
    };
  }
  if (lower.includes('kebersihan')) {
    return {
      status: mapVehicleStatusToDailyCondition(vc.kebersihanKendaraan),
      keterangan: joinKets('kebersihanKendaraan')
    };
  }
  return { status: '', keterangan: '' };
}

function mapVehicleOperationalCondition(vc: VehicleCheckReport): DailyVehicleOperationalCondition {
  const evalRes = evaluateVehicleServiceability(vc);
  const bbm = resolveFuelPercent({ bbmPersen: vc.bbmPersen, levelBBM: vc.levelBBM });
  if (evalRes.status === 'TIDAK SIAP OPERASI (UNSERVICEABLE)') {
    return 'Unserviceable';
  }
  if (evalRes.allFindings.length > 0 || (bbm !== null && bbm < 25)) {
    return 'Serviceable (Catatan)';
  }
  return 'Serviceable';
}

export function applyVehicleChecksToDailyReport(
  dailyReport: DailyActivityReport,
  vehicleChecks: VehicleCheckReport[],
  masterConfig: DailyMasterConfig
): {
  updated: DailyActivityReport;
  syncedUnits: string[];
} {
  if (!vehicleChecks || vehicleChecks.length === 0) {
    return { updated: dailyReport, syncedUnits: [] };
  }

  // Pick latest finalized check per vehicle unit
  const latestByVehicle = new Map<string, VehicleCheckReport>();
  for (const vc of vehicleChecks) {
    const unitKey = String(vc.nomorLambung || '').trim().toLowerCase();
    if (!unitKey) continue;
    if (!latestByVehicle.has(unitKey)) {
      latestByVehicle.set(unitKey, vc);
    }
  }

  const syncedUnits: string[] = [];
  const nextStatusKendaraan = dailyReport.statusKendaraan.map((unit) => {
    const key = unit.kode.trim().toLowerCase();
    const matched = latestByVehicle.get(key);
    if (!matched) return unit;

    syncedUnits.push(unit.kode);
    const bbm = resolveFuelPercent({ bbmPersen: matched.bbmPersen, levelBBM: matched.levelBBM });
    const odoText =
      matched.odometerKM !== null && matched.odometerKM !== undefined
        ? `Odo ${Number(matched.odometerKM).toLocaleString('id-ID')} KM (${matched.reportNumber})`
        : matched.reportNumber;

    return {
      ...unit,
      kondisi: mapVehicleOperationalCondition(matched),
      bbmPersen: bbm !== null ? bbm : unit.bbmPersen,
      pemakaian: unit.pemakaian?.trim() ? unit.pemakaian : odoText
    };
  });

  // Also ensure any vehicle check unit not yet in dailyReport.statusKendaraan is reflected if in masterConfig
  for (const mv of masterConfig.kendaraan.filter((v) => v.aktif)) {
    const exists = nextStatusKendaraan.some((u) => u.kode.trim().toLowerCase() === mv.kode.trim().toLowerCase());
    if (!exists) {
      const matched = latestByVehicle.get(mv.kode.trim().toLowerCase());
      if (matched) {
        syncedUnits.push(mv.kode);
        const bbm = resolveFuelPercent({ bbmPersen: matched.bbmPersen, levelBBM: matched.levelBBM });
        nextStatusKendaraan.push({
          vehicleId: mv.id,
          kode: mv.kode,
          platNomor: mv.platNomor,
          pemakaian:
            matched.odometerKM !== null && matched.odometerKM !== undefined
              ? `Odo ${Number(matched.odometerKM).toLocaleString('id-ID')} KM (${matched.reportNumber})`
              : matched.reportNumber,
          kondisi: mapVehicleOperationalCondition(matched),
          bbmPersen: bbm
        });
      }
    }
  }

  // Primary vehicle check for pemeriksaanKendaraan section (prefer BST 1 or latest check)
  const primaryCheck =
    Array.from(latestByVehicle.values()).find((v) => v.nomorLambung.toLowerCase().includes('bst 1')) ||
    Array.from(latestByVehicle.values())[0];

  const nextInspection = primaryCheck
    ? {
        enabled: true,
        jam: String(primaryCheck.waktuPengecekan || '').replace(/\s*WIB\s*/gi, '').trim(),
        pemeriksa: primaryCheck.petugasMenyerahkan || dailyReport.pemeriksaanKendaraan.pemeriksa,
        perusahaan: dailyReport.pemeriksaanKendaraan.perusahaan || `WHU (${primaryCheck.nomorLambung})`,
        penerima: primaryCheck.petugasMenerima || dailyReport.pemeriksaanKendaraan.penerima,
        items: dailyReport.pemeriksaanKendaraan.items.map((it) => {
          const mapped = mapMasterCheckItemFromVehicleCheck(it.nama, primaryCheck);
          return {
            ...it,
            status: mapped.status || it.status,
            keterangan: mapped.keterangan || it.keterangan
          };
        })
      }
    : dailyReport.pemeriksaanKendaraan;

  const uniqueSynced = Array.from(new Set(syncedUnits));
  return {
    updated: {
      ...dailyReport,
      statusKendaraan: nextStatusKendaraan,
      pemeriksaanKendaraan: nextInspection
    },
    syncedUnits: uniqueSynced
  };
}

export function resolveVehicleFromMaster(
  kendaraan: DailyMasterVehicle[],
  vehicleIdOrCode: string
): DailyMasterVehicle | undefined {
  const key = String(vehicleIdOrCode || '').trim().toLowerCase();
  if (!key) return undefined;
  return kendaraan.find(
    (v) => v.id.toLowerCase() === key || v.kode.toLowerCase() === key
  );
}

export function syncVehicleReportDateFields(
  tanggal: string
): { tanggal: string; hari: string; hariTanggal: string } {
  if (!isValidDateYMD(tanggal)) {
    return { tanggal: '', hari: '', hariTanggal: '' };
  }
  return {
    tanggal,
    hari: getIndonesianDayName(tanggal),
    hariTanggal: formatDailyIndonesianDate(tanggal)
  };
}
