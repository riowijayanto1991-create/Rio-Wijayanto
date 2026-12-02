import {
  PatrolReport,
  SpeciesObservation
} from '../types';
import {
  ZoneConfigItem,
  PatrolZoneEntry,
  PatrolZoneFinding,
  ZoneStatus,
  ZoneComputedSummary,
  SpeciesCrossZoneRecap,
  ObservationBehavior
} from '../types/zoneConfig';
import { DEFAULT_ZONES_SEED } from '../config/defaultZoneConfig';

export const HIGH_COUNT_WARNING_THRESHOLD = 500;

export function getSortedActiveZones(zones?: ZoneConfigItem[]): ZoneConfigItem[] {
  const source = zones && zones.length > 0 ? zones : DEFAULT_ZONES_SEED;
  return [...source]
    .filter((z) => z.aktif)
    .sort((a, b) => a.urutan - b.urutan || a.id - b.id);
}

export function getSortedAllZones(zones?: ZoneConfigItem[]): ZoneConfigItem[] {
  const source = zones && zones.length > 0 ? zones : DEFAULT_ZONES_SEED;
  return [...source].sort((a, b) => a.urutan - b.urutan || a.id - b.id);
}

export function initializeZoneEntries(
  zones: ZoneConfigItem[],
  existingEntries?: PatrolZoneEntry[]
): PatrolZoneEntry[] {
  const activeZones = getSortedAllZones(zones);
  const existingMap = new Map<number, PatrolZoneEntry>();
  (existingEntries || []).forEach((e) => existingMap.set(e.zoneId, e));

  return activeZones.map((z) => {
    const prev = existingMap.get(z.id);
    if (prev) {
      return { ...prev };
    }
    return {
      zoneId: z.id,
      status: 'belum'
    };
  });
}

export function deriveZoneStatus(
  entry: PatrolZoneEntry | undefined,
  findingsInZone: PatrolZoneFinding[]
): ZoneStatus {
  const hasPositiveFinding = findingsInZone.some((f) => Number(f.count) >= 1);
  if (hasPositiveFinding) return 'ada_temuan';
  if (!entry) return 'belum';
  if (entry.status === 'ada_temuan') return 'belum';
  return entry.status || 'belum';
}

export function normalizeEntriesWithFindings(
  zones: ZoneConfigItem[],
  entries: PatrolZoneEntry[],
  findings: PatrolZoneFinding[]
): PatrolZoneEntry[] {
  const initialized = initializeZoneEntries(zones, entries);
  return initialized.map((entry) => {
    const zoneFindings = findings.filter((f) => f.zoneId === entry.zoneId);
    const derived = deriveZoneStatus(entry, zoneFindings);
    if (derived !== entry.status) {
      return {
        ...entry,
        status: derived,
        alasan: derived === 'tidak_diamati' ? entry.alasan : undefined
      };
    }
    return entry;
  });
}

export interface UpsertZoneFindingInput {
  zoneId: number;
  subAreaId?: string;
  subAreaNama?: string;
  speciesId: string;
  speciesNama: string;
  count: number;
  behavior?: ObservationBehavior | '';
  note?: string;
}

export interface UpsertZoneFindingResult {
  findings: PatrolZoneFinding[];
  merged: boolean;
  targetRowId: string;
}

/**
 * Enforces: 1 species = max 1 row per (zoneId + subAreaId).
 * Selecting the same species in the same (zoneId + subAreaId) adds count to the existing row.
 */
export function upsertZoneFinding(
  existingFindings: PatrolZoneFinding[],
  input: UpsertZoneFindingInput
): UpsertZoneFindingResult {
  const cleanSubAreaId = (input.subAreaId || '').trim();
  const cleanSpeciesId = (input.speciesId || input.speciesNama).trim().toLowerCase();
  const safeCount = Math.max(1, Math.floor(Number(input.count) || 1));

  const matchIndex = existingFindings.findIndex((f) => {
    const fSub = (f.subAreaId || '').trim();
    const fSpeciesKey = (f.speciesId || f.speciesNama).trim().toLowerCase();
    return f.zoneId === input.zoneId && fSub === cleanSubAreaId && fSpeciesKey === cleanSpeciesId;
  });

  if (matchIndex >= 0) {
    const target = existingFindings[matchIndex];
    const nextFindings = [...existingFindings];
    const nextNote = input.note?.trim()
      ? target.note?.trim() && target.note.trim() !== input.note.trim()
        ? `${target.note.trim()}; ${input.note.trim()}`
        : input.note.trim()
      : target.note;

    nextFindings[matchIndex] = {
      ...target,
      count: Math.max(1, Math.floor(target.count || 0) + safeCount),
      behavior: input.behavior || target.behavior,
      note: nextNote
    };
    return {
      findings: nextFindings,
      merged: true,
      targetRowId: target.id
    };
  }

  const newId = `zf-${input.zoneId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const newRow: PatrolZoneFinding = {
    id: newId,
    zoneId: input.zoneId,
    subAreaId: cleanSubAreaId || undefined,
    subAreaNama: input.subAreaNama?.trim() || undefined,
    speciesId: input.speciesId || input.speciesNama,
    speciesNama: input.speciesNama.trim(),
    count: safeCount,
    behavior: input.behavior || '',
    note: input.note?.trim() || ''
  };

  return {
    findings: [...existingFindings, newRow],
    merged: false,
    targetRowId: newId
  };
}

export function computeZoneSummaries(
  zones: ZoneConfigItem[],
  entries: PatrolZoneEntry[],
  findings: PatrolZoneFinding[]
): ZoneComputedSummary[] {
  const activeZones = getSortedActiveZones(zones);
  const entryMap = new Map<number, PatrolZoneEntry>();
  entries.forEach((e) => entryMap.set(e.zoneId, e));

  return activeZones.map((zone) => {
    const zoneFindings = findings.filter((f) => f.zoneId === zone.id);
    const entry = entryMap.get(zone.id);
    const status = deriveZoneStatus(entry, zoneFindings);

    const uniqueSpecies = new Set(
      zoneFindings
        .filter((f) => Number(f.count) >= 1)
        .map((f) => (f.speciesId || f.speciesNama).trim().toLowerCase())
    );
    const totalEkor = zoneFindings.reduce((sum, f) => sum + (Math.max(0, Math.floor(Number(f.count) || 0))), 0);

    return {
      zoneId: zone.id,
      zoneName: zone.nama,
      status,
      alasan: status === 'tidak_diamati' ? entry?.alasan : undefined,
      durasiMenit: Number(entry?.durasiMenit) || 0,
      jumlahTitik: Number(entry?.jumlahTitik) || 0,
      speciesCount: uniqueSpecies.size,
      totalEkor
    };
  });
}

export function computeSpeciesCrossZoneRecap(
  zones: ZoneConfigItem[],
  findings: PatrolZoneFinding[]
): SpeciesCrossZoneRecap[] {
  const zoneMap = new Map<number, ZoneConfigItem>();
  getSortedAllZones(zones).forEach((z) => zoneMap.set(z.id, z));

  const grouped = new Map<
    string,
    {
      speciesId: string;
      speciesName: string;
      totalEkor: number;
      byZone: Record<number, number>;
    }
  >();

  findings.forEach((f) => {
    const count = Math.max(0, Math.floor(Number(f.count) || 0));
    if (count < 1) return;
    const key = (f.speciesId || f.speciesNama).trim().toLowerCase();
    const existing = grouped.get(key) || {
      speciesId: f.speciesId || f.speciesNama,
      speciesName: f.speciesNama,
      totalEkor: 0,
      byZone: {}
    };
    existing.totalEkor += count;
    existing.byZone[f.zoneId] = (existing.byZone[f.zoneId] || 0) + count;
    grouped.set(key, existing);
  });

  return Array.from(grouped.values())
    .map((item) => {
      const zoneIds = Object.keys(item.byZone)
        .map((id) => Number(id))
        .sort((a, b) => a - b);
      const zoneSpreadText = zoneIds
        .map((zId) => `Z${zId} (${item.byZone[zId]})`)
        .join(', ');
      return {
        speciesId: item.speciesId,
        speciesName: item.speciesName,
        totalEkor: item.totalEkor,
        zoneIds,
        zoneSpreadText,
        byZone: item.byZone
      };
    })
    .sort((a, b) => b.totalEkor - a.totalEkor || a.speciesName.localeCompare(b.speciesName, 'id-ID'));
}

export function computeTotalPopulasiFromFindings(findings: PatrolZoneFinding[]): number {
  return findings.reduce((sum, f) => sum + Math.max(0, Math.floor(Number(f.count) || 0)), 0);
}

/**
 * Keeps PatrolReport.temuanSatwa & totalPopulasiTeramati synced with zoneFindings
 * so legacy charts/exports remain completely consistent.
 */
export function syncLegacyTemuanSatwaFromZones(
  zones: ZoneConfigItem[],
  findings: PatrolZoneFinding[]
): { temuanSatwa: SpeciesObservation[]; totalPopulasiTeramati: number } {
  const recap = computeSpeciesCrossZoneRecap(zones, findings);
  const temuanSatwa: SpeciesObservation[] = recap.map((r, idx) => ({
    id: `obs-${r.speciesId}-${idx}`,
    spesies: r.speciesName,
    jumlah: r.totalEkor,
    keterangan: `Sebaran: ${r.zoneSpreadText}`
  }));
  const totalPopulasiTeramati = computeTotalPopulasiFromFindings(findings);
  return { temuanSatwa, totalPopulasiTeramati };
}

export function isLegacyPatrolReport(report: PatrolReport): boolean {
  return !(Array.isArray(report.zoneEntries) && report.zoneEntries.length > 0);
}

export function countCompletedZones(summaries: ZoneComputedSummary[]): number {
  return summaries.filter((s) => s.status !== 'belum').length;
}

export interface ZoneValidationError {
  zoneId: number;
  zoneName: string;
  message: string;
}

export interface ZoneValidationWarning {
  findingId: string;
  zoneId: number;
  speciesNama: string;
  count: number;
  message: string;
}

export interface PatrolZoneValidationResult {
  isValid: boolean;
  errors: ZoneValidationError[];
  warnings: ZoneValidationWarning[];
}

export function validatePatrolZonesForFinalization(
  zones: ZoneConfigItem[],
  entries: PatrolZoneEntry[],
  findings: PatrolZoneFinding[]
): PatrolZoneValidationResult {
  const activeZones = getSortedActiveZones(zones);
  const entryMap = new Map<number, PatrolZoneEntry>();
  entries.forEach((e) => entryMap.set(e.zoneId, e));

  const errors: ZoneValidationError[] = [];
  const warnings: ZoneValidationWarning[] = [];

  activeZones.forEach((zone) => {
    const entry = entryMap.get(zone.id);
    const zoneFindings = findings.filter((f) => f.zoneId === zone.id);
    const status = deriveZoneStatus(entry, zoneFindings);

    if (status === 'belum') {
      errors.push({
        zoneId: zone.id,
        zoneName: zone.nama,
        message: `Zona ${zone.id} masih berstatus "Belum diamati". Pilih temuan, "Nihil", atau "Tidak diamati".`
      });
      return;
    }

    if (status === 'tidak_diamati') {
      if (!entry?.alasan || !entry.alasan.trim()) {
        errors.push({
          zoneId: zone.id,
          zoneName: zone.nama,
          message: `Zona ${zone.id} berstatus "Tidak diamati" wajib mencantumkan alasan.`
        });
      }
      return;
    }

    // status is 'nihil' or 'ada_temuan' -> durasiMenit and jumlahTitik are required
    const durasi = Number(entry?.durasiMenit);
    const titik = Number(entry?.jumlahTitik);
    if (!Number.isFinite(durasi) || durasi < 1) {
      errors.push({
        zoneId: zone.id,
        zoneName: zone.nama,
        message: `Zona ${zone.id}: Durasi pengamatan (menit) wajib diisi minimal 1 menit.`
      });
    }
    if (!Number.isFinite(titik) || titik < 1 || !Number.isInteger(titik)) {
      errors.push({
        zoneId: zone.id,
        zoneName: zone.nama,
        message: `Zona ${zone.id}: Jumlah titik dikunjungi wajib diisi bilangan bulat minimal 1.`
      });
    }

    // Validate rows inside zone
    const activeSubAreas = zone.subAreas.filter((sa) => sa.aktif);
    zoneFindings.forEach((f) => {
      if (!f.speciesNama || !f.speciesNama.trim()) {
        errors.push({
          zoneId: zone.id,
          zoneName: zone.nama,
          message: `Zona ${zone.id}: Jenis satwa tidak boleh kosong.`
        });
      }
      if (!Number.isInteger(Number(f.count)) || Number(f.count) < 1) {
        errors.push({
          zoneId: zone.id,
          zoneName: zone.nama,
          message: `Zona ${zone.id} (${f.speciesNama || 'Satwa'}): Jumlah harus bilangan bulat ≥ 1.`
        });
      }
      if (zone.subAreaWajib && activeSubAreas.length > 0 && (!f.subAreaId || !f.subAreaId.trim())) {
        errors.push({
          zoneId: zone.id,
          zoneName: zone.nama,
          message: `Zona ${zone.id} (${f.speciesNama || 'Satwa'}): Sub-area wajib dipilih sesuai konfigurasi zona.`
        });
      }
      if (Number(f.count) > HIGH_COUNT_WARNING_THRESHOLD) {
        warnings.push({
          findingId: f.id,
          zoneId: zone.id,
          speciesNama: f.speciesNama,
          count: Number(f.count),
          message: `Jumlah ${f.speciesNama} di Zona ${zone.id} tercatat ${f.count} ekor (> ${HIGH_COUNT_WARNING_THRESHOLD}). Mohon pastikan angka sudah benar.`
        });
      }
    });
  });

  return {
    isValid: errors.length === 0,
    errors,
    warnings
  };
}

export function getHighCountWarnings(findings: PatrolZoneFinding[]): ZoneValidationWarning[] {
  return findings
    .filter((f) => Number(f.count) > HIGH_COUNT_WARNING_THRESHOLD)
    .map((f) => ({
      findingId: f.id,
      zoneId: f.zoneId,
      speciesNama: f.speciesNama,
      count: Number(f.count),
      message: `Peringatan jumlah besar: ${f.speciesNama} pada Zona ${f.zoneId} tercatat ${f.count} ekor (> ${HIGH_COUNT_WARNING_THRESHOLD}).`
    }));
}

export function formatZoneStatusLabel(status: ZoneStatus): string {
  switch (status) {
    case 'ada_temuan':
      return 'Ada temuan';
    case 'nihil':
      return 'Nihil (0 ekor)';
    case 'tidak_diamati':
      return 'Tidak diamati';
    case 'belum':
    default:
      return 'Belum diamati';
  }
}

export function resolveZonesForReport(
  report: PatrolReport,
  activeConfigZones: ZoneConfigItem[]
): ZoneConfigItem[] {
  if (report.zoneConfigSnapshot && report.zoneConfigSnapshot.length > 0) {
    return getSortedAllZones(report.zoneConfigSnapshot);
  }
  return getSortedAllZones(activeConfigZones);
}
