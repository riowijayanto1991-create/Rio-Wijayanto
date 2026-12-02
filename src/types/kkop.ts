export type KkopRunwayCode = '06/24' | '07L/25R' | '07R/25L' | 'UMUM';

export type KkopHeightDatum = 'MSL' | 'AGL';

export type KkopHatchPatternType =
  | 'diagonal-pos'
  | 'diagonal-neg'
  | 'crosshatch'
  | 'horizontal'
  | 'vertical'
  | 'dots';

export type KkopObjectType =
  | 'pohon'
  | 'bangunan'
  | 'menara'
  | 'drone'
  | 'balon'
  | 'lainnya';

export type KkopScreeningStatus =
  | 'di_bawah_batas'
  | 'mendekati_batas'
  | 'melebihi_batas'
  | 'di_luar_kkop'
  | 'perlu_elevasi_tanah';

export const KKOP_DISCLAIMER_TEXT =
  'Pemeriksaan awal, bukan penetapan resmi. Penetapan mengikuti proses dan otoritas yang berwenang.';

export const KKOP_APPROACHING_THRESHOLD_M = 5;

export interface GeoJsonPolygonGeometry {
  type: 'Polygon';
  coordinates: [number, number][][]; // GeoJSON WGS84 [lng, lat]
}

export interface GeoJsonMultiPolygonGeometry {
  type: 'MultiPolygon';
  coordinates: [number, number][][][]; // GeoJSON WGS84 [lng, lat]
}

export type KkopGeoJsonGeometry = GeoJsonPolygonGeometry | GeoJsonMultiPolygonGeometry;

/**
 * Firestore does not permit nested arrays (e.g. number[][][]).
 * Geometry is stored in Firestore as native Maps and Lists of { lng, lat } objects,
 * and converted transparently to/from standard GeoJSON WGS84 in `kkopGeoUtils.ts`.
 */
export interface KkopFirestoreGeometry {
  type: 'Polygon' | 'MultiPolygon';
  polygons: Array<{
    rings: Array<{
      points: Array<{ lng: number; lat: number }>;
    }>;
  }>;
}

export interface KkopSurfaceTypeConfig {
  id: string;
  nama: string;
  kode: string;
  color: string;
  hatchPattern: KkopHatchPatternType;
  urutan: number;
  aktif: boolean;
}

export interface KkopHeightLimit {
  nilai: number;
  satuan: 'm';
  datum: KkopHeightDatum;
}

export interface KkopDocumentSource {
  nomor: string;
  tanggal: string;
}

export interface KkopSurface {
  id: string;
  jenisKawasanId: string;
  jenisKawasan: string;
  runwayTerkait: KkopRunwayCode;
  geometry: KkopGeoJsonGeometry;
  batasKetinggian: KkopHeightLimit;
  sumberDokumen: KkopDocumentSource;
  versi: number;
  aktif: boolean;
  keterangan?: string;
}

export interface KkopConfigDocument {
  id: 'active';
  activeVersion: number;
  sumberDokumen: KkopDocumentSource | null;
  surfaceTypes: KkopSurfaceTypeConfig[];
  updatedAt: string;
  updatedBy: string;
  notes?: string;
}

export interface KkopVersionRecord {
  id: string;
  versi: number;
  previousVersion: number;
  sumberDokumen: KkopDocumentSource;
  surfaceCount: number;
  uploadedBy: string;
  uploadedAt: string;
  notes?: string;
  surfacesSummary: Array<{
    id: string;
    jenisKawasan: string;
    runwayTerkait: KkopRunwayCode;
    batasKetinggian: KkopHeightLimit;
  }>;
}

export interface KkopApplicableSurfaceMatch {
  surfaceId: string;
  jenisKawasanId: string;
  jenisKawasan: string;
  runwayTerkait: KkopRunwayCode;
  batasKetinggian: KkopHeightLimit;
  comparableLimitInInputDatumM: number | null;
  sumberDokumen: KkopDocumentSource;
  versi: number;
}

export interface KkopPointCheckInput {
  latitude: number;
  longitude: number;
  tinggiObjekM: number;
  datumTinggiInput: KkopHeightDatum;
  jenisObjek: KkopObjectType;
  elevasiTanahM?: number | null;
}

export interface KkopPointCheckResult {
  latitude: number;
  longitude: number;
  tinggiObjekM: number;
  datumTinggiInput: KkopHeightDatum;
  jenisObjek: KkopObjectType;
  elevasiTanahM: number | null;
  kkopVersion: number;
  status: KkopScreeningStatus;
  statusLabel: string;
  requiresGroundElevation: boolean;
  datumWarning: string | null;
  matchedSurfaces: KkopApplicableSurfaceMatch[];
  strictestSurface: KkopApplicableSurfaceMatch | null;
  strictestLimitM: number | null;
  strictestLimitDatum: KkopHeightDatum | null;
  selisihM: number | null;
  disclaimer: string;
  checkedAt: string;
}

export interface ReportKkopMatch {
  kkopVersion: number;
  matchedSurfaceIds: string[];
  matchedSurfaceNames: string[];
  matchedRunways: KkopRunwayCode[];
  strictestLimitM: number | null;
  strictestLimitDatum: KkopHeightDatum | null;
  strictestSurfaceName: string | null;
  sumberDokumen?: KkopDocumentSource | null;
  checkedAt: string;
  disclaimer: string;
}
