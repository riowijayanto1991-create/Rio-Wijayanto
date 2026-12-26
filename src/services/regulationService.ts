import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isFirestoreQuotaError,
  OperationType
} from '../lib/firebase';
import {
  RegulationAuditEntry,
  RegulationChunk,
  RegulationDoc,
  RegulationLibraryConfig,
  RegulationModuleTag,
  RegulationRevisionEntry,
  RegulationStatus,
  RegulationType,
  RegulationQaResponse
} from '../types/regulations';
import { cloneDefaultRegulationsSeed } from '../config/defaultRegulationsSeed';
import { authFetch, isJsonApiResponse, parseApiErrorMessage } from '../utils/apiClient';
import { recordAuditEvent } from './auditService';

const REGULATIONS_COLLECTION = 'regulations';
const REGULATION_CHUNKS_COLLECTION = 'regulation_chunks';
const REGULATION_AUDIT_COLLECTION = 'regulation_audit_logs';
const WHMS_SETTINGS_COLLECTION = 'whms_settings';
const REGULATION_CONFIG_DOC_ID = 'regulation_library_config';

const CACHE_KEY_DOCS = 'whms_cache_regulations_v1';
const CACHE_KEY_CONFIG = 'whms_cache_regulation_config_v1';
const CACHE_KEY_AUDIT = 'whms_cache_regulation_audit_v1';

export const DEFAULT_REGULATION_LIBRARY_CONFIG: RegulationLibraryConfig = {
  id: REGULATION_CONFIG_DOC_ID,
  staleVerificationMonths: 12,
  updatedAt: new Date(0).toISOString(),
  updatedBy: 'Sistem'
};

export interface RegulationActor {
  uid?: string;
  email?: string;
  fullName?: string;
  role?: string;
}

export interface RegulationSearchResponse {
  query: string;
  totalChunkHits: number;
  chunkHits: Array<RegulationChunk & { score: number; matchedTerms: string[] }>;
  catalogHits: Array<{
    id: string;
    judulResmi: string;
    nomor: string;
    tahun: string;
    edisiAmandemen: string;
    jenis: RegulationType;
    status: RegulationStatus;
    textStatus: 'Belum diunggah' | 'Tersedia';
    explicitDocMatch: boolean;
  }>;
}

function sanitizeForFirestore(obj: any): any {
  if (obj === undefined) return null;
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    return obj.filter((item) => item !== undefined).map(sanitizeForFirestore);
  }
  const clean: Record<string, any> = {};
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (val !== undefined) {
      clean[key] = sanitizeForFirestore(val);
    }
  }
  return clean;
}

function readCachedRegulations(): RegulationDoc[] | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY_DOCS);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RegulationDoc[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedRegulations(docs: RegulationDoc[]) {
  try {
    localStorage.setItem(CACHE_KEY_DOCS, JSON.stringify(docs));
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedRegulationLibraryConfig(): RegulationLibraryConfig {
  try {
    const raw = localStorage.getItem(CACHE_KEY_CONFIG);
    if (raw) {
      const parsed = JSON.parse(raw) as RegulationLibraryConfig;
      if (parsed && typeof parsed.staleVerificationMonths === 'number') {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_REGULATION_LIBRARY_CONFIG };
}

function writeCachedRegulationLibraryConfig(cfg: RegulationLibraryConfig) {
  try {
    localStorage.setItem(CACHE_KEY_CONFIG, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function sortRegulations(docs: RegulationDoc[]): RegulationDoc[] {
  const order: Record<RegulationType, number> = {
    Internasional: 1,
    Nasional: 2,
    Internal: 3
  };
  return [...docs].sort((a, b) => {
    const typeDiff = (order[a.jenis] || 9) - (order[b.jenis] || 9);
    if (typeDiff !== 0) return typeDiff;
    return a.judulResmi.localeCompare(b.judulResmi, 'id');
  });
}

export function isRegulationVerificationStale(
  reg: Pick<RegulationDoc, 'status' | 'tanggalVerifikasi'>,
  staleMonths = 12
): boolean {
  if (!reg.tanggalVerifikasi || reg.status === 'Perlu dicek') return false;
  const verifiedMs = new Date(reg.tanggalVerifikasi).getTime();
  if (!Number.isFinite(verifiedMs)) return false;
  const diffDays = (Date.now() - verifiedMs) / (1000 * 60 * 60 * 24);
  return diffDays > Math.max(1, staleMonths) * 30.4375;
}

function buildAuditDocId(prefix = 'regaud'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function resolveActor(actor?: RegulationActor) {
  const fbUser = auth.currentUser;
  return {
    uid: actor?.uid || fbUser?.uid || 'system',
    email: (actor?.email || fbUser?.email || 'system@whu.local').toLowerCase(),
    name: actor?.fullName || fbUser?.displayName || actor?.email || 'Petugas WHU',
    role: actor?.role || 'Admin'
  };
}

export async function recordRegulationAuditEntry(params: {
  regId: string;
  regTitle: string;
  action: RegulationAuditEntry['action'];
  details: string;
  actor?: RegulationActor;
}) {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.email) return;

  const actor = resolveActor(params.actor);
  const id = buildAuditDocId();
  const payload: RegulationAuditEntry = {
    id,
    regId: String(params.regId || 'catalog').slice(0, 128),
    regTitle: String(params.regTitle || 'Pustaka Regulasi').slice(0, 500),
    action: params.action,
    actorUid: fbUser.uid,
    actorEmail: fbUser.email.toLowerCase(),
    actorName: String(actor.name || fbUser.email).slice(0, 160),
    actorRole: String(actor.role || 'Staff').slice(0, 64),
    details: String(params.details || '').slice(0, 1500),
    timestamp: new Date().toISOString()
  };

  try {
    await setDoc(doc(db, REGULATION_AUDIT_COLLECTION, id), sanitizeForFirestore(payload));
  } catch (err) {
    if (!isFirestoreQuotaError(err)) {
      console.warn('Notice saving regulation audit log:', err);
    }
  }

  void recordAuditEvent({
    action: params.action,
    entityType: 'RegulationDoc',
    entityId: payload.regId,
    details: `${payload.regTitle}: ${payload.details}`,
    actorRole: payload.actorRole,
    result: 'SUCCESS'
  });
}

export function subscribeToRegulations(
  onUpdate: (docs: RegulationDoc[], fromFirestore: boolean) => void,
  onError?: (err: Error) => void
) {
  const cached = readCachedRegulations();
  if (cached) {
    onUpdate(sortRegulations(cached), false);
  } else {
    onUpdate(sortRegulations(cloneDefaultRegulationsSeed()), false);
  }

  const colRef = collection(db, REGULATIONS_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const items: RegulationDoc[] = [];
      snapshot.forEach((docSnap) => {
        items.push(docSnap.data() as RegulationDoc);
      });
      if (items.length > 0) {
        const sorted = sortRegulations(items);
        writeCachedRegulations(sorted);
        onUpdate(sorted, true);
      } else {
        onUpdate(sortRegulations(cloneDefaultRegulationsSeed()), true);
      }
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export function subscribeToRegulationAuditLogs(
  onUpdate: (logs: RegulationAuditEntry[]) => void,
  onError?: (err: Error) => void
) {
  try {
    const raw = localStorage.getItem(CACHE_KEY_AUDIT);
    if (raw) {
      const parsed = JSON.parse(raw) as RegulationAuditEntry[];
      if (Array.isArray(parsed)) onUpdate(parsed);
    }
  } catch {
    // ignore
  }

  const qRef = query(
    collection(db, REGULATION_AUDIT_COLLECTION),
    orderBy('timestamp', 'desc'),
    limit(200)
  );

  return onSnapshot(
    qRef,
    (snapshot) => {
      const logs: RegulationAuditEntry[] = [];
      snapshot.forEach((d) => logs.push(d.data() as RegulationAuditEntry));
      try {
        localStorage.setItem(CACHE_KEY_AUDIT, JSON.stringify(logs));
      } catch {
        // ignore
      }
      onUpdate(logs);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export function subscribeToRegulationLibraryConfig(
  onUpdate: (cfg: RegulationLibraryConfig) => void
) {
  onUpdate(getCachedRegulationLibraryConfig());
  const ref = doc(db, WHMS_SETTINGS_COLLECTION, REGULATION_CONFIG_DOC_ID);
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as RegulationLibraryConfig;
        if (typeof data.staleVerificationMonths === 'number') {
          writeCachedRegulationLibraryConfig(data);
          onUpdate(data);
        }
      }
    },
    () => {
      // ignore permission/offline fallback
    }
  );
}

export async function saveRegulationLibraryConfig(
  staleVerificationMonths: number,
  actor?: RegulationActor
): Promise<RegulationLibraryConfig> {
  const cleanMonths = Math.max(1, Math.min(120, Math.round(Number(staleVerificationMonths) || 12)));
  const resolved = resolveActor(actor);
  const cfg: RegulationLibraryConfig = {
    id: REGULATION_CONFIG_DOC_ID,
    staleVerificationMonths: cleanMonths,
    updatedAt: new Date().toISOString(),
    updatedBy: resolved.name
  };

  try {
    await setDoc(doc(db, WHMS_SETTINGS_COLLECTION, REGULATION_CONFIG_DOC_ID), sanitizeForFirestore(cfg));
    writeCachedRegulationLibraryConfig(cfg);
    await recordRegulationAuditEntry({
      regId: REGULATION_CONFIG_DOC_ID,
      regTitle: 'Konfigurasi Kedaluwarsa Verifikasi Regulasi',
      action: 'UPDATE_CONFIG',
      details: `Batas umur verifikasi regulasi diatur menjadi ${cleanMonths} bulan.`,
      actor
    });
    return cfg;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${WHMS_SETTINGS_COLLECTION}/${REGULATION_CONFIG_DOC_ID}`);
    throw err;
  }
}

export async function seedInitialRegulationsIfMissing(
  existingDocs: RegulationDoc[],
  actor?: RegulationActor
): Promise<number> {
  const seed = cloneDefaultRegulationsSeed();
  const existingIds = new Set(existingDocs.map((d) => d.id));
  const toInsert = seed.filter((item) => !existingIds.has(item.id));
  if (toInsert.length === 0) return 0;

  try {
    const batch = writeBatch(db);
    for (const item of toInsert) {
      batch.set(doc(db, REGULATIONS_COLLECTION, item.id), sanitizeForFirestore(item));
    }
    await batch.commit();

    await recordRegulationAuditEntry({
      regId: 'catalog_seed',
      regTitle: 'Katalog Awal Pustaka Regulasi (25 Dokumen)',
      action: 'SEED_CATALOG',
      details: `Menambahkan ${toInsert.length} entri katalog awal dengan status Perlu dicek.`,
      actor
    });
    return toInsert.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, REGULATIONS_COLLECTION);
    throw err;
  }
}

function normalizeRegulationDocPayload(
  input: Partial<RegulationDoc> & { id: string; judulResmi: string },
  existing: RegulationDoc | undefined,
  actor: RegulationActor,
  action: RegulationRevisionEntry['action'],
  summary: string
): RegulationDoc {
  const nowIso = new Date().toISOString();
  const resolved = resolveActor(actor);
  const revEntry: RegulationRevisionEntry = {
    id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    editedAt: nowIso,
    editedBy: resolved.name,
    editedByEmail: resolved.email,
    action,
    summary: summary.slice(0, 500)
  };
  const prevHistory = Array.isArray(existing?.revisionHistory) ? existing!.revisionHistory : [];
  const nextHistory = [revEntry, ...prevHistory].slice(0, 100);

  return {
    id: input.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120),
    jenis: input.jenis || existing?.jenis || 'Nasional',
    judulResmi: String(input.judulResmi || existing?.judulResmi || 'Dokumen Regulasi').trim().slice(0, 500),
    nomor: String(input.nomor || existing?.nomor || '-').trim().slice(0, 160) || '-',
    tahun: String(input.tahun || existing?.tahun || '-').trim().slice(0, 64) || '-',
    edisiAmandemen: String(input.edisiAmandemen || existing?.edisiAmandemen || '-').trim().slice(0, 400) || '-',
    penerbit: String(input.penerbit || existing?.penerbit || '-').trim().slice(0, 300) || '-',
    relevansi: (input.relevansi && input.relevansi.length > 0
      ? input.relevansi
      : existing?.relevansi && existing.relevansi.length > 0
      ? existing.relevansi
      : ['umum']) as RegulationModuleTag[],
    status: input.status || existing?.status || 'Perlu dicek',
    digantikanOleh: (input.digantikanOleh ?? existing?.digantikanOleh ?? '').slice(0, 500),
    digantikanOlehId: (input.digantikanOlehId ?? existing?.digantikanOlehId ?? '').slice(0, 128),
    tautanSumberResmi: (input.tautanSumberResmi ?? existing?.tautanSumberResmi ?? '').slice(0, 600),
    berkasPdf: input.berkasPdf !== undefined ? input.berkasPdf : existing?.berkasPdf ?? null,
    hashBerkas: (input.hashBerkas ?? existing?.hashBerkas ?? '').slice(0, 128),
    pengunggah: (input.pengunggah ?? existing?.pengunggah ?? '').slice(0, 160),
    diverifikasiOleh: (input.diverifikasiOleh ?? existing?.diverifikasiOleh ?? '').slice(0, 160),
    tanggalVerifikasi: (input.tanggalVerifikasi ?? existing?.tanggalVerifikasi ?? '').slice(0, 64),
    catatan: (input.catatan ?? existing?.catatan ?? '').slice(0, 2000),
    isLicensedDoc:
      input.isLicensedDoc !== undefined
        ? Boolean(input.isLicensedDoc)
        : existing?.isLicensedDoc ?? (input.jenis === 'Internasional'),
    textStatus: input.textStatus || existing?.textStatus || 'Belum diunggah',
    textQuality: input.textQuality || existing?.textQuality || 'Belum ada teks',
    totalPages: input.totalPages ?? existing?.totalPages ?? 0,
    totalChunks: input.totalChunks ?? existing?.totalChunks ?? 0,
    revisionHistory: nextHistory,
    createdAt: existing?.createdAt || input.createdAt || nowIso,
    updatedAt: nowIso,
    updatedBy: resolved.name.slice(0, 160)
  };
}

export async function saveRegulationMetadata(params: {
  docInput: Partial<RegulationDoc> & { judulResmi: string };
  existingDoc?: RegulationDoc;
  summary?: string;
  actor?: RegulationActor;
}): Promise<RegulationDoc> {
  const isNew = !params.existingDoc;
  const generatedId =
    params.docInput.id ||
    params.existingDoc?.id ||
    `reg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const payload = normalizeRegulationDocPayload(
    { ...params.docInput, id: generatedId },
    params.existingDoc,
    params.actor || {},
    isNew ? 'CREATE' : 'UPDATE_METADATA',
    params.summary || (isNew ? 'Membuat entri katalog regulasi baru.' : 'Memperbarui metadata regulasi.')
  );

  try {
    await setDoc(doc(db, REGULATIONS_COLLECTION, payload.id), sanitizeForFirestore(payload));
    await recordRegulationAuditEntry({
      regId: payload.id,
      regTitle: payload.judulResmi,
      action: isNew ? 'CREATE_REGULATION' : 'UPDATE_REGULATION',
      details: params.summary || (isNew ? 'Entri regulasi ditambahkan.' : 'Metadata regulasi diperbarui.'),
      actor: params.actor
    });
    return payload;
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `${REGULATIONS_COLLECTION}/${payload.id}`);
    throw err;
  }
}

export async function verifyRegulationDoc(params: {
  reg: RegulationDoc;
  status: RegulationStatus;
  catatan?: string;
  digantikanOleh?: string;
  digantikanOlehId?: string;
  actor?: RegulationActor;
}): Promise<RegulationDoc> {
  const resolved = resolveActor(params.actor);
  const nowIso = new Date().toISOString();
  const isClearingVerification = params.status === 'Perlu dicek';

  const summary = isClearingVerification
    ? `Status dikembalikan ke "Perlu dicek" (${params.catatan || 'tanpa catatan'}).`
    : `Diverifikasi oleh ${resolved.name} dengan status "${params.status}".`;

  const updated = normalizeRegulationDocPayload(
    {
      ...params.reg,
      status: params.status,
      catatan: params.catatan !== undefined ? params.catatan : params.reg.catatan,
      digantikanOleh: params.digantikanOleh !== undefined ? params.digantikanOleh : params.reg.digantikanOleh,
      digantikanOlehId: params.digantikanOlehId !== undefined ? params.digantikanOlehId : params.reg.digantikanOlehId,
      diverifikasiOleh: isClearingVerification ? '' : resolved.name,
      tanggalVerifikasi: isClearingVerification ? '' : nowIso
    },
    params.reg,
    params.actor || {},
    'VERIFY',
    summary
  );

  try {
    await setDoc(doc(db, REGULATIONS_COLLECTION, updated.id), sanitizeForFirestore(updated));

    // Also keep status synchronized on indexed chunks if any
    const chunkSnap = await getDocs(
      query(collection(db, REGULATION_CHUNKS_COLLECTION), where('regId', '==', updated.id))
    );
    if (!chunkSnap.empty) {
      let batch = writeBatch(db);
      let count = 0;
      for (const chunkDoc of chunkSnap.docs) {
        batch.set(chunkDoc.ref, { status: updated.status }, { merge: true });
        count++;
        if (count >= 400) {
          await batch.commit();
          batch = writeBatch(db);
          count = 0;
        }
      }
      if (count > 0) await batch.commit();
    }

    await recordRegulationAuditEntry({
      regId: updated.id,
      regTitle: updated.judulResmi,
      action: 'VERIFY_REGULATION',
      details: summary,
      actor: params.actor
    });

    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${REGULATIONS_COLLECTION}/${updated.id}`);
    throw err;
  }
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca berkas PDF dari perangkat.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}

async function deleteChunksForRegulation(regId: string): Promise<number> {
  const qSnap = await getDocs(
    query(collection(db, REGULATION_CHUNKS_COLLECTION), where('regId', '==', regId))
  );
  if (qSnap.empty) return 0;

  let batch = writeBatch(db);
  let count = 0;
  let totalDeleted = 0;

  for (const d of qSnap.docs) {
    batch.delete(d.ref);
    count++;
    totalDeleted++;
    if (count >= 400) {
      await batch.commit();
      batch = writeBatch(db);
      count = 0;
    }
  }
  if (count > 0) {
    await batch.commit();
  }
  return totalDeleted;
}

export async function uploadAndProcessRegulationPdf(params: {
  reg: RegulationDoc;
  file: File;
  allowOcrFallback?: boolean;
  allRegulations?: RegulationDoc[];
  actor?: RegulationActor;
  onProgress?: (stage: string) => void;
}): Promise<{
  updatedDoc: RegulationDoc;
  duplicateWith?: RegulationDoc | null;
  totalPages: number;
  totalChunks: number;
  textQuality: string;
}> {
  const { reg, file, allowOcrFallback = true, allRegulations = [], actor, onProgress } = params;

  onProgress?.('Membaca berkas PDF...');
  const base64 = await fileToBase64(file);

  onProgress?.('Mengekstrak teks per halaman & mengindeks pasal (termasuk OCR bila PDF pindai)...');
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 120_000) : undefined;

  let processed: {
    hashBerkas: string;
    totalPages: number;
    textQuality: RegulationDoc['textQuality'];
    chunks: RegulationChunk[];
    berkasPdf: RegulationDoc['berkasPdf'];
  };

  try {
    const res = await authFetch('/api/regulations/process-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller?.signal,
      body: JSON.stringify({
        reg: {
          id: reg.id,
          judulResmi: reg.judulResmi,
          nomor: reg.nomor,
          tahun: reg.tahun,
          edisiAmandemen: reg.edisiAmandemen,
          jenis: reg.jenis,
          relevansi: reg.relevansi,
          status: reg.status,
          isLicensedDoc: reg.isLicensedDoc
        },
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        fileBase64: base64,
        allowOcrFallback
      })
    });

    if (!res.ok || !isJsonApiResponse(res)) {
      const parsedErr = await parseApiErrorMessage(res, 'PDF_PROCESS_FAILED');
      throw new Error(parsedErr.message || 'Gagal mengekstrak teks PDF.');
    }

    processed = await res.json();
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }

  const duplicateWith =
    allRegulations.find((r) => r.id !== reg.id && r.hashBerkas && r.hashBerkas === processed.hashBerkas) || null;

  onProgress?.(`Menyimpan ${processed.chunks.length} potongan teks terindeks ke Firestore...`);
  await deleteChunksForRegulation(reg.id);

  // Batch write new chunks to Firestore
  const chunks = Array.isArray(processed.chunks) ? processed.chunks : [];
  let batch = writeBatch(db);
  let count = 0;
  for (const chunk of chunks) {
    const sanitizedChunk: RegulationChunk = {
      ...chunk,
      text: String(chunk.text || '').slice(0, 15900),
      charCount: Math.max(1, Math.min(15900, String(chunk.text || '').length))
    };
    batch.set(doc(db, REGULATION_CHUNKS_COLLECTION, sanitizedChunk.id), sanitizeForFirestore(sanitizedChunk));
    count++;
    if (count >= 350) {
      await batch.commit();
      batch = writeBatch(db);
      count = 0;
    }
  }
  if (count > 0) {
    await batch.commit();
  }

  const resolved = resolveActor(actor);
  const hasChunks = chunks.length > 0;
  const updatedDoc = normalizeRegulationDocPayload(
    {
      ...reg,
      berkasPdf: processed.berkasPdf,
      hashBerkas: processed.hashBerkas,
      pengunggah: resolved.name,
      textStatus: hasChunks ? 'Tersedia' : 'Belum diunggah',
      textQuality: processed.textQuality || 'Belum ada teks',
      totalPages: processed.totalPages || 0,
      totalChunks: chunks.length
    },
    reg,
    actor || {},
    'UPLOAD_PDF',
    `Mengunggah PDF "${file.name}" (${processed.totalPages} halaman, ${chunks.length} indeks pasal/bagian, kualitas: ${processed.textQuality}).`
  );

  await setDoc(doc(db, REGULATIONS_COLLECTION, updatedDoc.id), sanitizeForFirestore(updatedDoc));

  await recordRegulationAuditEntry({
    regId: updatedDoc.id,
    regTitle: updatedDoc.judulResmi,
    action: 'UPLOAD_PDF_EXTRACTED',
    details: `PDF ${file.name} diproses (SHA-256: ${processed.hashBerkas.slice(0, 16)}..., ${processed.totalPages} hal, ${chunks.length} chunk, ${processed.textQuality}).`,
    actor
  });

  return {
    updatedDoc,
    duplicateWith,
    totalPages: processed.totalPages,
    totalChunks: chunks.length,
    textQuality: processed.textQuality || 'Teks Native'
  };
}

export async function deleteRegulationDoc(reg: RegulationDoc, actor?: RegulationActor): Promise<void> {
  try {
    await deleteChunksForRegulation(reg.id);
    await deleteDoc(doc(db, REGULATIONS_COLLECTION, reg.id));
    await recordRegulationAuditEntry({
      regId: reg.id,
      regTitle: reg.judulResmi,
      action: 'DELETE_REGULATION',
      details: `Dokumen regulasi dan indeks halamannya dihapus dari Pustaka Regulasi.`,
      actor
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${REGULATIONS_COLLECTION}/${reg.id}`);
    throw err;
  }
}

export async function fetchRegulationChunksForDoc(regId: string): Promise<RegulationChunk[]> {
  try {
    const qSnap = await getDocs(
      query(collection(db, REGULATION_CHUNKS_COLLECTION), where('regId', '==', regId))
    );
    const items: RegulationChunk[] = [];
    qSnap.forEach((d) => items.push(d.data() as RegulationChunk));
    return items.sort((a, b) => {
      if (a.pageNumber !== b.pageNumber) return a.pageNumber - b.pageNumber;
      return a.chunkIndex - b.chunkIndex;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, REGULATION_CHUNKS_COLLECTION);
    return [];
  }
}

export interface RegulationFilterInput {
  jenis?: RegulationType | 'ALL';
  relevansi?: RegulationModuleTag | 'ALL';
  status?: RegulationStatus | 'ALL';
  regIds?: string[];
}

function filterDocsForQuery(docs: RegulationDoc[], filters?: RegulationFilterInput): RegulationDoc[] {
  if (!filters) return docs;
  return docs.filter((d) => {
    if (filters.jenis && filters.jenis !== 'ALL' && d.jenis !== filters.jenis) return false;
    if (filters.status && filters.status !== 'ALL' && d.status !== filters.status) return false;
    if (filters.relevansi && filters.relevansi !== 'ALL' && !(d.relevansi || []).includes(filters.relevansi)) {
      return false;
    }
    if (filters.regIds && filters.regIds.length > 0 && !filters.regIds.includes(d.id)) return false;
    return true;
  });
}

export async function loadRegulationsAndChunksForClient(params?: {
  explicitRegulations?: RegulationDoc[];
  explicitChunks?: RegulationChunk[];
  explicitStaleMonths?: number;
  filters?: RegulationFilterInput;
}): Promise<{
  regulations: RegulationDoc[];
  chunks: RegulationChunk[];
  staleVerificationMonths: number;
}> {
  let regulations: RegulationDoc[] = [];
  if (Array.isArray(params?.explicitRegulations) && params.explicitRegulations.length > 0) {
    regulations = params.explicitRegulations;
  } else {
    try {
      const regSnap = await getDocs(query(collection(db, REGULATIONS_COLLECTION), limit(250)));
      const fromFs: RegulationDoc[] = [];
      regSnap.forEach((d) => fromFs.push(d.data() as RegulationDoc));
      if (fromFs.length > 0) {
        regulations = sortRegulations(fromFs);
        writeCachedRegulations(regulations);
      }
    } catch {
      // Fallback safely to cached/default seed when offline or rules/quota restricted
    }
    if (regulations.length === 0) {
      regulations = sortRegulations(readCachedRegulations() || cloneDefaultRegulationsSeed());
    }
  }

  let chunks: RegulationChunk[] = [];
  if (Array.isArray(params?.explicitChunks)) {
    chunks = params.explicitChunks;
  } else {
    const matchedDocs = filterDocsForQuery(regulations, params?.filters);
    const matchedIds = new Set(matchedDocs.map((d) => d.id));
    try {
      const chunkSnap = await getDocs(query(collection(db, REGULATION_CHUNKS_COLLECTION), limit(600)));
      chunkSnap.forEach((d) => {
        const chunk = d.data() as RegulationChunk;
        if (!matchedIds.size || matchedIds.has(chunk.regId)) {
          // Strip optional large embedding vectors if present before sending over HTTP
          const { embedding: _dropEmbedding, ...compact } = chunk as RegulationChunk & { embedding?: unknown };
          chunks.push(compact as RegulationChunk);
        }
      });
    } catch {
      // Graceful fallback: unuploaded catalog & NOT_FOUND gates still evaluate accurately
      chunks = [];
    }
  }

  const staleVerificationMonths =
    typeof params?.explicitStaleMonths === 'number' && Number.isFinite(params.explicitStaleMonths)
      ? Math.max(1, Math.round(params.explicitStaleMonths))
      : getCachedRegulationLibraryConfig().staleVerificationMonths || DEFAULT_REGULATION_LIBRARY_CONFIG.staleVerificationMonths;

  return { regulations, chunks, staleVerificationMonths };
}

export async function searchRegulationsApi(params: {
  query: string;
  filters?: RegulationFilterInput;
  regulations?: RegulationDoc[];
  chunks?: RegulationChunk[];
}): Promise<RegulationSearchResponse> {
  const { regulations, chunks } = await loadRegulationsAndChunksForClient({
    explicitRegulations: params.regulations,
    explicitChunks: params.chunks,
    filters: params.filters
  });

  const res = await authFetch('/api/regulations/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: params.query,
      filters: params.filters,
      regulations,
      chunks
    })
  });
  if (!res.ok || !isJsonApiResponse(res)) {
    const parsedErr = await parseApiErrorMessage(res, 'REGULATIONS_SEARCH_FAILED');
    throw new Error(parsedErr.message || 'Pencarian Pustaka Regulasi gagal.');
  }
  return res.json();
}

export async function askRegulationApi(params: {
  question: string;
  filters?: RegulationFilterInput;
  regulations?: RegulationDoc[];
  chunks?: RegulationChunk[];
  staleVerificationMonths?: number;
  actor?: RegulationActor;
}): Promise<RegulationQaResponse> {
  const { regulations, chunks, staleVerificationMonths } = await loadRegulationsAndChunksForClient({
    explicitRegulations: params.regulations,
    explicitChunks: params.chunks,
    explicitStaleMonths: params.staleVerificationMonths,
    filters: params.filters
  });

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 55_000) : undefined;

  let data: RegulationQaResponse;
  try {
    const res = await authFetch('/api/regulations/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller?.signal,
      body: JSON.stringify({
        question: params.question,
        filters: params.filters,
        regulations,
        chunks,
        staleVerificationMonths
      })
    });
    if (!res.ok || !isJsonApiResponse(res)) {
      const parsedErr = await parseApiErrorMessage(res, 'REGULATIONS_QA_FAILED');
      throw new Error(parsedErr.message || 'Gagal menghubungi layanan Tanya Regulasi.');
    }
    data = (await res.json()) as RegulationQaResponse;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }

  // Non-blocking audit trail for every Q&A query
  void recordRegulationAuditEntry({
    regId: data.citations[0]?.regId || 'qa_query',
    regTitle: data.citations[0]?.judulResmi || 'Tanya Regulasi AI',
    action: 'AI_QA_QUERY',
    details: `Pertanyaan: "${params.question.slice(0, 140)}" -> Hasil: ${data.outcome} (${data.citations.length} sitasi).`,
    actor: params.actor
  });

  return data;
}
