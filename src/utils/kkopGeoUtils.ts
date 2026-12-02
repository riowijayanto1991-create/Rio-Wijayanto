import {
  KKOP_APPROACHING_THRESHOLD_M,
  KKOP_DISCLAIMER_TEXT,
  KkopApplicableSurfaceMatch,
  KkopDocumentSource,
  KkopFirestoreGeometry,
  KkopGeoJsonGeometry,
  KkopHeightDatum,
  KkopHeightLimit,
  KkopPointCheckInput,
  KkopPointCheckResult,
  KkopRunwayCode,
  KkopSurface,
  KkopSurfaceTypeConfig,
  ReportKkopMatch
} from '../types/kkop';
import { DEFAULT_KKOP_SURFACE_TYPES, matchSurfaceTypeConfig } from '../config/defaultKkopConfig';

/**
 * SATU-SATUNYA UTIL KONVERSI KOORDINAT GEOJSON <-> LEAFLET:
 * GeoJSON menggunakan urutan [longitude, latitude] (WGS84),
 * sedangkan Leaflet menggunakan [latitude, longitude].
 */
export function geoJsonLngLatToLeafletLatLng(coord: [number, number]): [number, number] {
  return [coord[1], coord[0]];
}

export function leafletLatLngToGeoJsonLngLat(latLng: [number, number]): [number, number] {
  return [latLng[1], latLng[0]];
}

/**
 * Douglas-Peucker simplification for a single GeoJSON ring ([lng, lat][]).
 */
function perpendicularDistance(
  point: [number, number],
  lineStart: [number, number],
  lineEnd: [number, number]
): number {
  const dx = lineEnd[0] - lineStart[0];
  const dy = lineEnd[1] - lineStart[1];
  if (dx === 0 && dy === 0) {
    return Math.hypot(point[0] - lineStart[0], point[1] - lineStart[1]);
  }
  const t = ((point[0] - lineStart[0]) * dx + (point[1] - lineStart[1]) * dy) / (dx * dx + dy * dy);
  const clampedT = Math.max(0, Math.min(1, t));
  const projX = lineStart[0] + clampedT * dx;
  const projY = lineStart[1] + clampedT * dy;
  return Math.hypot(point[0] - projX, point[1] - projY);
}

function douglasPeucker(points: [number, number][], tolerance: number): [number, number][] {
  if (points.length <= 2 || tolerance <= 0) return points;
  let maxDist = 0;
  let index = 0;
  const end = points.length - 1;
  for (let i = 1; i < end; i++) {
    const d = perpendicularDistance(points[i], points[0], points[end]);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }
  if (maxDist > tolerance) {
    const left = douglasPeucker(points.slice(0, index + 1), tolerance);
    const right = douglasPeucker(points.slice(index), tolerance);
    return [...left.slice(0, -1), ...right];
  }
  return [points[0], points[end]];
}

export function simplifyGeoJsonRing(
  ring: [number, number][],
  toleranceDeg: number
): [number, number][] {
  if (!ring || ring.length <= 4 || toleranceDeg <= 0) return ring;
  const simplified = douglasPeucker(ring, toleranceDeg);
  if (simplified.length < 4) return ring;
  const first = simplified[0];
  const last = simplified[simplified.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    return [...simplified, first];
  }
  return simplified;
}

export function getSimplificationToleranceByZoom(zoom: number): number {
  if (zoom >= 14) return 0;
  if (zoom >= 12) return 0.00015;
  if (zoom >= 10) return 0.00055;
  return 0.0014;
}

/**
 * Mengonversi geometri GeoJSON (Polygon / MultiPolygon, [lng, lat])
 * menjadi array koordinat Leaflet ([lat, lng]) dengan penyederhanaan opsional saat zoom jauh.
 */
export function geoJsonGeometryToLeafletLatLngs(
  geometry: KkopGeoJsonGeometry,
  toleranceDeg: number = 0
): [number, number][][] | [number, number][][][] {
  if (geometry.type === 'Polygon') {
    return geometry.coordinates.map((ring) =>
      simplifyGeoJsonRing(ring, toleranceDeg).map(geoJsonLngLatToLeafletLatLng)
    );
  }
  return geometry.coordinates.map((polygon) =>
    polygon.map((ring) =>
      simplifyGeoJsonRing(ring, toleranceDeg).map(geoJsonLngLatToLeafletLatLng)
    )
  );
}

/**
 * Konversi GeoJSON ke format Firestore tanpa nested arrays.
 */
export function geoJsonToFirestoreGeometry(geometry: KkopGeoJsonGeometry): KkopFirestoreGeometry {
  if (geometry.type === 'Polygon') {
    return {
      type: 'Polygon',
      polygons: [
        {
          rings: geometry.coordinates.map((ring) => ({
            points: ring.map(([lng, lat]) => ({ lng, lat }))
          }))
        }
      ]
    };
  }
  return {
    type: 'MultiPolygon',
    polygons: geometry.coordinates.map((polygon) => ({
      rings: polygon.map((ring) => ({
        points: ring.map(([lng, lat]) => ({ lng, lat }))
      }))
    }))
  };
}

/**
 * Konversi balik dari Firestore geometry ke GeoJSON WGS84 standar.
 */
export function firestoreToGeoJsonGeometry(
  rawGeometry: KkopFirestoreGeometry | KkopGeoJsonGeometry
): KkopGeoJsonGeometry {
  if ('coordinates' in rawGeometry && Array.isArray(rawGeometry.coordinates)) {
    return rawGeometry;
  }
  const fsGeom = rawGeometry as KkopFirestoreGeometry;
  if (fsGeom.type === 'Polygon') {
    const firstPoly = fsGeom.polygons?.[0];
    return {
      type: 'Polygon',
      coordinates: (firstPoly?.rings || []).map((ring) =>
        (ring.points || []).map((pt) => [Number(pt.lng), Number(pt.lat)] as [number, number])
      )
    };
  }
  return {
    type: 'MultiPolygon',
    coordinates: (fsGeom.polygons || []).map((poly) =>
      (poly.rings || []).map((ring) =>
        (ring.points || []).map((pt) => [Number(pt.lng), Number(pt.lat)] as [number, number])
      )
    )
  };
}

function isValidWgs84LngLat(pair: unknown): pair is [number, number] {
  if (!Array.isArray(pair) || pair.length < 2) return false;
  const lng = Number(pair[0]);
  const lat = Number(pair[1]);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false;
  if (lng < -180 || lng > 180) return false;
  if (lat < -90 || lat > 90) return false;
  return true;
}

function normalizeClosedRing(ring: unknown, label: string, errors: string[]): [number, number][] | null {
  if (!Array.isArray(ring) || ring.length < 3) {
    errors.push(`${label}: ring polygon minimal memiliki 3 titik koordinat.`);
    return null;
  }
  const coords: [number, number][] = [];
  for (let i = 0; i < ring.length; i++) {
    const pt = ring[i];
    if (!isValidWgs84LngLat(pt)) {
      errors.push(
        `${label}: koordinat titik ke-${i + 1} di luar rentang WGS84 (lng [-180,180], lat [-90,90]) atau bukan angka valid.`
      );
      return null;
    }
    coords.push([Number(pt[0]), Number(pt[1])]);
  }
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    coords.push([first[0], first[1]]);
  }
  if (coords.length < 4) {
    errors.push(`${label}: ring polygon tertutup minimal memiliki 4 titik.`);
    return null;
  }
  return coords;
}

export function validateAndNormalizeGeoJsonGeometry(
  rawGeom: any,
  featureLabel: string = 'Geometri'
): { valid: boolean; geometry?: KkopGeoJsonGeometry; errors: string[] } {
  const errors: string[] = [];
  if (!rawGeom || typeof rawGeom !== 'object') {
    return { valid: false, errors: [`${featureLabel}: objek geometri tidak ditemukan.`] };
  }

  if (rawGeom.type === 'Polygon') {
    if (!Array.isArray(rawGeom.coordinates) || rawGeom.coordinates.length === 0) {
      return { valid: false, errors: [`${featureLabel}: Polygon tidak memiliki koordinat ring.`] };
    }
    const rings: [number, number][][] = [];
    for (let rIdx = 0; rIdx < rawGeom.coordinates.length; rIdx++) {
      const normalized = normalizeClosedRing(
        rawGeom.coordinates[rIdx],
        `${featureLabel} Ring ${rIdx + 1}`,
        errors
      );
      if (!normalized) {
        return { valid: false, errors };
      }
      rings.push(normalized);
    }
    return {
      valid: true,
      geometry: { type: 'Polygon', coordinates: rings },
      errors: []
    };
  }

  if (rawGeom.type === 'MultiPolygon') {
    if (!Array.isArray(rawGeom.coordinates) || rawGeom.coordinates.length === 0) {
      return { valid: false, errors: [`${featureLabel}: MultiPolygon tidak memiliki daftar polygon.`] };
    }
    const polygons: [number, number][][][] = [];
    for (let pIdx = 0; pIdx < rawGeom.coordinates.length; pIdx++) {
      const polyRingsRaw = rawGeom.coordinates[pIdx];
      if (!Array.isArray(polyRingsRaw) || polyRingsRaw.length === 0) {
        return {
          valid: false,
          errors: [`${featureLabel} Polygon ${pIdx + 1}: tidak memiliki ring koordinat.`]
        };
      }
      const rings: [number, number][][] = [];
      for (let rIdx = 0; rIdx < polyRingsRaw.length; rIdx++) {
        const normalized = normalizeClosedRing(
          polyRingsRaw[rIdx],
          `${featureLabel} Polygon ${pIdx + 1} Ring ${rIdx + 1}`,
          errors
        );
        if (!normalized) {
          return { valid: false, errors };
        }
        rings.push(normalized);
      }
      polygons.push(rings);
    }
    return {
      valid: true,
      geometry: { type: 'MultiPolygon', coordinates: polygons },
      errors: []
    };
  }

  return {
    valid: false,
    errors: [
      `${featureLabel}: tipe geometri "${String(rawGeom.type || '-')}" tidak didukung. Hanya Polygon dan MultiPolygon WGS84 yang diizinkan.`
    ]
  };
}

export interface KkopGeoJsonImportDefaults {
  defaultJenisKawasan?: string;
  defaultRunway?: KkopRunwayCode;
  defaultBatasKetinggianM?: number | null;
  defaultDatum?: KkopHeightDatum;
  sumberDokumen: KkopDocumentSource;
  nextVersion: number;
  surfaceTypes?: KkopSurfaceTypeConfig[];
}

export interface KkopGeoJsonValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  surfaces: KkopSurface[];
}

function normalizeRunwayCode(raw: unknown, fallback?: KkopRunwayCode): KkopRunwayCode | null {
  const s = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
  if (s === '06/24' || s === 'RWY06/24' || s === 'RUNWAY3' || s === 'RWY3') return '06/24';
  if (s === '07L/25R' || s === 'RWY07L/25R' || s === 'RUNWAY2' || s === 'RWY2') return '07L/25R';
  if (s === '07R/25L' || s === 'RWY07R/25L' || s === 'RUNWAY1' || s === 'RWY1') return '07R/25L';
  if (s === 'UMUM' || s === 'ALL' || s === 'BANDARA') return 'UMUM';
  return fallback || null;
}

function normalizeDatum(raw: unknown, fallback?: KkopHeightDatum): KkopHeightDatum | null {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'MSL' || s === 'AMSL' || s === 'MDPL') return 'MSL';
  if (s === 'AGL' || s === 'AE' || s === 'GROUND') return 'AGL';
  return fallback || null;
}

function checkGeoJsonCrsIsWgs84(parsed: any): string | null {
  if (!parsed || !parsed.crs) return null;
  const crsName = String(parsed.crs?.properties?.name || '').trim().toUpperCase();
  if (!crsName) return null;
  const allowed = [
    'CRS84',
    'OGC:CRS84',
    'URN:OGC:DEF:CRS:OGC:1.3:CRS84',
    'EPSG:4326',
    'URN:OGC:DEF:CRS:EPSG::4326'
  ];
  if (!allowed.includes(crsName)) {
    return `Sistem koordinat GeoJSON "${crsName}" bukan WGS84 (EPSG:4326 / CRS84). Ekspor ulang GeoJSON dalam CRS WGS84 sebelum mengunggah.`;
  }
  return null;
}

export function parseAndValidateKkopGeoJson(
  rawInput: string | Record<string, any>,
  defaults: KkopGeoJsonImportDefaults
): KkopGeoJsonValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const surfaceTypes = defaults.surfaceTypes?.length
    ? defaults.surfaceTypes
    : DEFAULT_KKOP_SURFACE_TYPES;

  if (!defaults.sumberDokumen?.nomor?.trim()) {
    errors.push('Nomor dokumen sumber resmi KKOP wajib diisi.');
  }
  if (!defaults.sumberDokumen?.tanggal?.trim()) {
    errors.push('Tanggal penetapan dokumen sumber KKOP wajib diisi.');
  }

  let parsed: any;
  if (typeof rawInput === 'string') {
    try {
      parsed = JSON.parse(rawInput);
    } catch {
      return {
        valid: false,
        errors: ['File atau teks bukan JSON / GeoJSON yang valid.'],
        warnings: [],
        surfaces: []
      };
    }
  } else {
    parsed = rawInput;
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      valid: false,
      errors: ['Konten GeoJSON kosong atau tidak valid.'],
      warnings: [],
      surfaces: []
    };
  }

  const crsError = checkGeoJsonCrsIsWgs84(parsed);
  if (crsError) {
    errors.push(crsError);
  }

  let features: Array<{ properties: Record<string, any>; geometry: any; id?: unknown }> = [];
  if (parsed.type === 'FeatureCollection') {
    if (!Array.isArray(parsed.features) || parsed.features.length === 0) {
      errors.push('FeatureCollection GeoJSON kosong (tidak memiliki fitur kawasan).');
    } else {
      features = parsed.features.map((f: any) => ({
        id: f?.id,
        properties: (f?.properties && typeof f.properties === 'object') ? f.properties : {},
        geometry: f?.geometry
      }));
    }
  } else if (parsed.type === 'Feature') {
    features = [
      {
        id: parsed.id,
        properties: (parsed.properties && typeof parsed.properties === 'object') ? parsed.properties : {},
        geometry: parsed.geometry
      }
    ];
  } else if (parsed.type === 'Polygon' || parsed.type === 'MultiPolygon') {
    features = [{ properties: {}, geometry: parsed }];
  } else {
    errors.push(
      `Tipe root GeoJSON "${String(parsed.type || '-')}" tidak dikenali. Gunakan FeatureCollection, Feature, Polygon, atau MultiPolygon.`
    );
  }

  const surfaces: KkopSurface[] = [];

  features.forEach((feat, index) => {
    const label = `Fitur #${index + 1}`;
    const props = feat.properties || {};

    const geomCheck = validateAndNormalizeGeoJsonGeometry(feat.geometry, label);
    if (!geomCheck.valid || !geomCheck.geometry) {
      errors.push(...geomCheck.errors);
      return;
    }

    const rawJenis =
      props.jenisKawasan ||
      props.jenis_kawasan ||
      props.kawasan ||
      props.surfaceType ||
      props.surface_type ||
      props.nama ||
      props.name ||
      defaults.defaultJenisKawasan ||
      '';

    const matchedType = matchSurfaceTypeConfig(surfaceTypes, String(rawJenis));
    const jenisKawasan = matchedType?.nama || String(rawJenis).trim();
    const jenisKawasanId =
      matchedType?.id ||
      jenisKawasan
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');

    if (!jenisKawasan) {
      errors.push(
        `${label}: jenis kawasan KKOP tidak ditemukan di properti GeoJSON (jenisKawasan/kawasan/name) dan tidak ada pilihan bawaan.`
      );
      return;
    }

    if (!matchedType) {
      warnings.push(
        `${label}: "${jenisKawasan}" belum terdaftar di daftar 6 jenis kawasan standar — tetap dimuat dengan gaya kustom.`
      );
    }

    const rawRunway =
      props.runwayTerkait ??
      props.runway_terkait ??
      props.runway ??
      defaults.defaultRunway;
    const runwayTerkait = normalizeRunwayCode(rawRunway, defaults.defaultRunway);
    if (!runwayTerkait) {
      errors.push(
        `${label}: runway terkait (06/24, 07L/25R, 07R/25L, atau UMUM) tidak ditemukan.`
      );
      return;
    }

    const rawHeightVal =
      props.batasKetinggian?.nilai ??
      props.batasKetinggianM ??
      props.batas_ketinggian_m ??
      props.batasKetinggian ??
      props.heightLimitM ??
      props.height_limit_m ??
      props.heightLimit ??
      props.tinggiMaksM ??
      defaults.defaultBatasKetinggianM;

    const numericHeight =
      rawHeightVal !== null && rawHeightVal !== undefined && rawHeightVal !== ''
        ? Number(rawHeightVal)
        : NaN;

    if (!Number.isFinite(numericHeight) || numericHeight < 0) {
      errors.push(
        `${label}: nilai batas ketinggian resmi (meter, >= 0) tidak ditemukan atau tidak valid di properti GeoJSON maupun isian metadata.`
      );
      return;
    }

    const rawDatum =
      props.batasKetinggian?.datum ??
      props.datum ??
      props.heightDatum ??
      props.datum_acuan ??
      defaults.defaultDatum;
    const datum = normalizeDatum(rawDatum, defaults.defaultDatum);
    if (!datum) {
      errors.push(`${label}: datum acuan ketinggian (MSL atau AGL) wajib ditentukan.`);
      return;
    }

    const docNomor =
      String(props.sumberDokumen?.nomor || props.sumberNomor || props.docNumber || defaults.sumberDokumen.nomor || '').trim();
    const docTanggal =
      String(props.sumberDokumen?.tanggal || props.sumberTanggal || props.docDate || defaults.sumberDokumen.tanggal || '').trim();

    if (!docNomor || !docTanggal) {
      errors.push(`${label}: nomor dan tanggal dokumen sumber wajib terisi.`);
      return;
    }

    const rawId = String(props.id || feat.id || `kkop-v${defaults.nextVersion}-${index + 1}`)
      .replace(/[^a-zA-Z0-9_-]/g, '-')
      .slice(0, 110);

    const batasKetinggian: KkopHeightLimit = {
      nilai: Number(numericHeight.toFixed(2)),
      satuan: 'm',
      datum
    };

    surfaces.push({
      id: rawId || `kkop-v${defaults.nextVersion}-${index + 1}`,
      jenisKawasanId: jenisKawasanId || 'kawasan-kustom',
      jenisKawasan,
      runwayTerkait,
      geometry: geomCheck.geometry,
      batasKetinggian,
      sumberDokumen: {
        nomor: docNomor,
        tanggal: docTanggal
      },
      versi: defaults.nextVersion,
      aktif: props.aktif !== false,
      keterangan: typeof props.keterangan === 'string' ? props.keterangan : undefined
    });
  });

  if (errors.length === 0 && surfaces.length === 0) {
    errors.push('Tidak ada permukaan KKOP valid yang dapat dimuat.');
  }

  return {
    valid: errors.length === 0 && surfaces.length > 0,
    errors,
    warnings,
    surfaces
  };
}

/**
 * Ray casting point-in-ring dengan GeoJSON [lng, lat] sebagai (x, y).
 */
export function isPointInRing(
  lat: number,
  lng: number,
  ringLngLat: [number, number][]
): boolean {
  if (!ringLngLat || ringLngLat.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ringLngLat.length - 1; i < ringLngLat.length; j = i++) {
    const xi = ringLngLat[i][0]; // lng
    const yi = ringLngLat[i][1]; // lat
    const xj = ringLngLat[j][0];
    const yj = ringLngLat[j][1];

    // Check point directly on segment (inclusive boundary)
    const onSegment =
      Math.abs((xj - xi) * (lat - yi) - (yj - yi) * (lng - xi)) < 1e-11 &&
      lng >= Math.min(xi, xj) - 1e-11 &&
      lng <= Math.max(xi, xj) + 1e-11 &&
      lat >= Math.min(yi, yj) - 1e-11 &&
      lat <= Math.max(yi, yj) + 1e-11;
    if (onSegment) return true;

    const intersect =
      (yi > lat) !== (yj > lat) &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + 0.0) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isPointInPolygonRings(
  lat: number,
  lng: number,
  rings: [number, number][][]
): boolean {
  if (!rings || rings.length === 0) return false;
  // Harus berada di dalam outer ring
  if (!isPointInRing(lat, lng, rings[0])) return false;
  // Dan TIDAK boleh berada di dalam hole ring mana pun
  for (let h = 1; h < rings.length; h++) {
    if (isPointInRing(lat, lng, rings[h])) {
      return false;
    }
  }
  return true;
}

export function isPointInGeoJsonGeometry(
  lat: number,
  lng: number,
  geometry: KkopGeoJsonGeometry
): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (geometry.type === 'Polygon') {
    return isPointInPolygonRings(lat, lng, geometry.coordinates);
  }
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.some((polyRings) =>
      isPointInPolygonRings(lat, lng, polyRings)
    );
  }
  return false;
}

export function findCoveringKkopSurfaces(
  lat: number,
  lng: number,
  surfaces: KkopSurface[]
): KkopSurface[] {
  return surfaces.filter((s) => s.aktif && isPointInGeoJsonGeometry(lat, lng, s.geometry));
}

export function computeGeoJsonBounds(
  surfaces: KkopSurface[]
): { minLat: number; maxLat: number; minLng: number; maxLng: number } | null {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  let hasPoint = false;

  const visitRing = (ring: [number, number][]) => {
    for (const [lng, lat] of ring) {
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      hasPoint = true;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
  };

  for (const s of surfaces) {
    if (s.geometry.type === 'Polygon') {
      s.geometry.coordinates.forEach(visitRing);
    } else {
      s.geometry.coordinates.forEach((poly) => poly.forEach(visitRing));
    }
  }

  return hasPoint ? { minLat, maxLat, minLng, maxLng } : null;
}

/**
 * Mengonversi nilai batas permukaan KKOP ke datum input pengguna HANYA jika
 * datum sama ATAU elevasiTanahM disediakan secara eksplisit.
 * Tidak pernah mengonversi diam-diam.
 */
function convertSurfaceLimitToInputDatum(
  limit: KkopHeightLimit,
  inputDatum: KkopHeightDatum,
  elevasiTanahM?: number | null
): number | null {
  if (limit.datum === inputDatum) {
    return limit.nilai;
  }
  if (elevasiTanahM === null || elevasiTanahM === undefined || !Number.isFinite(elevasiTanahM)) {
    return null;
  }
  // Surface MSL -> pengguna input AGL: batas AGL = batas MSL - elevasi tanah (MSL)
  if (limit.datum === 'MSL' && inputDatum === 'AGL') {
    return Number((limit.nilai - elevasiTanahM).toFixed(2));
  }
  // Surface AGL -> pengguna input MSL: batas MSL = batas AGL + elevasi tanah (MSL)
  if (limit.datum === 'AGL' && inputDatum === 'MSL') {
    return Number((limit.nilai + elevasiTanahM).toFixed(2));
  }
  return null;
}

/**
 * Evaluasi titik "Cek KKOP":
 * - Menangani tumpang tindih 3 runway dengan memilih batas ketinggian paling ketat (terendah).
 * - Memaksa konversi datum eksplisit (meminta elevasi tanah jika datum input != datum batas KKOP).
 * - Selalu menyertakan kkopVersion dan disclaimer resmi.
 */
export function evaluateKkopAtPoint(
  input: KkopPointCheckInput,
  surfaces: KkopSurface[],
  kkopVersion: number
): KkopPointCheckResult {
  const checkedAt = new Date().toISOString();
  const elevasiTanahM =
    input.elevasiTanahM !== undefined &&
    input.elevasiTanahM !== null &&
    Number.isFinite(input.elevasiTanahM)
      ? Number(input.elevasiTanahM)
      : null;

  const covering = findCoveringKkopSurfaces(input.latitude, input.longitude, surfaces);

  if (covering.length === 0) {
    return {
      latitude: input.latitude,
      longitude: input.longitude,
      tinggiObjekM: input.tinggiObjekM,
      datumTinggiInput: input.datumTinggiInput,
      jenisObjek: input.jenisObjek,
      elevasiTanahM,
      kkopVersion,
      status: 'di_luar_kkop',
      statusLabel: 'Di luar KKOP',
      requiresGroundElevation: false,
      datumWarning: null,
      matchedSurfaces: [],
      strictestSurface: null,
      strictestLimitM: null,
      strictestLimitDatum: null,
      selisihM: null,
      disclaimer: KKOP_DISCLAIMER_TEXT,
      checkedAt
    };
  }

  const matches: KkopApplicableSurfaceMatch[] = covering.map((surface) => ({
    surfaceId: surface.id,
    jenisKawasanId: surface.jenisKawasanId,
    jenisKawasan: surface.jenisKawasan,
    runwayTerkait: surface.runwayTerkait,
    batasKetinggian: surface.batasKetinggian,
    comparableLimitInInputDatumM: convertSurfaceLimitToInputDatum(
      surface.batasKetinggian,
      input.datumTinggiInput,
      elevasiTanahM
    ),
    sumberDokumen: surface.sumberDokumen,
    versi: surface.versi || kkopVersion
  }));

  const mismatchMatches = matches.filter(
    (m) => m.batasKetinggian.datum !== input.datumTinggiInput
  );

  if (mismatchMatches.length > 0 && elevasiTanahM === null) {
    const distinctDatums = Array.from(
      new Set(matches.map((m) => m.batasKetinggian.datum))
    ).join(' / ');
    return {
      latitude: input.latitude,
      longitude: input.longitude,
      tinggiObjekM: input.tinggiObjekM,
      datumTinggiInput: input.datumTinggiInput,
      jenisObjek: input.jenisObjek,
      elevasiTanahM: null,
      kkopVersion,
      status: 'perlu_elevasi_tanah',
      statusLabel: 'Perlu Elevasi Tanah (Konversi Datum)',
      requiresGroundElevation: true,
      datumWarning: `Datum acuan batas KKOP di titik ini memakai ${distinctDatums}, sedangkan tinggi objek yang Anda masukkan memakai ${input.datumTinggiInput}. Konversi tidak dilakukan diam-diam — masukkan elevasi tanah titik ini (m MSL) untuk menghitung batas paling ketat.`,
      matchedSurfaces: matches,
      strictestSurface: null,
      strictestLimitM: null,
      strictestLimitDatum: null,
      selisihM: null,
      disclaimer: KKOP_DISCLAIMER_TEXT,
      checkedAt
    };
  }

  // Pilih batas paling ketat (terendah dalam datum input pengguna)
  const comparableSorted = [...matches]
    .filter((m) => m.comparableLimitInInputDatumM !== null)
    .sort(
      (a, b) =>
        (a.comparableLimitInInputDatumM as number) -
        (b.comparableLimitInInputDatumM as number)
    );

  const strictest = comparableSorted[0] || matches[0];
  const strictestLimitM =
    strictest.comparableLimitInInputDatumM !== null
      ? strictest.comparableLimitInInputDatumM
      : strictest.batasKetinggian.nilai;
  const selisihM = Number((strictestLimitM - input.tinggiObjekM).toFixed(2));

  let status: KkopPointCheckResult['status'] = 'di_bawah_batas';
  let statusLabel = 'Di bawah batas';

  if (selisihM < 0) {
    status = 'melebihi_batas';
    statusLabel = 'Melebihi batas';
  } else if (selisihM <= KKOP_APPROACHING_THRESHOLD_M) {
    status = 'mendekati_batas';
    statusLabel = 'Mendekati batas';
  }

  const datumWarning =
    mismatchMatches.length > 0 && elevasiTanahM !== null
      ? `Konversi datum eksplisit diterapkan: elevasi tanah ${elevasiTanahM} m MSL digunakan untuk menyamakan batas kawasan (${Array.from(
          new Set(mismatchMatches.map((m) => m.batasKetinggian.datum))
        ).join(', ')}) ke datum input ${input.datumTinggiInput}.`
      : null;

  return {
    latitude: input.latitude,
    longitude: input.longitude,
    tinggiObjekM: input.tinggiObjekM,
    datumTinggiInput: input.datumTinggiInput,
    jenisObjek: input.jenisObjek,
    elevasiTanahM,
    kkopVersion,
    status,
    statusLabel,
    requiresGroundElevation: false,
    datumWarning,
    matchedSurfaces: comparableSorted.length > 0 ? comparableSorted : matches,
    strictestSurface: strictest,
    strictestLimitM,
    strictestLimitDatum: input.datumTinggiInput,
    selisihM,
    disclaimer: KKOP_DISCLAIMER_TEXT,
    checkedAt
  };
}

/**
 * Pencocokan otomatis laporan berkoordinat (atraktan / penghalang / strike) terhadap layer KKOP aktif.
 */
export function matchReportWithKkop(
  coords: { latitude?: number; longitude?: number } | undefined | null,
  surfaces: KkopSurface[],
  kkopVersion: number
): ReportKkopMatch | undefined {
  if (
    !coords ||
    !Number.isFinite(coords.latitude) ||
    !Number.isFinite(coords.longitude) ||
    surfaces.length === 0
  ) {
    return undefined;
  }

  const covering = findCoveringKkopSurfaces(
    Number(coords.latitude),
    Number(coords.longitude),
    surfaces
  );

  if (covering.length === 0) {
    return {
      kkopVersion,
      matchedSurfaceIds: [],
      matchedSurfaceNames: [],
      matchedRunways: [],
      strictestLimitM: null,
      strictestLimitDatum: null,
      strictestSurfaceName: null,
      sumberDokumen: null,
      checkedAt: new Date().toISOString(),
      disclaimer: KKOP_DISCLAIMER_TEXT
    };
  }

  // Untuk pelaporan tanpa elevasi tanah khusus, cari batas terendah per datum yang ada (prioritas semua MSL/AGL seragam)
  const sortedByVal = [...covering].sort(
    (a, b) => a.batasKetinggian.nilai - b.batasKetinggian.nilai
  );
  const strictest = sortedByVal[0];
  const distinctDatums = Array.from(new Set(covering.map((s) => s.batasKetinggian.datum)));
  const canPickNumericStrictest = distinctDatums.length === 1;

  return {
    kkopVersion,
    matchedSurfaceIds: covering.map((s) => s.id),
    matchedSurfaceNames: Array.from(new Set(covering.map((s) => s.jenisKawasan))),
    matchedRunways: Array.from(new Set(covering.map((s) => s.runwayTerkait))),
    strictestLimitM: canPickNumericStrictest ? strictest.batasKetinggian.nilai : null,
    strictestLimitDatum: canPickNumericStrictest ? strictest.batasKetinggian.datum : null,
    strictestSurfaceName: canPickNumericStrictest
      ? `${strictest.jenisKawasan} (${strictest.runwayTerkait})`
      : covering.map((s) => `${s.jenisKawasan} (${s.batasKetinggian.nilai}m ${s.batasKetinggian.datum})`).join('; '),
    sumberDokumen: strictest.sumberDokumen,
    checkedAt: new Date().toISOString(),
    disclaimer: KKOP_DISCLAIMER_TEXT
  };
}
