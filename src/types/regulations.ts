export type RegulationType = 'Nasional' | 'Internasional' | 'Internal';

export type RegulationModuleTag =
  | 'WOR'
  | 'WHR'
  | 'WSR'
  | 'Strike Rate'
  | 'Zona'
  | 'KKOP'
  | 'SOP'
  | 'umum';

export type RegulationStatus = 'Berlaku' | 'Diubah' | 'Dicabut' | 'Perlu dicek';

export type RegulationTextStatus = 'Belum diunggah' | 'Tersedia';

export type RegulationTextQuality =
  | 'Belum ada teks'
  | 'Teks Native'
  | 'OCR Pindai (Perlu Cek)'
  | 'Campuran Teks & OCR';

export interface RegulationPdfMeta {
  fileName: string;
  fileSize: number;
  mimeType: string;
  uploadedAt: string;
  storageMode: 'indexed_chunks_only' | 'protected_inline';
  totalPages: number;
}

export interface RegulationRevisionEntry {
  id: string;
  editedAt: string;
  editedBy: string;
  editedByEmail: string;
  action: 'CREATE' | 'UPDATE_METADATA' | 'UPLOAD_PDF' | 'VERIFY' | 'STATUS_CHANGE' | 'SEED';
  summary: string;
}

export interface RegulationDoc {
  id: string;
  jenis: RegulationType;
  judulResmi: string;
  nomor: string;
  tahun: string;
  edisiAmandemen: string;
  penerbit: string;
  relevansi: RegulationModuleTag[];
  status: RegulationStatus;
  digantikanOleh?: string;
  digantikanOlehId?: string;
  tautanSumberResmi?: string;
  berkasPdf?: RegulationPdfMeta | null;
  hashBerkas?: string;
  pengunggah?: string;
  diverifikasiOleh?: string;
  tanggalVerifikasi?: string;
  catatan?: string;
  isLicensedDoc?: boolean;
  textStatus: RegulationTextStatus;
  textQuality?: RegulationTextQuality;
  totalPages?: number;
  totalChunks?: number;
  revisionHistory?: RegulationRevisionEntry[];
  createdAt: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface RegulationChunk {
  id: string;
  regId: string;
  judulResmi: string;
  nomor: string;
  tahun: string;
  edisiAmandemen: string;
  jenis: RegulationType;
  relevansi: RegulationModuleTag[];
  status: RegulationStatus;
  pageNumber: number;
  chunkIndex: number;
  sectionTitle: string;
  clauseRefs: string[];
  text: string;
  charCount: number;
  textQuality: RegulationTextQuality;
  isLicensedDoc?: boolean;
  embedding?: number[];
  createdAt: string;
}

export interface RegulationAuditEntry {
  id: string;
  regId: string;
  regTitle: string;
  action:
    | 'SEED_CATALOG'
    | 'CREATE_REGULATION'
    | 'UPDATE_REGULATION'
    | 'VERIFY_REGULATION'
    | 'UPLOAD_PDF_EXTRACTED'
    | 'DELETE_REGULATION'
    | 'UPDATE_CONFIG'
    | 'AI_QA_QUERY';
  actorUid: string;
  actorEmail: string;
  actorName: string;
  actorRole: string;
  details: string;
  timestamp: string;
}

export interface RegulationLibraryConfig {
  id: string;
  staleVerificationMonths: number;
  updatedAt: string;
  updatedBy: string;
}

export interface SelectedRegulationRef {
  regId: string;
  judulResmi: string;
  nomor: string;
  tahun: string;
  edisiAmandemen: string;
  jenis: RegulationType;
  status: RegulationStatus;
  tautanSumberResmi?: string;
  catatan?: string;
  tanggalVerifikasi?: string;
}

export interface RegulationCitation {
  regId: string;
  judulResmi: string;
  nomor: string;
  tahun: string;
  edisiAmandemen: string;
  babPasal?: string;
  halaman: number;
  status: RegulationStatus;
  diverifikasiLabel: string;
  quoteSnippet?: string;
  isStaleVerification?: boolean;
}

export interface RegulationWarningItem {
  regId: string;
  judulResmi: string;
  reason: 'PERLU_DICEK' | 'DIUBAH' | 'DICABUT' | 'KADALUWARSA_VERIFIKASI';
  message: string;
}

export interface RegulationConflictItem {
  topic: string;
  sourceA: string;
  positionA: string;
  sourceB: string;
  positionB: string;
}

export interface RegulationQaResponse {
  answer: string;
  outcome: 'GROUNDED' | 'UNUPLOADED_TEXT' | 'NOT_FOUND' | 'CONFLICT_DETECTED';
  warnings: RegulationWarningItem[];
  citations: RegulationCitation[];
  conflicts?: RegulationConflictItem[];
  disclaimer: string;
  modelUsed?: string;
  matchedCatalogOnlyTitles?: string[];
}
