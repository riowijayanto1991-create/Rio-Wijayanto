import fs from 'node:fs';
import path from 'node:path';
import { Router, Response } from 'express';
import {
  AuthenticatedRequest,
  checkAiQuotaMiddleware,
  requireAirportScope,
  requireAuth,
  requireRole
} from '../security/authMiddleware';
import { securityDb } from '../security/securityDb';
import {
  answerRegulationQuestion,
  DEFAULT_STALE_VERIFICATION_MONTHS,
  findMatchedCatalogDocs,
  processRegulationPdfBuffer,
  RegulationSearchFilters,
  searchRegulationChunksLocal
} from '../services/regulationLibraryService';
import type {
  RegulationChunk,
  RegulationDoc,
  RegulationModuleTag,
  RegulationStatus,
  RegulationType
} from '../../src/types/regulations';

export const regulationRouter = Router();

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
  apiKey?: string;
}

function loadFirebaseCfg(): { projectId: string; databaseId: string; apiKey: string } {
  let fileCfg: FirebaseAppletConfig = {};
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      fileCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as FirebaseAppletConfig;
    }
  } catch {
    // ignore
  }
  return {
    projectId: process.env.FIREBASE_PROJECT_ID || fileCfg.projectId || 'gen-lang-client-0851698766',
    databaseId:
      process.env.FIRESTORE_DATABASE_ID ||
      fileCfg.firestoreDatabaseId ||
      'ai-studio-sistempelaporanw-a03a34dc-5bf0-4354-9968-3a917c84fafc',
    apiKey: process.env.FIREBASE_API_KEY || fileCfg.apiKey || ''
  };
}

function decodeFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return String(val.stringValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('arrayValue' in val) {
    const arr = val.arrayValue?.values;
    return Array.isArray(arr) ? arr.map(decodeFirestoreValue) : [];
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeFirestoreDoc(docObj: { name?: string; fields?: Record<string, any> }): Record<string, any> {
  const out: Record<string, any> = {};
  if (docObj.fields) {
    for (const [k, v] of Object.entries(docObj.fields)) {
      out[k] = decodeFirestoreValue(v);
    }
  }
  if (!out.id && docObj.name) {
    const parts = docObj.name.split('/');
    out.id = parts[parts.length - 1];
  }
  return out;
}

async function fetchFirestoreCollectionWithBearer<T>(
  collectionName: string,
  bearerToken: string
): Promise<T[]> {
  const cfg = loadFirebaseCfg();
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.databaseId)}/documents/${encodeURIComponent(collectionName)}`;

  const items: T[] = [];
  let pageToken = '';

  for (let page = 0; page < 12; page++) {
    const qs = new URLSearchParams({ pageSize: '300' });
    if (pageToken) qs.set('pageToken', pageToken);
    if (cfg.apiKey) qs.set('key', cfg.apiKey);
    const url = `${baseUrl}?${qs.toString()}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const resp = await fetch(url, {
        headers: {
          Authorization: `Bearer ${bearerToken}`,
          Accept: 'application/json'
        },
        signal: controller.signal
      });
      if (!resp.ok) {
        if (resp.status === 404) break;
        const errBody = await resp.text().catch(() => '');
        throw new Error(
          `Firestore REST HTTP ${resp.status} on ${collectionName}${errBody ? `: ${errBody.slice(0, 200)}` : ''}`
        );
      }
      const json = (await resp.json()) as {
        documents?: Array<{ name?: string; fields?: Record<string, any> }>;
        nextPageToken?: string;
      };
      if (Array.isArray(json.documents)) {
        for (const d of json.documents) {
          items.push(decodeFirestoreDoc(d) as T);
        }
      }
      if (!json.nextPageToken) break;
      pageToken = json.nextPageToken;
    } finally {
      clearTimeout(timer);
    }
  }

  return items;
}

async function fetchStaleVerificationMonthsWithBearer(bearerToken: string): Promise<number> {
  const cfg = loadFirebaseCfg();
  const qs = cfg.apiKey ? `?key=${encodeURIComponent(cfg.apiKey)}` : '';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.databaseId)}/documents/whms_settings/regulation_library_config${qs}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(url, {
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        Accept: 'application/json'
      },
      signal: controller.signal
    });
    if (!resp.ok) return DEFAULT_STALE_VERIFICATION_MONTHS;
    const json = (await resp.json()) as { fields?: Record<string, any> };
    const decoded = decodeFirestoreDoc(json);
    const months = Number(decoded.staleVerificationMonths);
    return Number.isFinite(months) && months >= 1 ? months : DEFAULT_STALE_VERIFICATION_MONTHS;
  } catch {
    return DEFAULT_STALE_VERIFICATION_MONTHS;
  } finally {
    clearTimeout(timer);
  }
}

const VALID_TYPES: RegulationType[] = ['Nasional', 'Internasional', 'Internal'];
const VALID_STATUSES: RegulationStatus[] = ['Berlaku', 'Diubah', 'Dicabut', 'Perlu dicek'];

function sanitizeClientRegulations(raw: unknown): RegulationDoc[] {
  if (!Array.isArray(raw)) return [];
  const out: RegulationDoc[] = [];
  for (const item of raw.slice(0, 500)) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, any>;
    const id = String(r.id || '').trim().slice(0, 128);
    const judulResmi = String(r.judulResmi || '').trim().slice(0, 500);
    if (!id || !judulResmi) continue;
    const jenis: RegulationType = VALID_TYPES.includes(r.jenis) ? r.jenis : 'Nasional';
    const status: RegulationStatus = VALID_STATUSES.includes(r.status) ? r.status : 'Perlu dicek';
    out.push({
      id,
      jenis,
      judulResmi,
      nomor: String(r.nomor || '-').slice(0, 160),
      tahun: String(r.tahun || '-').slice(0, 64),
      edisiAmandemen: String(r.edisiAmandemen || '-').slice(0, 400),
      penerbit: String(r.penerbit || '-').slice(0, 300),
      relevansi: Array.isArray(r.relevansi) ? r.relevansi.slice(0, 12) : ['umum'],
      status,
      digantikanOleh: r.digantikanOleh ? String(r.digantikanOleh).slice(0, 500) : '',
      digantikanOlehId: r.digantikanOlehId ? String(r.digantikanOlehId).slice(0, 128) : '',
      tautanSumberResmi: r.tautanSumberResmi ? String(r.tautanSumberResmi).slice(0, 600) : '',
      berkasPdf: r.berkasPdf && typeof r.berkasPdf === 'object' ? r.berkasPdf : null,
      hashBerkas: r.hashBerkas ? String(r.hashBerkas).slice(0, 128) : '',
      pengunggah: r.pengunggah ? String(r.pengunggah).slice(0, 160) : '',
      diverifikasiOleh: r.diverifikasiOleh ? String(r.diverifikasiOleh).slice(0, 160) : '',
      tanggalVerifikasi: r.tanggalVerifikasi ? String(r.tanggalVerifikasi).slice(0, 64) : '',
      catatan: r.catatan ? String(r.catatan).slice(0, 2000) : '',
      isLicensedDoc: Boolean(r.isLicensedDoc ?? jenis === 'Internasional'),
      textStatus: r.textStatus === 'Tersedia' ? 'Tersedia' : 'Belum diunggah',
      textQuality: r.textQuality || (r.textStatus === 'Tersedia' ? 'Teks Native' : 'Belum ada teks'),
      totalPages: Number.isFinite(Number(r.totalPages)) ? Number(r.totalPages) : 0,
      totalChunks: Number.isFinite(Number(r.totalChunks)) ? Number(r.totalChunks) : 0,
      revisionHistory: [],
      createdAt: String(r.createdAt || new Date(0).toISOString()).slice(0, 64),
      updatedAt: String(r.updatedAt || new Date(0).toISOString()).slice(0, 64)
    });
  }
  return out;
}

function sanitizeClientChunks(raw: unknown): RegulationChunk[] {
  if (!Array.isArray(raw)) return [];
  const out: RegulationChunk[] = [];
  for (const item of raw.slice(0, 1200)) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, any>;
    const id = String(c.id || '').trim().slice(0, 160);
    const regId = String(c.regId || '').trim().slice(0, 128);
    const text = String(c.text || '').slice(0, 16000);
    if (!id || !regId || !text.trim()) continue;
    const jenis: RegulationType = VALID_TYPES.includes(c.jenis) ? c.jenis : 'Nasional';
    const status: RegulationStatus = VALID_STATUSES.includes(c.status) ? c.status : 'Perlu dicek';
    out.push({
      id,
      regId,
      judulResmi: String(c.judulResmi || '').slice(0, 500),
      nomor: String(c.nomor || '-').slice(0, 160),
      tahun: String(c.tahun || '-').slice(0, 64),
      edisiAmandemen: String(c.edisiAmandemen || '-').slice(0, 400),
      jenis,
      relevansi: Array.isArray(c.relevansi) ? c.relevansi.slice(0, 12) : ['umum'],
      status,
      pageNumber: Math.max(1, Math.round(Number(c.pageNumber) || 1)),
      chunkIndex: Math.max(0, Math.round(Number(c.chunkIndex) || 0)),
      sectionTitle: c.sectionTitle ? String(c.sectionTitle).slice(0, 400) : '',
      clauseRefs: Array.isArray(c.clauseRefs)
        ? c.clauseRefs.map((x: any) => String(x || '').slice(0, 120)).filter(Boolean).slice(0, 80)
        : [],
      text,
      charCount: Math.max(1, text.length),
      textQuality: c.textQuality || 'Teks Native',
      isLicensedDoc: Boolean(c.isLicensedDoc ?? jenis === 'Internasional'),
      createdAt: String(c.createdAt || new Date(0).toISOString()).slice(0, 64)
    });
  }
  return out;
}

function parseFilters(raw: any): RegulationSearchFilters {
  const filters: RegulationSearchFilters = {};
  if (raw?.jenis && ['Nasional', 'Internasional', 'Internal', 'ALL'].includes(raw.jenis)) {
    filters.jenis = raw.jenis as RegulationType | 'ALL';
  }
  if (
    raw?.relevansi &&
    ['WOR', 'WHR', 'WSR', 'Strike Rate', 'Zona', 'KKOP', 'SOP', 'umum', 'ALL'].includes(raw.relevansi)
  ) {
    filters.relevansi = raw.relevansi as RegulationModuleTag | 'ALL';
  }
  if (raw?.status && ['Berlaku', 'Diubah', 'Dicabut', 'Perlu dicek', 'ALL'].includes(raw.status)) {
    filters.status = raw.status as RegulationStatus | 'ALL';
  }
  if (Array.isArray(raw?.regIds)) {
    filters.regIds = raw.regIds.map((v: any) => String(v || '').trim()).filter(Boolean);
  }
  return filters;
}

/**
 * GET /api/regulations
 * Lists regulations from Firestore for authenticated users.
 */
regulationRouter.get(
  '/',
  requireAuth,
  requireAirportScope(),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const bearer = req.sessionToken || '';
      if (!bearer) {
        return res.status(401).json({ errorCode: 'AUTH_NOT_AUTHENTICATED', error: 'Autentikasi diperlukan.' });
      }
      const docs = await fetchFirestoreCollectionWithBearer<RegulationDoc>('regulations', bearer);
      const jenis = req.query.jenis ? String(req.query.jenis) : 'ALL';
      const relevansi = req.query.relevansi ? String(req.query.relevansi) : 'ALL';
      const status = req.query.status ? String(req.query.status) : 'ALL';
      const q = req.query.q ? String(req.query.q).trim().toLowerCase() : '';

      const filtered = docs.filter((d) => {
        if (jenis !== 'ALL' && d.jenis !== jenis) return false;
        if (status !== 'ALL' && d.status !== status) return false;
        if (relevansi !== 'ALL' && !(d.relevansi || []).includes(relevansi as RegulationModuleTag)) return false;
        if (q) {
          const hay = `${d.judulResmi} ${d.nomor} ${d.tahun} ${d.penerbit} ${d.edisiAmandemen}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      res.json({ total: filtered.length, regulations: filtered });
    } catch (err: any) {
      console.error('Error in GET /api/regulations:', err);
      res.status(500).json({
        errorCode: 'REGULATIONS_LIST_FAILED',
        error: 'Gagal memuat daftar Pustaka Regulasi.',
        message: err?.message || 'Internal error'
      });
    }
  }
);

/**
 * POST /api/regulations/search
 * Hybrid search across uploaded chunks & catalog entries filtered by jenis, relevansi, and status.
 */
regulationRouter.post(
  '/search',
  requireAuth,
  requireAirportScope(),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const bearer = req.sessionToken || '';
      const queryText = String(req.body?.query || '').trim();
      const filters = parseFilters(req.body?.filters);

      let regulations: RegulationDoc[];
      let chunks: RegulationChunk[];

      if (Array.isArray(req.body?.regulations)) {
        regulations = sanitizeClientRegulations(req.body.regulations);
        chunks = sanitizeClientChunks(req.body?.chunks);
      } else {
        [regulations, chunks] = await Promise.all([
          fetchFirestoreCollectionWithBearer<RegulationDoc>('regulations', bearer),
          fetchFirestoreCollectionWithBearer<RegulationChunk>('regulation_chunks', bearer)
        ]);
      }

      const chunkHits = searchRegulationChunksLocal({
        query: queryText,
        chunks,
        regulations,
        filters,
        topK: 15
      });

      const catalogHits = findMatchedCatalogDocs(queryText, regulations, filters).slice(0, 10);

      res.json({
        query: queryText,
        totalChunkHits: chunkHits.length,
        chunkHits: chunkHits.map((h) => ({
          ...h.chunk,
          score: h.score,
          matchedTerms: h.matchedTerms
        })),
        catalogHits: catalogHits.map((c) => ({
          id: c.doc.id,
          judulResmi: c.doc.judulResmi,
          nomor: c.doc.nomor,
          tahun: c.doc.tahun,
          edisiAmandemen: c.doc.edisiAmandemen,
          jenis: c.doc.jenis,
          status: c.doc.status,
          textStatus: c.doc.textStatus,
          explicitDocMatch: c.explicitDocMatch
        }))
      });
    } catch (err: any) {
      console.error('Error in POST /api/regulations/search:', err);
      res.status(500).json({
        errorCode: 'REGULATIONS_SEARCH_FAILED',
        error: 'Gagal melakukan pencarian Pustaka Regulasi.',
        message: err?.message || 'Internal error'
      });
    }
  }
);

/**
 * POST /api/regulations/ask
 * Strict grounded Q&A endpoint using server-side Gemini + per-user AI quota.
 */
regulationRouter.post(
  '/ask',
  requireAuth,
  requireAirportScope(),
  checkAiQuotaMiddleware(),
  async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    try {
      const bearer = req.sessionToken || '';
      const question = String(req.body?.question || '').trim();
      const filters = parseFilters(req.body?.filters);

      if (!question || question.length < 3) {
        return res.status(400).json({
          errorCode: 'VALIDATION_REQUIRED',
          error: 'Pertanyaan harus diisi minimal 3 karakter.'
        });
      }

      let regulations: RegulationDoc[];
      let chunks: RegulationChunk[];
      let staleMonths: number;

      if (Array.isArray(req.body?.regulations)) {
        regulations = sanitizeClientRegulations(req.body.regulations);
        chunks = sanitizeClientChunks(req.body?.chunks);
        const parsedStale = Number(req.body?.staleVerificationMonths);
        staleMonths =
          Number.isFinite(parsedStale) && parsedStale >= 1
            ? Math.round(parsedStale)
            : DEFAULT_STALE_VERIFICATION_MONTHS;
      } else {
        [regulations, chunks, staleMonths] = await Promise.all([
          fetchFirestoreCollectionWithBearer<RegulationDoc>('regulations', bearer),
          fetchFirestoreCollectionWithBearer<RegulationChunk>('regulation_chunks', bearer),
          fetchStaleVerificationMonthsWithBearer(bearer)
        ]);
      }

      const responsePayload = await answerRegulationQuestion({
        question,
        regulations,
        chunks,
        filters,
        staleVerificationMonths: staleMonths
      });

      securityDb.appendAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        actorIp: req.ip || 'unknown',
        userAgent: req.headers['user-agent'] || 'unknown',
        action: 'REGULATION_AI_QA',
        entityType: 'RegulationLibrary',
        entityId: responsePayload.citations[0]?.regId || 'query',
        airportId: 'WIII',
        afterValues: {
          outcome: responsePayload.outcome,
          citationsCount: responsePayload.citations.length,
          warningsCount: responsePayload.warnings.length
        },
        result: 'SUCCESS'
      });

      res.json(responsePayload);
    } catch (err: any) {
      console.error('Error in POST /api/regulations/ask:', err);
      const isMissingKey = /GEMINI_API_KEY/i.test(String(err?.message || ''));
      res.status(isMissingKey ? 503 : 500).json({
        errorCode: isMissingKey ? 'AI_SERVICE_UNAVAILABLE' : 'REGULATIONS_QA_FAILED',
        error: isMissingKey
          ? 'Layanan AI server (GEMINI_API_KEY) belum aktif.'
          : 'Gagal memproses pertanyaan regulasi.',
        message: err?.message || 'Internal error'
      });
    }
  }
);

/**
 * POST /api/regulations/process-pdf
 * Admin-only endpoint to extract PDF text page-by-page (with OCR fallback for scanned PDFs),
 * compute SHA-256 hash, split into bab/pasal chunks with page numbers, and return indexed chunks
 * for Admin persistence to Firestore.
 */
regulationRouter.post(
  '/process-pdf',
  requireAuth,
  requireAirportScope(),
  requireRole('SuperAdmin', 'AirportAdmin'),
  async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    try {
      const { reg, fileName, mimeType, fileBase64, allowOcrFallback = true } = req.body || {};
      if (!reg?.id || !reg?.judulResmi) {
        return res.status(400).json({
          errorCode: 'VALIDATION_REQUIRED',
          error: 'Metadata regulasi (id & judulResmi) wajib dikirim.'
        });
      }
      if (!fileBase64 || typeof fileBase64 !== 'string') {
        return res.status(400).json({
          errorCode: 'VALIDATION_REQUIRED',
          error: 'Berkas PDF (base64) wajib dikirim.'
        });
      }

      const cleanBase64 = fileBase64.replace(/^data:application\/pdf;base64,/i, '').trim();
      const pdfBuffer = Buffer.from(cleanBase64, 'base64');

      if (pdfBuffer.length < 16 || pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
        return res.status(400).json({
          errorCode: 'INVALID_PDF_FILE',
          error: 'Berkas tidak valid. Hanya dokumen PDF asli (%PDF-) yang diizinkan.'
        });
      }

      if (pdfBuffer.length > 25 * 1024 * 1024) {
        return res.status(413).json({
          errorCode: 'FILE_TOO_LARGE',
          error: 'Ukuran berkas PDF maksimal 25 MB.'
        });
      }

      const processed = await processRegulationPdfBuffer({
        pdfBuffer,
        reg,
        allowOcrFallback: Boolean(allowOcrFallback)
      });

      const isLicensedDoc = Boolean(reg.isLicensedDoc || reg.jenis === 'Internasional');

      securityDb.appendAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        actorIp: req.ip || 'unknown',
        userAgent: req.headers['user-agent'] || 'unknown',
        action: 'REGULATION_PDF_PROCESSED',
        entityType: 'RegulationDoc',
        entityId: String(reg.id),
        airportId: 'WIII',
        afterValues: {
          fileName: String(fileName || 'regulasi.pdf'),
          hashBerkas: processed.hashBerkas,
          totalPages: processed.totalPages,
          totalChunks: processed.chunks.length,
          textQuality: processed.textQuality
        },
        result: 'SUCCESS'
      });

      res.json({
        hashBerkas: processed.hashBerkas,
        totalPages: processed.totalPages,
        textQuality: processed.textQuality,
        pagesSummary: processed.pagesSummary,
        chunks: processed.chunks,
        berkasPdf: {
          fileName: String(fileName || 'regulasi.pdf').slice(0, 240),
          fileSize: pdfBuffer.length,
          mimeType: String(mimeType || 'application/pdf'),
          uploadedAt: new Date().toISOString(),
          storageMode: isLicensedDoc ? 'indexed_chunks_only' : 'protected_inline',
          totalPages: processed.totalPages
        }
      });
    } catch (err: any) {
      console.error('Error in POST /api/regulations/process-pdf:', err);
      res.status(500).json({
        errorCode: 'PDF_PROCESS_FAILED',
        error: 'Gagal mengekstrak teks dokumen PDF regulasi.',
        message: err?.message || 'Internal error'
      });
    }
  }
);
