import assert from 'node:assert/strict';
import {
  evaluateKkopAtPoint,
  firestoreToGeoJsonGeometry,
  geoJsonGeometryToLeafletLatLngs,
  geoJsonLngLatToLeafletLatLng,
  geoJsonToFirestoreGeometry,
  getSimplificationToleranceByZoom,
  isPointInGeoJsonGeometry,
  leafletLatLngToGeoJsonLngLat,
  matchReportWithKkop,
  parseAndValidateKkopGeoJson
} from '../src/utils/kkopGeoUtils';
import { KKOP_DISCLAIMER_TEXT, KkopSurface } from '../src/types/kkop';

function createSyntheticTestSurface(params: {
  id: string;
  jenisKawasanId: string;
  jenisKawasan: string;
  runwayTerkait: KkopSurface['runwayTerkait'];
  minLng: number;
  maxLng: number;
  minLat: number;
  maxLat: number;
  nilai: number;
  datum: 'MSL' | 'AGL';
  hole?: [number, number][];
}): KkopSurface {
  const outerRing: [number, number][] = [
    [params.minLng, params.minLat],
    [params.maxLng, params.minLat],
    [params.maxLng, params.maxLat],
    [params.minLng, params.maxLat],
    [params.minLng, params.minLat]
  ];
  const coordinates: [number, number][][] = params.hole ? [outerRing, params.hole] : [outerRing];
  return {
    id: params.id,
    jenisKawasanId: params.jenisKawasanId,
    jenisKawasan: params.jenisKawasan,
    runwayTerkait: params.runwayTerkait,
    geometry: {
      type: 'Polygon',
      coordinates
    },
    batasKetinggian: {
      nilai: params.nilai,
      satuan: 'm',
      datum: params.datum
    },
    sumberDokumen: {
      nomor: 'TEST-DOC/KKOP/01',
      tanggal: '2026-01-15'
    },
    versi: 3,
    aktif: true
  };
}

function runTests() {
  console.log('Running kkopGeoUtils unit tests...');

  // 1. Single-utility GeoJSON [lng, lat] <-> Leaflet [lat, lng] coordinate conversion
  const geoCoord: [number, number] = [106.655, -6.125];
  const leafletCoord = geoJsonLngLatToLeafletLatLng(geoCoord);
  assert.deepEqual(leafletCoord, [-6.125, 106.655], 'GeoJSON [lng,lat] must swap to Leaflet [lat,lng]');
  assert.deepEqual(leafletLatLngToGeoJsonLngLat(leafletCoord), geoCoord, 'Roundtrip conversion must preserve coords');

  const sampleSurface = createSyntheticTestSurface({
    id: 'test-poly-1',
    jenisKawasanId: 'horizontal-dalam',
    jenisKawasan: 'Kawasan di bawah permukaan horizontal dalam',
    runwayTerkait: '07R/25L',
    minLng: 106.6,
    maxLng: 106.7,
    minLat: -6.15,
    maxLat: -6.1,
    nilai: 45,
    datum: 'MSL'
  });

  const leafletRings = geoJsonGeometryToLeafletLatLngs(sampleSurface.geometry, 0) as [number, number][][];
  assert.deepEqual(leafletRings[0][0], [-6.15, 106.6], 'Polygon ring vertex must be [lat, lng] in Leaflet');

  // Firestore nested-array-free roundtrip
  const fsGeom = geoJsonToFirestoreGeometry(sampleSurface.geometry);
  assert.equal(fsGeom.type, 'Polygon');
  assert.equal(fsGeom.polygons[0].rings[0].points[0].lng, 106.6);
  const restored = firestoreToGeoJsonGeometry(fsGeom);
  assert.deepEqual(restored, sampleSurface.geometry, 'Firestore geometry roundtrip must preserve WGS84 coordinates');

  // 2. GeoJSON validation rules (empty, out-of-range WGS84, non-WGS84 CRS, missing fields, valid with hole)
  const emptyCheck = parseAndValidateKkopGeoJson(
    { type: 'FeatureCollection', features: [] },
    { sumberDokumen: { nomor: 'KP-1', tanggal: '2026-01-01' }, nextVersion: 1 }
  );
  assert.equal(emptyCheck.valid, false, 'Empty FeatureCollection must fail');

  const nonWgsCheck = parseAndValidateKkopGeoJson(
    {
      type: 'FeatureCollection',
      crs: { type: 'name', properties: { name: 'EPSG:32748' } },
      features: [
        {
          type: 'Feature',
          properties: { jenisKawasan: 'Permukaan Kerucut', runwayTerkait: '06/24', batasKetinggianM: 100, datum: 'MSL' },
          geometry: sampleSurface.geometry
        }
      ]
    },
    { sumberDokumen: { nomor: 'KP-1', tanggal: '2026-01-01' }, nextVersion: 1 }
  );
  assert.equal(nonWgsCheck.valid, false, 'Non-WGS84 CRS must be rejected');

  const outOfRangeCheck = parseAndValidateKkopGeoJson(
    {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { jenisKawasan: 'Permukaan Kerucut', runwayTerkait: '06/24', batasKetinggianM: 100, datum: 'MSL' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [106.6, -95], // invalid lat < -90
                [106.7, -6.1],
                [106.7, -6.0],
                [106.6, -95]
              ]
            ]
          }
        }
      ]
    },
    { sumberDokumen: { nomor: 'KP-1', tanggal: '2026-01-01' }, nextVersion: 1 }
  );
  assert.equal(outOfRangeCheck.valid, false, 'Out-of-range WGS84 coordinates must fail');

  const validGeoJson = parseAndValidateKkopGeoJson(
    {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {
            jenisKawasan: 'Kawasan di bawah permukaan horizontal dalam',
            runwayTerkait: '07L/25R',
            batasKetinggianM: 52,
            datum: 'MSL'
          },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [106.6, -6.15],
                [106.7, -6.15],
                [106.7, -6.1],
                [106.6, -6.1] // unclosed ring should auto-close
              ]
            ]
          }
        }
      ]
    },
    { sumberDokumen: { nomor: 'SK-RESMI-01', tanggal: '2026-02-01' }, nextVersion: 2 }
  );
  assert.equal(validGeoJson.valid, true, 'Valid WGS84 GeoJSON must pass');
  assert.equal(validGeoJson.surfaces[0].geometry.coordinates[0].length, 5, 'Open ring must auto-close');
  assert.equal(validGeoJson.surfaces[0].versi, 2);

  // 3. Point-in-Polygon including hole exclusion & zoom simplification tolerance
  const withHole = createSyntheticTestSurface({
    id: 'hole-surf',
    jenisKawasanId: 'transisi',
    jenisKawasan: 'Kawasan di bawah permukaan transisi',
    runwayTerkait: '06/24',
    minLng: 106.6,
    maxLng: 106.7,
    minLat: -6.15,
    maxLat: -6.1,
    nilai: 30,
    datum: 'MSL',
    hole: [
      [106.64, -6.13],
      [106.66, -6.13],
      [106.66, -6.12],
      [106.64, -6.12],
      [106.64, -6.13]
    ]
  });
  assert.equal(isPointInGeoJsonGeometry(-6.11, 106.61, withHole.geometry), true, 'Point inside outer ring & outside hole');
  assert.equal(isPointInGeoJsonGeometry(-6.125, 106.65, withHole.geometry), false, 'Point inside hole must be excluded');
  assert.equal(isPointInGeoJsonGeometry(-6.2, 106.65, withHole.geometry), false, 'Point outside polygon');
  assert.equal(getSimplificationToleranceByZoom(15), 0);
  assert.ok(getSimplificationToleranceByZoom(10) > getSimplificationToleranceByZoom(13));

  // 4. Overlapping 3-runway surfaces enforce STRICTEST (lowest) height limit
  const rwy1Surface = createSyntheticTestSurface({
    id: 's-rwy1',
    jenisKawasanId: 'horizontal-dalam',
    jenisKawasan: 'Kawasan di bawah permukaan horizontal dalam',
    runwayTerkait: '07R/25L',
    minLng: 106.62,
    maxLng: 106.68,
    minLat: -6.14,
    maxLat: -6.11,
    nilai: 55,
    datum: 'MSL'
  });
  const rwy2Surface = createSyntheticTestSurface({
    id: 's-rwy2',
    jenisKawasanId: 'transisi',
    jenisKawasan: 'Kawasan di bawah permukaan transisi',
    runwayTerkait: '07L/25R',
    minLng: 106.62,
    maxLng: 106.68,
    minLat: -6.14,
    maxLat: -6.11,
    nilai: 28,
    datum: 'MSL'
  });
  const rwy3Surface = createSyntheticTestSurface({
    id: 's-rwy3',
    jenisKawasanId: 'pendekatan-lepas-landas',
    jenisKawasan: 'Kawasan pendekatan dan lepas landas',
    runwayTerkait: '06/24',
    minLng: 106.62,
    maxLng: 106.68,
    minLat: -6.14,
    maxLat: -6.11,
    nilai: 40,
    datum: 'MSL'
  });
  const multiRunwaySurfaces = [rwy1Surface, rwy2Surface, rwy3Surface];

  // Below limit (20m vs strictest 28m -> diff +8m)
  const checkBelow = evaluateKkopAtPoint(
    { latitude: -6.125, longitude: 106.65, tinggiObjekM: 20, datumTinggiInput: 'MSL', jenisObjek: 'pohon' },
    multiRunwaySurfaces,
    3
  );
  assert.equal(checkBelow.status, 'di_bawah_batas');
  assert.equal(checkBelow.strictestLimitM, 28, 'Must pick lowest overlapping height limit (28m)');
  assert.equal(checkBelow.selisihM, 8);
  assert.equal(checkBelow.matchedSurfaces.length, 3);
  assert.equal(checkBelow.disclaimer, KKOP_DISCLAIMER_TEXT);

  // Approaching limit (25m vs 28m -> diff +3m <= 5m)
  const checkNear = evaluateKkopAtPoint(
    { latitude: -6.125, longitude: 106.65, tinggiObjekM: 25, datumTinggiInput: 'MSL', jenisObjek: 'menara' },
    multiRunwaySurfaces,
    3
  );
  assert.equal(checkNear.status, 'mendekati_batas');
  assert.equal(checkNear.selisihM, 3);

  // Exceeding limit (32m vs 28m -> diff -4m)
  const checkOver = evaluateKkopAtPoint(
    { latitude: -6.125, longitude: 106.65, tinggiObjekM: 32, datumTinggiInput: 'MSL', jenisObjek: 'drone' },
    multiRunwaySurfaces,
    3
  );
  assert.equal(checkOver.status, 'melebihi_batas');
  assert.equal(checkOver.selisihM, -4);

  // Outside KKOP
  const checkOutside = evaluateKkopAtPoint(
    { latitude: -6.3, longitude: 106.9, tinggiObjekM: 40, datumTinggiInput: 'MSL', jenisObjek: 'bangunan' },
    multiRunwaySurfaces,
    3
  );
  assert.equal(checkOutside.status, 'di_luar_kkop');
  assert.equal(checkOutside.disclaimer, KKOP_DISCLAIMER_TEXT);

  // 5. Explicit datum conversion: MSL limit vs AGL input WITHOUT ground elevation must prompt user
  const checkDatumMismatchNoGround = evaluateKkopAtPoint(
    { latitude: -6.125, longitude: 106.65, tinggiObjekM: 20, datumTinggiInput: 'AGL', jenisObjek: 'bangunan' },
    multiRunwaySurfaces,
    3
  );
  assert.equal(checkDatumMismatchNoGround.status, 'perlu_elevasi_tanah');
  assert.equal(checkDatumMismatchNoGround.requiresGroundElevation, true);
  assert.ok(checkDatumMismatchNoGround.datumWarning && checkDatumMismatchNoGround.datumWarning.length > 0);

  // With ground elevation = 10 m MSL: strictest 28 m MSL -> 18 m AGL. Input 20 m AGL -> exceeds by 2 m (-2)
  const checkDatumMismatchWithGround = evaluateKkopAtPoint(
    {
      latitude: -6.125,
      longitude: 106.65,
      tinggiObjekM: 20,
      datumTinggiInput: 'AGL',
      elevasiTanahM: 10,
      jenisObjek: 'bangunan'
    },
    multiRunwaySurfaces,
    3
  );
  assert.equal(checkDatumMismatchWithGround.requiresGroundElevation, false);
  assert.equal(checkDatumMismatchWithGround.strictestLimitM, 18);
  assert.equal(checkDatumMismatchWithGround.strictestLimitDatum, 'AGL');
  assert.equal(checkDatumMismatchWithGround.status, 'melebihi_batas');
  assert.equal(checkDatumMismatchWithGround.selisihM, -2);

  // 6. Automatic report matching
  const reportMatch = matchReportWithKkop(
    { latitude: -6.125, longitude: 106.65 },
    multiRunwaySurfaces,
    3
  );
  assert.ok(reportMatch);
  assert.equal(reportMatch.kkopVersion, 3);
  assert.equal(reportMatch.matchedRunways.length, 3);
  assert.equal(reportMatch.strictestLimitM, 28);
  assert.equal(reportMatch.disclaimer, KKOP_DISCLAIMER_TEXT);

  console.log('ALL kkopGeoUtils unit tests passed!');
}

runTests();
