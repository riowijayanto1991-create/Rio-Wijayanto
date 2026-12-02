import {
  OccurrenceReport,
  PatrolReport,
  WildlifeStrikeReport
} from '../types';
import {
  WildlifeEventRecord,
  WildlifeSpeciesCategory,
  WildlifeTimeOfDayBucket
} from '../types/wbwhi';
import { WHMP_60_SPECIES } from '../config/whmpRiskConfig';
import { parseIndonesianDateToYYYYMMDD } from './dateUtils';

const ZONE_SHORT_LABELS: Record<number, string> = {
  1: 'Zona 1 (Runway Selatan 07R/25L & Strip)',
  2: 'Zona 2 (Runway Tengah 07L/25R & Infield)',
  3: 'Zona 3 (Runway Utara 06/24 & Approach)',
  4: 'Zona 4 (Area Taxiway West & East / Apron)',
  5: 'Zona 5 (Area Penunjang Airside & Drainase Perimeter)',
  6: 'Zona 6 (Terminal, Kargo, Lap. Golf & Buffer)'
};

export const TIME_BUCKET_LABELS: Record<WildlifeTimeOfDayBucket, string> = {
  SUBUH: 'Subuh (04:00–05:59 WIB)',
  PAGI: 'Pagi (06:00–10:59 WIB)',
  SIANG: 'Siang (11:00–14:59 WIB)',
  SORE: 'Sore (15:00–18:29 WIB)',
  MALAM: 'Malam (18:30–03:59 WIB)'
};

export function getTimeOfDayBucketWib(hourWib: number, minuteWib: number = 0): WildlifeTimeOfDayBucket {
  const totalMin = hourWib * 60 + minuteWib;
  if (totalMin >= 4 * 60 && totalMin < 6 * 60) return 'SUBUH';
  if (totalMin >= 6 * 60 && totalMin < 11 * 60) return 'PAGI';
  if (totalMin >= 11 * 60 && totalMin < 15 * 60) return 'SIANG';
  if (totalMin >= 15 * 60 && totalMin < 18 * 60 + 30) return 'SORE';
  return 'MALAM';
}

function formatWibDateTimeIso(date: Date): string {
  const wibMs = date.getTime() + 7 * 3600 * 1000;
  const d = new Date(wibMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi} WIB`;
}

function extractFirstTimeHHMM(rawTime?: string | null): { hour: number; minute: number } | null {
  if (!rawTime) return null;
  const clean = String(rawTime).trim();
  const match = clean.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
  if (!match) return null;
  const hour = parseInt(match[1], 10);
  const minute = parseInt(match[2], 10);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

function parseFlexibleDateYYYYMMDD(rawDate?: string | null, fallbackIso?: string): string {
  if (rawDate) {
    const parsedId = parseIndonesianDateToYYYYMMDD(rawDate);
    if (parsedId && /^\d{4}-\d{2}-\d{2}$/.test(parsedId)) {
      return parsedId;
    }
    const ddmmyyyy = rawDate.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](20\d{2})$/);
    if (ddmmyyyy) {
      return `${ddmmyyyy[3]}-${ddmmyyyy[2].padStart(2, '0')}-${ddmmyyyy[1].padStart(2, '0')}`;
    }
  }
  if (fallbackIso) {
    const dt = new Date(fallbackIso);
    if (!isNaN(dt.getTime())) {
      const wib = new Date(dt.getTime() + 7 * 3600 * 1000);
      const y = wib.getUTCFullYear();
      const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
      const d = String(wib.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }
  const nowWib = new Date(Date.now() + 7 * 3600 * 1000);
  return nowWib.toISOString().slice(0, 10);
}

/**
 * Parses report Indonesian date + time string in Asia/Jakarta (+07:00) into UTC ISO and WIB metadata.
 */
export function parseReportEventTimestamp(
  hariTanggal?: string | null,
  rawTimeStr?: string | null,
  fallbackIso?: string
): {
  eventTimestampUtc: string;
  eventTimestampWib: string;
  dateKeyWib: string;
  hourWib: number;
  timeBucket: WildlifeTimeOfDayBucket;
} {
  const dateKeyWib = parseFlexibleDateYYYYMMDD(hariTanggal, fallbackIso);
  let hm = extractFirstTimeHHMM(rawTimeStr);

  if (!hm && fallbackIso) {
    const fb = new Date(fallbackIso);
    if (!isNaN(fb.getTime())) {
      const wib = new Date(fb.getTime() + 7 * 3600 * 1000);
      hm = { hour: wib.getUTCHours(), minute: wib.getUTCMinutes() };
    }
  }

  if (!hm) {
    hm = { hour: 8, minute: 0 };
  }

  const hh = String(hm.hour).padStart(2, '0');
  const mi = String(hm.minute).padStart(2, '0');
  const wibIsoWithOffset = `${dateKeyWib}T${hh}:${mi}:00+07:00`;
  const parsedDate = new Date(wibIsoWithOffset);

  const safeDate = isNaN(parsedDate.getTime())
    ? fallbackIso && !isNaN(new Date(fallbackIso).getTime())
      ? new Date(fallbackIso)
      : new Date()
    : parsedDate;

  return {
    eventTimestampUtc: safeDate.toISOString(),
    eventTimestampWib: formatWibDateTimeIso(safeDate),
    dateKeyWib,
    hourWib: hm.hour,
    timeBucket: getTimeOfDayBucketWib(hm.hour, hm.minute)
  };
}

function mapWhmpSpeciesCategory(
  commonId: string,
  commonEn: string,
  group: string,
  speciesNum: number
): WildlifeSpeciesCategory {
  const g = group.toLowerCase();
  if (g.includes('mamalia')) return 'MAMMAL';
  if (g.includes('reptil')) return 'REPTILE';

  const txt = `${commonId} ${commonEn}`.toLowerCase();
  if (
    speciesNum <= 10 ||
    (speciesNum >= 15 && speciesNum <= 21) ||
    txt.includes('kuntul') ||
    txt.includes('blekok') ||
    txt.includes('cangak') ||
    txt.includes('belibis') ||
    txt.includes('heron') ||
    txt.includes('egret') ||
    txt.includes('stork') ||
    txt.includes('duck') ||
    txt.includes('bittern')
  ) {
    return 'WATERBIRD';
  }
  if (
    (speciesNum >= 11 && speciesNum <= 14) ||
    txt.includes('elang') ||
    txt.includes('alap') ||
    txt.includes('kite') ||
    txt.includes('kestrel') ||
    txt.includes('hawk') ||
    txt.includes('eagle') ||
    txt.includes('owl') ||
    txt.includes('serak')
  ) {
    return 'RAPTOR';
  }
  if (
    (speciesNum >= 22 && speciesNum <= 30) ||
    txt.includes('cerek') ||
    txt.includes('trinil') ||
    txt.includes('plover') ||
    txt.includes('sandpiper') ||
    txt.includes('tern') ||
    txt.includes('dara-laut') ||
    txt.includes('stilt')
  ) {
    return 'SHOREBIRD';
  }
  if (g.includes('burung') || g.includes('aves')) {
    return 'FLOCKING_SONGBIRD';
  }
  return 'OTHER';
}

export function classifyWildlifeSpecies(rawSpecies?: string | null): {
  speciesRaw: string;
  speciesCanonical: string;
  speciesLatin: string | null;
  speciesCategory: WildlifeSpeciesCategory;
  whmpRiskTier: string | null;
} {
  const raw = (rawSpecies || '').trim() || 'Tidak Teridentifikasi';
  const clean = raw
    .replace(/\([^)]*\)/g, '')
    .trim()
    .toLowerCase();

  // Direct / partial match against official WHMP 60-species catalog
  let matched = WHMP_60_SPECIES.find((sp) => {
    const idName = sp.common_name_id.toLowerCase();
    const enName = sp.common_name_en.toLowerCase();
    const lat1 = sp.latin_name_as_written.toLowerCase();
    const lat2 = sp.latin_name_corrected.toLowerCase();
    return (
      idName === clean ||
      enName === clean ||
      lat1 === clean ||
      lat2 === clean ||
      raw.toLowerCase() === idName
    );
  });

  if (!matched && clean.length >= 4) {
    matched = WHMP_60_SPECIES.find((sp) => {
      const idName = sp.common_name_id.toLowerCase();
      const enName = sp.common_name_en.toLowerCase();
      return idName.includes(clean) || clean.includes(idName) || enName.includes(clean) || clean.includes(enName);
    });
  }

  if (matched) {
    return {
      speciesRaw: raw,
      speciesCanonical: matched.common_name_id,
      speciesLatin: matched.latin_name_corrected || matched.latin_name_as_written,
      speciesCategory: mapWhmpSpeciesCategory(
        matched.common_name_id,
        matched.common_name_en,
        matched.group,
        matched.species_number
      ),
      whmpRiskTier: matched.risk_tier
    };
  }

  // Fallback heuristic categorization for non-catalog free-text entries
  const lower = raw.toLowerCase();
  let category: WildlifeSpeciesCategory = 'OTHER';
  if (
    lower.includes('kuntul') ||
    lower.includes('blekok') ||
    lower.includes('bangau') ||
    lower.includes('belibis') ||
    lower.includes('egret') ||
    lower.includes('heron')
  ) {
    category = 'WATERBIRD';
  } else if (lower.includes('elang') || lower.includes('alap') || lower.includes('burung hantu') || lower.includes('kite')) {
    category = 'RAPTOR';
  } else if (lower.includes('cerek') || lower.includes('trinil') || lower.includes('plover') || lower.includes('dara laut')) {
    category = 'SHOREBIRD';
  } else if (
    lower.includes('burung') ||
    lower.includes('layang') ||
    lower.includes('walet') ||
    lower.includes('pipit') ||
    lower.includes('merpati') ||
    lower.includes('jalak') ||
    lower.includes('tekukur') ||
    lower.includes('bondol')
  ) {
    category = 'FLOCKING_SONGBIRD';
  } else if (
    lower.includes('anjing') ||
    lower.includes('kucing') ||
    lower.includes('tikus') ||
    lower.includes('kelelawar') ||
    lower.includes('kalong') ||
    lower.includes('musang')
  ) {
    category = 'MAMMAL';
  } else if (lower.includes('biawak') || lower.includes('ular')) {
    category = 'REPTILE';
  }

  return {
    speciesRaw: raw,
    speciesCanonical: raw,
    speciesLatin: null,
    speciesCategory: category,
    whmpRiskTier: null
  };
}

export function resolveWildlifeZone(params: {
  explicitZoneId?: number | null;
  explicitZoneName?: string | null;
  whmpZoneId?: string | null;
  whmpZoneName?: string | null;
  runwayOrGrid?: string | null;
  lokasi?: string | null;
}): { zoneId: number | null; zoneName: string } {
  if (params.explicitZoneId && params.explicitZoneId >= 1 && params.explicitZoneId <= 6) {
    const id = Math.floor(params.explicitZoneId);
    return {
      zoneId: id,
      zoneName: params.explicitZoneName?.trim() || ZONE_SHORT_LABELS[id] || `Zona ${id}`
    };
  }

  const whmpMatch = (params.whmpZoneId || '').match(/zone-(\d)/i);
  if (whmpMatch) {
    const id = parseInt(whmpMatch[1], 10);
    if (id >= 1 && id <= 6) {
      return {
        zoneId: id,
        zoneName: params.whmpZoneName?.trim() || ZONE_SHORT_LABELS[id] || `Zona ${id}`
      };
    }
  }

  const text = `${params.runwayOrGrid || ''} ${params.lokasi || ''} ${params.whmpZoneName || ''}`.toLowerCase();
  const zoneTextMatch = text.match(/\bzona\s*([1-6])\b/i);
  if (zoneTextMatch) {
    const id = parseInt(zoneTextMatch[1], 10);
    return {
      zoneId: id,
      zoneName: ZONE_SHORT_LABELS[id] || `Zona ${id}`
    };
  }

  // Runway / area context mapping aligned with CGK zones
  if (text.includes('07r') || text.includes('25l') || text.includes('runway 1') || text.includes('rwy 1') || text.includes('selatan')) {
    return { zoneId: 1, zoneName: ZONE_SHORT_LABELS[1] };
  }
  if (text.includes('07l') || text.includes('25r') || text.includes('runway 2') || text.includes('rwy 2') || text.includes('tengah')) {
    return { zoneId: 2, zoneName: ZONE_SHORT_LABELS[2] };
  }
  if (text.includes('06/24') || text.includes('06') || text.includes('24') || text.includes('runway 3') || text.includes('rwy 3') || text.includes('utara')) {
    return { zoneId: 3, zoneName: ZONE_SHORT_LABELS[3] };
  }
  if (text.includes('taxiway') || text.includes('west') || text.includes('east')) {
    return { zoneId: 4, zoneName: ZONE_SHORT_LABELS[4] };
  }
  if (text.includes('gmf') || text.includes('mfs') || text.includes('gso') || text.includes('apron j') || text.includes('kilang')) {
    return { zoneId: 5, zoneName: ZONE_SHORT_LABELS[5] };
  }
  if (text.includes('terminal') || text.includes('kargo') || text.includes('golf') || text.includes('vvip') || text.includes('apron')) {
    return { zoneId: 6, zoneName: ZONE_SHORT_LABELS[6] };
  }

  return {
    zoneId: null,
    zoneName: 'Zona Belum Terpetakan'
  };
}

function parseNumericTemp(raw?: string | number | null): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const m = String(raw).match(/-?\d+(?:[.,]\d+)?/);
  if (!m) return null;
  const val = parseFloat(m[0].replace(',', '.'));
  return Number.isFinite(val) ? val : null;
}

export function normalizePatrolReportsToEvents(
  patrols: PatrolReport[],
  includeDrafts: boolean = false
): WildlifeEventRecord[] {
  const events: WildlifeEventRecord[] = [];

  for (const report of patrols) {
    if (!includeDrafts && report.isDraft) continue;

    const ts = parseReportEventTimestamp(report.hariTanggal, report.waktuPatroli, report.createdAt);
    const snapshotZones = report.zoneConfigSnapshot || [];

    if (Array.isArray(report.zoneFindings) && report.zoneFindings.length > 0) {
      // Use granular Zona 1-6 + sub-area findings (never double-count temuanSatwa)
      for (const finding of report.zoneFindings) {
        const count = Math.max(0, Math.floor(Number(finding.count) || 0));
        if (count < 1) continue;

        const zoneCfg = snapshotZones.find((z) => z.id === finding.zoneId);
        const zone = resolveWildlifeZone({
          explicitZoneId: finding.zoneId,
          explicitZoneName: zoneCfg?.nama,
          whmpZoneId: report.whmpZoneId,
          whmpZoneName: report.whmpZoneName,
          runwayOrGrid: report.gridLocation || report.rutePatroli
        });
        const sp = classifyWildlifeSpecies(finding.speciesNama);

        events.push({
          id: `wor:${report.id}:${finding.id}`,
          sourceReportType: 'WOR',
          reportId: report.id,
          reportNumber: report.reportNumber,
          ...ts,
          ...sp,
          count,
          zoneId: zone.zoneId,
          zoneName: zone.zoneName,
          subAreaName: finding.subAreaNama?.trim() || null,
          runwayOrGrid: report.gridLocation?.trim() || report.rutePatroli?.trim() || null,
          latitude: report.coordinates?.latitude ?? null,
          longitude: report.coordinates?.longitude ?? null,
          behaviorOrPhase: finding.behavior?.trim() || null,
          condition: 'Hidup / Teramati',
          hasDamage: null,
          flightNumber: null,
          airline: null,
          aircraftType: null,
          reportedWeatherText: report.cuaca || null,
          reportedTempC: parseNumericTemp(report.suhu),
          isDraft: Boolean(report.isDraft),
          weatherMatchStatus: 'NO_MATCH_IN_WINDOW',
          matchedWeather: null
        });
      }
      continue;
    }

    // Legacy PatrolReport with flat temuanSatwa
    if (Array.isArray(report.temuanSatwa) && report.temuanSatwa.length > 0) {
      for (const obs of report.temuanSatwa) {
        const count = Math.max(0, Math.floor(Number(obs.jumlah) || 0));
        if (count < 1) continue;

        const zone = resolveWildlifeZone({
          explicitZoneId: report.ruteZonaIds?.[0] ?? null,
          whmpZoneId: report.whmpZoneId,
          whmpZoneName: report.whmpZoneName,
          runwayOrGrid: report.gridLocation || report.rutePatroli
        });
        const sp = classifyWildlifeSpecies(obs.spesies);

        events.push({
          id: `wor:${report.id}:${obs.id}`,
          sourceReportType: 'WOR',
          reportId: report.id,
          reportNumber: report.reportNumber,
          ...ts,
          ...sp,
          count,
          zoneId: zone.zoneId,
          zoneName: zone.zoneName,
          subAreaName: null,
          runwayOrGrid: report.gridLocation?.trim() || report.rutePatroli?.trim() || null,
          latitude: report.coordinates?.latitude ?? null,
          longitude: report.coordinates?.longitude ?? null,
          behaviorOrPhase: obs.keterangan?.trim() || null,
          condition: 'Hidup / Teramati',
          hasDamage: null,
          flightNumber: null,
          airline: null,
          aircraftType: null,
          reportedWeatherText: report.cuaca || null,
          reportedTempC: parseNumericTemp(report.suhu),
          isDraft: Boolean(report.isDraft),
          weatherMatchStatus: 'NO_MATCH_IN_WINDOW',
          matchedWeather: null
        });
      }
    }
  }

  return events;
}

export function normalizeOccurrenceReportsToEvents(
  occurrences: OccurrenceReport[],
  includeDrafts: boolean = false
): WildlifeEventRecord[] {
  const events: WildlifeEventRecord[] = [];

  for (const report of occurrences) {
    if (!includeDrafts && report.isDraft) continue;

    const ts = parseReportEventTimestamp(report.hariTanggal, report.waktuKejadian, report.createdAt);
    const zone = resolveWildlifeZone({
      whmpZoneId: report.whmpZoneId,
      whmpZoneName: report.whmpZoneName,
      runwayOrGrid: report.runwayTaxiwayArea || report.gridLocation,
      lokasi: report.lokasi
    });
    const sp = classifyWildlifeSpecies(report.jenisSatwa);
    const count = Math.max(1, Math.floor(Number(report.jumlahSatwa) || 1));

    events.push({
      id: `whr:${report.id}`,
      sourceReportType: 'WHR',
      reportId: report.id,
      reportNumber: report.reportNumber,
      ...ts,
      ...sp,
      count,
      zoneId: zone.zoneId,
      zoneName: zone.zoneName,
      subAreaName: report.lokasi?.trim() || null,
      runwayOrGrid: report.runwayTaxiwayArea?.trim() || report.gridLocation?.trim() || null,
      latitude: report.coordinates?.latitude ?? null,
      longitude: report.coordinates?.longitude ?? null,
      behaviorOrPhase: report.aktivitasPergerakan?.trim() || report.jenisPotensiHazard?.trim() || null,
      condition: report.kondisiSatwa || null,
      hasDamage: null,
      flightNumber: null,
      airline: null,
      aircraftType: null,
      reportedWeatherText: report.cuaca || null,
      reportedTempC: parseNumericTemp(report.suhu),
      isDraft: Boolean(report.isDraft),
      weatherMatchStatus: 'NO_MATCH_IN_WINDOW',
      matchedWeather: null
    });
  }

  return events;
}

export function normalizeStrikeReportsToEvents(
  strikes: WildlifeStrikeReport[],
  includeDrafts: boolean = false
): WildlifeEventRecord[] {
  const events: WildlifeEventRecord[] = [];

  for (const report of strikes) {
    if (!includeDrafts && report.isDraft) continue;

    const ts = parseReportEventTimestamp(report.hariTanggal, report.waktuKejadian, report.createdAt);
    const zone = resolveWildlifeZone({
      whmpZoneId: report.whmpZoneId,
      whmpZoneName: report.whmpZoneName,
      runwayOrGrid: report.runwayTaxiway || report.gridLocation,
      lokasi: report.lokasi
    });
    const speciesInput =
      report.jenisWildlife?.trim() || report.investigasiAwal?.spesies?.trim() || 'Tidak Teridentifikasi';
    const sp = classifyWildlifeSpecies(speciesInput);
    const count = Math.max(1, Math.floor(Number(report.jumlahWildlife) || 1));
    const hasDamage =
      report.indikasiKerusakan === 'Ada'
        ? true
        : report.indikasiKerusakan === 'Tidak ada'
        ? false
        : null;

    events.push({
      id: `wsr:${report.id}`,
      sourceReportType: 'WSR',
      reportId: report.id,
      reportNumber: report.reportNumber,
      ...ts,
      ...sp,
      count,
      zoneId: zone.zoneId,
      zoneName: zone.zoneName,
      subAreaName: report.lokasi?.trim() || null,
      runwayOrGrid: report.runwayTaxiway?.trim() || report.gridLocation?.trim() || null,
      latitude: report.coordinates?.latitude ?? null,
      longitude: report.coordinates?.longitude ?? null,
      behaviorOrPhase: report.fasePenerbangan || null,
      condition: report.kondisiWildlife || null,
      hasDamage,
      flightNumber: report.flightNumber?.trim() || null,
      airline: report.operatorAirline?.trim() || null,
      aircraftType: report.aircraftType?.trim() || null,
      reportedWeatherText: null,
      reportedTempC: null,
      isDraft: Boolean(report.isDraft),
      weatherMatchStatus: 'NO_MATCH_IN_WINDOW',
      matchedWeather: null
    });
  }

  return events;
}

export function normalizeAllWildlifeReports(params: {
  patrols: PatrolReport[];
  occurrences: OccurrenceReport[];
  strikes: WildlifeStrikeReport[];
  includeDrafts?: boolean;
}): WildlifeEventRecord[] {
  const includeDrafts = Boolean(params.includeDrafts);
  const all = [
    ...normalizePatrolReportsToEvents(params.patrols || [], includeDrafts),
    ...normalizeOccurrenceReportsToEvents(params.occurrences || [], includeDrafts),
    ...normalizeStrikeReportsToEvents(params.strikes || [], includeDrafts)
  ];

  return all.sort(
    (a, b) => new Date(b.eventTimestampUtc).getTime() - new Date(a.eventTimestampUtc).getTime()
  );
}
