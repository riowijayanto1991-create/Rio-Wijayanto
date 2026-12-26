import { ZoneConfigDocument, ZoneConfigItem, SpeciesCatalogOption, ObservationBehavior } from '../types/zoneConfig';
import { WHMP_60_SPECIES } from './whmpRiskConfig';

export const DEFAULT_ZONES_SEED: ZoneConfigItem[] = [
  {
    id: 1,
    nama: 'Zona 1 — Runway 1 (07R/25L)',
    deskripsi:
      'Kawasan Runway 1 (07R/25L) beserta lingkungan sekitarnya sesuai batas wilayah operasional pada Peta Zonasi WHM CGK (Kode Fasilitas: A01).',
    urutan: 1,
    subAreas: [
      { id: 'z1-01', nama: 'Runway 1 (07R/25L)', aktif: true },
      { id: 'z1-02', nama: 'Ujung runway 07R', aktif: true },
      { id: 'z1-03', nama: 'Ujung runway 25L', aktif: true },
      { id: 'z1-04', nama: 'Sisi dan shoulder runway', aktif: true },
      { id: 'z1-05', nama: 'Runway strip', aktif: true },
      { id: 'z1-06', nama: 'Drainase dan area terbuka', aktif: true }
    ],
    subAreaWajib: false,
    aktif: true,
    aturanBatasZona:
      'Kode Fasilitas A01 — Cakupan: Z1-01 Kawasan runway; Z1-02 Area sekitar ujung runway 07R; Z1-03 Area sekitar ujung runway 25L; Z1-04 Area sisi runway dan shoulder; Z1-05 Area rumput dan lingkungan dalam cakupan runway strip; Z1-06 Saluran drainase, genangan, dan area terbuka di sekitar runway. Taxiway West/East masuk Zona 4; Apron A–I masuk Zona 6.'
  },
  {
    id: 2,
    nama: 'Zona 2 — Runway 2 (07L/25R)',
    deskripsi:
      'Kawasan Runway 2 (07L/25R) beserta lingkungan sekitarnya sesuai batas wilayah operasional pada Peta Zonasi WHM CGK (Kode Fasilitas: A02).',
    urutan: 2,
    subAreas: [
      { id: 'z2-01', nama: 'Runway 2 (07L/25R)', aktif: true },
      { id: 'z2-02', nama: 'Ujung runway 07L', aktif: true },
      { id: 'z2-03', nama: 'Ujung runway 25R', aktif: true },
      { id: 'z2-04', nama: 'Sisi dan shoulder runway', aktif: true },
      { id: 'z2-05', nama: 'Runway strip', aktif: true },
      { id: 'z2-06', nama: 'Drainase dan area terbuka', aktif: true }
    ],
    subAreaWajib: false,
    aktif: true,
    aturanBatasZona:
      'Kode Fasilitas A02 — Cakupan: Z2-01 Kawasan runway; Z2-02 Area sekitar ujung runway 07L; Z2-03 Area sekitar ujung runway 25R; Z2-04 Area sisi runway dan shoulder; Z2-05 Area rumput dan lingkungan dalam cakupan runway strip; Z2-06 Saluran drainase, genangan, dan area terbuka di sekitar runway. Taxiway West/East masuk Zona 4; Apron A–I masuk Zona 6.'
  },
  {
    id: 3,
    nama: 'Zona 3 — Runway 3 (06/24)',
    deskripsi:
      'Kawasan Runway 3 (06/24) beserta lingkungan sekitarnya sesuai batas wilayah operasional pada Peta Zonasi WHM CGK (Kode Fasilitas: A03).',
    urutan: 3,
    subAreas: [
      { id: 'z3-01', nama: 'Runway 3 (06/24)', aktif: true },
      { id: 'z3-02', nama: 'Ujung runway 06', aktif: true },
      { id: 'z3-03', nama: 'Ujung runway 24', aktif: true },
      { id: 'z3-04', nama: 'Sisi dan shoulder runway', aktif: true },
      { id: 'z3-05', nama: 'Runway strip', aktif: true },
      { id: 'z3-06', nama: 'Drainase dan area terbuka', aktif: true }
    ],
    subAreaWajib: false,
    aktif: true,
    aturanBatasZona:
      'Kode Fasilitas A03 — Cakupan: Z3-01 Kawasan runway; Z3-02 Area sekitar ujung runway 06; Z3-03 Area sekitar ujung runway 24; Z3-04 Area sisi runway dan shoulder; Z3-05 Area rumput dan lingkungan dalam cakupan runway strip; Z3-06 Saluran drainase, genangan, dan area terbuka di sekitar runway. Taxiway West/East masuk Zona 4.'
  },
  {
    id: 4,
    nama: 'Zona 4 — Taxiway West & East',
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
    aturanBatasZona: 'Mencakup seluruh fasilitas penunjang operasional bandara & perimeter terkait: MFS, Apron J (di luar Apron A–I Zona 6), GMF, GSO, Gudang Asset, TOD M1, dan Kilang Pertamina.'
  },
  {
    id: 6,
    nama: 'Zona 6 — Terminal 1-3, Apron A-I, Kargo, Golf & VVIP',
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
  version: 2,
  zones: DEFAULT_ZONES_SEED,
  updatedAt: '2026-01-01T00:00:00.000Z',
  updatedBy: 'Konfigurasi Awal WHU CGK'
};

/**
 * Idempotently ensures Zona 1-3 have their official runway sub-areas (z1-01..z3-06)
 * without duplicating codes or modifying Zona 4-6.
 */
export function upsertOfficialZones1To3(config: ZoneConfigDocument): {
  config: ZoneConfigDocument;
  changed: boolean;
} {
  let changed = false;
  const seedMap = new Map<number, ZoneConfigItem>();
  DEFAULT_ZONES_SEED.forEach((z) => seedMap.set(z.id, z));

  const existingZones = Array.isArray(config.zones) ? config.zones : [];
  const nextZones: ZoneConfigItem[] = existingZones.map((zone) => {
    if (zone.id < 1 || zone.id > 3) {
      return zone; // Do NOT modify Zona 4-6
    }

    const seed = seedMap.get(zone.id);
    if (!seed) return zone;

    const currentSubAreas = Array.isArray(zone.subAreas) ? zone.subAreas : [];
    const byLowerId = new Map<string, { id: string; nama: string; aktif: boolean }>();
    const customSubAreas: Array<{ id: string; nama: string; aktif: boolean }> = [];
    const seedIds = new Set(seed.subAreas.map((s) => s.id.toLowerCase()));

    for (const existingSa of currentSubAreas) {
      const key = String(existingSa.id || '').trim().toLowerCase();
      if (!key) continue;
      if (seedIds.has(key)) {
        if (!byLowerId.has(key)) {
          byLowerId.set(key, existingSa);
        } else {
          changed = true; // deduplicated duplicate code
        }
      } else if (!customSubAreas.some((c) => c.id.toLowerCase() === key)) {
        customSubAreas.push(existingSa);
      } else {
        changed = true;
      }
    }

    const mergedOfficial = seed.subAreas
      .map((official) => {
        const prev = byLowerId.get(official.id.toLowerCase());
        if (!prev) {
          changed = true;
          return { ...official };
        }
        if (prev.id !== official.id || prev.nama !== official.nama) {
          changed = true;
          return {
            ...prev,
            id: official.id,
            nama: official.nama
          };
        }
        return prev;
      })
      .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));

    const finalSubAreas = [...mergedOfficial, ...customSubAreas];
    if (
      currentSubAreas.length !== finalSubAreas.length ||
      currentSubAreas.some((sa, idx) => sa.id !== finalSubAreas[idx]?.id)
    ) {
      changed = true;
    }

    const needsMetaUpdate =
      zone.nama !== seed.nama ||
      zone.deskripsi !== seed.deskripsi ||
      zone.aturanBatasZona !== seed.aturanBatasZona ||
      zone.urutan !== seed.urutan;

    if (needsMetaUpdate) {
      changed = true;
    }

    return {
      ...zone,
      nama: seed.nama,
      deskripsi: seed.deskripsi,
      aturanBatasZona: seed.aturanBatasZona,
      urutan: seed.urutan,
      subAreas: finalSubAreas
    };
  });

  // Add any missing zone 1..3 if absent
  for (const id of [1, 2, 3]) {
    if (!nextZones.some((z) => z.id === id)) {
      const seed = seedMap.get(id);
      if (seed) {
        nextZones.push(JSON.parse(JSON.stringify(seed)) as ZoneConfigItem);
        changed = true;
      }
    }
  }

  const sortedZones = [...nextZones].sort((a, b) => a.urutan - b.urutan || a.id - b.id);
  if (sortedZones.some((z, idx) => nextZones[idx]?.id !== z.id)) {
    changed = true;
  }
  if (!changed) {
    return { config, changed: false };
  }

  return {
    config: {
      ...config,
      version: Math.max(Number(config.version) || 1, DEFAULT_ZONE_CONFIG.version),
      zones: sortedZones
    },
    changed: true
  };
}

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
  { value: 'berkumpul', label: 'Berkumpul' },
  { value: 'pelumpuhan', label: 'Pelumpuhan' }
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
      namaInggris: sp.nama_inggris || undefined,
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
