export interface ZoneSubArea {
  id: string;
  nama: string;
  aktif: boolean;
}

export interface ZoneConfigItem {
  id: number; // 1..6
  nama: string;
  deskripsi: string;
  urutan: number;
  subAreas: ZoneSubArea[];
  subAreaWajib: boolean;
  aktif: boolean;
  aturanBatasZona: string;
}

export interface ZoneConfigDocument {
  id: string; // 'active'
  version: number;
  zones: ZoneConfigItem[];
  updatedAt: string;
  updatedBy: string;
}

export type ZoneStatus = 'belum' | 'nihil' | 'ada_temuan' | 'tidak_diamati';

export type ObservationBehavior = 'terbang' | 'bertengger' | 'mencari makan' | 'berkumpul' | 'pelumpuhan';

export interface PatrolZoneEntry {
  zoneId: number;
  status: ZoneStatus;
  statusCode?: 'PENDING' | 'NONE' | 'FOUND' | 'NOT_OBSERVED';
  alasan?: string;
  alasanCode?: string;
  durasiMenit?: number;
  jumlahTitik?: number;
}

export interface PatrolZoneFinding {
  id: string;
  zoneId: number;
  subAreaId?: string;
  subAreaNama?: string;
  sisi?: string;
  speciesId: string;
  speciesNama: string;
  count: number;
  behavior?: ObservationBehavior | '';
  behaviorCode?: string;
  note?: string;
}

export interface ZoneComputedSummary {
  zoneId: number;
  zoneName: string;
  status: ZoneStatus;
  alasan?: string;
  durasiMenit: number;
  jumlahTitik: number;
  speciesCount: number;
  totalEkor: number;
}

export interface SpeciesCrossZoneRecap {
  speciesId: string;
  speciesName: string;
  totalEkor: number;
  zoneIds: number[];
  zoneSpreadText: string;
  byZone: Record<number, number>;
}

export interface SpeciesCatalogOption {
  id: string;
  nama: string;
  namaIlmiah: string;
  namaInggris?: string;
  kelompok: string;
  isFrequent: boolean;
}
