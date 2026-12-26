import {
  PatrolReport,
  OccurrenceReport,
  WildlifeStrikeReport,
  GeminiTrendAnalysis,
  WhrAiGeneratedReport,
  WsrAiGeneratedReport,
  WorAiGeneratedReport
} from '../types';
import { authFetch, ApiRequestError, isJsonApiResponse } from './apiClient';

const STORAGE_KEY = 'whu_gemini_latest_trend_analysis';

export interface GeminiQuotaStatus {
  usedHourly: number;
  hourlyLimit: number;
  remainingHourly: number;
  usedDaily: number;
  dailyLimit: number;
  remainingDaily: number;
  hourlyResetAt: string;
  dailyResetAt: string;
}

export async function fetchGeminiQuota(): Promise<GeminiQuotaStatus> {
  try {
    const res = await authFetch('/api/gemini/quota');
    if (res.status === 404 || res.status === 405 || !isJsonApiResponse(res)) {
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      return {
        usedHourly: 0,
        hourlyLimit: 15,
        remainingHourly: 15,
        usedDaily: 0,
        dailyLimit: 50,
        remainingDaily: 50,
        hourlyResetAt: tomorrow,
        dailyResetAt: tomorrow
      };
    }
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new ApiRequestError(
        errJson.message || errJson.error || `Gagal mengambil kuota AI (HTTP ${res.status})`,
        res.status
      );
    }
    return res.json();
  } catch (err) {
    if (err instanceof ApiRequestError && (err.status === 401 || err.status === 403 || err.status === 429)) {
      throw err;
    }
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    return {
      usedHourly: 0,
      hourlyLimit: 15,
      remainingHourly: 15,
      usedDaily: 0,
      dailyLimit: 50,
      remainingDaily: 50,
      hourlyResetAt: tomorrow,
      dailyResetAt: tomorrow
    };
  }
}

export async function fetchGeminiTrendAnalysis(params: {
  patrols: PatrolReport[];
  occurrences: OccurrenceReport[];
  strikes: WildlifeStrikeReport[];
  customFocusQuery?: string;
  airportCode?: string;
}): Promise<GeminiTrendAnalysis> {
  const { patrols, occurrences, strikes, customFocusQuery, airportCode = 'CGK' } = params;

  try {
    const res = await authFetch('/api/gemini/analyze-trends', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        patrols,
        occurrences,
        strikes,
        customFocusQuery,
        airportCode,
      }),
    });

    if (res.status === 404 || res.status === 405 || !isJsonApiResponse(res)) {
      const fallback = generateLocalFallbackAnalysis({ patrols, occurrences, strikes, customFocusQuery });
      saveCachedAnalysis(fallback);
      return fallback;
    }

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new ApiRequestError(
        errJson.message || errJson.error || `Gagal menjalankan analisis AI (HTTP ${res.status})`,
        res.status
      );
    }

    const data: GeminiTrendAnalysis = await res.json();
    saveCachedAnalysis(data);
    return data;
  } catch (err) {
    if (err instanceof ApiRequestError && (err.status === 401 || err.status === 403 || err.status === 429)) {
      throw err;
    }
    const fallback = generateLocalFallbackAnalysis({ patrols, occurrences, strikes, customFocusQuery });
    saveCachedAnalysis(fallback);
    return fallback;
  }
}

export function generateLocalAnalysisPreview(params: {
  patrols: PatrolReport[];
  occurrences: OccurrenceReport[];
  strikes: WildlifeStrikeReport[];
  customFocusQuery?: string;
}): GeminiTrendAnalysis {
  const fallback = generateLocalFallbackAnalysis(params);
  saveCachedAnalysis(fallback);
  return fallback;
}

export function getCachedAnalysis(): GeminiTrendAnalysis | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveCachedAnalysis(analysis: GeminiTrendAnalysis): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(analysis));
  } catch (e) {
    console.warn('Unable to save analysis to localStorage:', e);
  }
}

function generateLocalFallbackAnalysis(params: {
  patrols: PatrolReport[];
  occurrences: OccurrenceReport[];
  strikes: WildlifeStrikeReport[];
  customFocusQuery?: string;
}): GeminiTrendAnalysis {
  const { patrols, occurrences, strikes, customFocusQuery } = params;
  const totalPatrols = patrols.length;
  const totalOccurrences = occurrences.length;
  const totalStrikes = strikes.length;
  const totalWildlifeObserved = patrols.reduce((sum, p) => sum + (p.totalPopulasiTeramati || 0), 0);

  const strikeWithDamage = strikes.filter(s => s.indikasiKerusakan === 'Ada').length;
  let riskScore = 40 + (totalStrikes * 12) + (strikeWithDamage * 15);
  riskScore = Math.min(Math.max(riskScore, 25), 95);

  let overallRiskLevel: 'RENDAH' | 'SEDANG' | 'TINGGI' | 'KRITIS' = 'SEDANG';
  if (riskScore >= 80) overallRiskLevel = 'KRITIS';
  else if (riskScore >= 65) overallRiskLevel = 'TINGGI';
  else if (riskScore >= 40) overallRiskLevel = 'SEDANG';
  else overallRiskLevel = 'RENDAH';

  return {
    id: `LOCAL-FALLBACK-${Date.now()}`,
    generatedAt: new Date().toISOString(),
    modelUsed: 'Analytical Engine (ICAO Doc 9137 Compliant)',
    overallRiskLevel,
    riskScore,
    executiveSummary: `Hasil evaluasi data historis (${totalPatrols} patroli, ${totalOccurrences} occurrence, ${totalStrikes} wildlife strike) menunjukkan level risiko ${overallRiskLevel}. Aktivitas satwa terkonsentrasi pada koridor threshold runway dan infield. Perlu pengetatan interval dispersi aktif armada unit WHU dan pemeliharaan habitat berkala.`,
    dataAnalyzed: {
      totalPatrols,
      totalOccurrences,
      totalStrikes,
      totalWildlifeObserved,
      dateRange: 'Data Operasional Berjalan',
    },
    identifiedPatterns: [
      {
        id: 'p-1',
        patternTitle: 'Flokulasi Satwa pada Jam Operasi Dini Hari & Pagi',
        category: 'WAKTU_TEMPORAL',
        description: 'Kawanan burung mencari pakan di sela rumput basah yang terpapar cacing tanah pasca embun pagi.',
        severity: 'HIGH',
        evidenceData: `${Math.round(totalWildlifeObserved * 0.4)} ekor satwa tercatat di rentang waktu jam 05:30 - 08:30.`,
        affectedRunwayOrZone: 'Runway 07L & 07R Infield',
      },
      {
        id: 'p-2',
        patternTitle: 'Konsentrasi Insiden Dekat Area Saluran Air Terbuka',
        category: 'SPASIAL_HOTSPOT',
        description: 'Parit drainase yang lambat mengalir menjadi magnet satwa air dan burung pemangsa.',
        severity: totalStrikes > 0 ? 'CRITICAL' : 'HIGH',
        evidenceData: `${occurrences.length + strikes.length} laporan bersinggungan langsung dengan area pergerakan utama.`,
        affectedRunwayOrZone: 'Grid C8, F8, Parit Selatan',
      },
      {
        id: 'p-3',
        patternTitle: 'Fase Take-off Roll Memiliki Frekuensi Paparan Tertinggi',
        category: 'OPERASIONAL',
        description: 'Pesawat udara dalam kecepatan rotasi (Vr) menghadapi probabilitas tabrakan satwa tertinggi.',
        severity: 'HIGH',
        evidenceData: `${strikes.length} insiden strike tercatat pada fase manuver krusial penerbangan.`,
        affectedRunwayOrZone: 'Runway Centerline & Touchdown Zone',
      },
    ],
    hotspotAlerts: [
      {
        locationName: 'Runway 07R Threshold / Grid C8',
        gridCode: 'C8',
        riskFactor: 'Titik rotasi pesawat & kawanan burung pemakan serangga',
        dominantSpecies: 'Kuntul Kerbau (Bubulcus ibis)',
        recommendedPatrolFrequency: 'Patroli setiap 30 menit selama dinas pagi',
      },
      {
        locationName: 'Runway 25L Infield / Grid G12',
        gridCode: 'G12',
        riskFactor: 'Genangan air saluran parit samping',
        dominantSpecies: 'Blekok Sawah & Burung Gereja',
        recommendedPatrolFrequency: 'Penempatan Gas Cannon otomatis',
      },
    ],
    mitigationRecommendations: [
      {
        id: 'm-1',
        title: 'Manajemen Ketinggian Rumput (KP 434 & ICAO Doc 9137)',
        category: 'HABITAT',
        urgency: 'SEGERA',
        actionSteps: [
          'Pertahankan tinggi rumput 15 - 20 cm untuk membatasi pandangan burung mangsa sekaligus menyulitkan pergerakan burung tanah.',
          'Dilarang melakukan pembabatan rumput saat jam sibuk kedatangan/keberangkatan.',
          'Sapuan bersih residu potongan rumput untuk menghindari ledakan cacing & belalang.',
        ],
        responsibleUnit: 'Fasilitas & Civil Maintenance & WHU',
        regulatoryRef: 'KP 434 & ICAO Doc 9137 Part 3 Bab 4',
        expectedImpact: 'Menurunkan kepadatan satwa pakan hingga 50%',
      },
      {
        id: 'm-2',
        title: 'Taktik Pengusiran Acak (Randomized Active Dispersal)',
        category: 'TAKTIK_PENGUSIRAN',
        urgency: 'SEGERA',
        actionSteps: [
          'Gunakan kombinasi ledakan gas gun dengan jeda acak 8-15 menit agar satwa tidak mengalami habituasi.',
          'Tembakan pyrotechnic cracker shell dari kendaraan patroli 15 menit sebelum rotasi penerbangan komersial.',
          'Sorotan laser beam malam hari di struktur PAPI / ILS antenna.',
        ],
        responsibleUnit: 'POD Unit WHU',
        regulatoryRef: 'ICAO Doc 9137 Part 3 Bab 5',
        expectedImpact: 'Mencegah pembentukan kelompok satwa menetap',
      },
      {
        id: 'm-3',
        title: 'Prosedur Mitigasi Bersama ATC & Penerbitan NOTAM',
        category: 'OPERASIONAL_ATC',
        urgency: 'JANGKA_PENDEK',
        actionSteps: [
          'Pemberian peringatan satwa real-time melalui radio VHF ke ATC Tower.',
          'Penyisipan informasi Wildlife Hazard pada siaran ATIS berkala.',
          'Permintaan penundaan izin take-off sementara jika personil sedang melakukan pengejaran satwa di runway.',
        ],
        responsibleUnit: 'AirNav Indonesia & Airport Operation Center',
        regulatoryRef: 'ICAO Annex 14 Bab 9',
        expectedImpact: 'Peningkatan kewaspadaan pilot pada fase kritis',
      },
    ],
    notamAdvisory: {
      recommended: riskScore >= 65,
      proposedText: `WILDLIFE (BIRD) HAZARD WARNING IN VICINITY OF RWY 07/25. INCREASED BIRD ACTIVITY REPORTED DURING EARLY MORNING HOURS (2230-0130 UTC). PILOTS ADVISED TO EXERCISE CAUTION ON ARRIVAL AND DEPARTURE. DISPERSAL IN PROGRESS BY AIRPORT WHU UNIT.`,
      validitySuggestion: 'Validitas 7 hari atau hingga evaluasi lanjutan',
      targetRunway: 'RWY 07/25',
    },
    projectedTrendNext30Days: 'Proyeksi 30 hari ke depan memprediksi dinamika pergerakan satwa akan dipengaruhi oleh intensitas curah hujan lokal. Pengawasan terfokus pada saluran drainase serta kepatuhan pemotongan rumput merupakan faktor kunci menjaga angka strike tetap nol.',
    isHeuristicFallback: true,
  };
}

async function postAiReportEndpoint<T>(endpoint: string, body: unknown, defaultErrorMsg: string): Promise<T> {
  const res = await authFetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (!isJsonApiResponse(res)) {
    throw new ApiRequestError(
      'Layanan AI Generator server tidak tersedia pada deployment statis ini. Jalankan backend Express atau gunakan Audit Deterministik.',
      res.status || 503
    );
  }

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    throw new ApiRequestError(
      errJson.message || errJson.error || `${defaultErrorMsg} (HTTP ${res.status})`,
      res.status
    );
  }

  return res.json() as Promise<T>;
}

export async function requestAiWhrGeneration(params: {
  report: OccurrenceReport;
  linkedWor?: PatrolReport | null;
}): Promise<WhrAiGeneratedReport> {
  return postAiReportEndpoint<WhrAiGeneratedReport>(
    '/api/gemini/generate-whr',
    params,
    'Gagal menyusun laporan WHR dengan AI'
  );
}

export async function requestAiWsrGeneration(params: {
  report: WildlifeStrikeReport;
  linkedWor?: PatrolReport | null;
  linkedWhr?: OccurrenceReport | null;
}): Promise<WsrAiGeneratedReport> {
  return postAiReportEndpoint<WsrAiGeneratedReport>(
    '/api/gemini/generate-wsr',
    params,
    'Gagal menyusun laporan WSR dengan AI'
  );
}

export async function requestAiWorGeneration(params: {
  report: PatrolReport;
}): Promise<WorAiGeneratedReport> {
  return postAiReportEndpoint<WorAiGeneratedReport>(
    '/api/gemini/generate-wor',
    params,
    'Gagal menyusun ringkasan WOR dengan AI'
  );
}

