/**
 * Unit tests for Phase 4 — Wildlife Database Integration
 * Tests:
 * 1. WOR normalization (Zona 1-6 zoneFindings vs legacy temuanSatwa, zero double counting, draft filtering)
 * 2. WHR & WSR normalization, WHMP species classification, damage tracking, Asia/Jakarta timestamp parsing
 * 3. ±90 minute temporal weather linking (METAR_WIII priority, OPEN_METEO supplementation, honest NO_MATCH_IN_WINDOW)
 * 4. Summary aggregations & strict sanitization against malformed payloads
 */

import { OccurrenceReport, PatrolReport, WildlifeStrikeReport } from '../src/types';
import { WeatherObservationRecord } from '../src/types/wbwhi';
import {
  classifyWildlifeSpecies,
  normalizeAllWildlifeReports,
  parseReportEventTimestamp
} from '../src/utils/wbwhiWildlifeNormalizer';
import {
  computeWildlifeIntegrationSummary,
  linkEventsWithObservations,
  sanitizeIncomingWildlifeEvent
} from '../server/services/wbwhi/wildlifeStore';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`  ✓ ${message}`);
}

console.log('\n--- 1. Testing Timestamp Parsing (Asia/Jakarta) & Species Classification ---');
const ts1 = parseReportEventTimestamp('Sabtu, 12 September 2026', '07:30 - 09:00', '2026-09-12T05:00:00.000Z');
assert(ts1.dateKeyWib === '2026-09-12', 'Indonesian date parsed to YYYY-MM-DD');
assert(ts1.hourWib === 7 && ts1.timeBucket === 'PAGI', '07:30 WIB classified as PAGI');
assert(ts1.eventTimestampUtc === '2026-09-12T00:30:00.000Z', '07:30 WIB converted accurately to 00:30 UTC');

const tsNight = parseReportEventTimestamp('2026-10-05', '21:15 WIB');
assert(tsNight.timeBucket === 'MALAM', '21:15 WIB classified as MALAM');

const spHeron = classifyWildlifeSpecies('Kuntul Kerbau (Bubulcus coromandus)');
assert(spHeron.speciesCanonical === 'Kuntul Kerbau', 'Canonical species name matched to WHMP catalog');
assert(spHeron.speciesCategory === 'WATERBIRD', 'Kuntul Kerbau categorized as WATERBIRD');
assert(spHeron.whmpRiskTier === 'Moderate to High', 'WHMP risk tier preserved cleanly');

const spRaptor = classifyWildlifeSpecies('Elang Bondol');
assert(spRaptor.speciesCategory === 'RAPTOR', 'Elang Bondol categorized as RAPTOR');

console.log('\n--- 2. Testing WOR / WHR / WSR Normalization & No Double-Counting ---');
const patrolWithZones = {
  id: 'pat-1',
  reportNumber: 'WOR-20260912-001',
  createdAt: '2026-09-12T01:00:00.000Z',
  isDraft: false,
  hariTanggal: 'Sabtu, 12 September 2026',
  pleton: 'Pleton Alpha',
  dinas: 'Dinas Pagi (08:00 - 20:00)',
  pod: ['Officer A'],
  waktuPatroli: '07:30 - 09:00',
  durasi: '90 menit',
  cuaca: 'Cerah',
  suhu: '30 C',
  situasiOperasional: 'Normal',
  rutePatroli: 'Runway Selatan & Tengah',
  zoneFindings: [
    {
      id: 'zf-1',
      zoneId: 1,
      subAreaId: 'rwy-07r-end',
      subAreaNama: 'Ujung 07R',
      speciesId: 'whmp-sp-02',
      speciesNama: 'Kuntul Kerbau',
      count: 14,
      behavior: 'mencari makan'
    },
    {
      id: 'zf-2',
      zoneId: 2,
      subAreaId: 'rwy-25r-side',
      subAreaNama: 'Sisi 25R',
      speciesId: 'whmp-sp-34',
      speciesNama: 'Layang-layang Batu',
      count: 25,
      behavior: 'terbang'
    }
  ],
  // Legacy field synced by form — MUST NOT double-count when zoneFindings exists!
  temuanSatwa: [
    { id: 'legacy-1', spesies: 'Kuntul Kerbau', jumlah: 14 },
    { id: 'legacy-2', spesies: 'Layang-layang Batu', jumlah: 25 }
  ],
  totalPopulasiTeramati: 39,
  kondisiVegetasi: 'Pendek',
  kondisiDrainase: 'Lancar',
  potensiAttractant: 'Nihil',
  habitatManagement: 'Standar',
  areaPerhatian: '-',
  nonLethal: { mobileDispersal: '-', auditoryDeterrent: '-', visualDeterrent: '-', monitoringFlyway: '-' },
  selectiveLethal: { items: [], totalLethal: 0 },
  kesimpulan: [],
  mitigasi: []
} as unknown as PatrolReport;

const draftPatrol = {
  ...patrolWithZones,
  id: 'pat-draft',
  reportNumber: 'WOR-DRAFT-999',
  isDraft: true
} as unknown as PatrolReport;

const legacyPatrol = {
  ...patrolWithZones,
  id: 'pat-legacy',
  reportNumber: 'WOR-20260910-002',
  hariTanggal: '2026-09-10',
  waktuPatroli: '16:15',
  zoneFindings: [],
  whmpZoneId: 'zone-4',
  temuanSatwa: [{ id: 'leg-obs', spesies: 'Biawak Air Asia', jumlah: 2 }],
  totalPopulasiTeramati: 2
} as unknown as PatrolReport;

const whrReport = {
  id: 'whr-1',
  reportNumber: 'WHR-20260912-001',
  createdAt: '2026-09-12T03:00:00.000Z',
  isDraft: false,
  hariTanggal: 'Sabtu, 12 September 2026',
  waktuKejadian: '08:45',
  pleton: 'Pleton Alpha',
  dinas: 'Dinas Pagi (08:00 - 20:00)',
  pod: 'Officer B',
  lokasi: 'TWY West',
  runwayTaxiwayArea: 'Taxiway West NC',
  whmpZoneId: 'zone-4',
  whmpZoneName: 'Zona 4',
  jenisOccurrence: 'Crossing',
  kronologi: 'Melintas cepat',
  jenisSatwa: 'Anjing Liar',
  jumlahSatwa: 1,
  kondisiSatwa: 'Hidup',
  aktivitasPergerakan: 'Menyeberang taxiway',
  cuaca: 'Berawan',
  suhu: '31',
  visibility: '8 km',
  kondisiRunwayTaxiway: 'Kering',
  aktivitasPergerakanPesawat: 'Padat',
  jenisPotensiHazard: 'FOD / Mammal Hazard',
  potensiDampakOperasi: 'Delay taxi',
  tindakan: {
    deteksiMonitoring: 'Ya',
    mobileDispersal: 'Ya',
    auditoryVisualDeterrent: 'Tidak',
    koordinasi: 'ATC',
    tindakanLainnya: '-'
  },
  hasilPenanganan: 'Terkendali',
  status: 'Selesai',
  rekomendasiMitigasi: [],
  fotoVideoAda: false,
  keteranganDokumentasi: ''
} as unknown as OccurrenceReport;

const wsrReport = {
  id: 'wsr-1',
  reportNumber: 'WSR-20260912-001',
  createdAt: '2026-09-12T09:00:00.000Z',
  isDraft: false,
  hariTanggal: '2026-09-12',
  waktuKejadian: '15:30',
  pleton: 'Pleton Bravo',
  dinas: 'Dinas Pagi (08:00 - 20:00)',
  pod: 'Officer C',
  lokasi: 'Runway 06/24',
  runwayTaxiway: 'Runway 06/24',
  whmpZoneId: 'zone-3',
  whmpZoneName: 'Zona 3',
  sumberInformasi: 'ATC',
  operatorAirline: 'Garuda Indonesia',
  flightNumber: 'GA412',
  aircraftType: 'B737-800',
  registration: 'PK-GMX',
  origin: 'CGK',
  destination: 'DPS',
  posisiPesawat: 'Take-off',
  jenisWildlife: 'Elang Bondol',
  jumlahWildlife: 1,
  identifikasi: 'Teridentifikasi',
  kondisiWildlife: 'Mati',
  kronologiStrike: 'Take-off impact',
  fasePenerbangan: 'Take-off roll',
  bagianPesawatTerdampak: 'Radome',
  indikasiKerusakan: 'Ada',
  bagianKerusakan: 'Radome penyok ringan',
  dampakPenerbangan: 'RTA',
  keteranganDampak: 'Inspeksi teknik',
  tindakanUnit: {
    penerimaanInformasi: 'ATC',
    verifikasiLokasi: 'Ya',
    pengumpulanEvidence: 'Ya',
    pengamananPembersihan: 'Ya',
    dispersalPengendalian: 'Ya',
    koordinasi: 'AMC',
    dokumentasi: 'Foto'
  },
  investigasiAwal: {
    spesies: 'Elang Bondol',
    lokasiHotspot: 'RWY 06',
    kondisiHabitat: 'Rumput',
    potensiAttractant: 'Tikus',
    polaFlyway: 'Utara-Selatan',
    indikasiPenyebab: 'Thermal'
  },
  mitigasi: [],
  rekomendasi: '-',
  evidence: {
    fotoSatwaCarcass: true,
    fotoLokasi: true,
    fotoKerusakan: true,
    video: false,
    evidenceLain: '-'
  },
  statusLaporan: 'Preliminary Report',
  tindakLanjut: true,
  keteranganStatus: '-'
} as unknown as WildlifeStrikeReport;

const normalized = normalizeAllWildlifeReports({
  patrols: [patrolWithZones, draftPatrol, legacyPatrol],
  occurrences: [whrReport],
  strikes: [wsrReport],
  includeDrafts: false
});

assert(normalized.length === 5, 'Draft skipped, zero double-counting: 2 zoneFindings + 1 legacy + 1 WHR + 1 WSR = 5 events');
const totalEkor = normalized.reduce((s, e) => s + e.count, 0);
assert(totalEkor === 14 + 25 + 2 + 1 + 1, 'Total individuals across 5 events equals exact 43 ekor (not inflated)');

const wsrEv = normalized.find((e) => e.sourceReportType === 'WSR')!;
assert(wsrEv.hasDamage === true && wsrEv.zoneId === 3, 'WSR strike preserves damage boolean & Zone 3 mapping');

console.log('\n--- 3. Testing ±90 Minute Weather Temporal Linking & Non-Fabrication ---');
function makeWeatherObs(overrides: Partial<WeatherObservationRecord>): WeatherObservationRecord {
  return {
    id: overrides.id || 'WX-1',
    airportIcao: 'WIII',
    airportIata: 'CGK',
    source: overrides.source || 'METAR_WIII',
    sourceName: 'METAR WIII',
    dataType: overrides.dataType || 'ACTUAL_OBSERVATION',
    observationTimestampUtc: overrides.observationTimestampUtc || '2026-09-12T00:30:00.000Z',
    observationTimestampWib: overrides.observationTimestampWib || '2026-09-12 07:30 WIB',
    retrievedAtUtc: '2026-09-12T00:35:00.000Z',
    createdAt: '2026-09-12T00:35:00.000Z',
    updatedAt: '2026-09-12T00:35:00.000Z',
    temperatureC: 29,
    relativeHumidityPct: null,
    windSpeedKt: 9,
    windDirectionDeg: 70,
    windDirectionCardinal: 'ENE',
    windGustKt: null,
    rainfallMm: null,
    visibilityM: 9000,
    cloudCoverageOktas: 3,
    cloudCoveragePct: 38,
    cloudCeilingFt: null,
    atmosphericPressureHpa: 1011,
    dewPointC: 23,
    weatherPhenomena: null,
    weatherDescription: 'Cerah Berawan',
    thunderstorm: false,
    dataQualityStatus: 'VALID',
    ...overrides
  };
}

const sampleWeather: WeatherObservationRecord[] = [
  // Exact time for patrolWithZones (2026-09-12T00:30:00.000Z), missing RH & rainfall
  makeWeatherObs({
    id: 'METAR-0030',
    source: 'METAR_WIII',
    dataType: 'ACTUAL_OBSERVATION',
    observationTimestampUtc: '2026-09-12T00:30:00.000Z',
    observationTimestampWib: '2026-09-12 07:30 WIB',
    temperatureC: 29,
    relativeHumidityPct: null,
    rainfallMm: null
  }),
  // Open-Meteo 30 min later, fills RH & rainfall for METAR-0030
  makeWeatherObs({
    id: 'OM-0100',
    source: 'OPEN_METEO',
    dataType: 'MODEL_OBSERVATION',
    observationTimestampUtc: '2026-09-12T01:00:00.000Z',
    observationTimestampWib: '2026-09-12 08:00 WIB',
    temperatureC: 30,
    relativeHumidityPct: 76,
    rainfallMm: 0.4
  }),
  // Model-only match for WSR (2026-09-12T08:30 UTC vs WSR 2026-09-12T08:30 UTC -> 0 min)
  makeWeatherObs({
    id: 'OM-0830',
    source: 'OPEN_METEO',
    dataType: 'MODEL_OBSERVATION',
    observationTimestampUtc: '2026-09-12T08:30:00.000Z',
    observationTimestampWib: '2026-09-12 15:30 WIB',
    temperatureC: 32,
    relativeHumidityPct: 68,
    rainfallMm: 1.2
  })
];

const linked = linkEventsWithObservations(normalized, sampleWeather);
const worLinked = linked.find((e) => e.id === 'wor:pat-1:zf-1')!;
assert(worLinked.weatherMatchStatus === 'MATCHED_ACTUAL', 'WOR 07:30 WIB matches METAR_WIII as MATCHED_ACTUAL');
assert(
  worLinked.matchedWeather?.relativeHumidityPct === 76 &&
    worLinked.matchedWeather?.rainfallMm === 0.4 &&
    worLinked.matchedWeather?.supplementalModelSource === 'OPEN_METEO',
  'Missing METAR RH & rainfall transparently supplemented from OPEN_METEO in window'
);

const wsrLinked = linked.find((e) => e.sourceReportType === 'WSR')!;
assert(wsrLinked.weatherMatchStatus === 'MATCHED_MODEL', 'WSR matches OPEN_METEO when no METAR exists in ±90m window');

const legacyUnmatched = linked.find((e) => e.reportId === 'pat-legacy')!;
assert(
  legacyUnmatched.weatherMatchStatus === 'NO_MATCH_IN_WINDOW' && legacyUnmatched.matchedWeather === null,
  'Event outside ±90m window stays NO_MATCH_IN_WINDOW with null weather (no fabricated backfill)'
);

console.log('\n--- 4. Testing Sanitization & Summary Aggregation ---');
const maliciousPayload = sanitizeIncomingWildlifeEvent({
  id: 'x',
  sourceReportType: 'WOR',
  reportId: 'r1',
  reportNumber: 'WOR-1',
  eventTimestampUtc: '2026-09-12T00:30:00.000Z',
  count: -5,
  zoneId: 99,
  __proto__: { admin: true }
});
assert(
  maliciousPayload !== null && maliciousPayload.count === 0 && maliciousPayload.zoneId === null,
  'Sanitizer clamps invalid count and invalid zoneId > 6 safely'
);

assert(sanitizeIncomingWildlifeEvent({ id: 'bad' }) === null, 'Sanitizer rejects incomplete payloads');

const summary = computeWildlifeIntegrationSummary(linked, {
  lastSyncedAtUtc: '2026-12-02T11:00:00.000Z',
  lastSyncedAtWib: '2026-12-02 18:00 WIB',
  syncedBy: 'Test Runner'
});
assert(summary.totalEvents === 5 && summary.totalIndividuals === 43, 'Summary totals match exact linked records');
assert(summary.matchedActualCount === 3, 'Matched actual count equals 3 (pat-1 x2 + whr-1)');
assert(summary.matchedModelCount === 1 && summary.unmatchedCount === 1, 'Matched model & unmatched counts exact');

console.log('\n✅ Phase 4 Wildlife Database Integration tests passed!\n');
