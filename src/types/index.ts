import type { SelectedRegulationRef } from './regulations';

export type Pleton = 'Pleton Alpha' | 'Pleton Bravo' | 'Pleton Charlie' | 'Pleton Delta';
export type Dinas = 'Dinas Pagi (08:00 - 20:00)' | 'Dinas Malam (20:00 - 08:00)';
export type Cuaca = 'Cerah' | 'Berawan' | 'Hujan Ringan' | 'Hujan Lebat' | 'Berkabut';
export type SatwaKondisi = 'Hidup' | 'Mati' | 'Terluka' | 'Tidak teridentifikasi' | 'Carcass/Sisa' | 'Tidak ditemukan';
export type OccurrenceStatus = 'Selesai' | 'Dalam Monitoring' | 'Perlu Tindak Lanjut';
export type FlightPhase = 'Take-off roll' | 'Initial climb' | 'Approach' | 'Landing roll' | 'Taxi' | 'Lainnya';
export type StrikeDamage = 'Tidak ada' | 'Ada' | 'Belum diketahui';
export type StrikeDamageCategory =
  | 'No Damage'
  | 'Minor Damage'
  | 'Substantial Damage'
  | 'Severe Damage'
  | 'Damage Unknown';
export type DamageConfirmationSource = 'Operator Pesawat' | 'Organisasi Perawatan';
export type StrikeStatus = 'Initial Report' | 'Preliminary Report' | 'Final Report';
export type SourceInfo = 'ATC' | 'Pilot/Crew' | 'AMC' | 'WHU' | 'Lainnya';

export interface StrikeCostBreakdown {
  perbaikan?: number;
  inspeksi?: number;
  downtime?: number;
  dampakOperasional?: number;
  mataUang?: 'IDR';
  catatanBiaya?: string;
  tervalidasi?: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export interface StrikeDamageAuditEntry {
  id: string;
  changedAt: string;
  changedByUid?: string;
  changedByName: string;
  changedByRole: string;
  field: string;
  oldValue: string;
  newValue: string;
  reason: string;
}

import type {
  ZoneConfigItem,
  ZoneConfigDocument,
  ZoneSubArea,
  ZoneStatus,
  ObservationBehavior,
  PatrolZoneEntry,
  PatrolZoneFinding,
  ZoneComputedSummary,
  SpeciesCrossZoneRecap
} from './zoneConfig';

export type {
  ZoneConfigItem,
  ZoneConfigDocument,
  ZoneSubArea,
  ZoneStatus,
  ObservationBehavior,
  PatrolZoneEntry,
  PatrolZoneFinding,
  ZoneComputedSummary,
  SpeciesCrossZoneRecap
};

import type {
  KkopRunwayCode,
  KkopHeightDatum,
  KkopHatchPatternType,
  KkopObjectType,
  KkopScreeningStatus,
  KkopSurfaceTypeConfig,
  KkopHeightLimit,
  KkopDocumentSource,
  KkopSurface,
  KkopConfigDocument,
  KkopVersionRecord,
  KkopPointCheckInput,
  KkopPointCheckResult,
  ReportKkopMatch
} from './kkop';

export type {
  KkopRunwayCode,
  KkopHeightDatum,
  KkopHatchPatternType,
  KkopObjectType,
  KkopScreeningStatus,
  KkopSurfaceTypeConfig,
  KkopHeightLimit,
  KkopDocumentSource,
  KkopSurface,
  KkopConfigDocument,
  KkopVersionRecord,
  KkopPointCheckInput,
  KkopPointCheckResult,
  ReportKkopMatch
};

export interface SpeciesObservation {
  id: string;
  spesies: string;
  jumlah: number;
  keterangan?: string;
}

export interface SelectiveLethalItem {
  id: string;
  spesies: string;
  jumlah: number;
  zoneId?: number;
  zoneNama?: string;
  subAreaId?: string;
  subAreaNama?: string;
  metode?: string;
}

export interface OfficerDigitalSignature {
  signerName: string;
  signerNipp?: string;
  signerRole: string; // e.g. "Person on Duty (POD) Pelapor", "Petugas Penerima", "Supervisor / Head WHU"
  signedAt: string;   // ISO timestamp
  signatureDataUrl?: string; // Canvas base64 drawing data URL
  verificationHash: string;  // e.g. "AP-WHU-2026-X7K9"
  unitSeal?: boolean;
}

export interface ReportSignatures {
  officer?: OfficerDigitalSignature;       // Petugas pelapor / pelaksana / driver
  receiver?: OfficerDigitalSignature;      // Petugas penerima (khusus serah terima kendaraan)
  supervisor?: OfficerDigitalSignature;    // Verifikator / Dept Head / Supervisor
}

export interface ReportRevisionChange {
  field: string;
  label: string;
  before: string;
  after: string;
}

export interface ReportRevisionEntry {
  revisionNumber: number;
  revisedAt: string;
  revisedBy: string;
  revisedByEmail?: string;
  revisedByRole?: string;
  reason: string;
  changes: ReportRevisionChange[];
}

export type WhrOperationalExposureStatus = 'Ya' | 'Tidak' | 'INSUFFICIENT DATA';
export type WhrActionStatus = 'Belum Dimulai' | 'Berjalan' | 'Selesai' | 'Tertunda';

export interface WhrMitigationActionItem {
  id: string;
  horizon: 'Immediate' | 'Short-Term' | 'Long-Term';
  action: string;
  location: string;
  pic: string;
  targetDate: string;
  kpi: string;
  status: WhrActionStatus;
}

export interface WhrAiGeneratedReport {
  generatedAt: string;
  modelUsed: string;
  statusData: 'LENGKAP' | 'INSUFFICIENT DATA';
  missingFields: string[];
  inconsistencyWarnings: string[];
  nonHazardObservationNote?: string;
  sections: {
    ringkasanEksekutif: string;
    identifikasiHazard: string;
    analisisFaktorBahaya: string;
    evaluasiRisiko: string;
    eksposurOperasional: string;
    rencanaPengendalian: string;
    evaluasiMonitoring: string;
    kesimpulanRekomendasi: string;
  };
}

export interface WorAiGeneratedReport {
  generatedAt: string;
  modelUsed: string;
  statusData: 'LENGKAP' | 'PERLU VERIFIKASI';
  missingFields: string[];
  inconsistencyWarnings: string[];
  computedTotalPopulasi: number;
  narrativeSummary: string;
}

export type WsrSpeciesCertainty =
  | 'Confirmed'
  | 'Probable'
  | 'Unidentified'
  | 'Pending Laboratory Analysis';

export type WsrOperationalImpactStatus =
  | 'No Damage'
  | 'Damage'
  | 'Unknown'
  | 'Pending Technical Verification';

export type WsrIncidentClassification =
  | 'Reported Wildlife Strike'
  | 'Confirmed Wildlife Strike'
  | 'Suspected Wildlife Strike'
  | 'Unverified Report'
  | 'False/Non-Wildlife Event';

export interface WsrEvidenceRegisterItem {
  id: string;
  sampleNumber: string;
  evidenceType: string;
  collectionTime: string;
  collectionLocation: string;
  collectorName: string;
  storageCondition: string;
  handoverInfo: string;
  receivingLab: string;
  examResult: string;
}

export interface WsrCapaActionItem {
  id: string;
  actionType: 'Corrective' | 'Preventive';
  horizon: 'Immediate' | 'Short-Term' | 'Long-Term';
  description: string;
  pic: string;
  targetDate: string;
  status: WhrActionStatus;
}

export interface WsrAiGeneratedReport {
  generatedAt: string;
  modelUsed: string;
  statusData: 'LENGKAP' | 'PENDING VERIFICATION';
  missingFields: string[];
  inconsistencyWarnings: string[];
  sections: {
    ringkasanInsiden: string;
    kronologiTerverifikasi: string;
    identifikasiBiologis: string;
    evaluasiKerusakanDampak: string;
    evaluasiEvidenceCustody: string;
    analisisInvestigasi: string;
    kesimpulanRekomendasi: string;
  };
}

export interface PatrolTrackPoint {
  lat: number;
  lng: number;
  timestamp: number;
  accuracyM?: number;
  speedKmh?: number;
}

export type PatrolTrackStatus = 'idle' | 'tracking' | 'paused' | 'completed';

export interface PatrolTrackData {
  status: PatrolTrackStatus;
  startedAt?: string;
  endedAt?: string;
  durationSeconds: number;
  distanceKm: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  pointsCount: number;
  points: PatrolTrackPoint[];
  zonesCrossed?: string[];
  detectedZoneIds?: number[];
}

export interface PatrolReport {
  id: string;
  reportNumber: string;
  createdAt: string;
  updatedAt?: string;
  isDraft?: boolean;
  draftSavedAt?: string;
  createdByUid?: string;
  createdByEmail?: string;
  createdByName?: string;
  createdByPleton?: string;
  isTestData?: boolean;
  syncStatus?: 'synced' | 'pending_offline' | 'error';
  
  // I. DATA KEGIATAN
  hariTanggal: string;
  pleton: Pleton | '';
  pletonCode?: string;
  dinas: Dinas | '';
  dinasCode?: string;
  periodePatroli?: 'Awal' | 'Akhir' | '';
  kendaraanId?: string;
  kendaraanKode?: string;
  kendaraanPlat?: string;
  pod: string[]; // Person on Duty (Nama & NIP dari akun / master)
  waktuPatroli: string;
  durasi: string;
  cuaca: Cuaca | '';
  cuacaCode?: string;
  suhu: string;
  arahAngin?: string;
  variasiArahAngin?: string;
  kecepatanAngin?: string;
  visibilitas?: string;
  awan?: string;
  fenomenaCuaca?: string;
  sumberCuaca?: string;
  jamMetar?: string;
  sapaanWhatsApp?: string;
  situasiOperasional: string;
  reportStatusCode?: 'DRAFT' | 'PENDING_VERIFICATION' | 'VALIDATED';
  validatedBy?: string;
  validatedByNip?: string;
  validatedAt?: string;
  revisionNumber?: number;
  alasanRevisi?: string;
  revisionHistory?: ReportRevisionEntry[];
  aiGeneratedReport?: WorAiGeneratedReport;
  _migrationMeta?: { migratedAt: string; version: number; actor?: string };

  // II. RUTE PATROLI
  rutePatroli: string;
  ruteZonaIds?: number[]; // Zona 1..6 yang dicakup rute patroli
  gridLocation?: string; // e.g. "F8 - RWY 1 Infield", "C5 - RWY 2"
  whmpZoneId?: string;   // e.g. "zone-1"
  whmpZoneName?: string; // e.g. "Zona 1: Runway Strips & RESA"
  whmpZoneIsCritical?: boolean; // Zones 1..3 flagged as critical per WHMP
  coordinates?: {
    latitude: number;
    longitude: number;
    distanceFromArpKm: number;
    isWithinOperationalRadius: boolean;
    maxRadiusAllowedKm: number;
    bearingDegree?: number;
    cardinalDirection?: string;
    verifiedAt?: string;
    confirmedOutsideReason?: string;
  };
  kkopInfo?: ReportKkopMatch;
  patrolTrack?: PatrolTrackData;

  // III. TEMUAN SATWA LIAR (Berbasis Zona 1-6 & Sub-Area + kompatibilitas data lama)
  zoneConfigVersion?: number;
  zoneConfigSnapshot?: ZoneConfigItem[];
  zoneEntries?: PatrolZoneEntry[];
  zoneFindings?: PatrolZoneFinding[];
  temuanSatwa: SpeciesObservation[];
  totalPopulasiTeramati: number;

  // IV / V. PENGAWASAN HABITAT & PENGENDALIAN
  kondisiVegetasi: string;
  kondisiDrainase: string;
  potensiAttractant: string;
  habitatManagement: string;
  areaPerhatian: string;

  nonLethal: {
    mobileDispersal: string;
    auditoryDeterrent: string;
    visualDeterrent: string;
    monitoringFlyway: string;
  };
  selectiveLethal: {
    items: SelectiveLethalItem[];
    totalLethal: number;
  };

  // VI. KESIMPULAN
  kesimpulan: string[];

  // VII. MITIGASI
  mitigasi: string[];

  // VIII. DOKUMENTASI & FOTO
  keteranganDokumentasi?: string;
  fotos?: string[]; // Maksimal 5 foto (data URLs / image URLs)

  // IX. PENGESAHAN & TANDA TANGAN DIGITAL
  signatures?: ReportSignatures;
}

export interface OccurrenceReport {
  id: string;
  reportNumber: string;
  createdAt: string;
  updatedAt?: string;
  isDraft?: boolean;
  draftSavedAt?: string;
  createdByUid?: string;
  createdByEmail?: string;
  createdByName?: string;
  createdByPleton?: string;
  isTestData?: boolean;
  syncStatus?: 'synced' | 'pending_offline' | 'error';

  // Relasi dengan WOR (Referensi opsional — WOR tidak otomatis menjadi WHR)
  linkedWorId?: string;
  linkedWorNumber?: string;
  sumberInformasi?: string;

  // I. DATA OCCURRENCE / KEGIATAN WHR
  hariTanggal: string;
  waktuKejadian: string;
  pleton: Pleton;
  pletonCode?: string;
  dinas: Dinas;
  dinasCode?: string;
  pod: string;
  lokasi: string;
  gridLocation?: string; // e.g. "G12", "C8"
  runwayTaxiwayArea: string;
  whmpZoneId?: string;   // e.g. "zone-1"
  whmpZoneName?: string; // e.g. "Zona 1: Runway Strips & RESA"
  whmpZoneIsCritical?: boolean; // Zones 1..3 flagged as critical per WHMP
  jenisOccurrence: string;
  coordinates?: {
    latitude: number;
    longitude: number;
    distanceFromArpKm?: number;
  };
  koordinatDeskripsi?: string;
  kkopInfo?: ReportKkopMatch;

  // II. KRONOLOGI & IDENTIFIKASI HAZARD
  kronologi: string;

  // III. IDENTIFIKASI SATWA & POLA PERILAKU
  jenisSatwa: string;
  jumlahSatwa: number;
  kondisiSatwa: 'Hidup' | 'Mati' | 'Terluka' | 'Tidak teridentifikasi';
  kondisiSatwaCode?: string;
  aktivitasPergerakan: string;
  perilakuSatwa?: string;
  frekuensiKemunculan?: string;
  durasiKeberadaan?: string;

  // IV. KONDISI OPERASIONAL & LINGKUNGAN
  cuaca: Cuaca;
  cuacaCode?: string;
  suhu: string;
  visibility: string;
  kondisiRunwayTaxiway: string;
  aktivitasPergerakanPesawat: string;

  // V. POTENSI HAZARD & ANALISIS 9 FAKTOR BAHAYA
  jenisPotensiHazard: string;
  potensiDampakOperasi: string;
  hazardFactors?: {
    birdWildlifeConcentration?: string;
    flightPathInteraction?: string;
    runwayTaxiwayExposure?: string;
    habitatAttractants?: string;
    feedingRoostingActivity?: string;
    nestingActivity?: string;
    seasonalEnvironmentalInfluence?: string;
    drainageWasteVegetation?: string;
    controlFailureWeakness?: string;
  };

  // IV-WHR. PENILAIAN RISIKO (Matriks WHMP: Inherent vs Residual)
  riskAssessment?: {
    matrixConfigured: boolean;
    likelihoodScaleLabel?: string;
    severityScaleLabel?: string;
    inherentLikelihood?: 'A' | 'B' | 'C' | 'D' | 'E' | '';
    inherentSeverity?: 1 | 2 | 3 | 4 | 5 | 0;
    inherentScore?: number;
    inherentTier?: string;
    existingControls?: string;
    mitigationEffectivenessVerified?: boolean;
    mitigationEffectivenessEvidence?: string;
    residualLikelihood?: 'A' | 'B' | 'C' | 'D' | 'E' | '';
    residualSeverity?: 1 | 2 | 3 | 4 | 5 | 0;
    residualScore?: number;
    residualTier?: string;
    downgradeBlockedReason?: string;
  };

  // V-WHR. EKSPOSUR OPERASIONAL (8 ZONA)
  operationalExposure?: {
    runway?: WhrOperationalExposureStatus;
    taxiway?: WhrOperationalExposureStatus;
    apron?: WhrOperationalExposureStatus;
    approachDeparturePath?: WhrOperationalExposureStatus;
    runwayStrip?: WhrOperationalExposureStatus;
    obstacleLimitationSurface?: WhrOperationalExposureStatus;
    birdMigrationPath?: WhrOperationalExposureStatus;
    aviationActivity?: WhrOperationalExposureStatus;
    notes?: string;
  };

  // VI. TINDAKAN YANG DILAKUKAN
  tindakan: {
    deteksiMonitoring: string;
    mobileDispersal: string;
    auditoryVisualDeterrent: string;
    koordinasi: string;
    tindakanLainnya: string;
  };

  // VII. HASIL PENANGANAN & EVALUASI MONITORING
  hasilPenanganan: string;
  status: OccurrenceStatus;
  statusCode?: string;
  reportStatusCode?: 'DRAFT' | 'PENDING_VERIFICATION' | 'VALIDATED';
  validatedBy?: string;
  validatedByNip?: string;
  validatedAt?: string;
  revisionNumber?: number;
  alasanRevisi?: string;
  revisionHistory?: ReportRevisionEntry[];
  _migrationMeta?: { migratedAt: string; version: number; actor?: string };

  // VIII. REKOMENDASI / RENCANA PENGENDALIAN & MONITORING
  rekomendasiMitigasi: string[];
  mitigationPlan?: WhrMitigationActionItem[];
  monitoringPlan?: string;
  conclusionAndRecommendations?: string;
  aiGeneratedReport?: WhrAiGeneratedReport;

  // IX. DOKUMENTASI
  fotoVideoAda: boolean;
  keteranganDokumentasi: string;
  fotoUrl?: string;
  fotos?: string[]; // Maksimal 5 foto dokumentasi (data URLs)

  // X. PENGESAHAN & TANDA TANGAN DIGITAL & DASAR RUJUKAN REGULASI
  dasarRujukan?: SelectedRegulationRef[];
  signatures?: ReportSignatures;
}

export interface WildlifeStrikeReport {
  id: string;
  reportNumber: string;
  createdAt: string;
  updatedAt?: string;
  isDraft?: boolean;
  draftSavedAt?: string;
  createdByUid?: string;
  createdByEmail?: string;
  createdByName?: string;
  createdByPleton?: string;
  isTestData?: boolean;
  syncStatus?: 'synced' | 'pending_offline' | 'error';

  // Relasi antar-laporan (tanpa auto-konversi)
  linkedWorId?: string;
  linkedWorNumber?: string;
  linkedWhrId?: string;
  linkedWhrNumber?: string;

  // I. DATA KEJADIAN
  hariTanggal: string;
  waktuKejadian: string;
  waktuPenerimaanLaporan?: string;
  waktuInvestigasi?: string;
  pleton: Pleton;
  pletonCode?: string;
  dinas: Dinas;
  dinasCode?: string;
  pod: string;
  lokasi: string;
  gridLocation?: string; // e.g. "C8", "B9"
  runwayTaxiway: string;
  whmpZoneId?: string;   // e.g. "zone-1"
  whmpZoneName?: string; // e.g. "Zona 1: Runway Strips & RESA"
  whmpZoneIsCritical?: boolean; // Zones 1..3 flagged as critical per WHMP
  coordinates?: {
    latitude: number;
    longitude: number;
    distanceFromArpKm?: number;
  };
  kkopInfo?: ReportKkopMatch;
  sumberInformasi: SourceInfo;
  sumberInformasiCode?: string;
  sumberInformasiLainnya?: string;
  cctvInfo?: string;
  weatherCondition?: string;

  // II. DATA PESAWAT
  operatorAirline: string;
  flightNumber: string;
  aircraftType: string;
  registration: string;
  origin: string;
  destination: string;
  posisiPesawat: string;

  // III. DATA WILDLIFE & IDENTIFIKASI BIOLOGIS
  jenisWildlife: string;
  jumlahWildlife: number;
  identifikasi: 'Teridentifikasi' | 'Belum teridentifikasi';
  identifikasiCode?: string;
  kondisiWildlife: 'Hidup' | 'Mati' | 'Terluka' | 'Carcass/Sisa' | 'Tidak ditemukan';
  kondisiWildlifeCode?: string;
  wildlifeDetails?: {
    scientificName?: string;
    physicalCharacteristics?: string;
    sampleCondition?: string;
    identificationMethod?: string;
    dnaAnalysisStatus?: string;
    laboratoryName?: string;
    certaintyStatus: WsrSpeciesCertainty;
  };

  // IV. KRONOLOGI WILDLIFE STRIKE (Dipisahkan per sumber)
  kronologiStrike: string;
  chronologyBySource?: {
    initialReport?: string;
    pilot?: string;
    atc?: string;
    groundHandling?: string;
    engineering?: string;
    aircraftInspection?: string;
    postEventAction?: string;
  };
  fasePenerbangan: FlightPhase;
  fasePenerbanganCode?: string;
  fasePenerbanganLainnya?: string;
  bagianPesawatTerdampak: string;

  // V. DAMPAK TERHADAP PESAWAT
  indikasiKerusakan: StrikeDamage;
  indikasiKerusakanCode?: string;
  operationalImpactStatus?: WsrOperationalImpactStatus;
  damageStatus?: StrikeDamageCategory;
  damageConfirmationSource?: DamageConfirmationSource;
  damageConfirmationDate?: string;
  damageConfirmationNote?: string;
  damageAuditHistory?: StrikeDamageAuditEntry[];
  strikeCost?: StrikeCostBreakdown;
  bagianKerusakan: string;
  damagedComponents?: {
    engineIngestion?: string;
    windshield?: string;
    radome?: string;
    wingFuselage?: string;
    landingGear?: string;
    other?: string;
  };
  engineeringInspectionRef?: string;
  operationalDelayMinutes?: number;
  operationalCancelled?: boolean;
  dampakPenerbangan: string;
  keteranganDampak: string;

  // VI. TINDAKAN WILDLIFE HAZARD UNIT & EVIDENCE CHAIN OF CUSTODY
  tindakanUnit: {
    penerimaanInformasi: string;
    verifikasiLokasi: string;
    pengumpulanEvidence: string;
    pengamananPembersihan: string;
    dispersalPengendalian: string;
    koordinasi: string;
    dokumentasi: string;
  };
  evidenceRegister?: WsrEvidenceRegisterItem[];

  // VII. HASIL INVESTIGASI AWAL & ANALISIS INVESTIGASI 8-POIN
  investigasiAwal: {
    spesies: string;
    lokasiHotspot: string;
    kondisiHabitat: string;
    potensiAttractant: string;
    polaFlyway: string;
    indikasiPenyebab: string;
  };
  investigationAnalysis?: {
    speciesAnalysis?: string;
    habitatAttractants?: string;
    environmentalFactors?: string;
    operationalFactors?: string;
    hazardRelationshipNote?: string;
    controlEffectiveness?: string;
    rootCause?: string;
  };

  // VIII. KLASIFIKASI INSIDEN & MITIGASI CAPA
  incidentClassification?: WsrIncidentClassification;
  mitigasi: string[];
  rekomendasi: string;
  capaActions?: WsrCapaActionItem[];
  conclusionAndRecommendations?: string;
  aiGeneratedReport?: WsrAiGeneratedReport;

  // IX. DOKUMENTASI / EVIDENCE
  evidence: {
    fotoSatwaCarcass: boolean;
    fotoLokasi: boolean;
    fotoKerusakan: boolean;
    video: boolean;
    evidenceLain: string;
  };
  fotoUrl?: string;
  fotos?: string[]; // Maksimal 5 foto dokumentasi
  keteranganDokumentasi?: string;

  // X. STATUS LAPORAN & JEJAK REVISI
  statusLaporan: StrikeStatus;
  statusLaporanCode?: string;
  tindakLanjut: boolean;
  keteranganStatus: string;
  reportStatusCode?: 'DRAFT' | 'PENDING_VERIFICATION' | 'VALIDATED';
  validatedBy?: string;
  validatedByNip?: string;
  validatedAt?: string;
  revisionNumber?: number;
  alasanRevisi?: string;
  revisionHistory?: ReportRevisionEntry[];
  _migrationMeta?: { migratedAt: string; version: number; actor?: string };

  // XI. PENGESAHAN & TANDA TANGAN DIGITAL & DASAR RUJUKAN REGULASI
  dasarRujukan?: SelectedRegulationRef[];
  signatures?: ReportSignatures;
}

export interface ManagementRecipient {
  id: string;
  name: string;
  role: string;
  phone: string;
  email: string;
  department: string;
  notifyOnStrike: boolean;
  notifyOnOccurrence: boolean;
  notifyOnPatrol: boolean;
  isTestData?: boolean;
}

export interface NotificationLog {
  id: string;
  timestamp: string;
  reportType: 'PATROL' | 'OCCURRENCE' | 'STRIKE' | 'VEHICLE';
  reportNumber: string;
  title: string;
  recipientName: string;
  recipientRole: string;
  channel: 'WHATSAPP' | 'EMAIL' | 'IN_APP';
  status: 'TERKIRIM' | 'PENDING' | 'DIBACA';
  messageSummary: string;
  createdByUid?: string;
  createdByEmail?: string;
}

export type FuelLevel = 'Full (1/1)' | '3/4' | '1/2' | '1/4' | 'Kritis / Cadangan (E)' | string;
export type CheckItemStatus =
  | 'Baik'
  | 'Rusak'
  | 'Tidak Ada'
  | 'Baik / Normal'
  | 'Kurang / Perhatian'
  | 'Rusak / Mati / Nihil'
  | '';
export type VehicleServiceability = 
  | 'SIAP OPERASI (SERVICEABLE)' 
  | 'SIAP DENGAN CATATAN (SERVICEABLE WITH LIMITATION)' 
  | 'TIDAK SIAP OPERASI (UNSERVICEABLE)';

export interface VehicleRevisionChange {
  field: string;
  label: string;
  before: string;
  after: string;
}

export interface VehicleRevisionEntry {
  revisionNumber: number;
  revisedAt: string;
  revisedBy: string;
  revisedByEmail?: string;
  reason: string;
  changes: VehicleRevisionChange[];
}

export interface VehicleCheckReport {
  id: string;
  reportNumber: string;
  createdAt: string;
  updatedAt?: string;
  isDraft?: boolean;
  isFinal?: boolean;
  finalizedAt?: string;
  draftSavedAt?: string;
  createdByUid?: string;
  createdByEmail?: string;
  createdByName?: string;
  createdByPleton?: string;
  isTestData?: boolean;
  syncStatus?: 'synced' | 'pending_offline' | 'error';

  // I. DATA DINAS & SERAH TERIMA
  tanggal?: string;           // YYYY-MM-DD
  hari?: string;              // Senin..Minggu
  hariTanggal: string;
  dinas:
    | 'Pagi 08.00–20.00'
    | 'Malam 20.00–08.00'
    | 'Dinas Pagi (08:00 - 20:00)'
    | 'Dinas Malam (20:00 - 08:00)'
    | '';
  dinasCode?: string;
  waktuPengecekan: string;    // HH:MM
  pleton: Pleton | string;
  pletonCode?: string;
  petugasMenyerahkan: string; // Petugas Dinas Sebelumnya
  petugasMenerima: string;    // Petugas Dinas Selanjutnya
  supervisorLead: string;     // Mengetahui (Supervisor / Duty Lead dari Master Data)

  // II. DATA KENDARAAN OPERASIONAL
  kendaraanId?: string;
  nomorLambung: string;       // e.g. BST 1, BST 2
  platNomor: string;          // e.g. B 9492 EBA, B 7234 CK
  merkModel: string;          // Diisi Admin di Master Data (jangan diisi otomatis)
  odometerKM: number | null;  // Angka Odometer saat serah terima
  bbmPersen?: number | null;  // Persentase BBM (0..100)
  levelBBM: FuelLevel;
  levelBBMCode?: string;

  // III. PENGECEKAN KELAYAKAN KENDARAAN (10 ITEM)
  oliMesinCoolant: CheckItemStatus;
  sistemRemTangan: CheckItemStatus;
  kondisiBanTekanan: CheckItemStatus;
  lampuUtamaJauhDekat: CheckItemStatus;
  lampuRotaryStroboAirside: CheckItemStatus;
  lampuSeinHazardRem: CheckItemStatus;
  wiperAirPembersih: CheckItemStatus;
  klaksonSirineAirside: CheckItemStatus;
  acKabinKelistrikan: CheckItemStatus;
  kebersihanKendaraan: CheckItemStatus;

  // IV. INVENTARIS & PERLENGKAPAN AIRSIDE (11 ITEM)
  radioAirsideHT: CheckItemStatus;
  birdScarerSoundMegaphone: CheckItemStatus;
  laserBirdDisperser: CheckItemStatus;
  pyroFlareGun: CheckItemStatus;
  amunisiFlareButir: number | null;
  binokularTeropong: CheckItemStatus;
  senterTaktisSearchlight: CheckItemStatus;
  jaringNetGunHandling: CheckItemStatus;
  aparKendaraan: CheckItemStatus;
  kotakP3K: CheckItemStatus;
  toolKitDongkrak: CheckItemStatus;
  itemKeterangan?: Record<string, string>;

  // V. KESIMPULAN KELAYAKAN, PERINGATAN & CATATAN SERAH TERIMA
  statusKelayakan: VehicleServiceability;
  statusKelayakanCode?: string;
  temuanKritis?: string[];
  temuanNonKritis?: string[];
  catatanKerusakanKendala: string;
  catatanSerahTerima: string;
  fotoKendaraanUrl?: string;
  fotos?: string[]; // Maksimal 5 foto dokumentasi armada/peralatan
  keteranganDokumentasi?: string;
  reportStatusCode?: 'DRAFT' | 'PENDING_VERIFICATION' | 'VALIDATED';
  _migrationMeta?: { migratedAt: string; version: number; actor?: string };

  // VI. JEJAK REVISI FINAL
  revisionNumber?: number;
  alasanRevisi?: string;
  revisionHistory?: VehicleRevisionEntry[];

  // VII. PENGESAHAN & TANDA TANGAN DIGITAL
  signatures?: ReportSignatures;
}

export type MonthlyDocumentCategory = 
  | 'Laporan Bulanan Lengkap (Comprehensive WHMS)'
  | 'Rekapitulasi Wildlife Strike Bulanan (ICAO IBIS)'
  | 'Laporan Evaluasi & Rekomendasi Habitat'
  | 'Laporan Inspeksi & Patroli Rutin Bulanan'
  | 'Laporan Kelaikan Armada & Peralatan WHU'
  | 'Data Tabular & Logbook Operasional (Excel Spreadsheet)'
  | 'Dokumen Pendukung / Lampiran Teknis';

export type DocumentFormatType = 'pdf' | 'word' | 'excel';

export interface ParsedMonthlyRecord {
  bulan: string;            // Standard Indonesian name (e.g. "September", "Januari")
  bulanIndex: number;       // 0 to 11 (0 = Januari, 8 = September)
  tahun: number;            // e.g. 2025, 2026
  periodKey: string;        // "2025-09", "2026-01"
  totalStrike: number;
  strikeWithDamage: number;
  totalOccurrence: number;
  totalSatwa: number;       // Bird population / Satwa Teramati
  totalPatroli?: number;    // Total Airside Wildlife Patrols
  spesiesDominan?: string;
  sourceSheets: string[];
}

export interface BirdSpeciesPopulationRow {
  namaSpesies: string;
  namaLatin?: string;
  countsByPeriod: Record<string, number>; // key: "2025-09" => count
  totalSemuaPeriode: number;
}

export interface BirdPopulationData {
  periods: Array<{ key: string; bulan: string; bulanIndex: number; tahun: number; label: string }>;
  species: BirdSpeciesPopulationRow[];
  totalByPeriod: Record<string, number>;
  grandTotal: number;
}

export interface MonthlyReportDocument {
  id: string;
  title: string;
  periodeBulan: string; // e.g. "Januari", "Februari", ...
  periodeTahun: number; // e.g. 2025, 2026
  kategoriLaporan: MonthlyDocumentCategory;
  fileName: string;
  fileType: DocumentFormatType; // 'pdf' | 'word' | 'excel'
  fileMime: string;
  fileSize: number; // in bytes
  fileData?: string; // base64 data URL
  uploadedAt: string;
  uploadedBy: string;
  pleton?: string;
  catatanRingkasan?: string;
  totalStrikeBulanIni?: number;
  strikeWithDamageBulanIni?: number;
  totalPatroliBulanIni?: number;
  totalOccurrenceBulanIni?: number;
  totalSatwaBulanIni?: number;
  spesiesDominan?: string;
  areaRawanUtama?: string;
  statusVerifikasi: 'Terverifikasi' | 'Menunggu Review' | 'Arsip Resmi';
  sheetNames?: string[]; // for Excel workbooks
  totalRows?: number; // for Excel spreadsheets
  monthlyBreakdown?: ParsedMonthlyRecord[]; // Parsed historical multi-month data (Sep - Agt)
  birdPopulationData?: BirdPopulationData; // Parsed 1.7.2 History Populasi Burung
  tags?: string[];
  verifiedBy?: string;
  verifiedAt?: string;
  createdByUid?: string;
  isTestData?: boolean;
}

export interface DutyRosterPersonnel {
  nama: string;
  nik: string;
  pleton: Pleton | string;
  pletonCode: 'ALPHA' | 'BRAVO' | 'CHARLIE' | 'DELTA' | string;
  jabatan?: string;
  shiftPattern?: string;
}

export interface DutyRosterDayEntry {
  tanggal: number; // 1 - 31
  hari?: string; // e.g. "Senin", "Selasa"
  dateStr?: string; // e.g. "2026-09-01"
  pagiPleton: Pleton | string;
  pagiPetugas: string; // e.g. "Budi Santoso, Ahmad Fadli"
  malamPleton: Pleton | string;
  malamPetugas: string; // e.g. "Rian Pratama, Dwi Kurniawan"
  cadanganLepas?: string;
  keterangan?: string;
}

export interface DutyRosterDocument {
  id: string;
  title: string;
  periodeBulan: string; // e.g. "September"
  periodeTahun: number; // e.g. 2026
  fileName: string;
  fileType: 'excel' | 'pdf';
  fileMime: string;
  fileSize: number; // in bytes
  fileData?: string; // base64 data URL
  uploadedAt: string;
  uploadedBy: string;
  disahkanOleh?: string; // e.g. "RACHMADITYA (Dept. Head)"
  catatan?: string;
  status: 'Aktif' | 'Arsip';
  statusDokumen?: 'Resmi Berlaku' | 'Revisi / Pengganti' | 'Draft / Usulan';
  pleton?: string;
  keterangan?: string;
  sheetNames?: string[]; // For Excel
  totalRows?: number;
  personnelList?: DutyRosterPersonnel[];
  pletonMembers?: Record<string, DutyRosterPersonnel[]>;
  parsedEntries?: DutyRosterDayEntry[];
}

export interface GeminiTrendPattern {
  id: string;
  patternTitle: string;
  category: 'WAKTU_TEMPORAL' | 'SPASIAL_HOTSPOT' | 'SPESIES_BERISIKO' | 'FAKTOR_LINGKUNGAN' | 'OPERASIONAL';
  description: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  evidenceData: string;
  affectedRunwayOrZone: string;
}

export interface GeminiHotspotAlert {
  locationName: string;
  gridCode: string;
  riskFactor: string;
  dominantSpecies: string;
  recommendedPatrolFrequency: string;
}

export interface GeminiMitigationRecommendation {
  id: string;
  title: string;
  category: 'HABITAT' | 'TAKTIK_PENGUSIRAN' | 'OPERASIONAL_ATC' | 'MONITORING';
  urgency: 'SEGERA' | 'JANGKA_PENDEK' | 'JANGKA_PANJANG';
  actionSteps: string[];
  responsibleUnit: string;
  regulatoryRef: string;
  expectedImpact: string;
}

export interface GeminiTrendAnalysis {
  id: string;
  generatedAt: string;
  modelUsed: string;
  overallRiskLevel: 'RENDAH' | 'SEDANG' | 'TINGGI' | 'KRITIS';
  riskScore: number;
  executiveSummary: string;
  dataAnalyzed: {
    totalPatrols: number;
    totalOccurrences: number;
    totalStrikes: number;
    totalWildlifeObserved: number;
    dateRange: string;
  };
  identifiedPatterns: GeminiTrendPattern[];
  hotspotAlerts: GeminiHotspotAlert[];
  mitigationRecommendations: GeminiMitigationRecommendation[];
  notamAdvisory: {
    recommended: boolean;
    proposedText: string;
    validitySuggestion: string;
    targetRunway: string;
  };
  projectedTrendNext30Days: string;
  isHeuristicFallback?: boolean;
}

export interface ManualMonthlyWSREntry {
  monthIndex: number; // 0..11
  monthName: string;
  year: number;
  totalStrike: number;
  strikeWithDamage: number;
  strikeNoDamage: number;
  confirmedNoDamage?: number;
  damageMinor?: number;
  damageSubstantial?: number;
  damageSevere?: number;
  damageUnknown?: number;
  strikeCostIdr?: number;
  totalOccurrence?: number;
  totalPatroli?: number;
  totalSatwa?: number;
  notes?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ManualMonthlyWSRDoc {
  id: string;
  year: number;
  entries: Record<number, ManualMonthlyWSREntry>;
  updatedAt: string;
  updatedBy?: string;
}

export interface ExecutiveMonthLockEntry {
  locked: boolean;
  lockedBy?: string;
  lockedByRole?: string;
  lockedAt?: string;
  asOfCutoffDate?: string;
}

export interface ExecutiveTarget2027Config {
  strikesTarget: number;
  damageTarget: number;
  occurrencesTarget: number;
  populationTarget: number;
  movementsTarget: number;
  strikeRateTarget: number;
  documentSource: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface MonthlyAircraftMovementRecord {
  arrivals: number;
  departures: number;
  total: number;
  source: string;
  notes?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface PeriodMovementTotalRecord {
  year: string;
  totalMovements: number;
  arrivals?: number;
  departures?: number;
  source: string;
  label: string;
  notes?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface StrikeRateEvaluationCategories {
  terkendaliMax: number | null;
  warningMax: number | null;
  criticalReviewMin: number | null;
  status?: 'Usulan' | 'Disahkan';
  documentNumber?: string;
  effectiveDate?: string;
  statusLabel?: string;
}

export interface StrikeRateConfigSettings {
  damagingCategories: StrikeDamageCategory[];
  showCanadaBenchmark: boolean;
  canadaBenchmarkAvg2010_2014: number;
  canadaBenchmarkRef: number;
  showInternalTarget?: boolean;
  proposedInternalTarget: number;
  proposedInternalTargetStatus: string;
  proposedInternalTargetRatified: boolean;
  evaluationCategories: StrikeRateEvaluationCategories;
  dasarRujukan?: SelectedRegulationRef[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface ExecutiveReportConfig {
  id: string;
  monthLocks: Record<string, ExecutiveMonthLockEntry>;
  monthlyAircraftMovements: Record<string, number[]>;
  monthlyMovementDetails?: Record<string, MonthlyAircraftMovementRecord[]>;
  periodMovementTotals?: Record<string, PeriodMovementTotalRecord>;
  strikeRateSettings?: StrikeRateConfigSettings;
  movementAuditHistory?: StrikeDamageAuditEntry[];
  targets2027: ExecutiveTarget2027Config;
  spiDefinitionLabel: string;
  acuanRegulasi?: string;
  kopNamaDivisi?: string;
  showIndicativeProjection: boolean;
  updatedAt: string;
  updatedBy?: string;
}

export type StrikeRateProposalType =
  | 'AIRCRAFT_MOVEMENT_MONTHLY'
  | 'AIRCRAFT_MOVEMENT_PERIOD'
  | 'STRIKE_DAMAGE_STATUS';

export interface StrikeRateProposal {
  id: string;
  type: StrikeRateProposalType;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  targetYear?: string;
  monthIndex?: number;
  strikeReportId?: string;
  strikeReportNumber?: string;
  proposedPayload: {
    arrivals?: number;
    departures?: number;
    totalMovements?: number;
    source?: string;
    damageStatus?: StrikeDamageCategory;
    damageConfirmationSource?: DamageConfirmationSource;
    damageConfirmationDate?: string;
    damageConfirmationNote?: string;
    strikeCost?: StrikeCostBreakdown;
  };
  previousSummary: string;
  proposedSummary: string;
  reason: string;
  submittedByUid: string;
  submittedByName: string;
  submittedByRole: string;
  submittedAt: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  reviewNote?: string;
}




