import { AppLanguage } from './types';

export type ReportLifecycleCode = 'DRAFT' | 'PENDING_VERIFICATION' | 'VALIDATED';
export type OccurrenceStatusCode = 'COMPLETED' | 'UNDER_MONITORING' | 'FOLLOW_UP_REQUIRED';
export type StrikeStatusCode = 'INITIAL' | 'PRELIMINARY' | 'FINAL';
export type AnimalConditionCode = 'ALIVE' | 'DEAD' | 'INJURED' | 'CARCASS' | 'NOT_FOUND' | 'UNIDENTIFIED';
export type IdentificationCode = 'IDENTIFIED' | 'NOT_IDENTIFIED';
export type DamageIndicationCode = 'NONE' | 'DAMAGE' | 'UNKNOWN';
export type FlightPhaseCode = 'TAKE_OFF_ROLL' | 'INITIAL_CLIMB' | 'APPROACH' | 'LANDING_ROLL' | 'TAXI' | 'OTHER';
export type SourceInfoCode = 'ATC' | 'PILOT_CREW' | 'AMC' | 'WHU' | 'OTHER';
export type WeatherCode = 'CLEAR' | 'CLOUDY' | 'LIGHT_RAIN' | 'HEAVY_RAIN' | 'FOGGY';
export type ShiftCode = 'APME' | 'APMG' | 'APN7' | 'OH' | 'FREE';
export type PlatoonCode = 'ALPHA' | 'BRAVO' | 'CHARLIE' | 'DELTA';
export type ZoneStatusCode = 'PENDING' | 'NONE' | 'FOUND' | 'NOT_OBSERVED';
export type ZoneNotObservedReasonCode = 'WEATHER' | 'ACCESS_CLOSED' | 'OUTSIDE_ROUTE' | 'HEAVY_RUNWAY_TRAFFIC' | 'OTHER';
export type ObservationBehaviorCode = 'FLYING' | 'PERCHING' | 'FORAGING' | 'FLOCKING' | 'IMMOBILIZATION';
export type FuelLevelCode = 'FULL' | 'THREE_QUARTERS' | 'HALF' | 'QUARTER' | 'CRITICAL';
export type CheckItemStatusCode = 'GOOD' | 'LOW_ATTENTION' | 'DAMAGED' | 'MISSING' | 'DAMAGED_MISSING';
export type VehicleServiceabilityCode = 'SERVICEABLE' | 'SERVICEABLE_WITH_LIMITATION' | 'UNSERVICEABLE';
export type MonthlyDocStatusCode = 'VERIFIED' | 'PENDING_REVIEW' | 'OFFICIAL_ARCHIVE';
export type RosterStatusCode = 'ACTIVE' | 'ARCHIVE';
export type RosterDocStatusCode = 'OFFICIAL_ACTIVE' | 'REVISION' | 'DRAFT_PROPOSAL';
export type UserRoleCode = 'SuperAdmin' | 'AirportAdmin' | 'DataReviewer' | 'WildlifeOfficer' | 'Viewer';

export type DomainCategory =
  | 'reportStatus'
  | 'occurrenceStatus'
  | 'strikeStatus'
  | 'animalCondition'
  | 'identification'
  | 'damageIndication'
  | 'flightPhase'
  | 'sourceInfo'
  | 'weather'
  | 'shift'
  | 'platoon'
  | 'zoneStatus'
  | 'zoneNotObservedReason'
  | 'observationBehavior'
  | 'fuelLevel'
  | 'checkItemStatus'
  | 'vehicleServiceability'
  | 'monthlyDocStatus'
  | 'rosterStatus'
  | 'rosterDocStatus'
  | 'userRole'
  | 'riskTier';

interface DomainDefinition {
  code: string;
  legacyValues: string[];
  id: string;
  en: string;
}

const DOMAIN_DEFINITIONS: Record<DomainCategory, DomainDefinition[]> = {
  reportStatus: [
    { code: 'DRAFT', legacyValues: ['DRAFT', 'Draf', 'DRAFT SEMENTARA', 'Draft'], id: 'Draf', en: 'Draft' },
    { code: 'PENDING_VERIFICATION', legacyValues: ['PENDING_VERIFICATION', 'Diajukan', 'Menunggu Verifikasi', 'Tercatat / Menunggu Verifikasi', 'Resmi'], id: 'Diajukan', en: 'Submitted' },
    { code: 'VALIDATED', legacyValues: ['VALIDATED', 'Tervalidasi', 'Sah / Tervalidasi'], id: 'Tervalidasi', en: 'Validated' }
  ],
  occurrenceStatus: [
    { code: 'COMPLETED', legacyValues: ['COMPLETED', 'Selesai'], id: 'Selesai', en: 'Completed' },
    { code: 'UNDER_MONITORING', legacyValues: ['UNDER_MONITORING', 'Dalam Monitoring'], id: 'Dalam Monitoring', en: 'Under Monitoring' },
    { code: 'FOLLOW_UP_REQUIRED', legacyValues: ['FOLLOW_UP_REQUIRED', 'Perlu Tindak Lanjut'], id: 'Perlu Tindak Lanjut', en: 'Follow-up Required' }
  ],
  strikeStatus: [
    { code: 'INITIAL', legacyValues: ['INITIAL', 'Initial Report'], id: 'Initial Report', en: 'Initial Report' },
    { code: 'PRELIMINARY', legacyValues: ['PRELIMINARY', 'Preliminary Report'], id: 'Preliminary Report', en: 'Preliminary Report' },
    { code: 'FINAL', legacyValues: ['FINAL', 'Final Report'], id: 'Final Report', en: 'Final Report' }
  ],
  animalCondition: [
    { code: 'ALIVE', legacyValues: ['ALIVE', 'Hidup'], id: 'Hidup', en: 'Alive' },
    { code: 'DEAD', legacyValues: ['DEAD', 'Mati'], id: 'Mati', en: 'Dead' },
    { code: 'INJURED', legacyValues: ['INJURED', 'Terluka'], id: 'Terluka', en: 'Injured' },
    { code: 'CARCASS', legacyValues: ['CARCASS', 'Carcass/Sisa', 'Carcass/Sisa Bangkai'], id: 'Carcass/Sisa Bangkai', en: 'Carcass/Remains' },
    { code: 'NOT_FOUND', legacyValues: ['NOT_FOUND', 'Tidak ditemukan', 'Tidak Ditemukan'], id: 'Tidak Ditemukan', en: 'Not Found' },
    { code: 'UNIDENTIFIED', legacyValues: ['UNIDENTIFIED', 'Tidak teridentifikasi', 'Belum teridentifikasi'], id: 'Tidak teridentifikasi', en: 'Not Identified' }
  ],
  identification: [
    { code: 'IDENTIFIED', legacyValues: ['IDENTIFIED', 'Teridentifikasi'], id: 'Teridentifikasi', en: 'Identified' },
    { code: 'NOT_IDENTIFIED', legacyValues: ['NOT_IDENTIFIED', 'Belum teridentifikasi', 'Tidak teridentifikasi'], id: 'Belum Teridentifikasi', en: 'Not Identified' }
  ],
  damageIndication: [
    { code: 'NONE', legacyValues: ['NONE', 'Tidak ada', 'Tidak Ada Kerusakan'], id: 'Tidak Ada Kerusakan', en: 'No Damage' },
    { code: 'DAMAGE', legacyValues: ['DAMAGE', 'Ada', 'Ada Kerusakan'], id: 'Ada Kerusakan', en: 'Damage' },
    { code: 'UNKNOWN', legacyValues: ['UNKNOWN', 'Belum diketahui', 'Belum Diketahui'], id: 'Belum Diketahui', en: 'Unknown' }
  ],
  flightPhase: [
    { code: 'TAKE_OFF_ROLL', legacyValues: ['TAKE_OFF_ROLL', 'Take-off roll'], id: 'Take-off roll', en: 'Take-off roll' },
    { code: 'INITIAL_CLIMB', legacyValues: ['INITIAL_CLIMB', 'Initial climb'], id: 'Initial climb', en: 'Initial climb' },
    { code: 'APPROACH', legacyValues: ['APPROACH', 'Approach'], id: 'Approach', en: 'Approach' },
    { code: 'LANDING_ROLL', legacyValues: ['LANDING_ROLL', 'Landing roll'], id: 'Landing roll', en: 'Landing roll' },
    { code: 'TAXI', legacyValues: ['TAXI', 'Taxi'], id: 'Taxi', en: 'Taxi' },
    { code: 'OTHER', legacyValues: ['OTHER', 'Lainnya'], id: 'Lainnya', en: 'Other' }
  ],
  sourceInfo: [
    { code: 'ATC', legacyValues: ['ATC'], id: 'ATC', en: 'ATC' },
    { code: 'PILOT_CREW', legacyValues: ['PILOT_CREW', 'Pilot/Crew'], id: 'Pilot/Crew', en: 'Pilot/Crew' },
    { code: 'AMC', legacyValues: ['AMC'], id: 'AMC', en: 'AMC' },
    { code: 'WHU', legacyValues: ['WHU'], id: 'WHU', en: 'WHU' },
    { code: 'OTHER', legacyValues: ['OTHER', 'Lainnya'], id: 'Lainnya', en: 'Other' }
  ],
  weather: [
    { code: 'CLEAR', legacyValues: ['CLEAR', 'Cerah'], id: 'Cerah', en: 'Clear' },
    { code: 'CLOUDY', legacyValues: ['CLOUDY', 'Berawan'], id: 'Berawan', en: 'Cloudy' },
    { code: 'LIGHT_RAIN', legacyValues: ['LIGHT_RAIN', 'Hujan Ringan'], id: 'Hujan Ringan', en: 'Light Rain' },
    { code: 'HEAVY_RAIN', legacyValues: ['HEAVY_RAIN', 'Hujan Lebat'], id: 'Hujan Lebat', en: 'Heavy Rain' },
    { code: 'FOGGY', legacyValues: ['FOGGY', 'Berkabut'], id: 'Berkabut', en: 'Foggy' }
  ],
  shift: [
    { code: 'APME', legacyValues: ['APME', 'Pagi 08.00–20.00', 'Pagi 08.00-20.00', 'Dinas Pagi (08:00 - 20:00)', 'Dinas Pagi'], id: 'APME — Dinas Pagi (08:00 - 20:00)', en: 'APME — Day Shift (08:00 - 20:00)' },
    { code: 'APMG', legacyValues: ['APMG', 'Malam 20.00–08.00', 'Malam 20.00-08.00', 'Dinas Malam (20:00 - 08:00)', 'Dinas Malam'], id: 'APMG — Dinas Malam (20:00 - 08:00)', en: 'APMG — Night Shift (20:00 - 08:00)' },
    { code: 'APN7', legacyValues: ['APN7', 'Non-Shift (08:00 - 17:00)'], id: 'APN7 — Non-Shift (08:00 - 17:00)', en: 'APN7 — Regular Hours (08:00 - 17:00)' },
    { code: 'OH', legacyValues: ['OH', 'Office Hour (08:00 - 17:00)'], id: 'OH — Office Hour (08:00 - 17:00)', en: 'OH — Office Hour (08:00 - 17:00)' },
    { code: 'FREE', legacyValues: ['FREE', 'LIBUR', 'Libur'], id: 'FREE — Libur (00:00)', en: 'FREE — Day Off (00:00)' }
  ],
  platoon: [
    { code: 'ALPHA', legacyValues: ['ALPHA', 'Pleton Alpha', 'Alpha'], id: 'Pleton Alpha', en: 'Platoon Alpha' },
    { code: 'BRAVO', legacyValues: ['BRAVO', 'Pleton Bravo', 'Bravo'], id: 'Pleton Bravo', en: 'Platoon Bravo' },
    { code: 'CHARLIE', legacyValues: ['CHARLIE', 'Pleton Charlie', 'Charlie'], id: 'Pleton Charlie', en: 'Platoon Charlie' },
    { code: 'DELTA', legacyValues: ['DELTA', 'Pleton Delta', 'Delta'], id: 'Pleton Delta', en: 'Platoon Delta' }
  ],
  zoneStatus: [
    { code: 'PENDING', legacyValues: ['PENDING', 'belum', 'Belum diamati'], id: 'Belum diamati', en: 'Not observed' },
    { code: 'NONE', legacyValues: ['NONE', 'nihil', 'Nihil', 'Nihil (0 ekor)'], id: 'Nihil', en: 'None' },
    { code: 'FOUND', legacyValues: ['FOUND', 'ada_temuan', 'Ada temuan', 'Sudah diamati'], id: 'Sudah diamati (Ada temuan)', en: 'Observed (Findings recorded)' },
    { code: 'NOT_OBSERVED', legacyValues: ['NOT_OBSERVED', 'tidak_diamati', 'Tidak diamati'], id: 'Tidak diamati', en: 'Not observed' }
  ],
  zoneNotObservedReason: [
    { code: 'WEATHER', legacyValues: ['WEATHER', 'Cuaca'], id: 'Cuaca', en: 'Weather' },
    { code: 'ACCESS_CLOSED', legacyValues: ['ACCESS_CLOSED', 'Akses ditutup'], id: 'Akses ditutup', en: 'Access closed' },
    { code: 'OUTSIDE_ROUTE', legacyValues: ['OUTSIDE_ROUTE', 'Di luar rute'], id: 'Di luar rute', en: 'Outside patrol route' },
    { code: 'HEAVY_RUNWAY_TRAFFIC', legacyValues: ['HEAVY_RUNWAY_TRAFFIC', 'Lalu lintas runway padat (tanpa clearance ATC)'], id: 'Lalu lintas runway padat (tanpa clearance ATC)', en: 'Heavy runway traffic (no ATC clearance)' },
    { code: 'OTHER', legacyValues: ['OTHER', 'Lainnya'], id: 'Lainnya', en: 'Other' }
  ],
  observationBehavior: [
    { code: 'FLYING', legacyValues: ['FLYING', 'terbang', 'Terbang'], id: 'Terbang', en: 'Flying' },
    { code: 'PERCHING', legacyValues: ['PERCHING', 'bertengger', 'Bertengger'], id: 'Bertengger', en: 'Perching' },
    { code: 'FORAGING', legacyValues: ['FORAGING', 'mencari makan', 'Mencari makan'], id: 'Mencari makan', en: 'Foraging' },
    { code: 'FLOCKING', legacyValues: ['FLOCKING', 'berkumpul', 'Berkumpul'], id: 'Berkumpul', en: 'Flocking' },
    { code: 'IMMOBILIZATION', legacyValues: ['IMMOBILIZATION', 'pelumpuhan', 'Pelumpuhan'], id: 'Pelumpuhan', en: 'Lethal / Immobilization' }
  ],
  fuelLevel: [
    { code: 'FULL', legacyValues: ['FULL', 'Full (1/1)'], id: 'Full (1/1)', en: 'Full (1/1)' },
    { code: 'THREE_QUARTERS', legacyValues: ['THREE_QUARTERS', '3/4'], id: '3/4', en: '3/4' },
    { code: 'HALF', legacyValues: ['HALF', '1/2'], id: '1/2', en: '1/2' },
    { code: 'QUARTER', legacyValues: ['QUARTER', '1/4'], id: '1/4', en: '1/4' },
    { code: 'CRITICAL', legacyValues: ['CRITICAL', 'Kritis / Cadangan (E)'], id: 'Kritis / Cadangan (E)', en: 'Critical / Reserve (E)' }
  ],
  checkItemStatus: [
    { code: 'GOOD', legacyValues: ['GOOD', 'Baik', 'Baik / Normal'], id: 'Baik', en: 'Good' },
    { code: 'LOW_ATTENTION', legacyValues: ['LOW_ATTENTION', 'Kurang / Perhatian', 'Perlu Perhatian'], id: 'Kurang / Perhatian', en: 'Low / Attention Required' },
    { code: 'DAMAGED', legacyValues: ['DAMAGED', 'Rusak'], id: 'Rusak', en: 'Damaged' },
    { code: 'MISSING', legacyValues: ['MISSING', 'Tidak Ada'], id: 'Tidak Ada', en: 'Missing' },
    { code: 'DAMAGED_MISSING', legacyValues: ['DAMAGED_MISSING', 'Rusak / Mati / Nihil'], id: 'Rusak / Mati / Nihil', en: 'Damaged / Inoperable / Missing' }
  ],
  vehicleServiceability: [
    { code: 'SERVICEABLE', legacyValues: ['SERVICEABLE', 'SIAP OPERASI (SERVICEABLE)'], id: 'SIAP OPERASI (SERVICEABLE)', en: 'SERVICEABLE' },
    { code: 'SERVICEABLE_WITH_LIMITATION', legacyValues: ['SERVICEABLE_WITH_LIMITATION', 'SIAP DENGAN CATATAN (SERVICEABLE WITH LIMITATION)'], id: 'SIAP DENGAN CATATAN (SERVICEABLE WITH LIMITATION)', en: 'SERVICEABLE WITH LIMITATION' },
    { code: 'UNSERVICEABLE', legacyValues: ['UNSERVICEABLE', 'TIDAK SIAP OPERASI (UNSERVICEABLE)'], id: 'TIDAK SIAP OPERASI (UNSERVICEABLE)', en: 'UNSERVICEABLE' }
  ],
  monthlyDocStatus: [
    { code: 'VERIFIED', legacyValues: ['VERIFIED', 'Terverifikasi'], id: 'Terverifikasi', en: 'Verified' },
    { code: 'PENDING_REVIEW', legacyValues: ['PENDING_REVIEW', 'Menunggu Review'], id: 'Menunggu Review', en: 'Pending Review' },
    { code: 'OFFICIAL_ARCHIVE', legacyValues: ['OFFICIAL_ARCHIVE', 'Arsip Resmi'], id: 'Arsip Resmi', en: 'Official Archive' }
  ],
  rosterStatus: [
    { code: 'ACTIVE', legacyValues: ['ACTIVE', 'Aktif'], id: 'Aktif', en: 'Active' },
    { code: 'ARCHIVE', legacyValues: ['ARCHIVE', 'Arsip'], id: 'Arsip', en: 'Archive' }
  ],
  rosterDocStatus: [
    { code: 'OFFICIAL_ACTIVE', legacyValues: ['OFFICIAL_ACTIVE', 'Resmi Berlaku'], id: 'Resmi Berlaku', en: 'Official Active' },
    { code: 'REVISION', legacyValues: ['REVISION', 'Revisi / Pengganti'], id: 'Revisi / Pengganti', en: 'Revision / Replacement' },
    { code: 'DRAFT_PROPOSAL', legacyValues: ['DRAFT_PROPOSAL', 'Draft / Usulan'], id: 'Draft / Usulan', en: 'Draft / Proposal' }
  ],
  userRole: [
    { code: 'SuperAdmin', legacyValues: ['SuperAdmin'], id: 'Administrator Utama', en: 'Super Administrator' },
    { code: 'AirportAdmin', legacyValues: ['AirportAdmin'], id: 'Administrator', en: 'Administrator' },
    { code: 'DataReviewer', legacyValues: ['DataReviewer'], id: 'Supervisor / Danpleton', en: 'Supervisor / Platoon Leader' },
    { code: 'WildlifeOfficer', legacyValues: ['WildlifeOfficer'], id: 'Petugas WHU', en: 'WHU Officer' },
    { code: 'Viewer', legacyValues: ['Viewer'], id: 'Viewer', en: 'Viewer' }
  ],
  riskTier: [
    { code: 'Low', legacyValues: ['Low'], id: 'Rendah (Low)', en: 'Low' },
    { code: 'Low to Moderate', legacyValues: ['Low to Moderate'], id: 'Rendah–Sedang (Low to Moderate)', en: 'Low to Moderate' },
    { code: 'Moderate', legacyValues: ['Moderate'], id: 'Sedang (Moderate)', en: 'Moderate' },
    { code: 'Moderate to High', legacyValues: ['Moderate to High'], id: 'Sedang–Tinggi (Moderate to High)', en: 'Moderate to High' },
    { code: 'High', legacyValues: ['High'], id: 'Tinggi (High)', en: 'High' }
  ]
};

/**
 * Normalizes either a canonical code OR legacy Indonesian/English text into a canonical code.
 * Returns { code, isKnown } without guessing unknown values.
 */
export function resolveCanonicalCode(
  category: DomainCategory,
  rawValue: string | null | undefined
): { code: string | null; isKnown: boolean } {
  if (rawValue === null || rawValue === undefined) {
    return { code: null, isKnown: false };
  }
  const clean = String(rawValue).trim();
  if (!clean) {
    return { code: null, isKnown: false };
  }

  const defs = DOMAIN_DEFINITIONS[category] || [];
  const lower = clean.toLowerCase();

  for (const def of defs) {
    if (def.code.toLowerCase() === lower) {
      return { code: def.code, isKnown: true };
    }
    if (def.legacyValues.some((v) => v.toLowerCase() === lower)) {
      return { code: def.code, isKnown: true };
    }
    if (def.id.toLowerCase() === lower || def.en.toLowerCase() === lower) {
      return { code: def.code, isKnown: true };
    }
  }

  return { code: null, isKnown: false };
}

export function getDomainLabel(
  category: DomainCategory,
  rawValue: string | null | undefined,
  lang: AppLanguage
): string {
  if (rawValue === null || rawValue === undefined) return '';
  const str = String(rawValue).trim();
  if (!str) return '';

  const defs = DOMAIN_DEFINITIONS[category] || [];
  const { code, isKnown } = resolveCanonicalCode(category, str);
  if (isKnown && code) {
    const def = defs.find((d) => d.code === code);
    if (def) return lang === 'en' ? def.en : def.id;
  }
  return str;
}

export function getShiftDisplay(rawShiftOrCode: string | null | undefined, lang: AppLanguage): string {
  const clean = String(rawShiftOrCode || '').trim();
  if (!clean) return '-';
  if (
    clean.includes('08:00 - 20:00') ||
    clean.includes('08.00–20.00') ||
    clean.includes('08.00-20.00') ||
    clean.toUpperCase() === 'APME' ||
    clean.toLowerCase().includes('pagi')
  ) {
    return lang === 'en' ? 'APME — Day Shift (08:00 - 20:00)' : 'APME — Dinas Pagi (08:00 - 20:00)';
  }
  if (
    clean.includes('20:00 - 08:00') ||
    clean.includes('20.00–08.00') ||
    clean.includes('20.00-08.00') ||
    clean.toUpperCase() === 'APMG' ||
    clean.toLowerCase().includes('malam')
  ) {
    return lang === 'en' ? 'APMG — Night Shift (20:00 - 08:00)' : 'APMG — Dinas Malam (20:00 - 08:00)';
  }
  return getDomainLabel('shift', clean, lang);
}

export function getZoneStatusDisplay(rawStatus: string | null | undefined, lang: AppLanguage): string {
  const clean = String(rawStatus || '').trim();
  if (clean === 'belum' || clean === 'PENDING') {
    return lang === 'en' ? 'Not observed' : 'Belum diamati';
  }
  if (clean === 'nihil' || clean === 'NONE') {
    return lang === 'en' ? 'None (0 individuals)' : 'Nihil (0 ekor)';
  }
  if (clean === 'ada_temuan' || clean === 'FOUND') {
    return lang === 'en' ? 'Observed' : 'Sudah diamati';
  }
  if (clean === 'tidak_diamati' || clean === 'NOT_OBSERVED') {
    return lang === 'en' ? 'Not observed' : 'Tidak diamati';
  }
  return getDomainLabel('zoneStatus', clean, lang);
}

/**
 * Formats Zone 1..6 names cleanly:
 * - "Zona 1" .. "Zona 6" becomes "Zone 1" .. "Zone 6" in English.
 * - Airport proper names (Runway, Taxiway, Apron, Terminal, MFS, GMF, GSO, TOD, Pertamina) are never translated.
 */
export function formatZoneDisplayName(rawZoneName: string | number | null | undefined, lang: AppLanguage): string {
  if (rawZoneName === null || rawZoneName === undefined) return '';
  if (typeof rawZoneName === 'number') {
    return lang === 'en' ? `Zone ${rawZoneName}` : `Zona ${rawZoneName}`;
  }
  const str = String(rawZoneName).trim();
  if (!str) return '';

  if (str.toLowerCase().includes('tanpa zona')) {
    return lang === 'en' ? 'Without zone (legacy data)' : 'Tanpa zona (data lama)';
  }

  if (lang === 'en') {
    return str.replace(/\bZona\s+(\d+)\b/gi, 'Zone $1');
  }
  return str.replace(/\bZone\s+(\d+)\b/gi, 'Zona $1');
}

/**
 * Formats species display following strict BAB 2 Master Data rule:
 * - `latin_name` and `nama_lokal` (`common_name_id`) are NEVER auto-translated.
 * - Optional `nama_inggris` ONLY comes from Admin overrides / explicit Admin-filled `nama_inggris` (NEVER fabricated from unapproved default English names).
 * - In English mode: if `nama_inggris` exists -> show `nama_inggris`; else -> `"{latin_name} ({nama_lokal})"`.
 * - In Indonesian mode: returns `nama_lokal` (or fallback).
 */
export interface SpeciesDisplayInput {
  id?: string;
  common_name_id?: string;
  nama?: string;
  latin_name?: string;
  latin_name_corrected?: string;
  latin_name_as_written?: string;
  namaIlmiah?: string;
  nama_inggris?: string;
}

export function formatSpeciesDisplay(
  species: SpeciesDisplayInput,
  lang: AppLanguage,
  adminOverrides?: Record<string, string>
): string {
  const localName = (species.common_name_id || species.nama || '').trim();
  const latinName = (
    species.latin_name_corrected ||
    species.latin_name ||
    species.namaIlmiah ||
    species.latin_name_as_written ||
    ''
  ).trim();

  if (localName.toLowerCase().startsWith('lainnya (belum terdaftar)')) {
    return lang === 'en' ? 'Other (not registered)' : 'Lainnya (belum terdaftar)';
  }

  if (lang === 'id') {
    return localName || latinName;
  }

  const overrideEn = species.id && adminOverrides ? (adminOverrides[species.id] || '').trim() : '';
  const adminEn = overrideEn || (species.nama_inggris || '').trim();

  if (adminEn) {
    return adminEn;
  }

  if (latinName && localName) {
    return `${latinName} (${localName})`;
  }
  return latinName || localName;
}

/**
 * Matches a search query across all 3 canonical species fields:
 * 1) `nama_inggris` (admin override if present)
 * 2) `latinName`
 * 3) `localName`
 */
export function matchesSpeciesQuery(
  species: SpeciesDisplayInput,
  queryText: string,
  adminOverrides?: Record<string, string>
): boolean {
  const q = queryText.trim().toLowerCase();
  if (!q) return true;

  const localName = (species.common_name_id || species.nama || '').toLowerCase();
  const latinName = (
    species.latin_name_corrected ||
    species.latin_name ||
    species.namaIlmiah ||
    species.latin_name_as_written ||
    ''
  ).toLowerCase();
  const overrideEn = species.id && adminOverrides ? (adminOverrides[species.id] || '').toLowerCase() : '';
  const adminEn = (species.nama_inggris || '').toLowerCase();

  return (
    localName.includes(q) ||
    latinName.includes(q) ||
    (overrideEn ? overrideEn.includes(q) : false) ||
    (adminEn ? adminEn.includes(q) : false)
  );
}

export function formatOtherOptionLabel(lang: AppLanguage): string {
  return lang === 'en' ? 'Other (not registered)' : 'Lainnya (belum terdaftar)';
}

export function getAllDomainCategories(): DomainCategory[] {
  return Object.keys(DOMAIN_DEFINITIONS) as DomainCategory[];
}

export function getDomainDefinitions(category: DomainCategory): DomainDefinition[] {
  return DOMAIN_DEFINITIONS[category] || [];
}
