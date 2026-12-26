import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type {
  RegulationChunk,
  RegulationCitation,
  RegulationConflictItem,
  RegulationDoc,
  RegulationModuleTag,
  RegulationQaResponse,
  RegulationStatus,
  RegulationTextQuality,
  RegulationType,
  RegulationWarningItem
} from '../../src/types/regulations';

export const REGULATION_DISCLAIMER_ID =
  'Catatan: Jawaban ini bersifat informatif untuk membantu penelusuran referensi dan bukan merupakan nasihat hukum maupun keputusan resmi. Keputusan operasional tetap mengikuti dokumen resmi yang berlaku dan otoritas yang berwenang.';

export const UNUPLOADED_DOC_MESSAGE =
  'Dokumen ada di daftar pustaka, tetapi teksnya belum diunggah, sehingga isinya tidak dapat saya kutip.';

export const NOT_FOUND_MESSAGE = 'Tidak ditemukan di pustaka.';

export const DEFAULT_STALE_VERIFICATION_MONTHS = 12;

export interface RegulationSearchFilters {
  jenis?: RegulationType | 'ALL';
  relevansi?: RegulationModuleTag | 'ALL';
  status?: RegulationStatus | 'ALL';
  regIds?: string[];
}

export interface ExtractedPageItem {
  pageNumber: number;
  text: string;
  charCount: number;
  source: 'native' | 'ocr';
}

export interface ProcessPdfResult {
  hashBerkas: string;
  totalPages: number;
  textQuality: RegulationTextQuality;
  pagesSummary: Array<{ pageNumber: number; charCount: number; source: 'native' | 'ocr' }>;
  chunks: RegulationChunk[];
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });
}

function normalizeWhitespace(input: string): string {
  return input
    .replace(/\u0000/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extract explicit chapter / article / section / clause numbers actually present in text.
 * Used both during chunking and for strict post-verification of AI citations.
 */
export function extractExplicitClauseRefs(text: string): string[] {
  if (!text) return [];
  const refs = new Set<string>();
  const patterns: RegExp[] = [
    /\b(?:BAB|Chapter|Bagian|Section|Part|Lampiran|Annex|Appendix)\s+[IVXLCDM0-9]+(?:[.\-][0-9A-Za-z]+)*/gi,
    /\b(?:Pasal|Article|Ayat|Clause|Klausul|Butir|Paragraph|Para\.?)\s+[0-9]+(?:\([0-9a-z]+\)|\.[0-9]+)*/gi,
    /(?:^|\n)\s*(\d+(?:\.\d+){1,4})\s+[A-Z]/gm
  ];

  for (const regex of patterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const val = (match[1] || match[0] || '').trim().replace(/\s+/g, ' ');
      if (val && val.length <= 64) {
        refs.add(val);
      }
    }
  }
  return Array.from(refs).slice(0, 60);
}

/**
 * Split extracted pages into searchable chunks keyed to regulation metadata, pageNumber, and bab/pasal heading.
 */
export function buildRegulationChunksFromPages(
  reg: Pick<
    RegulationDoc,
    | 'id'
    | 'judulResmi'
    | 'nomor'
    | 'tahun'
    | 'edisiAmandemen'
    | 'jenis'
    | 'relevansi'
    | 'status'
    | 'isLicensedDoc'
  >,
  pages: ExtractedPageItem[],
  textQuality: RegulationTextQuality,
  maxCharsPerChunk = 1500
): RegulationChunk[] {
  const chunks: RegulationChunk[] = [];
  const nowIso = new Date().toISOString();
  let chunkIndex = 0;

  const headingLineRegex =
    /^(?:BAB\s+[IVXLCDM0-9]+.*|CHAPTER\s+\d+.*|PASAL\s+\d+.*|ARTICLE\s+\d+.*|SECTION\s+[\d.]+.*|BAGIAN\s+[\w\d.]+.*|\d+(?:\.\d+){1,3}\s+[A-Z][^\n]{3,100})$/i;

  for (const page of pages) {
    const cleanText = normalizeWhitespace(page.text);
    if (!cleanText) continue;

    const lines = cleanText.split('\n');
    const blocks: Array<{ sectionTitle: string; body: string }> = [];
    let currentTitle = `Halaman ${page.pageNumber}`;
    let currentLines: string[] = [];

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        if (currentLines.length > 0 && currentLines[currentLines.length - 1] !== '') {
          currentLines.push('');
        }
        continue;
      }
      if (headingLineRegex.test(line)) {
        const flushed = currentLines.join('\n').trim();
        if (flushed) {
          blocks.push({ sectionTitle: currentTitle, body: flushed });
        }
        currentTitle = line.slice(0, 240);
        currentLines = [line];
      } else {
        currentLines.push(line);
      }
    }

    const tail = currentLines.join('\n').trim();
    if (tail) {
      blocks.push({ sectionTitle: currentTitle, body: tail });
    }

    for (const block of blocks) {
      // Further subdivide overly long blocks while preserving page & section heading
      if (block.body.length <= maxCharsPerChunk) {
        const text = block.body;
        chunks.push({
          id: `${reg.id}__p${page.pageNumber}__c${chunkIndex}`,
          regId: reg.id,
          judulResmi: reg.judulResmi,
          nomor: reg.nomor,
          tahun: reg.tahun,
          edisiAmandemen: reg.edisiAmandemen,
          jenis: reg.jenis,
          relevansi: reg.relevansi || ['umum'],
          status: reg.status,
          pageNumber: page.pageNumber,
          chunkIndex,
          sectionTitle: block.sectionTitle,
          clauseRefs: extractExplicitClauseRefs(`${block.sectionTitle}\n${text}`),
          text,
          charCount: text.length,
          textQuality,
          isLicensedDoc: Boolean(reg.isLicensedDoc),
          createdAt: nowIso
        });
        chunkIndex += 1;
      } else {
        const paragraphs = block.body.split(/\n+/);
        let buffer = '';
        for (const para of paragraphs) {
          if (buffer && buffer.length + para.length + 1 > maxCharsPerChunk) {
            const trimmed = buffer.trim();
            if (trimmed) {
              chunks.push({
                id: `${reg.id}__p${page.pageNumber}__c${chunkIndex}`,
                regId: reg.id,
                judulResmi: reg.judulResmi,
                nomor: reg.nomor,
                tahun: reg.tahun,
                edisiAmandemen: reg.edisiAmandemen,
                jenis: reg.jenis,
                relevansi: reg.relevansi || ['umum'],
                status: reg.status,
                pageNumber: page.pageNumber,
                chunkIndex,
                sectionTitle: block.sectionTitle,
                clauseRefs: extractExplicitClauseRefs(`${block.sectionTitle}\n${trimmed}`),
                text: trimmed,
                charCount: trimmed.length,
                textQuality,
                isLicensedDoc: Boolean(reg.isLicensedDoc),
                createdAt: nowIso
              });
              chunkIndex += 1;
            }
            buffer = para;
          } else {
            buffer = buffer ? `${buffer}\n${para}` : para;
          }
        }
        if (buffer.trim()) {
          const trimmed = buffer.trim();
          chunks.push({
            id: `${reg.id}__p${page.pageNumber}__c${chunkIndex}`,
            regId: reg.id,
            judulResmi: reg.judulResmi,
            nomor: reg.nomor,
            tahun: reg.tahun,
            edisiAmandemen: reg.edisiAmandemen,
            jenis: reg.jenis,
            relevansi: reg.relevansi || ['umum'],
            status: reg.status,
            pageNumber: page.pageNumber,
            chunkIndex,
            sectionTitle: block.sectionTitle,
            clauseRefs: extractExplicitClauseRefs(`${block.sectionTitle}\n${trimmed}`),
            text: trimmed,
            charCount: trimmed.length,
            textQuality,
            isLicensedDoc: Boolean(reg.isLicensedDoc),
            createdAt: nowIso
          });
          chunkIndex += 1;
        }
      }
    }
  }

  return chunks;
}

/**
 * OCR fallback via Gemini Interactions API for scanned PDFs with insufficient selectable text.
 */
async function runPdfOcrWithGemini(
  pdfBase64: string,
  expectedTotalPages: number
): Promise<ExtractedPageItem[]> {
  const ai = getGeminiClient();
  if (!ai) {
    return [];
  }

  const prompt = [
    `Anda melakukan ekstraksi OCR akurat per halaman dari dokumen PDF regulasi (${expectedTotalPages} halaman).`,
    'Salin teks apa adanya per halaman tanpa meringkas, tanpa menerjemahkan, dan tanpa mengubah atau mengarang nomor bab, pasal, ayat, atau klausul.',
    'Jika halaman kosong, kembalikan teks kosong untuk halaman tersebut.'
  ].join(' ');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: [
      {
        type: 'document',
        mime_type: 'application/pdf',
        data: pdfBase64
      },
      {
        type: 'text',
        text: prompt
      }
    ],
    system_instruction:
      'Anda adalah mesin OCR dokumen regulasi penerbangan yang menyalin teks persis sesuai halaman sumber.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          pages: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                pageNumber: { type: 'integer' },
                text: { type: 'string' }
              },
              required: ['pageNumber', 'text']
            }
          }
        },
        required: ['pages']
      }
    }
  });

  const rawJson = (interaction.output_text || '').trim();
  if (!rawJson) return [];
  const parsed = JSON.parse(rawJson) as { pages?: Array<{ pageNumber: number; text: string }> };
  if (!Array.isArray(parsed.pages)) return [];

  return parsed.pages
    .filter((p) => Number.isFinite(p.pageNumber) && p.pageNumber >= 1)
    .map((p) => {
      const txt = normalizeWhitespace(String(p.text || ''));
      return {
        pageNumber: Number(p.pageNumber),
        text: txt,
        charCount: txt.length,
        source: 'ocr' as const
      };
    });
}

/**
 * Extract per-page text from an uploaded PDF buffer, automatically invoking OCR fallback
 * when scanned pages lack selectable text, then build indexed chunks + SHA-256 hash.
 */
export async function processRegulationPdfBuffer(input: {
  pdfBuffer: Buffer;
  reg: Pick<
    RegulationDoc,
    | 'id'
    | 'judulResmi'
    | 'nomor'
    | 'tahun'
    | 'edisiAmandemen'
    | 'jenis'
    | 'relevansi'
    | 'status'
    | 'isLicensedDoc'
  >;
  allowOcrFallback?: boolean;
}): Promise<ProcessPdfResult> {
  const hashBerkas = crypto.createHash('sha256').update(input.pdfBuffer).digest('hex');

  const loadingTask = getDocument({
    data: new Uint8Array(input.pdfBuffer),
    verbosity: 0
  });
  const pdf = await loadingTask.promise;
  const totalPages = pdf.numPages;

  const nativePages: ExtractedPageItem[] = [];
  for (let p = 1; p <= totalPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    // Reconstruct reading order with line breaks when y changes noticeably
    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;
    for (const item of content.items) {
      if (!('str' in item)) continue;
      const str = item.str;
      const y = Array.isArray((item as any).transform) ? Number((item as any).transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = str;
      } else {
        currentLine = currentLine ? `${currentLine} ${str}` : str;
      }
      if (y !== null) lastY = y;
    }
    if (currentLine.trim()) lines.push(currentLine.trim());
    const text = normalizeWhitespace(lines.join('\n'));
    nativePages.push({
      pageNumber: p,
      text,
      charCount: text.length,
      source: 'native'
    });
  }
  await loadingTask.destroy();

  const sparsePages = nativePages.filter((p) => p.charCount < 50);
  let finalPages = nativePages;
  let usedOcr = false;
  let usedNative = nativePages.some((p) => p.charCount >= 50);

  if (input.allowOcrFallback !== false && sparsePages.length > 0) {
    try {
      const base64 = input.pdfBuffer.toString('base64');
      const ocrPages = await runPdfOcrWithGemini(base64, totalPages);
      if (ocrPages.length > 0) {
        const ocrByPage = new Map<number, ExtractedPageItem>();
        ocrPages.forEach((op) => ocrByPage.set(op.pageNumber, op));
        finalPages = nativePages.map((np) => {
          if (np.charCount >= 50) return np;
          const ocrMatch = ocrByPage.get(np.pageNumber);
          if (ocrMatch && ocrMatch.charCount > np.charCount) {
            usedOcr = true;
            return ocrMatch;
          }
          return np;
        });
      }
    } catch (err) {
      console.warn('OCR fallback failed or unavailable:', err);
    }
  }

  let textQuality: RegulationTextQuality = 'Belum ada teks';
  if (usedNative && usedOcr) {
    textQuality = 'Campuran Teks & OCR';
  } else if (usedOcr) {
    textQuality = 'OCR Pindai (Perlu Cek)';
  } else if (usedNative || finalPages.some((p) => p.charCount > 0)) {
    textQuality = 'Teks Native';
  }

  const chunks = buildRegulationChunksFromPages(input.reg, finalPages, textQuality);

  return {
    hashBerkas,
    totalPages,
    textQuality,
    pagesSummary: finalPages.map((p) => ({
      pageNumber: p.pageNumber,
      charCount: p.charCount,
      source: p.source
    })),
    chunks
  };
}

// =========================================================================
// TOKENIZATION, HYBRID SEARCH & DETERMINISTIC GATES
// =========================================================================
const STOP_WORDS_ID_EN = new Set([
  'yang', 'dan', 'atau', 'dari', 'pada', 'dalam', 'untuk', 'dengan', 'adalah',
  'apa', 'bagaimana', 'kapan', 'siapa', 'berapa', 'mengapa', 'tentang', 'menurut',
  'berdasarkan', 'isi', 'regulasi', 'peraturan', 'aturan', 'dokumen', 'sesuai',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'how', 'when',
  'about', 'into', 'are', 'was', 'were', 'can', 'shall', 'must', 'may'
]);

export function tokenizeQuery(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}.-]+/gu, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS_ID_EN.has(t));
}

function matchesFilter(
  item: { jenis?: RegulationType; relevansi?: RegulationModuleTag[]; status?: RegulationStatus; regId?: string; id?: string },
  filters?: RegulationSearchFilters
): boolean {
  if (!filters) return true;
  if (filters.jenis && filters.jenis !== 'ALL' && item.jenis !== filters.jenis) {
    return false;
  }
  if (filters.status && filters.status !== 'ALL' && item.status !== filters.status) {
    return false;
  }
  if (filters.relevansi && filters.relevansi !== 'ALL') {
    const rels = item.relevansi || [];
    if (!rels.includes(filters.relevansi)) return false;
  }
  if (Array.isArray(filters.regIds) && filters.regIds.length > 0) {
    const targetId = item.regId || item.id || '';
    if (!filters.regIds.includes(targetId)) return false;
  }
  return true;
}

function cosineSimilarity(a?: number[], b?: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export interface ScoredChunk {
  chunk: RegulationChunk;
  score: number;
  matchedTerms: string[];
}

export function searchRegulationChunksLocal(input: {
  query: string;
  chunks: RegulationChunk[];
  regulations: RegulationDoc[];
  filters?: RegulationSearchFilters;
  queryEmbedding?: number[];
  topK?: number;
}): ScoredChunk[] {
  const regMap = new Map<string, RegulationDoc>();
  input.regulations.forEach((r) => regMap.set(r.id, r));

  const queryLower = (input.query || '').toLowerCase();
  const tokens = tokenizeQuery(input.query);
  const topK = input.topK ?? 8;

  const results: ScoredChunk[] = [];

  for (const chunk of input.chunks) {
    const parentReg = regMap.get(chunk.regId);
    const effectiveMeta = {
      id: chunk.regId,
      regId: chunk.regId,
      jenis: parentReg?.jenis || chunk.jenis,
      relevansi: parentReg?.relevansi || chunk.relevansi,
      status: parentReg?.status || chunk.status
    };

    if (!matchesFilter(effectiveMeta, input.filters)) {
      continue;
    }

    const haystack = `${chunk.judulResmi} ${chunk.nomor} ${chunk.sectionTitle} ${chunk.text}`.toLowerCase();
    const titleHaystack = `${chunk.judulResmi} ${chunk.nomor} ${chunk.sectionTitle}`.toLowerCase();
    const matchedTerms: string[] = [];
    let keywordScore = 0;

    for (const token of tokens) {
      if (haystack.includes(token)) {
        matchedTerms.push(token);
        keywordScore += titleHaystack.includes(token) ? 3.0 : 1.5;
        // Exact word-boundary bonus
        const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`\\b${escaped}\\b`, 'i').test(haystack)) {
          keywordScore += 0.8;
        }
      }
    }

    // Exact phrase bonus
    if (tokens.length >= 2 && queryLower.length >= 6 && haystack.includes(queryLower)) {
      keywordScore += 5;
    }

    const semanticScore = input.queryEmbedding
      ? Math.max(0, cosineSimilarity(input.queryEmbedding, chunk.embedding)) * 10
      : 0;

    const totalScore = keywordScore + semanticScore;
    if (totalScore > 0 && (matchedTerms.length > 0 || semanticScore >= 4.5)) {
      results.push({
        chunk: {
          ...chunk,
          status: parentReg?.status || chunk.status,
          edisiAmandemen: parentReg?.edisiAmandemen || chunk.edisiAmandemen,
          judulResmi: parentReg?.judulResmi || chunk.judulResmi,
          nomor: parentReg?.nomor || chunk.nomor,
          tahun: parentReg?.tahun || chunk.tahun
        },
        score: totalScore,
        matchedTerms
      });
    }
  }

  return results.sort((a, b) => b.score - a.score).slice(0, topK);
}

/**
 * Identify catalog documents specifically referenced or matched by title/number/keyword
 * so un-uploaded catalog items trigger the exact required message.
 */
export function findMatchedCatalogDocs(
  query: string,
  regulations: RegulationDoc[],
  filters?: RegulationSearchFilters
): Array<{ doc: RegulationDoc; score: number; explicitDocMatch: boolean }> {
  const qLower = (query || '').toLowerCase();
  const tokens = tokenizeQuery(query);
  const hits: Array<{ doc: RegulationDoc; score: number; explicitDocMatch: boolean }> = [];

  for (const reg of regulations) {
    if (!matchesFilter(reg, filters)) continue;

    const docNumberNorm = (reg.nomor || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const docTitleNorm = (reg.judulResmi || '').toLowerCase();
    const docKeyTokens = tokenizeQuery(`${reg.judulResmi} ${reg.nomor} ${reg.tahun} ${reg.penerbit}`);

    let score = 0;
    let explicitDocMatch = false;

    // Direct match on doc number like "doc 9137", "doc 9332", "doc 9981", "annex 14", "kp 326", "uu 32", "pp 7", "p.106"
    const numCore = docNumberNorm.replace(/\[isi\]/gi, '').trim();
    if (numCore.length >= 4 && qLower.includes(numCore)) {
      score += 12;
      explicitDocMatch = true;
    }

    // Match ICAO doc / UU / PP / PM shorthand numbers
    const refCodes = `${reg.nomor} ${reg.judulResmi}`.match(/\b(?:doc\s*\d+|annex\s*\d+|kp\s*\d+|uu\s*(?:no\.?\s*)?\d+|pp\s*(?:no\.?\s*)?\d+|p\.?\s*106|ibis|whmp|aerodrome\s*manual|pkps\s*139|casr\s*139|aci)\b/gi);
    if (refCodes) {
      for (const code of refCodes) {
        const cleanCode = code.toLowerCase().replace(/\s+/g, ' ').trim();
        const compactCode = cleanCode.replace(/\s+/g, '');
        if (qLower.includes(cleanCode) || qLower.replace(/\s+/g, '').includes(compactCode)) {
          score += 10;
          explicitDocMatch = true;
        }
      }
    }

    let tokenHits = 0;
    for (const qt of tokens) {
      if (docKeyTokens.includes(qt) || docTitleNorm.includes(qt)) {
        tokenHits += 1;
        score += 2;
      }
    }

    if (explicitDocMatch || tokenHits >= 2) {
      hits.push({ doc: reg, score, explicitDocMatch });
    }
  }

  return hits.sort((a, b) => b.score - a.score);
}

/**
 * Evaluate mandatory warning banners for Perlu dicek, Diubah, Dicabut, or stale verification date.
 */
export function buildWarningsForRegulations(
  docs: RegulationDoc[],
  staleMonths = DEFAULT_STALE_VERIFICATION_MONTHS,
  nowMs = Date.now()
): RegulationWarningItem[] {
  const warnings: RegulationWarningItem[] = [];
  const seen = new Set<string>();

  for (const reg of docs) {
    if (seen.has(reg.id)) continue;
    seen.add(reg.id);

    if (reg.status === 'Perlu dicek') {
      warnings.push({
        regId: reg.id,
        judulResmi: reg.judulResmi,
        reason: 'PERLU_DICEK',
        message: `PERINGATAN STATUS: "${reg.judulResmi}" (${reg.nomor}) berstatus "Perlu dicek" dan belum diverifikasi kelayakannya oleh Administrator.`
      });
    } else if (reg.status === 'Diubah') {
      warnings.push({
        regId: reg.id,
        judulResmi: reg.judulResmi,
        reason: 'DIUBAH',
        message: `PERINGATAN STATUS: "${reg.judulResmi}" (${reg.nomor}) berstatus "Diubah"${reg.digantikanOleh ? ` (rujukan perubahan: ${reg.digantikanOleh})` : ''}. Periksa pembaruan sebelum dipakai.`
      });
    } else if (reg.status === 'Dicabut') {
      warnings.push({
        regId: reg.id,
        judulResmi: reg.judulResmi,
        reason: 'DICABUT',
        message: `PERINGATAN STATUS: "${reg.judulResmi}" (${reg.nomor}) berstatus "Dicabut"${reg.digantikanOleh ? ` — digantikan oleh: ${reg.digantikanOleh}` : ''}. Jangan dijadikan dasar operasional tanpa memverifikasi dokumen pengganti.`
      });
    }

    if (reg.tanggalVerifikasi && reg.tanggalVerifikasi.trim()) {
      const verMs = Date.parse(reg.tanggalVerifikasi);
      if (Number.isFinite(verMs)) {
        const diffMonths = (nowMs - verMs) / (1000 * 60 * 60 * 24 * 30.4375);
        if (diffMonths > staleMonths) {
          warnings.push({
            regId: reg.id,
            judulResmi: reg.judulResmi,
            reason: 'KADALUWARSA_VERIFIKASI',
            message: `PERINGATAN VERIFIKASI LAMA: "${reg.judulResmi}" terakhir diverifikasi pada ${reg.tanggalVerifikasi.slice(0, 10)} (> ${staleMonths} bulan lalu). Administrator disarankan mengecek ulang status berlaku terkini.`
          });
        }
      }
    }
  }

  return warnings;
}

/**
 * Programmatic verification of citations returned by AI against actual retrieved chunks.
 * Strips/blocks any fabricated clause/article numbers or mismatched pages/editions,
 * and caps quotes for licensed docs to <= 2 short sentences.
 */
export function verifyAndSanitizeAiCitations(
  rawCitations: Array<{
    regId: string;
    babPasal?: string;
    halaman: number;
    quoteSnippet?: string;
  }>,
  retrievedChunks: RegulationChunk[],
  regMap: Map<string, RegulationDoc>,
  staleMonths = DEFAULT_STALE_VERIFICATION_MONTHS
): RegulationCitation[] {
  const verified: RegulationCitation[] = [];
  const seenKey = new Set<string>();

  for (const rc of rawCitations) {
    const matchingChunks = retrievedChunks.filter(
      (c) => c.regId === rc.regId && Number(c.pageNumber) === Number(rc.halaman)
    );
    const fallbackChunk = matchingChunks[0] || retrievedChunks.find((c) => c.regId === rc.regId);
    if (!fallbackChunk) {
      // Drop any hallucinated citation to a document or page not in retrieved chunks
      continue;
    }

    const reg = regMap.get(fallbackChunk.regId);
    const status: RegulationStatus = reg?.status || fallbackChunk.status || 'Perlu dicek';
    const edisi = reg?.edisiAmandemen || fallbackChunk.edisiAmandemen || '-';
    const nomor = reg?.nomor || fallbackChunk.nomor || '-';
    const tahun = reg?.tahun || fallbackChunk.tahun || '-';
    const judulResmi = reg?.judulResmi || fallbackChunk.judulResmi;
    const verDate = reg?.tanggalVerifikasi?.trim();
    const diverifikasiLabel = verDate ? `diverifikasi ${verDate.slice(0, 10)}` : 'belum diverifikasi';

    let isStaleVerification = false;
    if (verDate) {
      const verMs = Date.parse(verDate);
      if (Number.isFinite(verMs)) {
        isStaleVerification = (Date.now() - verMs) / (1000 * 60 * 60 * 24 * 30.4375) > staleMonths;
      }
    }

    // Strict check on babPasal: must actually appear in chunk text / sectionTitle / clauseRefs!
    let verifiedBabPasal: string | undefined;
    if (rc.babPasal && rc.babPasal.trim()) {
      const candidate = rc.babPasal.trim();
      const corpus = `${fallbackChunk.sectionTitle}\n${fallbackChunk.text}\n${(fallbackChunk.clauseRefs || []).join(' ')}`.toLowerCase();
      // Check core numbers/tokens from candidate inside the actual chunk text
      const significantTokens = candidate
        .toLowerCase()
        .split(/[\s,;:/()-]+/)
        .filter((t) => t.length >= 1 && !['bab', 'pasal', 'chapter', 'article', 'section', 'clause', 'klausul', 'ayat', 'bagian'].includes(t));

      const exactInCorpus = corpus.includes(candidate.toLowerCase());
      const tokensVerified =
        significantTokens.length > 0 && significantTokens.every((t) => corpus.includes(t));

      if (exactInCorpus || tokensVerified) {
        verifiedBabPasal = candidate;
      }
    }

    if (!verifiedBabPasal && fallbackChunk.sectionTitle && !fallbackChunk.sectionTitle.startsWith('Halaman ')) {
      verifiedBabPasal = fallbackChunk.sectionTitle;
    }

    // Shorten quote for licensed documents to max 2 sentences / 260 chars
    let quoteSnippet = (rc.quoteSnippet || '').trim();
    if (quoteSnippet) {
      const isLicensed = Boolean(reg?.isLicensedDoc ?? fallbackChunk.isLicensedDoc);
      const sentences = quoteSnippet.split(/(?<=[.!?])\s+/).filter(Boolean);
      if (isLicensed && sentences.length > 2) {
        quoteSnippet = sentences.slice(0, 2).join(' ');
      }
      if (quoteSnippet.length > (isLicensed ? 260 : 420)) {
        quoteSnippet = `${quoteSnippet.slice(0, isLicensed ? 257 : 417).trim()}...`;
      }
    }

    const dedupKey = `${fallbackChunk.regId}::${fallbackChunk.pageNumber}::${verifiedBabPasal || ''}`;
    if (seenKey.has(dedupKey)) continue;
    seenKey.add(dedupKey);

    verified.push({
      regId: fallbackChunk.regId,
      judulResmi,
      nomor,
      tahun,
      edisiAmandemen: edisi,
      babPasal: verifiedBabPasal,
      halaman: fallbackChunk.pageNumber,
      status,
      diverifikasiLabel,
      quoteSnippet: quoteSnippet || undefined,
      isStaleVerification
    });
  }

  return verified;
}

/**
 * Detect if user asks for specific clause/article/chapter numbers that do not exist anywhere in matched chunks.
 */
function findMissingRequestedClauses(question: string, chunks: RegulationChunk[]): string[] {
  const requested = extractExplicitClauseRefs(question);
  if (requested.length === 0 || chunks.length === 0) return [];
  const allCorpus = chunks
    .map((c) => `${c.sectionTitle}\n${c.text}\n${(c.clauseRefs || []).join(' ')}`)
    .join('\n')
    .toLowerCase();

  return requested.filter((reqRef) => {
    const clean = reqRef.toLowerCase().trim();
    if (allCorpus.includes(clean)) return false;
    const nums = clean.match(/\d+(?:\.\d+)*/g);
    if (!nums || nums.length === 0) return true;
    return !nums.every((n) => new RegExp(`\\b${n.replace(/\./g, '\\.')}\\b`).test(allCorpus));
  });
}

/**
 * Main Strict Grounded Regulation Q&A Engine.
 * Implements all deterministic gates + server-side Gemini answer + programmatic citation verification.
 */
export async function answerRegulationQuestion(input: {
  question: string;
  regulations: RegulationDoc[];
  chunks: RegulationChunk[];
  filters?: RegulationSearchFilters;
  staleVerificationMonths?: number;
}): Promise<RegulationQaResponse> {
  const question = (input.question || '').trim();
  const staleMonths = input.staleVerificationMonths || DEFAULT_STALE_VERIFICATION_MONTHS;
  const regMap = new Map<string, RegulationDoc>();
  input.regulations.forEach((r) => regMap.set(r.id, r));

  if (!question) {
    return {
      answer: NOT_FOUND_MESSAGE,
      outcome: 'NOT_FOUND',
      warnings: [],
      citations: [],
      disclaimer: REGULATION_DISCLAIMER_ID
    };
  }

  // Optional query embedding when Gemini key is available and chunks have embeddings
  let queryEmbedding: number[] | undefined;
  const hasStoredEmbeddings = input.chunks.some((c) => Array.isArray(c.embedding) && c.embedding.length > 0);
  const ai = getGeminiClient();
  if (ai && hasStoredEmbeddings) {
    try {
      const embRes = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: question
      });
      const vec = embRes?.embeddings?.[0]?.values;
      if (Array.isArray(vec) && vec.length > 0) {
        queryEmbedding = vec;
      }
    } catch {
      // Fall back gracefully to keyword retrieval if embeddings fail
    }
  }

  // 1. Check explicit catalog document matches (even if text isn't uploaded yet)
  const catalogMatches = findMatchedCatalogDocs(question, input.regulations, input.filters);
  const explicitlyNamedUnuploaded = catalogMatches.filter(
    (m) =>
      m.explicitDocMatch &&
      (m.doc.textStatus !== 'Tersedia' || !input.chunks.some((c) => c.regId === m.doc.id))
  );

  // If user explicitly asks about a registered document whose text has not been uploaded yet
  if (explicitlyNamedUnuploaded.length > 0) {
    const docsWithoutText = explicitlyNamedUnuploaded.map((m) => m.doc);
    return {
      answer: UNUPLOADED_DOC_MESSAGE,
      outcome: 'UNUPLOADED_TEXT',
      warnings: buildWarningsForRegulations(docsWithoutText, staleMonths),
      citations: [],
      matchedCatalogOnlyTitles: docsWithoutText.map((d) => d.judulResmi),
      disclaimer: REGULATION_DISCLAIMER_ID
    };
  }

  // 2. Search uploaded chunks
  const scoredChunks = searchRegulationChunksLocal({
    query: question,
    chunks: input.chunks,
    regulations: input.regulations,
    filters: input.filters,
    queryEmbedding,
    topK: 8
  });

  if (scoredChunks.length === 0) {
    // Check if any catalog document matches conceptually without uploaded text
    const unuploadedCatalogHits = catalogMatches.filter(
      (m) => m.doc.textStatus !== 'Tersedia' || !input.chunks.some((c) => c.regId === m.doc.id)
    );
    if (unuploadedCatalogHits.length > 0) {
      const docs = unuploadedCatalogHits.map((m) => m.doc);
      return {
        answer: UNUPLOADED_DOC_MESSAGE,
        outcome: 'UNUPLOADED_TEXT',
        warnings: buildWarningsForRegulations(docs, staleMonths),
        citations: [],
        matchedCatalogOnlyTitles: docs.map((d) => d.judulResmi),
        disclaimer: REGULATION_DISCLAIMER_ID
      };
    }

    return {
      answer: NOT_FOUND_MESSAGE,
      outcome: 'NOT_FOUND',
      warnings: [],
      citations: [],
      disclaimer: REGULATION_DISCLAIMER_ID
    };
  }

  const retrievedChunks = scoredChunks.map((s) => s.chunk);
  const citedRegIds = Array.from(new Set(retrievedChunks.map((c) => c.regId)));
  const matchedDocs = citedRegIds.map((id) => regMap.get(id)).filter(Boolean) as RegulationDoc[];
  const warnings = buildWarningsForRegulations(matchedDocs, staleMonths);

  // Check if user specifically asks for a clause/article number absent from all matched chunks
  const missingClauses = findMissingRequestedClauses(question, retrievedChunks);
  if (missingClauses.length > 0) {
    const defaultFallbackCitations = verifyAndSanitizeAiCitations(
      retrievedChunks.slice(0, 2).map((c) => ({
        regId: c.regId,
        babPasal: c.sectionTitle,
        halaman: c.pageNumber
      })),
      retrievedChunks,
      regMap,
      staleMonths
    );
    return {
      answer: `Tidak ditemukan di pustaka untuk rujukan ${missingClauses.join(', ')} pada teks dokumen yang diunggah. Nomor bab, pasal, atau klausul tidak dapat dipastikan karena tidak terbaca pada halaman teks pustaka yang tersedia.`,
      outcome: 'NOT_FOUND',
      warnings,
      citations: defaultFallbackCitations,
      disclaimer: REGULATION_DISCLAIMER_ID
    };
  }

  if (!ai) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi pada server untuk menjawab pertanyaan pustaka regulasi.');
  }

  // 3. Call Gemini strictly grounded on retrievedChunks ONLY
  const contextPayload = retrievedChunks.map((c) => {
    const r = regMap.get(c.regId);
    return {
      regId: c.regId,
      judulResmi: r?.judulResmi || c.judulResmi,
      nomor: r?.nomor || c.nomor,
      tahun: r?.tahun || c.tahun,
      edisiAmandemen: r?.edisiAmandemen || c.edisiAmandemen,
      status: r?.status || c.status,
      tanggalVerifikasi: r?.tanggalVerifikasi || '',
      isLicensedDoc: Boolean(r?.isLicensedDoc ?? c.isLicensedDoc),
      halaman: c.pageNumber,
      sectionHeading: c.sectionTitle,
      clauseRefsReadableInText: c.clauseRefs || [],
      teksHalaman: c.text
    };
  });

  const systemInstruction = [
    'Anda adalah Asisten Penelusuran Pustaka Regulasi Unit Wildlife Hazard (CGK/WIII).',
    'ATURAN MUTLAK (TIDAK BOLEH DILANGGAR):',
    '1. Jawab HANYA berdasarkan field teksHalaman pada potongan dokumen yang diberikan. Dilarang memakai pengetahuan luar atau ingatan.',
    '2. DILARANG KERAS menyebut nomor pasal, bab, ayat, atau klausul dari ingatan. Sebutkan nomor pasal/bab/klausul HANYA jika benar-benar tertulis di teksHalaman atau clauseRefsReadableInText, lengkap dengan edisiAmandemen dan halaman.',
    '3. Jika pertanyaan tidak terjawab dari teksHalaman yang tersedia, kembalikan answer persis: "Tidak ditemukan di pustaka." dan citations kosong.',
    '4. Jika ada dua dokumen atau ketentuan yang berbeda atau bertentangan, jelaskan KEDUANYA secara berimbang dengan rujukannya masing-masing di field conflicts dan JANGAN memilih salah satu.',
    '5. Untuk dokumen dengan isLicensedDoc=true, jelaskan dengan bahasa ringkas sendiri dan batasi quoteSnippet maksimal 1-2 kalimat singkat.',
    '6. Gunakan bahasa Indonesia yang ringkas, lugas, dan pertahankan istilah teknis penerbangan/satwa berbahasa Inggris yang lazim (contoh: runway strip, dispersal, bird strike, FOD, aerodrome).'
  ].join('\n');

  const prompt = [
    `PERTANYAAN PENGGUNA:\n${question}`,
    `\nPOTONGAN TEKS PUSTAKA REGULASI YANG TERSEDIA:\n${JSON.stringify(contextPayload, null, 2)}`,
    '\nSusun jawaban JSON terstruktur sesuai skema.'
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction: systemInstruction,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          foundInChunks: { type: 'boolean' },
          answer: { type: 'string' },
          citations: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                regId: { type: 'string' },
                babPasal: { type: 'string' },
                halaman: { type: 'integer' },
                quoteSnippet: { type: 'string' }
              },
              required: ['regId', 'halaman']
            }
          },
          conflicts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                topic: { type: 'string' },
                sourceA: { type: 'string' },
                positionA: { type: 'string' },
                sourceB: { type: 'string' },
                positionB: { type: 'string' }
              },
              required: ['topic', 'sourceA', 'positionA', 'sourceB', 'positionB']
            }
          }
        },
        required: ['foundInChunks', 'answer', 'citations']
      }
    }
  });

  const rawJson = (interaction.output_text || '').trim();
  if (!rawJson) {
    throw new Error('Respons AI kosong saat memproses pustaka regulasi.');
  }

  const parsed = JSON.parse(rawJson) as {
    foundInChunks: boolean;
    answer: string;
    citations: Array<{ regId: string; babPasal?: string; halaman: number; quoteSnippet?: string }>;
    conflicts?: RegulationConflictItem[];
  };

  if (!parsed.foundInChunks || parsed.answer?.trim() === NOT_FOUND_MESSAGE) {
    return {
      answer: NOT_FOUND_MESSAGE,
      outcome: 'NOT_FOUND',
      warnings,
      citations: [],
      disclaimer: REGULATION_DISCLAIMER_ID,
      modelUsed: 'gemini-helium'
    };
  }

  const verifiedCitations = verifyAndSanitizeAiCitations(
    Array.isArray(parsed.citations) ? parsed.citations : [],
    retrievedChunks,
    regMap,
    staleMonths
  );

  // If AI gave citations that completely failed programmatic verification, ensure ground-truth citations or refuse
  if (verifiedCitations.length === 0) {
    return {
      answer: NOT_FOUND_MESSAGE,
      outcome: 'NOT_FOUND',
      warnings,
      citations: [],
      disclaimer: REGULATION_DISCLAIMER_ID,
      modelUsed: 'gemini-helium'
    };
  }

  const hasConflicts = Array.isArray(parsed.conflicts) && parsed.conflicts.length > 0;
  const citedRegsOnly = Array.from(new Set(verifiedCitations.map((c) => c.regId)))
    .map((id) => regMap.get(id))
    .filter(Boolean) as RegulationDoc[];

  return {
    answer: (parsed.answer || '').trim(),
    outcome: hasConflicts ? 'CONFLICT_DETECTED' : 'GROUNDED',
    warnings: buildWarningsForRegulations(citedRegsOnly, staleMonths),
    citations: verifiedCitations,
    conflicts: hasConflicts ? parsed.conflicts : undefined,
    disclaimer: REGULATION_DISCLAIMER_ID,
    modelUsed: 'gemini-helium'
  };
}
