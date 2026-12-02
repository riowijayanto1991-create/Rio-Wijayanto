import { ZoneConfigDocument, ZoneConfigItem, SpeciesCatalogOption, ObservationBehavior } from '../types/zoneConfig';
import { WHMP_60_SPECIES } from './whmpRiskConfig';

export const DEFAULT_ZONES_SEED: ZoneConfigItem[] = [
  {
    id: 1,
    nama: 'Zona 1 — Runway Selatan (07R/25L)',
    deskripsi: 'Titik pengamatan di tiap ujung runway, sisi runway, dan taxiway penghubung runway–apron, runway selatan (07R/25L) [KONFIRMASI].',
    urutan: 1,
    subAreas: [],
    subAreaWajib: false,
    aktif: true,
    aturanBatasZona: 'Taxiway penghubung runway–apron termasuk dalam Zona 1 pada koridor runway selatan (07R/25L). Area Taxiway West/East dicatat di Zona 4; batas apron A–I masuk Zona 6.'
  },
  {
    id: 2,
    nama: 'Zona 2 — Runway Tengah (07L/25R)',
    deskripsi: 'Titik pengamatan di tiap ujung runway, sisi runway, dan taxiway penghubung runway–apron, runway tengah (07L/25R) [KONFIRMASI].',
    urutan: 2,
    subAreas: [],
    subAreaWajib: false,
    aktif: true,
    aturanBatasZona: 'Taxiway penghubung runway–apron termasuk dalam Zona 2 pada koridor runway tengah (07L/25R). Area Taxiway West/East dicatat di Zona 4; batas apron A–I masuk Zona 6.'
  },
  {
    id: 3,
    nama: 'Zona 3 — Runway Utara (06/24)',
    deskripsi: 'Titik pengamatan di tiap ujung runway, sisi runway, dan taxiway penghubung runway–apron, runway utara (06/24) [KONFIRMASI].',
    urutan: 3,
    subAreas: [],
    subAreaWajib: false,
    aktif: true,
    aturanBatasZona: 'Taxiway penghubung runway–apron termasuk dalam Zona 3 pada koridor runway utara (06/24). Area Taxiway West/East dicatat di Zona 4.'
  },
  {
    id: 4,
    nama: 'Zona 4 — Area Taxiway West & East',
    deskripsi: 'Area Taxiway West dan East.',
    urutan: 4,
    subAreas: [
      { id: 'z4-west', nama: 'West', aktif: true },
      { id: 'z4-east', nama: 'East', aktif: true }
    ],
    subAreaWajib: false,
    aktif: true,
    aturanBatasZona: 'Area Taxiway West dan East masuk Zona 4. Taxiway penghubung langsung runway–apron dicatat pada Zona 1–3 sesuai runway terkait.'
  },
  {
    id: 5,
    nama: 'Zona 5 — MFS, Apron J, GMF, GSO, Asset, TOD M1 & Pertamina',
    deskripsi: 'Area MFS, Apron J, GMF, GSO, Gudang Asset, TOD M1, Kilang Pertamina.',
    urutan: 5,
    subAreas: [
      { id: 'z5-mfs', nama: 'MFS', aktif: true },
      { id: 'z5-apron-j', nama: 'Apron J', aktif: true },
      { id: 'z5-gmf', nama: 'GMF', aktif: true },
      { id: 'z5-gso', nama: 'GSO', aktif: true },
      { id: 'z5-gudang-asset', nama: 'Gudang Asset', aktif: true },
      { id: 'z5-tod-m1', nama: 'TOD M1', aktif: true },
      { id: 'z5-kilang-pertamina', nama: 'Kilang Pertamina', aktif: true }
    ],
    subAreaWajib: false,
    aktif: true,
    aturanBatasZona: 'Mencakup seluruh fasilitas penunjang sisi udara & perimeter terkait: MFS, Apron J (di luar Apron A–I Zona 6), GMF, GSO, Gudang Asset, TOD M1, dan Kilang Pertamina.'
  },
  {
    id: 6,
    nama: 'Zona 6 — Terminal 1–3, Apron A–I, Kargo, Golf & VVIP',
    deskripsi: 'Terminal 1, 2, 3, Apron A s.d. I, Kargo, Lapangan Golf, Gedung Terminal VVIP.',
    urutan: 6,
    subAreas: [
      { id: 'z6-terminal', nama: 'Terminal', aktif: true },
      { id: 'z6-apron', nama: 'Apron', aktif: true },
      { id: 'z6-kargo', nama: 'Kargo', aktif: true },
      { id: 'z6-lapangan-golf', nama: 'Lapangan Golf', aktif: true },
      { id: 'z6-gedung-vvip', nama: 'Gedung VVIP', aktif: true }
    ],
    subAreaWajib: false,
    aktif: true,
    aturanBatasZona: 'Batas apron meliputi Apron A s.d. I beserta Terminal 1–3, Kargo, Lapangan Golf, dan Gedung Terminal VVIP. Apron J masuk Zona 5; taxiway penghubung masuk Zona 1–3.'
  }
];

export const DEFAULT_ZONE_CONFIG: ZoneConfigDocument = {
  id: 'active',
  version: 1,
  zones: DEFAULT_ZONES_SEED,
  updatedAt: '2026-01-01T00:00:00.000Z',
  updatedBy: 'Konfigurasi Awal WHU CGK'
};

export const ZONE_NOT_OBSERVED_REASONS: string[] = [
  'Cuaca',
  'Akses ditutup',
  'Di luar rute',
  'Lalu lintas runway padat (tanpa clearance ATC)',
  'Lainnya'
];

export const OBSERVATION_BEHAVIOR_OPTIONS: Array<{ value: ObservationBehavior; label: string }> = [
  { value: 'terbang', label: 'Terbang' },
  { value: 'bertengger', label: 'Bertengger' },
  { value: 'mencari makan', label: 'Mencari makan' },
  { value: 'berkumpul', label: 'Berkumpul' }
];

const FREQUENT_SPECIES_PRIORITY_IDS = new Set([
  'whmp-sp-01', // Blekok Sawah
  'whmp-sp-02', // Kuntul Kerbau
  'whmp-sp-31', // Tekukur Biasa
  'whmp-sp-33', // Dara-kota
  'whmp-sp-38', // Bondol Jawa
  'whmp-sp-41', // Gereja Erasia
  'whmp-sp-51', // Cabak Kota
  'whmp-sp-03', // Kuntul Kecil
  'whmp-sp-19', // Kareo Padi
  'whmp-sp-21', // Belibis Polos
  'whmp-sp-22', // Cerek Jawa
  'whmp-sp-29', // Dara-laut Kumis
  'whmp-sp-43', // Kerak Kerbau
  'whmp-sp-45', // Kicuit Kerbau
  'whmp-sp-58'  // Biawak Air Asia
]);

export const SPECIES_CATALOG_OPTIONS: SpeciesCatalogOption[] = [...WHMP_60_SPECIES]
  .map((sp) => {
    const isFrequent =
      FREQUENT_SPECIES_PRIORITY_IDS.has(sp.id) ||
      sp.likelihood_level?.letter === 'E' ||
      sp.likelihood_level?.letter === 'D';
    return {
      id: sp.id,
      nama: sp.common_name_id,
      namaIlmiah: sp.latin_name_corrected || sp.latin_name_as_written,
      namaInggris: sp.common_name_en,
      kelompok: sp.group,
      isFrequent
    };
  })
  .sort((a, b) => {
    if (a.isFrequent !== b.isFrequent) return a.isFrequent ? -1 : 1;
    return a.nama.localeCompare(b.nama, 'id-ID');
  });

export function cloneDefaultZoneConfig(): ZoneConfigDocument {
  return JSON.parse(JSON.stringify(DEFAULT_ZONE_CONFIG)) as ZoneConfigDocument;
}
