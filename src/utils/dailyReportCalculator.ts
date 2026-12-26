import {
  DailyActivityReport,
  DailyMasterConfig,
  DailyPatrolSession,
  DailyPeakCountPair,
  DailyPeakCountSummary,
  DailySessionSummary,
  DailyShiftType,
  DailySpeciesTotalEntry,
  DailyTimelineItem,
  DailyValidationResult,
  DailyZoneTotalEntry
} from '../types/dailyReport';
import {
  createBlankDailyReport,
  createDailyReportId,
  createDailyReportNumber,
  createEmptyVehicleInspection,
  createInitialVehicleStatusList
} from '../config/defaultDailyMasterConfig';

const INDONESIAN_DAYS = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu'
];

const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember'
];

export function isValidDateYMD(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function getIndonesianDayName(dateStr: string): string {
  if (!isValidDateYMD(dateStr)) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return INDONESIAN_DAYS[dt.getDay()] || '';
}

export function formatDailyIndonesianDate(dateStr: string): string {
  if (!isValidDateYMD(dateStr)) return dateStr || '-';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dayName = getIndonesianDayName(dateStr);
  const monthName = INDONESIAN_MONTHS[m - 1] || '';
  return `${dayName}, ${String(d).padStart(2, '0')} ${monthName} ${y}`;
}

export function isValidTimeHHMM(val: string): boolean {
  if (typeof val !== 'string') return false;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(val.trim());
}

export function parseTimeToMinutes(val: string): number | null {
  const clean = (val || '').trim();
  if (!isValidTimeHHMM(clean)) return null;
  const [hh, mm] = clean.split(':').map(Number);
  return hh * 60 + mm;
}

/**
 * Normalizes HH:MM to shift-relative minutes so overnight night shifts (20:00 -> 08:00)
 * sort 20:00..23:59 before 00:00..08:00 seamlessly.
 */
export function normalizeShiftTimeMinutes(
  timeStr: string,
  dinas: DailyShiftType | '',
  hasLateEveningEntry = false
): number | null {
  const base = parseTimeToMinutes(timeStr);
  if (base === null) return null;

  if (dinas === 'Malam 20.00–08.00') {
    // Shift starts at 20:00 and crosses midnight to 08:00 (+ tolerance up to 13:59)
    return base < 14 * 60 ? base + 1440 : base;
  }

  if (hasLateEveningEntry && base < 6 * 60) {
    return base + 1440;
  }

  return base;
}

export function sortTimelineItems(
  items: DailyTimelineItem[],
  dinas: DailyShiftType | ''
): DailyTimelineItem[] {
  const hasLateEvening = items.some((it) => {
    const mins = parseTimeToMinutes(it.jamMulai);
    return mins !== null && mins >= 18 * 60;
  });

  return [...items]
    .map((item, originalIndex) => {
      const start = normalizeShiftTimeMinutes(item.jamMulai, dinas, hasLateEvening);
      let end = normalizeShiftTimeMinutes(item.jamSelesai, dinas, hasLateEvening);
      if (start !== null && end !== null && end < start) {
        end += 1440;
      }
      return { item, originalIndex, start, end };
    })
    .sort((a, b) => {
      if (a.start === null && b.start === null) return a.originalIndex - b.originalIndex;
      if (a.start === null) return 1;
      if (b.start === null) return -1;
      if (a.start !== b.start) return a.start - b.start;

      if (a.end === null && b.end === null) return a.originalIndex - b.originalIndex;
      if (a.end === null) return 1;
      if (b.end === null) return -1;
      if (a.end !== b.end) return a.end - b.end;

      return a.originalIndex - b.originalIndex;
    })
    .map((entry) => entry.item);
}

function buildPredatorLookup(masterConfig: DailyMasterConfig): Map<string, boolean> {
  const map = new Map<string, boolean>();
  for (const sp of masterConfig.jenisSatwa) {
    map.set(sp.nama.trim().toLowerCase(), Boolean(sp.isPredator));
  }
  return map;
}

export function calculateSessionSummary(
  session: DailyPatrolSession,
  masterConfig: DailyMasterConfig
): DailySessionSummary {
  const predatorLookup = buildPredatorLookup(masterConfig);
  const zones = [...masterConfig.zona].filter((z) => z.aktif).sort((a, b) => a.id - b.id);

  const unobservedMap = new Map<number, string[]>();
  for (const uz of session.zonaTidakDiamati || []) {
    const arr = unobservedMap.get(uz.zona) || [];
    const reason = (uz.alasan || '').trim();
    if (reason) arr.push(reason);
    else if (arr.length === 0) arr.push('Tidak diamati');
    unobservedMap.set(uz.zona, arr);
  }

  const speciesMap = new Map<
    string,
    { displayName: string; isPredator: boolean; total: number; byZone: Record<number, number> }
  >();
  const zoneSumMap = new Map<number, number>();
  let totalEkor = 0;

  for (const obs of session.pengamatan || []) {
    const rawName = (obs.jenisSatwa || '').trim();
    const count = Number(obs.jumlah);
    if (!rawName || !Number.isFinite(count) || count < 0) continue;

    // If zone was marked unobserved in the same session, exclude from observed totals
    if (unobservedMap.has(obs.zona)) continue;

    totalEkor += count;
    zoneSumMap.set(obs.zona, (zoneSumMap.get(obs.zona) || 0) + count);

    const key = rawName.toLowerCase();
    const existing = speciesMap.get(key) || {
      displayName: rawName,
      isPredator: Boolean(predatorLookup.get(key)),
      total: 0,
      byZone: {}
    };
    existing.total += count;
    existing.byZone[obs.zona] = (existing.byZone[obs.zona] || 0) + count;
    speciesMap.set(key, existing);
  }

  const totalPerJenis: DailySpeciesTotalEntry[] = Array.from(speciesMap.values())
    .filter((entry) => entry.total > 0)
    .map((entry) => ({
      jenisSatwa: entry.displayName,
      isPredator: entry.isPredator,
      total: entry.total,
      byZone: entry.byZone
    }))
    .sort((a, b) => b.total - a.total || a.jenisSatwa.localeCompare(b.jenisSatwa, 'id-ID'));

  const totalPerZona: DailyZoneTotalEntry[] = zones.map((z) => {
    const reasons = unobservedMap.get(z.id);
    if (reasons) {
      return {
        zona: z.id,
        zonaNama: z.nama,
        status: 'tidak_diamati',
        total: null,
        alasanTidakDiamati: reasons
      };
    }
    return {
      zona: z.id,
      zonaNama: z.nama,
      status: 'diamati',
      total: zoneSumMap.get(z.id) || 0,
      alasanTidakDiamati: []
    };
  });

  const jamLabel =
    session.jamMulai && session.jamSelesai
      ? `${session.jamMulai}–${session.jamSelesai}`
      : session.jamMulai || session.jamSelesai || '-';

  return {
    sessionId: session.id,
    sesiKe: session.sesiKe,
    jamLabel,
    totalEkor,
    jumlahJenis: totalPerJenis.length,
    totalPerJenis,
    totalPerZona,
    unobservedZones: session.zonaTidakDiamati || []
  };
}

/**
 * Peak Count:
 * - Within each session, sum counts per (jenisSatwa, zona) pair.
 * - Across all sessions, take the MAXIMUM count for each (jenisSatwa, zona) pair.
 * - Sum across pairs per jenis, per zona, and overall grand total.
 * - Zones that were NEVER observed in any session (or when 0 sessions exist) are marked
 *   status 'tidak_diamati' (displayed as "tidak diamati", NEVER 0).
 */
export function calculatePeakCount(
  sessions: DailyPatrolSession[],
  masterConfig: DailyMasterConfig
): DailyPeakCountSummary {
  const predatorLookup = buildPredatorLookup(masterConfig);
  const zones = [...masterConfig.zona].filter((z) => z.aktif).sort((a, b) => a.id - b.id);

  // Track whether a zone was observed in AT LEAST ONE session
  const zoneObservedInAnySession = new Map<number, boolean>();
  const zoneSkippedReasons = new Map<number, Set<string>>();
  for (const z of zones) {
    zoneObservedInAnySession.set(z.id, false);
    zoneSkippedReasons.set(z.id, new Set<string>());
  }

  // key: `${speciesKey}__${zona}`
  const peakPairMap = new Map<
    string,
    { displayName: string; isPredator: boolean; zona: number; peakJumlah: number }
  >();

  for (const session of sessions || []) {
    const unobservedSet = new Set<number>();
    for (const uz of session.zonaTidakDiamati || []) {
      unobservedSet.add(uz.zona);
      const reasonSet = zoneSkippedReasons.get(uz.zona) || new Set<string>();
      const r = (uz.alasan || '').trim();
      if (r) reasonSet.add(r);
      zoneSkippedReasons.set(uz.zona, reasonSet);
    }

    for (const z of zones) {
      if (!unobservedSet.has(z.id)) {
        zoneObservedInAnySession.set(z.id, true);
      }
    }

    // Intra-session aggregation per (species, zona)
    const sessionPairs = new Map<
      string,
      { displayName: string; speciesKey: string; zona: number; count: number }
    >();

    for (const obs of session.pengamatan || []) {
      const rawName = (obs.jenisSatwa || '').trim();
      const count = Number(obs.jumlah);
      if (!rawName || !Number.isFinite(count) || count < 0) continue;
      if (unobservedSet.has(obs.zona)) continue;

      const speciesKey = rawName.toLowerCase();
      const pairKey = `${speciesKey}__${obs.zona}`;
      const cur = sessionPairs.get(pairKey) || {
        displayName: rawName,
        speciesKey,
        zona: obs.zona,
        count: 0
      };
      cur.count += count;
      sessionPairs.set(pairKey, cur);
    }

    for (const [pairKey, pairVal] of sessionPairs.entries()) {
      if (pairVal.count <= 0) continue;
      const existingPeak = peakPairMap.get(pairKey);
      const isPredator = Boolean(predatorLookup.get(pairVal.speciesKey));
      if (!existingPeak) {
        peakPairMap.set(pairKey, {
          displayName: pairVal.displayName,
          isPredator,
          zona: pairVal.zona,
          peakJumlah: pairVal.count
        });
      } else if (pairVal.count > existingPeak.peakJumlah) {
        existingPeak.peakJumlah = pairVal.count;
      }
    }
  }

  const pairs: DailyPeakCountPair[] = Array.from(peakPairMap.values())
    .map((p) => ({
      jenisSatwa: p.displayName,
      isPredator: p.isPredator,
      zona: p.zona,
      peakJumlah: p.peakJumlah
    }))
    .sort((a, b) => b.peakJumlah - a.peakJumlah || a.zona - b.zona);

  const speciesAgg = new Map<
    string,
    { displayName: string; isPredator: boolean; total: number; byZone: Record<number, number> }
  >();
  const zoneAgg = new Map<number, number>();
  let grandTotal = 0;

  for (const pair of pairs) {
    grandTotal += pair.peakJumlah;
    zoneAgg.set(pair.zona, (zoneAgg.get(pair.zona) || 0) + pair.peakJumlah);

    const spKey = pair.jenisSatwa.toLowerCase();
    const cur = speciesAgg.get(spKey) || {
      displayName: pair.jenisSatwa,
      isPredator: pair.isPredator,
      total: 0,
      byZone: {}
    };
    cur.total += pair.peakJumlah;
    cur.byZone[pair.zona] = (cur.byZone[pair.zona] || 0) + pair.peakJumlah;
    speciesAgg.set(spKey, cur);
  }

  const totalPerJenis: DailySpeciesTotalEntry[] = Array.from(speciesAgg.values())
    .map((sp) => ({
      jenisSatwa: sp.displayName,
      isPredator: sp.isPredator,
      total: sp.total,
      byZone: sp.byZone
    }))
    .sort((a, b) => b.total - a.total || a.jenisSatwa.localeCompare(b.jenisSatwa, 'id-ID'));

  const hasAnySession = (sessions || []).length > 0;
  const totalPerZona: DailyZoneTotalEntry[] = zones.map((z) => {
    const observed = hasAnySession && Boolean(zoneObservedInAnySession.get(z.id));
    const reasons = Array.from(zoneSkippedReasons.get(z.id) || []);
    if (!observed) {
      return {
        zona: z.id,
        zonaNama: z.nama,
        status: 'tidak_diamati',
        total: null,
        alasanTidakDiamati: reasons
      };
    }
    return {
      zona: z.id,
      zonaNama: z.nama,
      status: 'diamati',
      total: zoneAgg.get(z.id) || 0,
      alasanTidakDiamati: reasons
    };
  });

  const maxSpeciesTotal = totalPerJenis.length > 0 ? totalPerJenis[0].total : 0;
  const dominantSpecies =
    maxSpeciesTotal > 0
      ? totalPerJenis
          .filter((s) => s.total === maxSpeciesTotal)
          .map((s) => ({ jenisSatwa: s.jenisSatwa, peakTotal: s.total }))
      : [];

  const observedZoneEntries = totalPerZona.filter(
    (z) => z.status === 'diamati' && (z.total || 0) > 0
  );
  const maxZoneTotal =
    observedZoneEntries.length > 0
      ? Math.max(...observedZoneEntries.map((z) => z.total || 0))
      : 0;
  const densestZones =
    maxZoneTotal > 0
      ? observedZoneEntries
          .filter((z) => z.total === maxZoneTotal)
          .map((z) => ({ zona: z.zona, zonaNama: z.zonaNama, peakTotal: z.total || 0 }))
      : [];

  const predatorSpeciesObserved = totalPerJenis
    .filter((s) => s.isPredator && s.total > 0)
    .map((s) => ({ jenisSatwa: s.jenisSatwa, peakTotal: s.total }));

  const unobservedZoneDetails = zones
    .map((z) => {
      const reasons = Array.from(zoneSkippedReasons.get(z.id) || []);
      const wasNeverObserved = !hasAnySession || !zoneObservedInAnySession.get(z.id);
      if (reasons.length === 0 && !wasNeverObserved) return null;
      return {
        zona: z.id,
        zonaNama: z.nama,
        reasons: reasons.length > 0 ? reasons : ['Belum dilakukan pengamatan']
      };
    })
    .filter((x): x is { zona: number; zonaNama: string; reasons: string[] } => x !== null);

  return {
    pairs,
    totalPerJenis,
    totalPerZona,
    grandTotal,
    predatorSpeciesObserved,
    dominantSpecies,
    densestZones,
    unobservedZoneDetails
  };
}

/**
 * Rule-based (non-AI) draft generator for Ringkasan and Tindak Lanjut.
 * Only reflects entered fields; leaves editable by officer.
 */
export function generateAutoSummaryAndFollowUp(
  report: DailyActivityReport,
  masterConfig: DailyMasterConfig
): { ringkasan: string; tindakLanjut: string } {
  const sessionSummaries = (report.patroli || []).map((s) =>
    calculateSessionSummary(s, masterConfig)
  );
  const peak = calculatePeakCount(report.patroli || [], masterConfig);

  const summaryLines: string[] = [];
  const followUpLines: string[] = [];

  // 1. Occurrence status
  if (report.kejadianOccurrence === 'Ada') {
    const note = (report.catatanOccurrence || '').trim();
    summaryLines.push(
      `Kejadian wildlife hazard occurrence: Ada${note ? ` (${note})` : ''}.`
    );
    followUpLines.push(
      `Lakukan investigasi, mitigasi lanjutan, serta pelaporan WHR/WSR atas kejadian wildlife hazard occurrence${note ? ` (${note})` : ''}.`
    );
  } else if (report.kejadianOccurrence === 'Nihil') {
    summaryLines.push('Kejadian wildlife hazard occurrence selama dinas: Nihil.');
  }

  // 2. Patrol sessions & totals
  if (sessionSummaries.length > 0) {
    const sesiParts = sessionSummaries.map(
      (ss) => `Sesi ${ss.sesiKe} (${ss.jamLabel}): ${ss.totalEkor} ekor (${ss.jumlahJenis} jenis)`
    );
    summaryLines.push(
      `Patroli lapangan dilaksanakan ${sessionSummaries.length} sesi (${sesiParts.join('; ')}). Peak count gabungan tercatat ${peak.grandTotal} ekor.`
    );
  } else {
    summaryLines.push('Belum terdapat sesi patroli yang tercatat pada laporan ini.');
  }

  // 3. Dominant species & densest zone
  if (peak.dominantSpecies.length > 0) {
    const domStr = peak.dominantSpecies
      .map((d) => `${d.jenisSatwa} (${d.peakTotal} ekor)`)
      .join(', ');
    summaryLines.push(`Jenis satwa dominan: ${domStr}.`);
  }

  if (peak.densestZones.length > 0) {
    const zoneStr = peak.densestZones
      .map((z) => `Zona ${z.zona} (${z.peakTotal} ekor)`)
      .join(', ');
    summaryLines.push(`Zona terpadat: ${zoneStr}.`);
  }

  // 4. Predators
  if (peak.predatorSpeciesObserved.length > 0) {
    const predStr = peak.predatorSpeciesObserved
      .map((p) => `${p.jenisSatwa} (${p.peakTotal} ekor)`)
      .join(', ');
    summaryLines.push(`Terdeteksi satwa predator: ${predStr}.`);
    followUpLines.push(
      `Tingkatkan pengawasan dan pengendalian attractant serta pengusiran terhadap satwa predator (${peak.predatorSpeciesObserved.map((p) => p.jenisSatwa).join(', ')}).`
    );
  }

  // 5. Selective lethal control & important findings
  const lethalItems: string[] = [];
  const findingsNotes: string[] = [];
  for (const s of report.patroli || []) {
    if (s.selectiveLethalStatus === 'Ada' && (s.selectiveLethalItems || []).length > 0) {
      for (const li of s.selectiveLethalItems) {
        if (li.jenisSatwa && li.jumlah > 0) {
          lethalItems.push(`${li.jenisSatwa} (${li.jumlah} ekor)`);
        }
      }
    }
    const f = (s.temuanPenting || '').trim();
    if (f) findingsNotes.push(`Sesi ${s.sesiKe}: ${f}`);
  }
  if (lethalItems.length > 0) {
    summaryLines.push(`Selective lethal control tercatat: ${lethalItems.join(', ')}.`);
  }
  if (findingsNotes.length > 0) {
    summaryLines.push(`Temuan penting patroli: ${findingsNotes.join('; ')}.`);
  }

  // 6. Unobserved zones & reasons
  const explicitlyUnobserved: Array<{ zona: number; alasan: string[] }> = [];
  for (const z of peak.totalPerZona) {
    if (z.status === 'tidak_diamati' && (report.patroli || []).length > 0) {
      explicitlyUnobserved.push({
        zona: z.zona,
        alasan: z.alasanTidakDiamati.length > 0 ? z.alasanTidakDiamati : ['tidak diamati']
      });
    }
  }
  // Also surface per-session skips even if another session covered the zone
  const sessionSkipNotes: string[] = [];
  for (const s of report.patroli || []) {
    for (const uz of s.zonaTidakDiamati || []) {
      const reason = (uz.alasan || '').trim() || 'tanpa keterangan';
      sessionSkipNotes.push(`Zona ${uz.zona} pada Sesi ${s.sesiKe} (${reason})`);
    }
  }

  if (explicitlyUnobserved.length > 0) {
    const uzText = explicitlyUnobserved
      .map((u) => `Zona ${u.zona} (${u.alasan.join(', ')})`)
      .join('; ');
    summaryLines.push(`Zona tidak diamati pada seluruh sesi: ${uzText}.`);
    followUpLines.push(
      `Prioritaskan pengamatan pada zona yang belum teramati (${explicitlyUnobserved.map((u) => `Zona ${u.zona}`).join(', ')}) pada patroli/dinas berikutnya.`
    );
  } else if (sessionSkipNotes.length > 0) {
    summaryLines.push(`Catatan zona tidak diamati per sesi: ${sessionSkipNotes.join('; ')}.`);
  }

  // 7. Vehicle fuel < 25% & vehicle condition issues
  const lowFuelVehicles = (report.statusKendaraan || []).filter(
    (v) => v.bbmPersen !== null && Number.isFinite(v.bbmPersen) && v.bbmPersen < 25
  );
  if (lowFuelVehicles.length > 0) {
    const fuelList = lowFuelVehicles
      .map((v) => `${v.kode} ${v.platNomor ? `(${v.platNomor})` : ''} sisa BBM ${v.bbmPersen}%`.trim())
      .join(', ');
    summaryLines.push(`Peringatan BBM kendaraan di bawah 25%: ${fuelList}.`);
    followUpLines.push(
      `Segera lakukan pengisian BBM untuk ${lowFuelVehicles.map((v) => v.kode).join(', ')} sebelum operasional patroli berikutnya.`
    );
  }

  const unserviceableVehicles = (report.statusKendaraan || []).filter(
    (v) => v.kondisi === 'Unserviceable' || v.kondisi === 'Serviceable (Catatan)'
  );
  if (unserviceableVehicles.length > 0) {
    const condList = unserviceableVehicles
      .map((v) => `${v.kode}: ${v.kondisi}`)
      .join(', ');
    followUpLines.push(`Koordinasikan pengecekan/perbaikan teknis unit kendaraan (${condList}).`);
  }

  if (report.pemeriksaanKendaraan?.enabled) {
    const issueItems = (report.pemeriksaanKendaraan.items || []).filter(
      (it) => it.status === 'Perlu Perhatian' || it.status === 'Rusak'
    );
    if (issueItems.length > 0) {
      followUpLines.push(
        `Tindak lanjuti temuan pemeriksaan kendaraan: ${issueItems
          .map((it) => `${it.nama} (${it.status}${it.keterangan ? ` - ${it.keterangan}` : ''})`)
          .join(', ')}.`
      );
    }
  }

  if (followUpLines.length === 0) {
    followUpLines.push(
      'Lanjutkan patroli rutin di seluruh zona aktif dan pertahankan kesiapsiagaan personel serta kendaraan operasional.'
    );
  }

  return {
    ringkasan: summaryLines.join(' '),
    tindakLanjut: followUpLines.join(' ')
  };
}

export function findDuplicateDailyReport(
  report: Pick<DailyActivityReport, 'id' | 'tanggal' | 'dinas'>,
  existingReports: DailyActivityReport[]
): DailyActivityReport | null {
  if (!report.tanggal || !report.dinas) return null;
  return (
    existingReports.find(
      (r) => r.id !== report.id && r.tanggal === report.tanggal && r.dinas === report.dinas
    ) || null
  );
}

/**
 * Validates numeric bounds, HH:MM format, mandatory fields, and checks duplicate tanggal+dinas.
 * Rejects negative numbers and malformed HH:MM even in draft mode.
 */
export function validateDailyReport(
  report: DailyActivityReport,
  mode: 'draft' | 'final',
  existingReports: DailyActivityReport[] = []
): DailyValidationResult {
  const errors: Record<string, string> = {};

  const addError = (key: string, message: string) => {
    if (!errors[key]) errors[key] = message;
  };

  // Validate timeline times (all modes) & required fields (final)
  (report.timeline || []).forEach((row, idx) => {
    const label = `Baris timeline #${idx + 1}`;
    if (row.jamMulai && !isValidTimeHHMM(row.jamMulai)) {
      addError(`timeline.${idx}.jamMulai`, `${label}: format jam mulai harus HH:MM (00:00–23:59).`);
    }
    if (row.jamSelesai && !isValidTimeHHMM(row.jamSelesai)) {
      addError(`timeline.${idx}.jamSelesai`, `${label}: format jam selesai harus HH:MM (00:00–23:59).`);
    }
    if (mode === 'final') {
      if (!row.jamMulai) {
        addError(`timeline.${idx}.jamMulai`, `${label}: jam mulai wajib diisi.`);
      }
      if (!row.namaKegiatan.trim()) {
        addError(`timeline.${idx}.namaKegiatan`, `${label}: nama kegiatan wajib diisi.`);
      }
    }
  });

  // Validate patrol sessions
  (report.patroli || []).forEach((sesi, sIdx) => {
    const sLabel = `Patroli Sesi ${sesi.sesiKe || sIdx + 1}`;
    if (sesi.jamMulai && !isValidTimeHHMM(sesi.jamMulai)) {
      addError(`patroli.${sIdx}.jamMulai`, `${sLabel}: format jam mulai harus HH:MM (00:00–23:59).`);
    }
    if (sesi.jamSelesai && !isValidTimeHHMM(sesi.jamSelesai)) {
      addError(`patroli.${sIdx}.jamSelesai`, `${sLabel}: format jam selesai harus HH:MM (00:00–23:59).`);
    }

    // Weather non-negative checks
    if (
      sesi.cuaca?.kecepatanAnginKt !== null &&
      sesi.cuaca?.kecepatanAnginKt !== undefined &&
      sesi.cuaca.kecepatanAnginKt < 0
    ) {
      addError(
        `patroli.${sIdx}.cuaca.kecepatanAnginKt`,
        `${sLabel}: kecepatan angin tidak boleh bernilai negatif.`
      );
    }
    if (
      sesi.cuaca?.visibilitasKm !== null &&
      sesi.cuaca?.visibilitasKm !== undefined &&
      sesi.cuaca.visibilitasKm < 0
    ) {
      addError(
        `patroli.${sIdx}.cuaca.visibilitasKm`,
        `${sLabel}: jarak pandang (visibilitas) tidak boleh bernilai negatif.`
      );
    }

    // Observation rows
    (sesi.pengamatan || []).forEach((obs, oIdx) => {
      if (!Number.isFinite(obs.jumlah) || obs.jumlah < 0) {
        addError(
          `patroli.${sIdx}.pengamatan.${oIdx}.jumlah`,
          `${sLabel} baris #${oIdx + 1}: jumlah satwa tidak boleh negatif.`
        );
      }
      if (mode === 'final') {
        if (!obs.jenisSatwa.trim()) {
          addError(
            `patroli.${sIdx}.pengamatan.${oIdx}.jenisSatwa`,
            `${sLabel} baris #${oIdx + 1}: jenis satwa wajib dipilih.`
          );
        }
        if (!obs.zona || obs.zona < 1) {
          addError(
            `patroli.${sIdx}.pengamatan.${oIdx}.zona`,
            `${sLabel} baris #${oIdx + 1}: zona wajib dipilih.`
          );
        }
      }
    });

    // Unobserved zones
    (sesi.zonaTidakDiamati || []).forEach((uz, uIdx) => {
      if (mode === 'final' && !uz.alasan.trim()) {
        addError(
          `patroli.${sIdx}.zonaTidakDiamati.${uIdx}.alasan`,
          `${sLabel}: alasan Zona ${uz.zona} tidak diamati wajib diisi.`
        );
      }
    });

    // Selective lethal items
    if (sesi.selectiveLethalStatus === 'Ada') {
      if (mode === 'final' && (sesi.selectiveLethalItems || []).length === 0) {
        addError(
          `patroli.${sIdx}.selectiveLethalItems`,
          `${sLabel}: tambahkan minimal 1 jenis satwa pada selective lethal control atau pilih Nihil.`
        );
      }
      (sesi.selectiveLethalItems || []).forEach((li, lIdx) => {
        if (!Number.isFinite(li.jumlah) || li.jumlah < 0) {
          addError(
            `patroli.${sIdx}.selectiveLethalItems.${lIdx}.jumlah`,
            `${sLabel}: jumlah selective lethal tidak boleh negatif.`
          );
        } else if (mode === 'final' && li.jumlah === 0) {
          addError(
            `patroli.${sIdx}.selectiveLethalItems.${lIdx}.jumlah`,
            `${sLabel}: jumlah selective lethal harus lebih dari 0.`
          );
        }
        if (mode === 'final' && !li.jenisSatwa.trim()) {
          addError(
            `patroli.${sIdx}.selectiveLethalItems.${lIdx}.jenisSatwa`,
            `${sLabel}: pilih jenis satwa pada selective lethal.`
          );
        }
      });
    }

    if (mode === 'final' && !sesi.jamMulai) {
      addError(`patroli.${sIdx}.jamMulai`, `${sLabel}: jam patroli wajib diisi.`);
    }
  });

  // Vehicle inspection (optional)
  if (report.pemeriksaanKendaraan?.enabled) {
    if (
      report.pemeriksaanKendaraan.jam &&
      !isValidTimeHHMM(report.pemeriksaanKendaraan.jam)
    ) {
      addError(
        'pemeriksaanKendaraan.jam',
        'Pemeriksaan kendaraan: format jam harus HH:MM (00:00–23:59).'
      );
    }
    if (mode === 'final') {
      if (!report.pemeriksaanKendaraan.jam) {
        addError('pemeriksaanKendaraan.jam', 'Jam pemeriksaan kendaraan wajib diisi.');
      }
      if (!report.pemeriksaanKendaraan.pemeriksa.trim()) {
        addError('pemeriksaanKendaraan.pemeriksa', 'Nama pemeriksa kendaraan wajib diisi.');
      }
      if (!report.pemeriksaanKendaraan.penerima.trim()) {
        addError('pemeriksaanKendaraan.penerima', 'Nama penerima kendaraan wajib diisi.');
      }
    }
  }

  // Vehicle status fuel bounds (always) and required fields (final)
  (report.statusKendaraan || []).forEach((veh, vIdx) => {
    if (veh.bbmPersen !== null && veh.bbmPersen !== undefined) {
      if (!Number.isFinite(veh.bbmPersen) || veh.bbmPersen < 0 || veh.bbmPersen > 100) {
        addError(
          `statusKendaraan.${vIdx}.bbmPersen`,
          `${veh.kode}: persentase BBM harus antara 0% sampai 100%.`
        );
      }
    }
    if (mode === 'final') {
      if (!veh.pemakaian.trim()) {
        addError(`statusKendaraan.${vIdx}.pemakaian`, `${veh.kode}: kolom pemakaian wajib diisi.`);
      }
      if (!veh.kondisi) {
        addError(`statusKendaraan.${vIdx}.kondisi`, `${veh.kode}: kondisi kendaraan wajib dipilih.`);
      }
      if (veh.bbmPersen === null || veh.bbmPersen === undefined || Number.isNaN(veh.bbmPersen)) {
        addError(`statusKendaraan.${vIdx}.bbmPersen`, `${veh.kode}: persentase BBM wajib diisi.`);
      }
    }
  });

  // Final-only mandatory shift & occurrence checks
  if (mode === 'final') {
    if (!isValidDateYMD(report.tanggal)) {
      addError('tanggal', 'Tanggal dinas wajib diisi dengan format valid.');
    }
    if (!report.peleton.trim()) {
      addError('peleton', 'Pleton wajib dipilih.');
    }
    if (!report.dinas) {
      addError('dinas', 'Dinas (Pagi 08.00–20.00 / Malam 20.00–08.00) wajib dipilih.');
    }
    if (!report.personel || report.personel.length === 0) {
      addError('personel', 'Minimal 1 personel bertugas wajib dipilih.');
    }
    (report.tidakHadir || []).forEach((abs, aIdx) => {
      if (!abs.nama.trim()) {
        addError(`tidakHadir.${aIdx}.nama`, `Ketidakhadiran #${aIdx + 1}: nama personel wajib dipilih.`);
      }
      if (!abs.alasan.trim()) {
        addError(`tidakHadir.${aIdx}.alasan`, `Ketidakhadiran #${aIdx + 1}: alasan ketidakhadiran wajib diisi.`);
      }
    });
    if (report.kejadianOccurrence !== 'Ada' && report.kejadianOccurrence !== 'Nihil') {
      addError(
        'kejadianOccurrence',
        'Status kejadian wildlife hazard occurrence (Ada / Nihil) wajib dipilih.'
      );
    }
    if (!report.ringkasan.trim()) {
      addError('ringkasan', 'Ringkasan kegiatan wajib diisi atau dibuat otomatis.');
    }
    if (!report.tindakLanjut.trim()) {
      addError('tindakLanjut', 'Tindak lanjut wajib diisi atau dibuat otomatis.');
    }
  }

  const dup = findDuplicateDailyReport(report, existingReports);
  const duplicateWarning = dup
    ? `Peringatan: Sudah ada laporan (${dup.reportNumber}${dup.isDraft ? ' - Draf' : ''}) untuk tanggal ${formatDailyIndonesianDate(dup.tanggal)} pada ${dup.dinas}.`
    : null;

  const errorList = Object.values(errors);
  return {
    isValid: errorList.length === 0,
    errors,
    errorList,
    duplicateWarning
  };
}

/**
 * Duplicates structural shift setup (peleton, dinas, personel, active vehicles)
 * WITHOUT copying any observation counts, patrol sessions, occurrence selection, weather, or summary.
 */
export function duplicateDailyReportWithoutObservations(
  source: DailyActivityReport,
  masterConfig: DailyMasterConfig
): DailyActivityReport {
  const blank = createBlankDailyReport(masterConfig);
  return {
    ...blank,
    id: createDailyReportId('lkh'),
    reportNumber: createDailyReportNumber(),
    createdAt: new Date().toISOString(),
    isDraft: true,
    tanggal: '',
    hari: '',
    peleton: source.peleton || '',
    dinas: source.dinas || '',
    personel: [...(source.personel || [])],
    tidakHadir: [],
    timeline: [],
    patroli: [],
    pemeriksaanKendaraan: createEmptyVehicleInspection(masterConfig),
    statusKendaraan: createInitialVehicleStatusList(masterConfig),
    kejadianOccurrence: '',
    catatanOccurrence: '',
    ringkasan: '',
    tindakLanjut: '',
    ringkasanDieditManual: false
  };
}

function resolveGreeting(dinas: DailyShiftType | ''): string {
  if (dinas === 'Malam 20.00–08.00') return 'Selamat malam,';
  return 'Selamat pagi/siang,';
}

/**
 * Formats DailyActivityReport into clean plain-text WhatsApp format:
 * - Single-asterisk headings (*JUDUL*)
 * - Bullet lists using "- "
 * - Zero Markdown tables
 * - Optional sections omitted cleanly if empty
 * - Exact section ordering per SOP WHU CGK
 */
export function formatDailyReportWhatsApp(
  report: DailyActivityReport,
  masterConfig: DailyMasterConfig
): string {
  const lines: string[] = [];
  const dinasLabel = report.dinas || '-';
  const hariTanggal = report.tanggal ? formatDailyIndonesianDate(report.tanggal) : '-';

  // 1. Corporate Header
  lines.push('PT ANGKASA PURA INDONESIA');
  lines.push('ARFF DIVISION – WILDLIFE HAZARD UNIT');
  lines.push('BANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (CGK/WIII)');
  lines.push('');

  // 2. Document Title + Dinas
  lines.push('📋 *LAPORAN KEGIATAN HARIAN UNIT WILDLIFE HAZARD*');
  lines.push(`Dinas: ${dinasLabel}`);
  lines.push('');

  // 3. Salam pembuka & kalimat pengantar
  lines.push(
    `Assalamu'alaikum Wr. Wb. ${resolveGreeting(report.dinas)} Yth. Bapak/Ibu Pimpinan,`
  );
  lines.push(
    'Dengan hormat, berikut kami sampaikan laporan kegiatan operasional harian Unit Wildlife Hazard di Bandar Udara Internasional Soekarno-Hatta (CGK/WIII):'
  );
  lines.push('');

  // 4A. *DATA KEGIATAN*
  lines.push('*DATA KEGIATAN*');
  lines.push(`- Hari / Tanggal: ${hariTanggal}`);
  lines.push(`- Pleton: ${report.peleton || '-'}`);
  lines.push(`- Dinas: ${dinasLabel}`);
  lines.push(
    `- Personel Bertugas: ${
      report.personel && report.personel.length > 0 ? report.personel.join(', ') : '-'
    }`
  );
  if (report.tidakHadir && report.tidakHadir.length > 0) {
    const absText = report.tidakHadir
      .map((a) => `${a.nama} (${a.alasan || '-'})`)
      .join(', ');
    lines.push(`- Tidak Hadir: ${absText}`);
  }
  if (report.kejadianOccurrence) {
    const occNote =
      report.kejadianOccurrence === 'Ada' && report.catatanOccurrence.trim()
        ? ` (${report.catatanOccurrence.trim()})`
        : '';
    lines.push(`- Kejadian Wildlife Hazard Occurrence: ${report.kejadianOccurrence}${occNote}`);
  }

  // 4B. *TIMELINE KEGIATAN* (omitted when empty)
  const sortedTimeline = sortTimelineItems(report.timeline || [], report.dinas).filter(
    (t) => t.jamMulai || t.namaKegiatan.trim()
  );
  if (sortedTimeline.length > 0) {
    lines.push('');
    lines.push('*TIMELINE KEGIATAN*');
    for (const item of sortedTimeline) {
      const jamRange = item.jamSelesai
        ? `${item.jamMulai || '-'}–${item.jamSelesai}`
        : item.jamMulai || '-';
      const uraianPart = item.uraian.trim() ? ` (${item.uraian.trim()})` : '';
      lines.push(`- ${jamRange}: ${item.namaKegiatan.trim() || '-'}${uraianPart}`);
    }
  }

  // 4C. *PEAK COUNT* (+ detail patroli bila ada sesi patroli)
  const sessions = report.patroli || [];
  if (sessions.length > 0) {
    const peak = calculatePeakCount(sessions, masterConfig);
    lines.push('');
    lines.push('*PEAK COUNT*');

    // Ringkasan per sesi singkat
    for (const s of sessions) {
      const ss = calculateSessionSummary(s, masterConfig);
      lines.push(`- Sesi ${ss.sesiKe} (${ss.jamLabel}): ${ss.totalEkor} ekor (${ss.jumlahJenis} jenis)`);

      // Cuaca (hanya komponen yang diisi)
      const cuacaParts: string[] = [];
      if (s.cuaca?.awan.trim()) cuacaParts.push(`Awan ${s.cuaca.awan.trim()}`);
      if (s.cuaca?.fenomena.trim()) cuacaParts.push(s.cuaca.fenomena.trim());
      if (s.cuaca?.suhuC !== null && s.cuaca?.suhuC !== undefined) cuacaParts.push(`Suhu ${s.cuaca.suhuC}°C`);
      if (s.cuaca?.arahAngin.trim() || (s.cuaca?.kecepatanAnginKt !== null && s.cuaca?.kecepatanAnginKt !== undefined)) {
        const dir = s.cuaca?.arahAngin.trim() || '-';
        const spd =
          s.cuaca?.kecepatanAnginKt !== null && s.cuaca?.kecepatanAnginKt !== undefined
            ? `${s.cuaca.kecepatanAnginKt} kt`
            : '-';
        cuacaParts.push(`Angin ${dir} ${spd}`.trim());
      }
      if (s.cuaca?.visibilitasKm !== null && s.cuaca?.visibilitasKm !== undefined) {
        cuacaParts.push(`Visibilitas ${s.cuaca.visibilitasKm} km`);
      }
      if (cuacaParts.length > 0) {
        lines.push(`- Cuaca Sesi ${ss.sesiKe}: ${cuacaParts.join(', ')}`);
      }

      if (s.lokasiPemotonganRumput.trim()) {
        lines.push(`- Pemotongan Rumput Sesi ${ss.sesiKe}: ${s.lokasiPemotonganRumput.trim()}`);
      }
      if (s.selectiveLethalStatus === 'Ada' && (s.selectiveLethalItems || []).length > 0) {
        const slStr = s.selectiveLethalItems
          .filter((i) => i.jenisSatwa && i.jumlah > 0)
          .map((i) => `${i.jenisSatwa} (${i.jumlah} ekor)`)
          .join(', ');
        if (slStr) {
          lines.push(`- Selective Lethal Control Sesi ${ss.sesiKe}: ${slStr}`);
        }
      }
      if (s.temuanPenting.trim()) {
        lines.push(`- Temuan Penting Sesi ${ss.sesiKe}: ${s.temuanPenting.trim()}`);
      }
    }

    // Peak Count per jenis satwa
    if (peak.totalPerJenis.length > 0) {
      for (const sp of peak.totalPerJenis) {
        const predTag = sp.isPredator ? ' [Predator]' : '';
        lines.push(`- ${sp.jenisSatwa}${predTag}: ${sp.total} ekor`);
      }
    } else {
      lines.push('- Populasi Satwa Teramati: Nihil (0 ekor)');
    }

    // Peak Count per zona (zona tidak diamati ditampilkan "tidak diamati", bukan 0)
    for (const z of peak.totalPerZona) {
      if (z.status === 'tidak_diamati') {
        const reasonStr =
          z.alasanTidakDiamati.length > 0 ? ` (${z.alasanTidakDiamati.join(', ')})` : '';
        lines.push(`- Zona ${z.zona}: tidak diamati${reasonStr}`);
      } else {
        lines.push(`- Zona ${z.zona}: ${z.total} ekor`);
      }
    }
    lines.push(`- Total Peak Count: ${peak.grandTotal} ekor`);
  }

  // 4D. *STATUS KENDARAAN* (and optional *PEMERIKSAAN KENDARAAN* if enabled)
  const vehicles = report.statusKendaraan || [];
  if (vehicles.length > 0) {
    lines.push('');
    lines.push('*STATUS KENDARAAN*');
    for (const v of vehicles) {
      const bbmText =
        v.bbmPersen !== null && v.bbmPersen !== undefined ? `BBM ${v.bbmPersen}%` : 'BBM -';
      const pemakaianText = v.pemakaian.trim() || '-';
      const kondisiText = v.kondisi || '-';
      const platText = v.platNomor ? ` (${v.platNomor})` : '';
      lines.push(`- ${v.kode}${platText}: ${kondisiText} | Pemakaian: ${pemakaianText} | ${bbmText}`);
    }
  }

  if (report.pemeriksaanKendaraan?.enabled) {
    lines.push('');
    lines.push('*PEMERIKSAAN KENDARAAN*');
    lines.push(`- Jam Pemeriksaan: ${report.pemeriksaanKendaraan.jam || '-'}`);
    lines.push(`- Pemeriksa: ${report.pemeriksaanKendaraan.pemeriksa || '-'}`);
    if (report.pemeriksaanKendaraan.perusahaan.trim()) {
      lines.push(`- Perusahaan: ${report.pemeriksaanKendaraan.perusahaan.trim()}`);
    }
    lines.push(`- Penerima: ${report.pemeriksaanKendaraan.penerima || '-'}`);
    const abnormalOrFilled = (report.pemeriksaanKendaraan.items || []).filter(
      (it) => it.status && it.status !== 'Baik'
    );
    const filledCount = (report.pemeriksaanKendaraan.items || []).filter((it) => it.status).length;
    if (abnormalOrFilled.length > 0) {
      for (const it of abnormalOrFilled) {
        const ket = it.keterangan.trim() ? ` — ${it.keterangan.trim()}` : '';
        lines.push(`- ${it.nama}: ${it.status}${ket}`);
      }
    } else if (filledCount > 0) {
      lines.push(`- Seluruh ${filledCount} item pemeriksaan dalam kondisi Baik.`);
    }
  }

  // 4E. *RINGKASAN*
  if (report.ringkasan.trim()) {
    lines.push('');
    lines.push('*RINGKASAN*');
    lines.push(`- ${report.ringkasan.trim()}`);
  }

  // 4F. *TINDAK LANJUT*
  if (report.tindakLanjut.trim()) {
    lines.push('');
    lines.push('*TINDAK LANJUT*');
    lines.push(`- ${report.tindakLanjut.trim()}`);
  }

  // 5. Closing, Greeting, Unit Signature, Personnel
  lines.push('');
  lines.push('Demikian laporan kegiatan harian ini kami sampaikan. Atas perhatian dan arahannya kami ucapkan terima kasih.');
  lines.push('');
  lines.push("Wassalamu'alaikum Wr. Wb.");
  lines.push('*UNIT WILDLIFE HAZARD*');
  if (report.personel && report.personel.length > 0) {
    for (const p of report.personel) {
      lines.push(`- ${p}`);
    }
  }

  return lines.join('\n');
}
