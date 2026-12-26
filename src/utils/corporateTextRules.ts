import type { AppLanguage } from '../i18n/types';
import type {
  OccurrenceReport,
  PatrolReport,
  VehicleCheckReport,
  WildlifeStrikeReport
} from '../types';
import type { DailyActivityReport } from '../types/dailyReport';

export const DEFAULT_ACUAN_REGULASI = 'ICAO Doc 9137 Part 3';
export const DEFAULT_KOP_NAMA_DIVISI = 'AIRPORT OPERATION, SAFETY & ARFF DIVISION';
export const BRAND_BADGE_TEXT = 'CGK · WHU';

export const CORPORATE_CLASSIFICATION_ID =
  'Dokumen Resmi Korporat - Wildlife Hazard Management (ARFF Division)';
export const CORPORATE_CLASSIFICATION_EN =
  'Official Corporate Document - Wildlife Hazard Management (ARFF Division)';

const EXEC_REPORT_CONFIG_LOCAL_KEY = 'whms_cache_executive_report_config_v1';

let runtimeAcuanRegulasi: string | null = null;
let runtimeKopNamaDivisi: string | null = null;

function readCachedConfigField(field: 'acuanRegulasi' | 'kopNamaDivisi'): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(EXEC_REPORT_CONFIG_LOCAL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const val = parsed?.[field];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  } catch {
    // ignore storage access issues
  }
  return null;
}

export function normalizeAcuanRegulasi(value?: string | null): string {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  return cleaned || DEFAULT_ACUAN_REGULASI;
}

export function normalizeKopNamaDivisi(value?: string | null): string {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  return cleaned || DEFAULT_KOP_NAMA_DIVISI;
}

export function setRuntimeAcuanRegulasi(value?: string | null): void {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  runtimeAcuanRegulasi = cleaned || null;
}

export function getRuntimeAcuanRegulasi(): string {
  if (runtimeAcuanRegulasi) return runtimeAcuanRegulasi;
  const cached = readCachedConfigField('acuanRegulasi');
  if (cached) return cached;
  return DEFAULT_ACUAN_REGULASI;
}

export function setRuntimeKopNamaDivisi(value?: string | null): void {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  runtimeKopNamaDivisi = cleaned || null;
}

export function getRuntimeKopNamaDivisi(): string {
  if (runtimeKopNamaDivisi) return runtimeKopNamaDivisi;
  const cached = readCachedConfigField('kopNamaDivisi');
  if (cached) return cached;
  return DEFAULT_KOP_NAMA_DIVISI;
}

export function formatOfficialFooter(
  lang: AppLanguage = 'id',
  acuanRegulasiOverride?: string
): string {
  const reg = normalizeAcuanRegulasi(acuanRegulasiOverride ?? getRuntimeAcuanRegulasi());
  if (lang === 'en') {
    return `Official Wildlife Hazard Management Document - ARFF Division (${reg})`;
  }
  return `Dokumen Resmi Wildlife Hazard Management - ARFF Division (${reg})`;
}

export function formatCorporateClassification(lang: AppLanguage = 'id'): string {
  return lang === 'en' ? CORPORATE_CLASSIFICATION_EN : CORPORATE_CLASSIFICATION_ID;
}

export type RestrictedTermReportType = 'WOR' | 'WHR' | 'WSR' | 'VEHICLE' | 'DAILY';

export interface RestrictedTermReviewItem {
  id: string;
  reportType: RestrictedTermReportType;
  reportId: string;
  reportNumber: string;
  hariTanggal: string;
  fieldLabel: string;
  matchedTerm: string;
  excerpt: string;
}

export interface RestrictedTermScanResult {
  items: RestrictedTermReviewItem[];
  scannedReportsCount: number;
}

const RESTRICTED_FREE_TEXT_REGEX = /\b(airside|sisi\s+udara|kp\s*326|kp326)\b/i;

export function sanitizeCorporateText(rawText?: string | null): string {
  if (typeof rawText !== 'string') return '';
  if (!rawText) return '';
  return rawText
    .replace(/\bCGK\s+AIRSIDE\b/gi, 'CGK WHU')
    .replace(/\bAirside\s+Safety\b/gi, 'Wildlife Hazard Management')
    .replace(/\bsisi\s+udara\b/gi, 'area pergerakan')
    .replace(/\bairside\b/gi, 'area operasional')
    .replace(/\bkp\s*326\b/gi, DEFAULT_ACUAN_REGULASI)
    .replace(/\bkp326\b/gi, DEFAULT_ACUAN_REGULASI)
    .replace(/2\.026/g, '2026');
}

function extractExcerpt(text: string, matchIndex: number, matchLen: number): string {
  const start = Math.max(0, matchIndex - 28);
  const end = Math.min(text.length, matchIndex + matchLen + 36);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < text.length ? '...' : '';
  return `${prefix}${text.slice(start, end).trim()}${suffix}`;
}

export function scanReportFreeTextForRestrictedTerms(input: {
  patrols?: PatrolReport[];
  occurrences?: OccurrenceReport[];
  strikes?: WildlifeStrikeReport[];
  vehicleReports?: VehicleCheckReport[];
  dailyReports?: DailyActivityReport[];
}): RestrictedTermScanResult {
  const items: RestrictedTermReviewItem[] = [];
  let scannedReportsCount = 0;

  const inspectField = (
    reportType: RestrictedTermReportType,
    reportId: string,
    reportNumber: string,
    hariTanggal: string,
    fieldLabel: string,
    rawValue: unknown
  ) => {
    if (typeof rawValue !== 'string') return;
    const trimmed = rawValue.trim();
    if (!trimmed) return;
    const match = RESTRICTED_FREE_TEXT_REGEX.exec(trimmed);
    if (!match) return;
    items.push({
      id: `${reportType}-${reportId}-${fieldLabel}-${items.length}`,
      reportType,
      reportId,
      reportNumber: reportNumber || '-',
      hariTanggal: hariTanggal || '-',
      fieldLabel,
      matchedTerm: match[0],
      excerpt: extractExcerpt(trimmed, match.index, match[0].length)
    });
  };

  for (const p of input.patrols || []) {
    scannedReportsCount += 1;
    const docNo = p.reportNumber || p.id;
    const dateStr = p.hariTanggal || p.createdAt?.slice(0, 10) || '-';
    inspectField('WOR', p.id, docNo, dateStr, 'Rute Patroli', p.rutePatroli);
    inspectField('WOR', p.id, docNo, dateStr, 'Situasi Operasional', p.situasiOperasional);
    inspectField('WOR', p.id, docNo, dateStr, 'Kondisi Vegetasi', p.kondisiVegetasi);
    inspectField('WOR', p.id, docNo, dateStr, 'Kondisi Drainase', p.kondisiDrainase);
    inspectField('WOR', p.id, docNo, dateStr, 'Potensi Attractant', p.potensiAttractant);
    inspectField('WOR', p.id, docNo, dateStr, 'Habitat Management', p.habitatManagement);
    inspectField('WOR', p.id, docNo, dateStr, 'Area Perhatian', p.areaPerhatian);
    (p.kesimpulan || []).forEach((line, idx) =>
      inspectField('WOR', p.id, docNo, dateStr, `Kesimpulan #${idx + 1}`, line)
    );
    (p.mitigasi || []).forEach((line, idx) =>
      inspectField('WOR', p.id, docNo, dateStr, `Mitigasi #${idx + 1}`, line)
    );
    (p.zoneFindings || []).forEach((f, idx) =>
      inspectField('WOR', p.id, docNo, dateStr, `Catatan Temuan #${idx + 1}`, f.note)
    );
  }

  for (const o of input.occurrences || []) {
    scannedReportsCount += 1;
    const docNo = o.reportNumber || o.id;
    const dateStr = o.hariTanggal || o.createdAt?.slice(0, 10) || '-';
    inspectField('WHR', o.id, docNo, dateStr, 'Lokasi', o.lokasi);
    inspectField('WHR', o.id, docNo, dateStr, 'Kronologi', o.kronologi);
    inspectField('WHR', o.id, docNo, dateStr, 'Hasil Penanganan', o.hasilPenanganan);
    inspectField('WHR', o.id, docNo, dateStr, 'Catatan Dokumentasi', o.keteranganDokumentasi);
    (o.rekomendasiMitigasi || []).forEach((line, idx) =>
      inspectField('WHR', o.id, docNo, dateStr, `Rekomendasi #${idx + 1}`, line)
    );
  }

  for (const s of input.strikes || []) {
    scannedReportsCount += 1;
    const docNo = s.reportNumber || s.id;
    const dateStr = s.hariTanggal || s.createdAt?.slice(0, 10) || '-';
    inspectField('WSR', s.id, docNo, dateStr, 'Lokasi', s.lokasi);
    inspectField('WSR', s.id, docNo, dateStr, 'Kronologi Strike', s.kronologiStrike);
    inspectField('WSR', s.id, docNo, dateStr, 'Keterangan Dampak', s.keteranganDampak);
    inspectField('WSR', s.id, docNo, dateStr, 'Rekomendasi', s.rekomendasi);
    inspectField('WSR', s.id, docNo, dateStr, 'Catatan Dokumentasi', s.keteranganDokumentasi);
    inspectField('WSR', s.id, docNo, dateStr, 'Keterangan Status', s.keteranganStatus);
    (s.mitigasi || []).forEach((line, idx) =>
      inspectField('WSR', s.id, docNo, dateStr, `Mitigasi #${idx + 1}`, line)
    );
  }

  for (const v of input.vehicleReports || []) {
    scannedReportsCount += 1;
    const docNo = v.reportNumber || v.id;
    const dateStr = v.hariTanggal || v.tanggal || v.createdAt?.slice(0, 10) || '-';
    inspectField('VEHICLE', v.id, docNo, dateStr, 'Catatan Kerusakan / Kendala', v.catatanKerusakanKendala);
    inspectField('VEHICLE', v.id, docNo, dateStr, 'Catatan Serah Terima', v.catatanSerahTerima);
    inspectField('VEHICLE', v.id, docNo, dateStr, 'Keterangan Dokumentasi', v.keteranganDokumentasi);
    inspectField('VEHICLE', v.id, docNo, dateStr, 'Alasan Revisi', v.alasanRevisi);
    Object.entries(v.itemKeterangan || {}).forEach(([itemKey, note]) =>
      inspectField('VEHICLE', v.id, docNo, dateStr, `Keterangan ${itemKey}`, note)
    );
  }

  for (const d of input.dailyReports || []) {
    scannedReportsCount += 1;
    const docNo = d.reportNumber || d.id;
    const dateStr = d.tanggal || '-';
    inspectField('DAILY', d.id, docNo, dateStr, 'Ringkasan', d.ringkasan);
    inspectField('DAILY', d.id, docNo, dateStr, 'Tindak Lanjut', d.tindakLanjut);
    inspectField('DAILY', d.id, docNo, dateStr, 'Catatan Occurrence', d.catatanOccurrence);
    (d.timeline || []).forEach((t, idx) =>
      inspectField('DAILY', d.id, docNo, dateStr, `Uraian Timeline #${idx + 1}`, t.uraian)
    );
    (d.patroli || []).forEach((p, idx) => {
      inspectField('DAILY', d.id, docNo, dateStr, `Temuan Sesi #${idx + 1}`, p.temuanPenting);
      inspectField('DAILY', d.id, docNo, dateStr, `Pemotongan Rumput Sesi #${idx + 1}`, p.lokasiPemotonganRumput);
    });
  }

  return { items, scannedReportsCount };
}
