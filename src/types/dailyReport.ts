export type DailyShiftType = 'Pagi 08.00–20.00' | 'Malam 20.00–08.00';

export type DailyOccurrenceChoice = 'Ada' | 'Nihil';

export type DailyVehicleCheckItemCondition = 'Baik' | 'Perlu Perhatian' | 'Rusak';

export type DailyVehicleOperationalCondition =
  | 'Serviceable'
  | 'Serviceable (Catatan)'
  | 'Unserviceable';

export interface DailyPersonnelAbsence {
  id: string;
  nama: string;
  alasan: string;
}

export interface DailyTimelineItem {
  id: string;
  jamMulai: string;
  jamSelesai: string;
  namaKegiatan: string;
  uraian: string;
}

export interface DailyPatrolObservation {
  id: string;
  jenisSatwa: string;
  zona: number;
  jumlah: number;
}

export interface DailyUnobservedZone {
  zona: number;
  alasan: string;
}

export interface DailySelectiveLethalItem {
  id: string;
  jenisSatwa: string;
  jumlah: number;
}

export interface DailyPatrolWeather {
  awan: string;
  fenomena: string;
  suhuC: number | null;
  arahAngin: string;
  kecepatanAnginKt: number | null;
  visibilitasKm: number | null;
}

export interface DailyPatrolSession {
  id: string;
  sesiKe: number;
  jamMulai: string;
  jamSelesai: string;
  pengamatan: DailyPatrolObservation[];
  zonaTidakDiamati: DailyUnobservedZone[];
  lokasiPemotonganRumput: string;
  selectiveLethalStatus: 'Nihil' | 'Ada';
  selectiveLethalItems: DailySelectiveLethalItem[];
  temuanPenting: string;
  cuaca: DailyPatrolWeather;
}

export interface DailyVehicleInspectionItemStatus {
  itemId: string;
  nama: string;
  status: DailyVehicleCheckItemCondition | '';
  keterangan: string;
}

export interface DailyVehicleInspection {
  enabled: boolean;
  jam: string;
  pemeriksa: string;
  perusahaan: string;
  penerima: string;
  items: DailyVehicleInspectionItemStatus[];
}

export interface DailyVehicleUnitStatus {
  vehicleId: string;
  kode: string;
  platNomor: string;
  pemakaian: string;
  kondisi: DailyVehicleOperationalCondition | '';
  bbmPersen: number | null;
}

export interface DailyActivityReport {
  id: string;
  reportNumber: string;
  createdAt: string;
  updatedAt?: string;
  isDraft: boolean;
  syncStatus?: 'synced' | 'pending_offline' | 'error';

  createdByUid?: string;
  createdByEmail?: string;
  createdByName?: string;
  createdByPleton?: string;
  isTestData?: boolean;

  // a. Data dinas
  tanggal: string; // YYYY-MM-DD
  hari: string; // Senin..Minggu (auto-derived from tanggal)
  peleton: string;
  dinas: DailyShiftType | '';
  personel: string[];
  tidakHadir: DailyPersonnelAbsence[];

  // b. Timeline kegiatan
  timeline: DailyTimelineItem[];

  // c. Sesi patroli
  patroli: DailyPatrolSession[];

  // d. Pemeriksaan kendaraan (opsional)
  pemeriksaanKendaraan: DailyVehicleInspection;

  // e. Status kendaraan
  statusKendaraan: DailyVehicleUnitStatus[];

  // f. Kejadian wildlife hazard occurrence (wajib dipilih, tanpa default)
  kejadianOccurrence: DailyOccurrenceChoice | '';
  catatanOccurrence: string;

  // g. Ringkasan dan tindak lanjut
  ringkasan: string;
  tindakLanjut: string;
  ringkasanDieditManual?: boolean;
}

// ============================================================================
// MASTER DATA (ADMIN-EDITABLE)
// ============================================================================

export interface DailyMasterPersonel {
  id: string;
  nama: string;
  nik: string;
  pleton: string;
  jabatan?: string;
  isSupervisorLead?: boolean;
  aktif: boolean;
}

export interface DailyMasterPleton {
  id: string;
  nama: string;
  aktif: boolean;
}

export interface DailyMasterVehicle {
  id: string;
  kode: string;
  platNomor: string;
  merkTipe?: string;
  aktif: boolean;
}

export interface DailyMasterCheckItem {
  id: string;
  nama: string;
  urutan: number;
  aktif: boolean;
}

export interface DailyMasterZone {
  id: number;
  nama: string;
  deskripsi: string;
  aktif: boolean;
}

export interface DailyMasterSpecies {
  id: string;
  nama: string;
  namaIlmiah: string;
  kelompok: string;
  isPredator: boolean;
  aktif: boolean;
}

export interface DailyMasterConfig {
  id: string;
  version: number;
  updatedAt: string;
  updatedBy: string;
  personel: DailyMasterPersonel[];
  pleton: DailyMasterPleton[];
  kendaraan: DailyMasterVehicle[];
  itemPemeriksaan: DailyMasterCheckItem[];
  zona: DailyMasterZone[];
  jenisSatwa: DailyMasterSpecies[];
}

// ============================================================================
// DERIVED CALCULATIONS & VALIDATION TYPES
// ============================================================================

export interface DailyZoneTotalEntry {
  zona: number;
  zonaNama: string;
  status: 'diamati' | 'tidak_diamati';
  total: number | null;
  alasanTidakDiamati: string[];
}

export interface DailySpeciesTotalEntry {
  jenisSatwa: string;
  isPredator: boolean;
  total: number;
  byZone: Record<number, number>;
}

export interface DailySessionSummary {
  sessionId: string;
  sesiKe: number;
  jamLabel: string;
  totalEkor: number;
  jumlahJenis: number;
  totalPerJenis: DailySpeciesTotalEntry[];
  totalPerZona: DailyZoneTotalEntry[];
  unobservedZones: DailyUnobservedZone[];
}

export interface DailyPeakCountPair {
  jenisSatwa: string;
  isPredator: boolean;
  zona: number;
  peakJumlah: number;
}

export interface DailyPeakCountSummary {
  pairs: DailyPeakCountPair[];
  totalPerJenis: DailySpeciesTotalEntry[];
  totalPerZona: DailyZoneTotalEntry[];
  grandTotal: number;
  predatorSpeciesObserved: Array<{ jenisSatwa: string; peakTotal: number }>;
  dominantSpecies: Array<{ jenisSatwa: string; peakTotal: number }>;
  densestZones: Array<{ zona: number; zonaNama: string; peakTotal: number }>;
  unobservedZoneDetails: Array<{ zona: number; zonaNama: string; reasons: string[] }>;
}

export interface DailyValidationResult {
  isValid: boolean;
  errors: Record<string, string>;
  errorList: string[];
  duplicateWarning: string | null;
}
