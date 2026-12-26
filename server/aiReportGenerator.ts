import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import type {
  OccurrenceReport,
  PatrolReport,
  WhrAiGeneratedReport,
  WildlifeStrikeReport,
  WorAiGeneratedReport,
  WsrAiGeneratedReport
} from "../src/types";
import { whmpRiskStore } from "./whmpRiskStore";
import {
  auditWhRWithStoreSafe,
  computeWorAuditAndTotals
} from "./aiReportServerHelpers";
import {
  auditWsrCompletenessAndConsistency,
  evaluateWhrRiskAssessment
} from "../src/utils/integratedReportValidators";
import { sanitizeCorporateText } from "../src/utils/corporateTextRules";

dotenv.config();

const DEFAULT_INTERACTIONS_MODEL = "gemini-helium";

export class AiServiceUnavailableError extends Error {
  statusCode: number;
  errorCode: string;
  constructor(message: string, statusCode = 503, errorCode = "GEMINI_API_KEY_MISSING") {
    super(message);
    this.name = "AiServiceUnavailableError";
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
}

function getInteractionsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new AiServiceUnavailableError(
      "GEMINI_API_KEY belum dikonfigurasi pada server. Lengkapi variabel lingkungan server untuk menggunakan Generator AI.",
      503,
      "GEMINI_API_KEY_MISSING"
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
}

function extractTextFromInteraction(interaction: any): string {
  if (!interaction || typeof interaction !== "object") return "";
  if (typeof interaction.output_text === "string" && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  const outputs = interaction.outputs;
  if (Array.isArray(outputs)) {
    for (let i = outputs.length - 1; i >= 0; i--) {
      const out = outputs[i];
      if (out && out.type === "text" && typeof out.text === "string" && out.text.trim()) {
        return out.text.trim();
      }
    }
  }
  const steps = interaction.steps;
  if (Array.isArray(steps)) {
    for (let i = steps.length - 1; i >= 0; i--) {
      const step = steps[i];
      if (step && step.type === "model_output" && Array.isArray(step.content)) {
        for (let j = step.content.length - 1; j >= 0; j--) {
          const part = step.content[j];
          if (part && part.type === "text" && typeof part.text === "string" && part.text.trim()) {
            return part.text.trim();
          }
        }
      }
    }
  }
  return "";
}

function parseInteractionJson(rawText: string): any {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  return JSON.parse(cleaned);
}

function sanitizeDeepStrings<T>(val: T): T {
  if (typeof val === "string") {
    return sanitizeCorporateText(val) as unknown as T;
  }
  if (Array.isArray(val)) {
    return val.map((item) => sanitizeDeepStrings(item)) as unknown as T;
  }
  if (val && typeof val === "object") {
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      next[k] = sanitizeDeepStrings(v);
    }
    return next as T;
  }
  return val;
}

export async function generateWhrReportWithGemini(
  report: OccurrenceReport,
  linkedWor?: PatrolReport | null
): Promise<WhrAiGeneratedReport> {
  const whmpCfg = whmpRiskStore.getConfig();
  const audit = auditWhRWithStoreSafe(report, whmpCfg.matrixConfig);
  const riskEval = evaluateWhrRiskAssessment(report.riskAssessment, whmpCfg.matrixConfig);

  const ai = getInteractionsClient();

  const systemInstruction = `Anda adalah AI Wildlife Hazard Risk Assessment Assistant pada Unit Wildlife Hazard, ARFF Division, PT Angkasa Pura Indonesia, Bandar Udara Internasional Soekarno-Hatta (CGK/WIII).
ATURAN KERAS:
1. Dilarang menulis kata "airside", "Airside Safety", "CGK AIRSIDE", "KP 326", "KP326", atau "sisi udara". Gunakan "Area pergerakan pesawat", "Bandar Udara Internasional Soekarno-Hatta (CGK/WIII)", dan "ICAO Doc 9137 Part 3".
2. Keberadaan satwa hasil observasi (WOR) tidak otomatis menjadi hazard atau strike.
3. Pisahkan Inherent Risk dan Residual Risk secara eksplisit. Dilarang menurunkan tingkat risiko tanpa bukti pengendalian dan verifikasi efektivitas mitigasi.
4. Gunakan hanya data aktual; tandai field yang kosong sebagai "INSUFFICIENT DATA". Dilarang mengarang angka, spesies, skor matriks, atau fakta baru.
5. Gunakan bahasa Indonesia formal standar investigasi dan manajemen keselamatan penerbangan sipil (ICAO Annex 14 & Doc 9137 Part 3).`;

  const responseSchema = {
    type: "object",
    properties: {
      ringkasanEksekutif: { type: "string" },
      identifikasiHazard: { type: "string" },
      analisisFaktorBahaya: { type: "string" },
      evaluasiRisiko: { type: "string" },
      eksposurOperasional: { type: "string" },
      rencanaPengendalian: { type: "string" },
      evaluasiMonitoring: { type: "string" },
      kesimpulanRekomendasi: { type: "string" },
      additionalInconsistencies: {
        type: "array",
        items: { type: "string" }
      }
    },
    required: [
      "ringkasanEksekutif",
      "identifikasiHazard",
      "analisisFaktorBahaya",
      "evaluasiRisiko",
      "eksposurOperasional",
      "rencanaPengendalian",
      "evaluasiMonitoring",
      "kesimpulanRekomendasi",
      "additionalInconsistencies"
    ]
  };

  const promptPayload = {
    identitasDokumen: {
      instansi: "PT ANGKASA PURA INDONESIA - ARFF DIVISION",
      unit: "UNIT WILDLIFE HAZARD",
      bandara: "BANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (CGK/WIII)",
      judul: "WHR — WILDLIFE HAZARD REPORT",
      nomorDokumen: report.reportNumber,
      linkedWorNumber: linkedWor?.reportNumber || report.linkedWorNumber || null
    },
    dataInputAktual: {
      hariTanggal: report.hariTanggal || "INSUFFICIENT DATA",
      waktuKejadian: report.waktuKejadian || "INSUFFICIENT DATA",
      pelapor: report.pod || "INSUFFICIENT DATA",
      pleton: report.pleton || "INSUFFICIENT DATA",
      lokasi: report.lokasi || "INSUFFICIENT DATA",
      gridLocation: report.gridLocation || "INSUFFICIENT DATA",
      runwayTaxiwayArea: report.runwayTaxiwayArea || "INSUFFICIENT DATA",
      koordinat: report.coordinates || report.koordinatDeskripsi || "INSUFFICIENT DATA",
      sumberInformasi: report.sumberInformasi || "INSUFFICIENT DATA",
      jenisHazard: report.jenisOccurrence || "INSUFFICIENT DATA",
      spesiesSatwa: report.jenisSatwa || "INSUFFICIENT DATA",
      jumlahIndividu: report.jumlahSatwa ?? 0,
      kondisiSatwa: report.kondisiSatwa || "INSUFFICIENT DATA",
      perilakuAktivitas: report.perilakuSatwa || report.aktivitasPergerakan || "INSUFFICIENT DATA",
      frekuensiKemunculan: report.frekuensiKemunculan || "INSUFFICIENT DATA",
      durasiKeberadaan: report.durasiKeberadaan || "INSUFFICIENT DATA",
      cuaca: report.cuaca || "INSUFFICIENT DATA",
      suhu: report.suhu || "INSUFFICIENT DATA",
      visibilitas: report.visibility || "INSUFFICIENT DATA",
      kronologi: report.kronologi || "INSUFFICIENT DATA",
      potensiHazard: report.jenisPotensiHazard || "INSUFFICIENT DATA",
      potensiDampak: report.potensiDampakOperasi || "INSUFFICIENT DATA",
      sembilanFaktorBahaya: report.hazardFactors || {},
      penilaianRisikoTerhitung: riskEval,
      eksposurOperasional: report.operationalExposure || {},
      tindakanPenanganan: report.tindakan || {},
      hasilPenanganan: report.hasilPenanganan || "INSUFFICIENT DATA",
      rencanaPengendalian: report.mitigationPlan || report.rekomendasiMitigasi || [],
      rencanaMonitoring: report.monitoringPlan || "INSUFFICIENT DATA",
      catatanAuditDeterministik: {
        missingFields: audit.missingFields,
        inconsistencyWarnings: audit.inconsistencyWarnings
      }
    },
    referensiWorTerkait: linkedWor
      ? {
          reportNumber: linkedWor.reportNumber,
          hariTanggal: linkedWor.hariTanggal,
          waktuPatroli: linkedWor.waktuPatroli,
          totalPopulasiTeramati: linkedWor.totalPopulasiTeramati,
          kondisiVegetasi: linkedWor.kondisiVegetasi,
          kondisiDrainase: linkedWor.kondisiDrainase,
          potensiAttractant: linkedWor.potensiAttractant
        }
      : null
  };

  const interaction = await (ai.interactions as any).create({
    model: DEFAULT_INTERACTIONS_MODEL,
    system_instruction: systemInstruction,
    input: `Susun narasi formal laporan WHR (Wildlife Hazard Report) sesuai struktur 8 bagian ICAO berdasarkan data faktual berikut:\n${JSON.stringify(promptPayload, null, 2)}`,
    store: false,
    generation_config: {
      temperature: 0.15
    },
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: responseSchema
    }
  });

  const textOutput = extractTextFromInteraction(interaction);
  if (!textOutput) {
    throw new AiServiceUnavailableError(
      "Respons AI kosong saat menyusun laporan WHR.",
      502,
      "GEMINI_EMPTY_RESPONSE"
    );
  }

  const parsed = sanitizeDeepStrings(parseInteractionJson(textOutput));
  const mergedWarnings = Array.from(
    new Set([
      ...audit.inconsistencyWarnings,
      ...(Array.isArray(parsed.additionalInconsistencies) ? parsed.additionalInconsistencies : [])
    ])
  ).filter(Boolean);

  return {
    generatedAt: new Date().toISOString(),
    modelUsed: DEFAULT_INTERACTIONS_MODEL,
    statusData: audit.statusData === "LENGKAP" ? "LENGKAP" : "INSUFFICIENT DATA",
    missingFields: audit.missingFields,
    inconsistencyWarnings: mergedWarnings,
    nonHazardObservationNote: audit.nonHazardObservationNote,
    sections: {
      ringkasanEksekutif: parsed.ringkasanEksekutif || "INSUFFICIENT DATA",
      identifikasiHazard: parsed.identifikasiHazard || "INSUFFICIENT DATA",
      analisisFaktorBahaya: parsed.analisisFaktorBahaya || "INSUFFICIENT DATA",
      evaluasiRisiko: parsed.evaluasiRisiko || "INSUFFICIENT DATA",
      eksposurOperasional: parsed.eksposurOperasional || "INSUFFICIENT DATA",
      rencanaPengendalian: parsed.rencanaPengendalian || "INSUFFICIENT DATA",
      evaluasiMonitoring: parsed.evaluasiMonitoring || "INSUFFICIENT DATA",
      kesimpulanRekomendasi: parsed.kesimpulanRekomendasi || "INSUFFICIENT DATA"
    }
  };
}

export async function generateWsrReportWithGemini(
  report: WildlifeStrikeReport,
  linkedWor?: PatrolReport | null,
  linkedWhr?: OccurrenceReport | null
): Promise<WsrAiGeneratedReport> {
  const audit = auditWsrCompletenessAndConsistency(report);
  const ai = getInteractionsClient();

  const systemInstruction = `Anda adalah AI Wildlife Strike Investigation Reporting Assistant pada Unit Wildlife Hazard, ARFF Division, PT Angkasa Pura Indonesia, Bandar Udara Internasional Soekarno-Hatta (CGK/WIII).
ATURAN KERAS:
1. Dilarang menulis kata "airside", "Airside Safety", "CGK AIRSIDE", "KP 326", "KP326", atau "sisi udara". Gunakan "Area pergerakan pesawat", "Bandar Udara Internasional Soekarno-Hatta (CGK/WIII)", dan "ICAO Doc 9137 Part 3".
2. Pisahkan waktu kejadian, waktu penerimaan laporan, dan waktu investigasi secara tegas.
3. Pisahkan kronologi per sumber (laporan awal, pilot, ATC, Ground Handling, engineering, pemeriksaan pesawat, tindakan pasca-kejadian).
4. Temuan bangkai/bulu tidak otomatis membuktikan wildlife strike. Dilarang menebak spesies, nomor penerbangan, atau kerusakan jika belum terverifikasi — tulis "Pending Verification" atau "Unknown".
5. Jika terdapat WOR atau WHR terkait, jelaskan hubungannya tanpa memaksakan hubungan sebab akibat langsung tanpa bukti investigasi.
6. Gunakan bahasa Indonesia teknis investigasi keselamatan penerbangan sipil yang objektif.`;

  const responseSchema = {
    type: "object",
    properties: {
      ringkasanInsiden: { type: "string" },
      kronologiTerverifikasi: { type: "string" },
      identifikasiBiologis: { type: "string" },
      evaluasiKerusakanDampak: { type: "string" },
      evaluasiEvidenceCustody: { type: "string" },
      analisisInvestigasi: { type: "string" },
      kesimpulanRekomendasi: { type: "string" },
      additionalInconsistencies: {
        type: "array",
        items: { type: "string" }
      }
    },
    required: [
      "ringkasanInsiden",
      "kronologiTerverifikasi",
      "identifikasiBiologis",
      "evaluasiKerusakanDampak",
      "evaluasiEvidenceCustody",
      "analisisInvestigasi",
      "kesimpulanRekomendasi",
      "additionalInconsistencies"
    ]
  };

  const promptPayload = {
    identitasDokumen: {
      instansi: "PT ANGKASA PURA INDONESIA - ARFF DIVISION",
      unit: "UNIT WILDLIFE HAZARD",
      bandara: "BANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (CGK/WIII)",
      judul: "WSR — WILDLIFE STRIKE REPORT",
      nomorDokumen: report.reportNumber,
      linkedWorNumber: linkedWor?.reportNumber || report.linkedWorNumber || null,
      linkedWhrNumber: linkedWhr?.reportNumber || report.linkedWhrNumber || null
    },
    dataInsiden: {
      hariTanggal: report.hariTanggal || "Pending Verification",
      waktuKejadian: report.waktuKejadian || "Pending Verification",
      waktuPenerimaanLaporan: report.waktuPenerimaanLaporan || "Pending Verification",
      waktuInvestigasi: report.waktuInvestigasi || "Pending Verification",
      maskapai: report.operatorAirline || "Pending Verification",
      nomorPenerbangan: report.flightNumber || "Pending Verification",
      registrasiPesawat: report.registration || "Pending Verification",
      tipePesawat: report.aircraftType || "Pending Verification",
      origin: report.origin || "Pending Verification",
      destination: report.destination || "Pending Verification",
      runwayTaxiway: report.runwayTaxiway || "Pending Verification",
      fasePenerbangan: report.fasePenerbangan,
      sumberLaporan: report.sumberInformasi,
      cuaca: report.weatherCondition || "Pending Verification",
      cctv: report.cctvInfo || "Pending Verification"
    },
    kronologiPerSumber: report.chronologyBySource || { initialReport: report.kronologiStrike },
    identifikasiBiologis: {
      spesies: report.jenisWildlife || "Pending Verification",
      jumlah: report.jumlahWildlife ?? 0,
      kondisi: report.kondisiWildlife,
      detailBiologis: report.wildlifeDetails || {}
    },
    evaluasiKerusakan: {
      operationalImpactStatus: report.operationalImpactStatus || "Pending Technical Verification",
      damageStatus: report.damageStatus || "Damage Unknown",
      komponenTerdampak: report.damagedComponents || report.bagianKerusakan,
      engineeringInspectionRef: report.engineeringInspectionRef || "Pending Verification",
      delayMenit: report.operationalDelayMinutes ?? null,
      dampakPenerbangan: report.dampakPenerbangan || "Pending Verification"
    },
    evidenceRegister: report.evidenceRegister || [],
    analisisInvestigasi: report.investigationAnalysis || report.investigasiAwal,
    klasifikasiInsiden: report.incidentClassification || "Reported Wildlife Strike",
    capaActions: report.capaActions || report.mitigasi,
    auditDeterministik: audit
  };

  const interaction = await (ai.interactions as any).create({
    model: DEFAULT_INTERACTIONS_MODEL,
    system_instruction: systemInstruction,
    input: `Susun narasi investigasi formal WSR (Wildlife Strike Report) CGK/WIII berdasarkan data aktual berikut:\n${JSON.stringify(promptPayload, null, 2)}`,
    store: false,
    generation_config: {
      temperature: 0.15
    },
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: responseSchema
    }
  });

  const textOutput = extractTextFromInteraction(interaction);
  if (!textOutput) {
    throw new AiServiceUnavailableError(
      "Respons AI kosong saat menyusun laporan WSR.",
      502,
      "GEMINI_EMPTY_RESPONSE"
    );
  }

  const parsed = sanitizeDeepStrings(parseInteractionJson(textOutput));
  const mergedWarnings = Array.from(
    new Set([
      ...audit.inconsistencyWarnings,
      ...(Array.isArray(parsed.additionalInconsistencies) ? parsed.additionalInconsistencies : [])
    ])
  ).filter(Boolean);

  return {
    generatedAt: new Date().toISOString(),
    modelUsed: DEFAULT_INTERACTIONS_MODEL,
    statusData: audit.statusData === "LENGKAP" ? "LENGKAP" : "PENDING VERIFICATION",
    missingFields: audit.missingFields,
    inconsistencyWarnings: mergedWarnings,
    sections: {
      ringkasanInsiden: parsed.ringkasanInsiden || "Pending Verification",
      kronologiTerverifikasi: parsed.kronologiTerverifikasi || "Pending Verification",
      identifikasiBiologis: parsed.identifikasiBiologis || "Pending Verification",
      evaluasiKerusakanDampak: parsed.evaluasiKerusakanDampak || "Pending Verification",
      evaluasiEvidenceCustody: parsed.evaluasiEvidenceCustody || "Pending Verification",
      analisisInvestigasi: parsed.analisisInvestigasi || "Pending Verification",
      kesimpulanRekomendasi: parsed.kesimpulanRekomendasi || "Pending Verification"
    }
  };
}

export async function generateWorNarrativeWithGemini(
  report: PatrolReport
): Promise<WorAiGeneratedReport> {
  const audit = computeWorAuditAndTotals(report);
  const ai = getInteractionsClient();

  const systemInstruction = `Anda adalah asisten dokumentasi resmi Unit Wildlife Hazard, ARFF Division, Bandar Udara Internasional Soekarno-Hatta (CGK/WIII).
ATURAN KERAS:
1. Dilarang menulis kata "airside", "Airside Safety", "CGK AIRSIDE", "KP 326", "KP326", atau "sisi udara". Gunakan "Area pergerakan pesawat" dan "ICAO Doc 9137 Part 3".
2. Dilarang mengubah angka populasi satwa. Gunakan angka penjumlahan valid yang disediakan (${audit.computedTotalPopulasi} individu).
3. Observasi satwa dalam WOR bukan hazard/strike secara otomatis. Susun redaksi formal bahasa Indonesia sesuai temuan aktual lapangan.`;

  const responseSchema = {
    type: "object",
    properties: {
      narrativeSummary: { type: "string" },
      additionalInconsistencies: {
        type: "array",
        items: { type: "string" }
      }
    },
    required: ["narrativeSummary", "additionalInconsistencies"]
  };

  const promptPayload = {
    reportNumber: report.reportNumber,
    hariTanggal: report.hariTanggal,
    pleton: report.pleton,
    dinas: report.dinas,
    waktuPatroli: report.waktuPatroli,
    rutePatroli: report.rutePatroli,
    cuaca: report.cuaca,
    situasiOperasional: report.situasiOperasional,
    totalPopulasiTerhitung: audit.computedTotalPopulasi,
    zoneFindings: report.zoneFindings || [],
    temuanSatwaLegacy: report.temuanSatwa || [],
    habitat: {
      kondisiVegetasi: report.kondisiVegetasi,
      kondisiDrainase: report.kondisiDrainase,
      potensiAttractant: report.potensiAttractant,
      areaPerhatian: report.areaPerhatian
    },
    pengendalian: {
      nonLethal: report.nonLethal,
      selectiveLethal: report.selectiveLethal
    },
    kesimpulan: report.kesimpulan,
    mitigasi: report.mitigasi,
    catatanAudit: audit
  };

  const interaction = await (ai.interactions as any).create({
    model: DEFAULT_INTERACTIONS_MODEL,
    system_instruction: systemInstruction,
    input: `Susun ringkasan narasi formal WOR (Wildlife Observation Report) berdasarkan data tervalidasi berikut:\n${JSON.stringify(promptPayload, null, 2)}`,
    store: false,
    generation_config: {
      temperature: 0.15
    },
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: responseSchema
    }
  });

  const textOutput = extractTextFromInteraction(interaction);
  if (!textOutput) {
    throw new AiServiceUnavailableError(
      "Respons AI kosong saat menyusun ringkasan WOR.",
      502,
      "GEMINI_EMPTY_RESPONSE"
    );
  }

  const parsed = sanitizeDeepStrings(parseInteractionJson(textOutput));
  const mergedWarnings = Array.from(
    new Set([
      ...audit.inconsistencyWarnings,
      ...(Array.isArray(parsed.additionalInconsistencies) ? parsed.additionalInconsistencies : [])
    ])
  ).filter(Boolean);

  return {
    generatedAt: new Date().toISOString(),
    modelUsed: DEFAULT_INTERACTIONS_MODEL,
    statusData: audit.statusData === "LENGKAP" ? "LENGKAP" : "PERLU VERIFIKASI",
    missingFields: audit.missingFields,
    inconsistencyWarnings: mergedWarnings,
    computedTotalPopulasi: audit.computedTotalPopulasi ?? report.totalPopulasiTeramati ?? 0,
    narrativeSummary: parsed.narrativeSummary || "Ringkasan tidak tersedia."
  };
}
