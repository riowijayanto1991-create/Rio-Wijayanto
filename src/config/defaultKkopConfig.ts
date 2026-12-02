import {
  KkopConfigDocument,
  KkopObjectType,
  KkopRunwayCode,
  KkopSurfaceTypeConfig
} from '../types/kkop';

/**
 * Daftar bawaan 6 jenis kawasan KKOP sesuai konfigurasi operasional bandara.
 * Catatan: TIDAK berisi geometri atau angka batas ketinggian bawaan —
 * geometri & batas ketinggian wajib bersumber dari dokumen KKOP CGK resmi
 * yang diunggah oleh Administrator ke koleksi `kkop_surfaces`.
 */
export const DEFAULT_KKOP_SURFACE_TYPES: KkopSurfaceTypeConfig[] = [
  {
    id: 'kawasan-pendekatan-lepas-landas',
    nama: 'Kawasan pendekatan dan lepas landas',
    kode: 'APP/TO',
    color: '#dc2626',
    hatchPattern: 'diagonal-pos',
    urutan: 1,
    aktif: true
  },
  {
    id: 'kawasan-kemungkinan-bahaya-kecelakaan',
    nama: 'Kawasan kemungkinan bahaya kecelakaan',
    kode: 'KBK',
    color: '#e11d48',
    hatchPattern: 'crosshatch',
    urutan: 2,
    aktif: true
  },
  {
    id: 'kawasan-permukaan-transisi',
    nama: 'Kawasan di bawah permukaan transisi',
    kode: 'TRANS',
    color: '#d97706',
    hatchPattern: 'diagonal-neg',
    urutan: 3,
    aktif: true
  },
  {
    id: 'kawasan-permukaan-horizontal-dalam',
    nama: 'Kawasan di bawah permukaan horizontal dalam',
    kode: 'IHS',
    color: '#0284c7',
    hatchPattern: 'horizontal',
    urutan: 4,
    aktif: true
  },
  {
    id: 'kawasan-permukaan-kerucut',
    nama: 'Kawasan di bawah permukaan kerucut',
    kode: 'CON',
    color: '#7c3aed',
    hatchPattern: 'vertical',
    urutan: 5,
    aktif: true
  },
  {
    id: 'kawasan-permukaan-horizontal-luar',
    nama: 'Kawasan di bawah permukaan horizontal luar',
    kode: 'OHS',
    color: '#0d9488',
    hatchPattern: 'dots',
    urutan: 6,
    aktif: true
  }
];

export const KKOP_RUNWAY_OPTIONS: { value: KkopRunwayCode; label: string }[] = [
  { value: '07R/25L', label: 'Runway 07R/25L (Selatan / RWY 1)' },
  { value: '07L/25R', label: 'Runway 07L/25R (Tengah / RWY 2)' },
  { value: '06/24', label: 'Runway 06/24 (Utara / RWY 3)' },
  { value: 'UMUM', label: 'Umum / Seluruh Bandara' }
];

export const KKOP_OBJECT_TYPE_OPTIONS: { value: KkopObjectType; label: string }[] = [
  { value: 'pohon', label: 'Pohon / Vegetasi Tinggi' },
  { value: 'bangunan', label: 'Bangunan / Struktur' },
  { value: 'menara', label: 'Menara / Crane / Tiang' },
  { value: 'drone', label: 'Drone / UAV' },
  { value: 'balon', label: 'Balon / Layang-layang' },
  { value: 'lainnya', label: 'Objek / Aktivitas Lainnya' }
];

export function cloneDefaultKkopConfig(): KkopConfigDocument {
  return {
    id: 'active',
    activeVersion: 0,
    sumberDokumen: null,
    surfaceTypes: DEFAULT_KKOP_SURFACE_TYPES.map((item) => ({ ...item })),
    updatedAt: new Date().toISOString(),
    updatedBy: 'Sistem'
  };
}

export function matchSurfaceTypeConfig(
  surfaceTypes: KkopSurfaceTypeConfig[],
  jenisKawasanOrId: string
): KkopSurfaceTypeConfig | undefined {
  const normalized = (jenisKawasanOrId || '').trim().toLowerCase();
  if (!normalized) return undefined;
  return surfaceTypes.find(
    (item) =>
      item.id.toLowerCase() === normalized ||
      item.nama.toLowerCase() === normalized ||
      item.kode.toLowerCase() === normalized
  );
}
