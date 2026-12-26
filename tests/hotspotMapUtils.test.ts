import assert from 'node:assert/strict';
import {
  extractExplicitFirebaseCoords,
  deterministicOffsetFromId,
  resolveHotspotReportPosition,
  classifyRadiusZone,
  buildEnrichedHotspotIncidents,
  summarizeHotspotTelemetry
} from '../src/utils/hotspotMapUtils';
import type { OccurrenceReport, WildlifeStrikeReport } from '../src/types';
import type { KkopSurface } from '../src/types/kkop';

console.log('Running hotspotMapUtils tests...');

// 1. Explicit Firebase GPS extraction & validation
assert.deepEqual(
  extractExplicitFirebaseCoords({ coordinates: { latitude: -6.1212346, longitude: 106.6543219 } }),
  [-6.121235, 106.654322]
);
assert.deepEqual(
  extractExplicitFirebaseCoords({ coordinates: { latitude: '-6,1256', longitude: '106,6558' } }),
  [-6.1256, 106.6558]
);
assert.equal(extractExplicitFirebaseCoords({ coordinates: { latitude: 0, longitude: 0 } }), null);
assert.equal(extractExplicitFirebaseCoords({ coordinates: { latitude: 95, longitude: 106.65 } }), null);
assert.equal(extractExplicitFirebaseCoords({ coordinates: undefined }), null);

// 2. Deterministic fallback positioning (no random drift)
const p1 = deterministicOffsetFromId('WHR-2026-001');
const p2 = deterministicOffsetFromId('WHR-2026-001');
assert.deepEqual(p1, p2);

// 3. Position resolution distinguishes Firebase GPS vs Grid fallback
const gpsResolved = resolveHotspotReportPosition({
  id: 'doc-1',
  coordinates: { latitude: -6.118, longitude: 106.651 },
  gridLocation: 'C8'
});
assert.equal(gpsResolved.hasExplicitFirebaseGps, true);
assert.equal(gpsResolved.coordinateSource, 'firebase-gps');
assert.deepEqual(gpsResolved.coords, [-6.118, 106.651]);

const gridResolved = resolveHotspotReportPosition({
  id: 'doc-2',
  gridLocation: 'C8'
});
assert.equal(gridResolved.hasExplicitFirebaseGps, false);
assert.equal(gridResolved.coordinateSource, 'grid-estimate');

// 4. Radius zone classification incl. 4 km KKOP Horizontal Dalam
assert.equal(classifyRadiusZone(1.2).code, 'CRITICAL_3KM');
assert.equal(classifyRadiusZone(3.5).code, 'KKOP_IHS_4KM');
assert.equal(classifyRadiusZone(4.8).code, 'AIRSIDE_5KM');
assert.equal(classifyRadiusZone(9.5).code, 'ICAO_13KM');
assert.equal(classifyRadiusZone(16.0).code, 'OUTSIDE_13KM');

// 5. Enriching WHR/WSR incidents against active KKOP GeoJSON polygons
const sampleSurface: KkopSurface = {
  id: 'kkop-ihs-1',
  jenisKawasanId: 'horizontal-dalam',
  jenisKawasan: 'Kawasan Horizontal Dalam',
  runwayTerkait: 'UMUM',
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [106.64, -6.14],
        [106.67, -6.14],
        [106.67, -6.11],
        [106.64, -6.11],
        [106.64, -6.14]
      ]
    ]
  },
  batasKetinggian: { nilai: 45, satuan: 'm', datum: 'MSL' },
  sumberDokumen: { nomor: 'KM 102 / ICAO Doc 9137', tanggal: '2025-01-01' },
  versi: 2,
  aktif: true
};

const strikeMock = {
  id: 'wsr-1',
  reportNumber: 'WSR-2026-01',
  createdAt: '2026-12-01T10:00:00Z',
  hariTanggal: '2026-12-01',
  waktuKejadian: '10:00',
  pleton: 'Pleton Alpha',
  dinas: 'Dinas Pagi (08:00 - 20:00)',
  pod: 'Andi',
  lokasi: 'RWY 07L/25R',
  runwayTaxiway: 'RWY 07L/25R',
  gridLocation: 'C8',
  coordinates: { latitude: -6.118, longitude: 106.651 },
  jenisWildlife: 'Elang Bondol',
  jumlahWildlife: 1,
  kondisiWildlife: 'Mati',
  indikasiKerusakan: 'Tidak ada',
  operatorAirline: 'Garuda Indonesia',
  flightNumber: 'GA123'
} as unknown as WildlifeStrikeReport;

const occMock = {
  id: 'whr-1',
  reportNumber: 'WHR-2026-01',
  createdAt: '2026-12-01T11:00:00Z',
  hariTanggal: '2026-12-01',
  waktuKejadian: '11:00',
  pleton: 'Pleton Bravo',
  dinas: 'Dinas Pagi (08:00 - 20:00)',
  pod: 'Budi',
  lokasi: 'Tanjung Pasir',
  runwayTaxiwayArea: 'Luar Perimeter',
  jenisOccurrence: 'Kemunculan Kawanan',
  coordinates: { latitude: -6.04, longitude: 106.66 },
  jenisSatwa: 'Kuntul Kerbau',
  jumlahSatwa: 12,
  kondisiSatwa: 'Hidup'
} as unknown as OccurrenceReport;

const enriched = buildEnrichedHotspotIncidents([strikeMock], [occMock], [sampleSurface]);
assert.equal(enriched.length, 2);

const strikeItem = enriched.find((i) => i.id === 'wsr-1')!;
assert.equal(strikeItem.hasExplicitFirebaseGps, true);
assert.equal(strikeItem.kkopCoverage.isInsideKkopSurface, true);
assert.equal(strikeItem.kkopCoverage.strictestLimitLabel, '45 m MSL');
assert.equal(strikeItem.radiusZone.code, 'CRITICAL_3KM');

const occItem = enriched.find((i) => i.id === 'whr-1')!;
assert.equal(occItem.hasExplicitFirebaseGps, true);
assert.equal(occItem.kkopCoverage.isInsideKkopSurface, false);
assert.equal(occItem.radiusZone.code, 'ICAO_13KM');

const telemetry = summarizeHotspotTelemetry(enriched);
assert.equal(telemetry.totalIncidents, 2);
assert.equal(telemetry.totalStrikes, 1);
assert.equal(telemetry.totalOccurrences, 1);
assert.equal(telemetry.firebaseGpsCount, 2);
assert.equal(telemetry.estimatedGridCount, 0);
assert.equal(telemetry.insideKkopSurfaceCount, 1);
assert.equal(telemetry.inside3KmCount, 1);

console.log('✓ All hotspotMapUtils tests passed.');
