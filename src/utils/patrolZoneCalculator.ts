import {
  PatrolReport,
  SelectiveLethalItem,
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
  sisi?: string;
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
 * Enforces: 1 species = max 1 row per (zoneId + subAreaId + sisi).
 * Selecting the same species in the same (zoneId + subAreaId + sisi) adds count to the existing row.
 */
export function upsertZoneFinding(
  existingFindings: PatrolZoneFinding[],
  input: UpsertZoneFindingInput
): UpsertZoneFindingResult {
  const cleanSubAreaId = (input.subAreaId || '').trim();
  const cleanSisi = (input.sisi || '').trim().toLowerCase();
  const cleanSpeciesId = (input.speciesId || input.speciesNama).trim().toLowerCase();
  const safeCount = Math.max(1, Math.floor(Number(input.count) || 1));

  const matchIndex = existingFindings.findIndex((f) => {
    const fSub = (f.subAreaId || '').trim();
    const fSisi = (f.sisi || '').trim().toLowerCase();
    const fSpeciesKey = (f.speciesId || f.speciesNama).trim().toLowerCase();
    return f.zoneId === input.zoneId && fSub === cleanSubAreaId && fSisi === cleanSisi && fSpeciesKey === cleanSpeciesId;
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
      sisi: input.sisi?.trim() || target.sisi,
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
    sisi: input.sisi?.trim() || undefined,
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

export function computeDistinctSpeciesCount(findings: PatrolZoneFinding[]): number {
  const keys = new Set<string>();
  findings.forEach((f) => {
    if (Math.floor(Number(f.count) || 0) >= 1) {
      const k = (f.speciesId || f.speciesNama || '').trim().toLowerCase();
      if (k) keys.add(k);
    }
  });
  return keys.size;
}

export interface PelumpuhanLethalMismatchResult {
  hasMismatch: boolean;
  zonesAffected: number[];
  speciesNames: string[];
  totalPelumpuhanEkor: number;
}

/**
 * Checks if any zone observation recorded behavior === 'pelumpuhan' while
 * selective lethal control has 0 individuals / no items.
 */
export function checkPelumpuhanLethalMismatch(
  findings: PatrolZoneFinding[],
  lethalItems: SelectiveLethalItem[] = [],
  explicitTotalLethal?: number
): PelumpuhanLethalMismatchResult {
  const pelumpuhanRows = findings.filter(
    (f) => f.behavior === 'pelumpuhan' && Math.floor(Number(f.count) || 0) >= 1
  );
  if (pelumpuhanRows.length === 0) {
    return {
      hasMismatch: false,
      zonesAffected: [],
      speciesNames: [],
      totalPelumpuhanEkor: 0
    };
  }

  const itemTotal = (lethalItems || []).reduce((sum, item) => sum + Math.max(0, Math.floor(Number(item.jumlah) || 0)), 0);
  const effectiveLethal = typeof explicitTotalLethal === 'number' ? Math.max(itemTotal, explicitTotalLethal) : itemTotal;

  const zonesAffected = Array.from(new Set(pelumpuhanRows.map((r) => r.zoneId))).sort((a, b) => a - b);
  const speciesNames = Array.from(new Set(pelumpuhanRows.map((r) => r.speciesNama).filter(Boolean)));
  const totalPelumpuhanEkor = pelumpuhanRows.reduce((sum, r) => sum + Math.max(0, Math.floor(Number(r.count) || 0)), 0);

  return {
    hasMismatch: effectiveLethal === 0,
    zonesAffected,
    speciesNames,
    totalPelumpuhanEkor
  };
}

export interface WorDraftInput {
  zones: ZoneConfigItem[];
  entries: PatrolZoneEntry[];
  findings: PatrolZoneFinding[];
  cuaca?: string;
  fenomenaCuaca?: string;
  situasiOperasional?: string;
  habitat?: {
    kondisiVegetasi?: string;
    kondisiDrainase?: string;
    potensiAttractant?: string;
    habitatManagement?: string;
    areaPerhatian?: string;
  };
  nonLethal?: {
    mobileDispersal?: string;
    auditoryDeterrent?: string;
    visualDeterrent?: string;
    monitoringFlyway?: string;
  };
  lethalItems?: SelectiveLethalItem[];
}

/**
 * Builds editable draft Conclusion (kesimpulan) & Mitigation (mitigasi) bullets
 * strictly from observed data (no hardcoded fabricated claims).
 */
export function generateWorConclusionAndMitigationDraft(
  input: WorDraftInput
): { kesimpulan: string[]; mitigasi: string[] } {
  const summaries = computeZoneSummaries(input.zones, input.entries, input.findings);
  const recap = computeSpeciesCrossZoneRecap(input.zones, input.findings);
  const totalPop = computeTotalPopulasiFromFindings(input.findings);
  const jenisCount = computeDistinctSpeciesCount(input.findings);

  const observedSummaries = summaries.filter((s) => s.status === 'ada_temuan' || s.status === 'nihil');
  const notObservedSummaries = summaries.filter((s) => s.status === 'tidak_diamati');
  const zonesWithFindings = summaries.filter((s) => s.status === 'ada_temuan');

  const kesimpulan: string[] = [];

  if (observedSummaries.length > 0 || notObservedSummaries.length > 0) {
    const observedLabels = observedSummaries.map((s) => `Zona ${s.zoneId}`).join(', ');
    const notObsLabels = notObservedSummaries
      .map((s) => `Zona ${s.zoneId}${s.alasan ? ` (${s.alasan})` : ''}`)
      .join(', ');
    if (observedSummaries.length > 0 && notObservedSummaries.length > 0) {
      kesimpulan.push(
        `Patroli pengamatan satwa liar dilaksanakan pada ${observedLabels}, sedangkan ${notObsLabels} berstatus tidak diamati.`
      );
    } else if (observedSummaries.length > 0) {
      kesimpulan.push(`Seluruh ${observedSummaries.length} zona teramati (${observedLabels}) telah diperiksa sesuai jadwal patroli.`);
    } else {
      kesimpulan.push(`Belum terdapat zona yang diamati; ${notObsLabels} tercatat tidak diamati.`);
    }
  }

  if (totalPop > 0 && recap.length > 0) {
    const topSpecies = recap
      .slice(0, 3)
      .map((r) => `${r.speciesName} (${r.totalEkor} ekor)`)
      .join(', ');
    const criticalZoneHits = zonesWithFindings.filter((s) => s.zoneId <= 3);
    const critNote =
      criticalZoneHits.length > 0
        ? ` Termasuk temuan pada area kritis operasi (${criticalZoneHits.map((z) => `Zona ${z.zoneId}: ${z.totalEkor} ekor`).join(', ')}).`
        : '';
    kesimpulan.push(
      `Total teramati ${totalPop} individu dari ${jenisCount} jenis satwa liar pada ${zonesWithFindings.length} zona, dengan dominasi ${topSpecies}.${critNote}`
    );
  } else if (observedSummaries.length > 0) {
    kesimpulan.push('Tidak ditemukan aktivitas satwa liar (nihil) pada seluruh zona yang diamati selama periode patroli.');
  }

  const mismatch = checkPelumpuhanLethalMismatch(input.findings, input.lethalItems || []);
  const totalLethal = (input.lethalItems || []).reduce((acc, it) => acc + Math.max(0, Number(it.jumlah) || 0), 0);
  const nonLethalActions = [
    input.nonLethal?.mobileDispersal?.trim() ? `Mobile Dispersal: ${input.nonLethal.mobileDispersal.trim()}` : '',
    input.nonLethal?.auditoryDeterrent?.trim() ? `Auditory Deterrent: ${input.nonLethal.auditoryDeterrent.trim()}` : '',
    input.nonLethal?.visualDeterrent?.trim() ? `Visual Deterrent: ${input.nonLethal.visualDeterrent.trim()}` : '',
    input.nonLethal?.monitoringFlyway?.trim() ? `Monitoring Flyway: ${input.nonLethal.monitoringFlyway.trim()}` : ''
  ].filter(Boolean);

  if (nonLethalActions.length > 0 || totalLethal > 0) {
    const parts: string[] = [];
    if (nonLethalActions.length > 0) {
      parts.push(`pengendalian non-lethal (${nonLethalActions.join('; ')})`);
    }
    if (totalLethal > 0) {
      const lethalDetail = (input.lethalItems || [])
        .map((i) => `${i.spesies} ${i.jumlah} ekor${i.metode ? ` [${i.metode}]` : ''}`)
        .join(', ');
      parts.push(`selective lethal control sebanyak ${totalLethal} ekor (${lethalDetail})`);
    } else {
      parts.push('selective lethal control nihil');
    }
    kesimpulan.push(`Tindakan pengendalian telah dilaksanakan melalui ${parts.join(' dan ')}.`);
  }

  if (mismatch.hasMismatch) {
    kesimpulan.push(
      `Perhatian: terdapat catatan perilaku pelumpuhan (${mismatch.speciesNames.join(', ')} pada Zona ${mismatch.zonesAffected.join(', ')}), namun pencatatan selective lethal control masih nihil dan perlu sinkronisasi.`
    );
  }

  const weatherParts = [input.cuaca?.trim(), input.fenomenaCuaca?.trim()].filter(Boolean);
  if (weatherParts.length > 0 || input.situasiOperasional?.trim()) {
    const textParts: string[] = [];
    if (weatherParts.length > 0) textParts.push(`kondisi cuaca ${weatherParts.join(' / ')}`);
    if (input.situasiOperasional?.trim()) textParts.push(`situasi operasional ${input.situasiOperasional.trim()}`);
    kesimpulan.push(`Pengamatan dilakukan pada ${textParts.join(' dengan ')}.`);
  }

  const mitigasi: string[] = [];
  const criticalZones = zonesWithFindings.filter((s) => s.zoneId <= 3);
  if (criticalZones.length > 0) {
    mitigasi.push(
      `Lanjutkan patroli intensif dan penyisiran berkala pada zona runway prioritas (${criticalZones.map((z) => `Zona ${z.zoneId}`).join(', ')}) serta pastikan kesiapan perangkat dispersal.`
    );
  } else if (zonesWithFindings.length > 0) {
    mitigasi.push(
      `Pertahankan pemantauan lintasan terbang dan penyisiran rutin pada zona dengan temuan (${zonesWithFindings.map((z) => `Zona ${z.zoneId}`).join(', ')}).`
    );
  } else if (observedSummaries.length > 0) {
    mitigasi.push('Pertahankan jadwal patroli preventif dan pemantauan flyway di sekitar area pergerakan pesawat.');
  }

  const habNotes = [
    input.habitat?.kondisiVegetasi?.trim() ? `vegetasi (${input.habitat.kondisiVegetasi.trim()})` : '',
    input.habitat?.kondisiDrainase?.trim() ? `drainase (${input.habitat.kondisiDrainase.trim()})` : '',
    input.habitat?.potensiAttractant?.trim() ? `attractant (${input.habitat.potensiAttractant.trim()})` : ''
  ].filter(Boolean);
  if (habNotes.length > 0 || input.habitat?.areaPerhatian?.trim()) {
    const areaSuffix = input.habitat?.areaPerhatian?.trim() ? ` terutama pada area ${input.habitat.areaPerhatian.trim()}` : '';
    mitigasi.push(
      `Lakukan pengendalian habitat dan pengawasan ${habNotes.length > 0 ? habNotes.join(', ') : 'area prioritas'}${areaSuffix} bersama unit terkait.`
    );
  }

  if (notObservedSummaries.length > 0) {
    mitigasi.push(
      `Jadwalkan pemeriksaan lanjutan pada ${notObservedSummaries.map((s) => `Zona ${s.zoneId}`).join(', ')} setelah kendala (${notObservedSummaries.map((s) => s.alasan || 'operasional').join('; ')}) teratasi.`
    );
  }

  if (mismatch.hasMismatch) {
    mitigasi.push(
      `Verifikasi dan lengkapi data selective lethal control untuk temuan berstatus pelumpuhan pada Zona ${mismatch.zonesAffected.join(', ')}.`
    );
  }

  return { kesimpulan, mitigasi };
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
  findings: PatrolZoneFinding[],
  lang: 'id' | 'en' = 'id'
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
    const zLabel = lang === 'en' ? `Zone ${zone.id}` : `Zona ${zone.id}`;

    if (status === 'belum') {
      errors.push({
        zoneId: zone.id,
        zoneName: zone.nama,
        message:
          lang === 'en'
            ? `${zLabel} is still marked "Not observed". Record findings, select "None", or mark "Not observed".`
            : `${zLabel} masih berstatus "Belum diamati". Pilih temuan, "Nihil", atau "Tidak diamati".`
      });
      return;
    }

    if (status === 'tidak_diamati') {
      if (!entry?.alasan || !entry.alasan.trim()) {
        errors.push({
          zoneId: zone.id,
          zoneName: zone.nama,
          message:
            lang === 'en'
              ? `${zLabel} marked "Not observed" must include a reason.`
              : `${zLabel} berstatus "Tidak diamati" wajib mencantumkan alasan.`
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
        message:
          lang === 'en'
            ? `${zLabel}: Observation duration (minutes) must be at least 1 minute.`
            : `${zLabel}: Durasi pengamatan (menit) wajib diisi minimal 1 menit.`
      });
    }
    if (!Number.isFinite(titik) || titik < 1 || !Number.isInteger(titik)) {
      errors.push({
        zoneId: zone.id,
        zoneName: zone.nama,
        message:
          lang === 'en'
            ? `${zLabel}: Number of visited points must be an integer of at least 1.`
            : `${zLabel}: Jumlah titik dikunjungi wajib diisi bilangan bulat minimal 1.`
      });
    }

    // Validate rows inside zone
    const activeSubAreas = zone.subAreas.filter((sa) => sa.aktif);
    zoneFindings.forEach((f) => {
      if (!f.speciesNama || !f.speciesNama.trim()) {
        errors.push({
          zoneId: zone.id,
          zoneName: zone.nama,
          message:
            lang === 'en'
              ? `${zLabel}: Species cannot be empty.`
              : `${zLabel}: Jenis satwa tidak boleh kosong.`
        });
      }
      if (!Number.isInteger(Number(f.count)) || Number(f.count) < 1) {
        errors.push({
          zoneId: zone.id,
          zoneName: zone.nama,
          message:
            lang === 'en'
              ? `${zLabel} (${f.speciesNama || 'Species'}): Count must be an integer ≥ 1.`
              : `${zLabel} (${f.speciesNama || 'Satwa'}): Jumlah harus bilangan bulat ≥ 1.`
        });
      }
      if (zone.subAreaWajib && activeSubAreas.length > 0 && (!f.subAreaId || !f.subAreaId.trim())) {
        errors.push({
          zoneId: zone.id,
          zoneName: zone.nama,
          message:
            lang === 'en'
              ? `${zLabel} (${f.speciesNama || 'Species'}): Sub-area selection is required by zone configuration.`
              : `${zLabel} (${f.speciesNama || 'Satwa'}): Sub-area wajib dipilih sesuai konfigurasi zona.`
        });
      }
      if (Number(f.count) > HIGH_COUNT_WARNING_THRESHOLD) {
        warnings.push({
          findingId: f.id,
          zoneId: zone.id,
          speciesNama: f.speciesNama,
          count: Number(f.count),
          message:
            lang === 'en'
              ? `Count for ${f.speciesNama} in ${zLabel} is ${f.count} individuals (> ${HIGH_COUNT_WARNING_THRESHOLD}). Please verify the number.`
              : `Jumlah ${f.speciesNama} di ${zLabel} tercatat ${f.count} ekor (> ${HIGH_COUNT_WARNING_THRESHOLD}). Mohon pastikan angka sudah benar.`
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

export function getHighCountWarnings(findings: PatrolZoneFinding[], lang: 'id' | 'en' = 'id'): ZoneValidationWarning[] {
  return findings
    .filter((f) => Number(f.count) > HIGH_COUNT_WARNING_THRESHOLD)
    .map((f) => ({
      findingId: f.id,
      zoneId: f.zoneId,
      speciesNama: f.speciesNama,
      count: Number(f.count),
      message:
        lang === 'en'
          ? `High count warning: ${f.speciesNama} in Zone ${f.zoneId} recorded ${f.count} individuals (> ${HIGH_COUNT_WARNING_THRESHOLD}).`
          : `Peringatan jumlah besar: ${f.speciesNama} pada Zona ${f.zoneId} tercatat ${f.count} ekor (> ${HIGH_COUNT_WARNING_THRESHOLD}).`
    }));
}

export function formatZoneStatusLabel(status: ZoneStatus, lang: 'id' | 'en' = 'id'): string {
  switch (status) {
    case 'ada_temuan':
      return lang === 'en' ? 'Observed (Findings)' : 'Ada temuan';
    case 'nihil':
      return lang === 'en' ? 'None (0 individuals)' : 'Nihil (0 ekor)';
    case 'tidak_diamati':
      return lang === 'en' ? 'Not observed' : 'Tidak diamati';
    case 'belum':
    default:
      return lang === 'en' ? 'Not observed' : 'Belum diamati';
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
