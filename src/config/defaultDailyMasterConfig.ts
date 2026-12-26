import {
  DailyActivityReport,
  DailyMasterCheckItem,
  DailyMasterConfig,
  DailyMasterPersonel,
  DailyMasterPleton,
  DailyMasterSpecies,
  DailyMasterVehicle,
  DailyMasterZone,
  DailyPatrolSession,
  DailyVehicleInspection,
  DailyVehicleUnitStatus
} from '../types/dailyReport';
import { OFFICIAL_ROSTER_PERSONNEL } from '../utils/dutyRosterService';
import { DEFAULT_ZONES_SEED } from './defaultZoneConfig';
import { WHMP_60_SPECIES } from './whmpRiskConfig';

const PREDATOR_SPECIES_IDS = new Set<string>([
  'whmp-sp-11', // Elang Bondol
  'whmp-sp-12', // Elang Tikus
  'whmp-sp-13', // Alap-alap Sapi
  'whmp-sp-14', // Sikep-madu Asia
  'whmp-sp-52', // Serak Jawa (Burung Hantu)
  'whmp-sp-53', // Kucing Liar Feral
  'whmp-sp-54', // Anjing Liar Feral
  'whmp-sp-56', // Musang Luwak
  'whmp-sp-58', // Biawak Air Asia
  'whmp-sp-59', // Ular Sanca Kembang (Piton)
  'whmp-sp-60'  // Ular Jali (Ular Tikus)
]);

export const DEFAULT_DAILY_PLETON: DailyMasterPleton[] = [
  { id: 'plt-alpha', nama: 'Pleton Alpha', aktif: true },
  { id: 'plt-bravo', nama: 'Pleton Bravo', aktif: true },
  { id: 'plt-charlie', nama: 'Pleton Charlie', aktif: true },
  { id: 'plt-delta', nama: 'Pleton Delta', aktif: true }
];

export const DEFAULT_DAILY_PERSONEL: DailyMasterPersonel[] = [
  ...OFFICIAL_ROSTER_PERSONNEL.ALPHA,
  ...OFFICIAL_ROSTER_PERSONNEL.BRAVO,
  ...OFFICIAL_ROSTER_PERSONNEL.CHARLIE,
  ...OFFICIAL_ROSTER_PERSONNEL.DELTA
].map((p, idx) => {
  const optJabatan = (p as { jabatan?: string }).jabatan || '';
  return {
    id: `pers-${p.nik || idx + 1}`,
    nama: p.nama,
    nik: p.nik,
    pleton: p.pleton,
    jabatan: optJabatan,
    isSupervisorLead: /danpleton|supervisor|lead|head/i.test(`${optJabatan} ${p.nama}`),
    aktif: true
  };
});

export const DEFAULT_DAILY_VEHICLES: DailyMasterVehicle[] = [
  { id: 'bst-1', kode: 'BST 1', platNomor: 'B 9492 EBA', merkTipe: '', aktif: true },
  { id: 'bst-2', kode: 'BST 2', platNomor: 'B 7234 CK', merkTipe: '', aktif: true }
];

export const DEFAULT_DAILY_CHECK_ITEMS: DailyMasterCheckItem[] = [
  { id: 'chk-oli-mesin', nama: 'Oli Mesin', urutan: 1, aktif: true },
  { id: 'chk-coolant', nama: 'Coolant', urutan: 2, aktif: true },
  { id: 'chk-rem', nama: 'Rem', urutan: 3, aktif: true },
  { id: 'chk-ban', nama: 'Ban', urutan: 4, aktif: true },
  { id: 'chk-ban-serep', nama: 'Ban Serep', urutan: 5, aktif: true },
  { id: 'chk-lampu', nama: 'Lampu', urutan: 6, aktif: true },
  { id: 'chk-strobo', nama: 'Strobo', urutan: 7, aktif: true },
  { id: 'chk-klakson', nama: 'Klakson', urutan: 8, aktif: true },
  { id: 'chk-sirine', nama: 'Sirine', urutan: 9, aktif: true },
  { id: 'chk-ac', nama: 'AC', urutan: 10, aktif: true },
  { id: 'chk-kelistrikan', nama: 'Kelistrikan', urutan: 11, aktif: true },
  { id: 'chk-kebersihan', nama: 'Kebersihan', urutan: 12, aktif: true }
];

export const DEFAULT_DAILY_ZONES: DailyMasterZone[] = DEFAULT_ZONES_SEED.map((z) => ({
  id: z.id,
  nama: z.nama,
  deskripsi: z.deskripsi,
  aktif: z.aktif
}));

export function buildUniqueDefaultSpecies(): DailyMasterSpecies[] {
  const seen = new Set<string>();
  const result: DailyMasterSpecies[] = [];

  for (const sp of WHMP_60_SPECIES) {
    const cleanName = sp.common_name_id.trim();
    const key = cleanName.toLowerCase();
    if (!cleanName || seen.has(key)) continue;
    seen.add(key);
    result.push({
      id: sp.id,
      nama: cleanName,
      namaIlmiah: sp.latin_name_corrected || sp.latin_name_as_written,
      kelompok: sp.group,
      isPredator: PREDATOR_SPECIES_IDS.has(sp.id),
      aktif: true
    });
  }

  return result.sort((a, b) => a.nama.localeCompare(b.nama, 'id-ID'));
}

export const DEFAULT_DAILY_SPECIES: DailyMasterSpecies[] = buildUniqueDefaultSpecies();

export const DEFAULT_DAILY_MASTER_CONFIG: DailyMasterConfig = {
  id: 'active',
  version: 1,
  updatedAt: '2026-01-01T00:00:00.000Z',
  updatedBy: 'Konfigurasi Awal WHU CGK',
  personel: DEFAULT_DAILY_PERSONEL,
  pleton: DEFAULT_DAILY_PLETON,
  kendaraan: DEFAULT_DAILY_VEHICLES,
  itemPemeriksaan: DEFAULT_DAILY_CHECK_ITEMS,
  zona: DEFAULT_DAILY_ZONES,
  jenisSatwa: DEFAULT_DAILY_SPECIES
};

export function cloneDefaultDailyMasterConfig(): DailyMasterConfig {
  return JSON.parse(JSON.stringify(DEFAULT_DAILY_MASTER_CONFIG)) as DailyMasterConfig;
}

export function normalizeDailyMasterConfig(raw?: Partial<DailyMasterConfig> | null): DailyMasterConfig {
  const fallback = cloneDefaultDailyMasterConfig();
  if (!raw || typeof raw !== 'object') return fallback;

  const dedupeSpecies = (list: DailyMasterSpecies[]): DailyMasterSpecies[] => {
    const seen = new Set<string>();
    const clean: DailyMasterSpecies[] = [];
    for (const item of list) {
      const nama = String(item?.nama || '').trim();
      if (!nama) continue;
      const key = nama.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      clean.push({
        id: String(item.id || `sp-${clean.length + 1}`),
        nama,
        namaIlmiah: String(item.namaIlmiah || '').trim(),
        kelompok: String(item.kelompok || 'Burung (Aves)').trim(),
        isPredator: Boolean(item.isPredator),
        aktif: item.aktif !== false
      });
    }
    return clean;
  };

  const normalizePersonel = (list: DailyMasterPersonel[]): DailyMasterPersonel[] =>
    list
      .map((p, idx) => ({
        id: String(p?.id || `pers-${idx + 1}`),
        nama: String(p?.nama || '').trim(),
        nik: String(p?.nik || '').trim(),
        pleton: String(p?.pleton || 'Pleton Alpha').trim(),
        jabatan: String(p?.jabatan || '').trim(),
        isSupervisorLead: Boolean(p?.isSupervisorLead),
        aktif: p?.aktif !== false
      }))
      .filter((p) => p.nama.length > 0);

  const normalizeVehicles = (list: DailyMasterVehicle[]): DailyMasterVehicle[] =>
    list
      .map((v, idx) => ({
        id: String(v?.id || `veh-${idx + 1}`),
        kode: String(v?.kode || '').trim(),
        platNomor: String(v?.platNomor || '').trim(),
        merkTipe: String(v?.merkTipe || '').trim(),
        aktif: v?.aktif !== false
      }))
      .filter((v) => v.kode.length > 0);

  return {
    id: 'active',
    version: Number(raw.version) > 0 ? Number(raw.version) : 1,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : fallback.updatedAt,
    updatedBy: typeof raw.updatedBy === 'string' && raw.updatedBy ? raw.updatedBy : fallback.updatedBy,
    personel:
      Array.isArray(raw.personel) && raw.personel.length > 0
        ? normalizePersonel(raw.personel)
        : fallback.personel,
    pleton: Array.isArray(raw.pleton) && raw.pleton.length > 0 ? raw.pleton : fallback.pleton,
    kendaraan:
      Array.isArray(raw.kendaraan) && raw.kendaraan.length > 0
        ? normalizeVehicles(raw.kendaraan)
        : fallback.kendaraan,
    itemPemeriksaan:
      Array.isArray(raw.itemPemeriksaan) && raw.itemPemeriksaan.length > 0
        ? [...raw.itemPemeriksaan].sort((a, b) => (a.urutan || 0) - (b.urutan || 0))
        : fallback.itemPemeriksaan,
    zona:
      Array.isArray(raw.zona) && raw.zona.length > 0
        ? [...raw.zona].sort((a, b) => a.id - b.id)
        : fallback.zona,
    jenisSatwa:
      Array.isArray(raw.jenisSatwa) && raw.jenisSatwa.length > 0
        ? dedupeSpecies(raw.jenisSatwa)
        : fallback.jenisSatwa
  };
}

export function createDailyReportId(prefix = 'lkh'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function createDailyReportNumber(dateIso?: string): string {
  const clean = (dateIso || '').replace(/[^0-9]/g, '');
  const stamp = clean.length === 8 ? clean : new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.floor(100 + Math.random() * 900);
  return `LKH-WHU-${stamp}-${rand}`;
}

export function createEmptyPatrolSession(sesiKe: number): DailyPatrolSession {
  return {
    id: createDailyReportId('sesi'),
    sesiKe,
    jamMulai: '',
    jamSelesai: '',
    pengamatan: [],
    zonaTidakDiamati: [],
    lokasiPemotonganRumput: '',
    selectiveLethalStatus: 'Nihil',
    selectiveLethalItems: [],
    temuanPenting: '',
    cuaca: {
      awan: '',
      fenomena: '',
      suhuC: null,
      arahAngin: '',
      kecepatanAnginKt: null,
      visibilitasKm: null
    }
  };
}

export function createEmptyVehicleInspection(masterConfig: DailyMasterConfig): DailyVehicleInspection {
  return {
    enabled: false,
    jam: '',
    pemeriksa: '',
    perusahaan: '',
    penerima: '',
    items: masterConfig.itemPemeriksaan
      .filter((it) => it.aktif)
      .sort((a, b) => a.urutan - b.urutan)
      .map((it) => ({
        itemId: it.id,
        nama: it.nama,
        status: '',
        keterangan: ''
      }))
  };
}

export function createInitialVehicleStatusList(masterConfig: DailyMasterConfig): DailyVehicleUnitStatus[] {
  return masterConfig.kendaraan
    .filter((v) => v.aktif)
    .map((v) => ({
      vehicleId: v.id,
      kode: v.kode,
      platNomor: v.platNomor,
      pemakaian: '',
      kondisi: '',
      bbmPersen: null
    }));
}

/**
 * Create a clean blank DailyActivityReport without fabricating any user-inputted values
 * such as tanggal, peleton, dinas, personel, occurrence, weather, observations, or fuel %.
 */
export function createBlankDailyReport(masterConfig: DailyMasterConfig): DailyActivityReport {
  return {
    id: createDailyReportId('lkh'),
    reportNumber: createDailyReportNumber(),
    createdAt: new Date().toISOString(),
    isDraft: true,
    tanggal: '',
    hari: '',
    peleton: '',
    dinas: '',
    personel: [],
    tidakHadir: [],
    timeline: [],
    patroli: [],
    pemeriksaanKendaraan: createEmptyVehicleInspection(masterConfig),
    statusKendaraan: createInitialVehicleStatusList(masterConfig),
    kejadianOccurrence: '',
    catatanOccurrence: '',
    ringkasan: '',
    tindakLanjut: '',
    ringkasanDieditManual: false
  };
}
