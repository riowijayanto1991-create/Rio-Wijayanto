import {
  OccurrenceReport,
  PatrolReport,
  ReportRevisionChange,
  WildlifeStrikeReport
} from '../types';
import type { LikelihoodLetter, RiskMatrixConfig, SeverityLevel } from '../types/whmpRisk';
import {
  WHMP_LIKELIHOOD_SCALE,
  WHMP_RISK_MATRIX,
  WHMP_SEVERITY_SCALE
} from '../config/whmpRiskConfig';
import { checkPelumpuhanLethalMismatch } from './patrolZoneCalculator';
import { sanitizeCorporateText } from './corporateTextRules';

const VALID_LIKELIHOOD_LETTERS: LikelihoodLetter[] = ['A', 'B', 'C', 'D', 'E'];
const VALID_SEVERITY_LEVELS: SeverityLevel[] = [1, 2, 3, 4, 5];

export interface WhrMatrixEvaluationResult {
  matrixConfigured: boolean;
  likelihoodScaleLabel: string;
  severityScaleLabel: string;
  inherentLikelihood: LikelihoodLetter | '';
  inherentSeverity: SeverityLevel | 0;
  inherentScore: number;
  inherentTier: string;
  existingControls: string;
  mitigationEffectivenessVerified: boolean;
  mitigationEffectivenessEvidence: string;
  residualLikelihood: LikelihoodLetter | '';
  residualSeverity: SeverityLevel | 0;
  residualScore: number;
  residualTier: string;
  downgradeBlockedReason?: string;
  actionRequired: string;
}

export interface IntegratedAuditResult {
  statusData: 'LENGKAP' | 'INSUFFICIENT DATA' | 'PENDING VERIFICATION' | 'PERLU VERIFIKASI';
  missingFields: string[];
  inconsistencyWarnings: string[];
  nonHazardObservationNote?: string;
  computedTotalPopulasi?: number;
}

function isValidMatrixConfig(matrix?: RiskMatrixConfig | null): matrix is RiskMatrixConfig {
  if (!matrix) return false;
  return VALID_LIKELIHOOD_LETTERS.every((l) =>
    VALID_SEVERITY_LEVELS.every((s) => {
      const cell = matrix[l]?.[s];
      return Boolean(cell && typeof cell.score === 'number' && typeof cell.tier === 'string');
    })
  );
}

/**
 * Evaluates WHR Inherent vs Residual Risk using the configured WHMP Risk Matrix.
 * - Never fabricates Risk Matrix values when unconfigured (`INSUFFICIENT DATA`).
 * - Never downgrades residual risk below inherent risk without documented controls & effectiveness verification.
 */
export function evaluateWhrRiskAssessment(
  input: NonNullable<OccurrenceReport['riskAssessment']> | undefined,
  matrixConfig: RiskMatrixConfig | null = WHMP_RISK_MATRIX
): WhrMatrixEvaluationResult {
  const configured = isValidMatrixConfig(matrixConfig);
  const inhL = VALID_LIKELIHOOD_LETTERS.includes(input?.inherentLikelihood as LikelihoodLetter)
    ? (input!.inherentLikelihood as LikelihoodLetter)
    : '';
  const inhS = VALID_SEVERITY_LEVELS.includes(Number(input?.inherentSeverity) as SeverityLevel)
    ? (Number(input!.inherentSeverity) as SeverityLevel)
    : 0;

  if (!configured) {
    return {
      matrixConfigured: false,
      likelihoodScaleLabel: 'Risk Matrix belum dikonfigurasi Administrator',
      severityScaleLabel: 'Risk Matrix belum dikonfigurasi Administrator',
      inherentLikelihood: inhL,
      inherentSeverity: inhS,
      inherentScore: 0,
      inherentTier: 'INSUFFICIENT DATA',
      existingControls: input?.existingControls?.trim() || '',
      mitigationEffectivenessVerified: Boolean(input?.mitigationEffectivenessVerified),
      mitigationEffectivenessEvidence: input?.mitigationEffectivenessEvidence?.trim() || '',
      residualLikelihood: inhL,
      residualSeverity: inhS,
      residualScore: 0,
      residualTier: 'INSUFFICIENT DATA',
      downgradeBlockedReason:
        'Risk Matrix belum dikonfigurasi oleh Administrator. Nilai risiko tidak dapat dihitung otomatis.',
      actionRequired: 'Lengkapi konfigurasi Risk Matrix Administrator sebelum penetapan tingkat risiko final.'
    };
  }

  const inherentCell = inhL && inhS ? matrixConfig[inhL][inhS] : null;
  const inherentScore = inherentCell?.score || 0;
  const inherentTier = inherentCell?.tier || 'INSUFFICIENT DATA';

  const reqResL = VALID_LIKELIHOOD_LETTERS.includes(input?.residualLikelihood as LikelihoodLetter)
    ? (input!.residualLikelihood as LikelihoodLetter)
    : inhL;
  const reqResS = VALID_SEVERITY_LEVELS.includes(Number(input?.residualSeverity) as SeverityLevel)
    ? (Number(input!.residualSeverity) as SeverityLevel)
    : inhS;

  const existingControls = (input?.existingControls || '').trim();
  const effectivenessEvidence = (input?.mitigationEffectivenessEvidence || '').trim();
  const effectivenessVerified = Boolean(input?.mitigationEffectivenessVerified);

  const rawResidualCell = reqResL && reqResS ? matrixConfig[reqResL][reqResS] : null;
  const rawResidualScore = rawResidualCell?.score || 0;

  let finalResL: LikelihoodLetter | '' = reqResL;
  let finalResS: SeverityLevel | 0 = reqResS;
  let finalResScore = rawResidualScore;
  let finalResTier = rawResidualCell?.tier || 'INSUFFICIENT DATA';
  let downgradeBlockedReason: string | undefined;

  if (inherentScore > 0 && rawResidualScore > 0 && rawResidualScore < inherentScore) {
    const hasProof =
      existingControls.length >= 5 && effectivenessVerified && effectivenessEvidence.length >= 5;
    if (!hasProof) {
      finalResL = inhL;
      finalResS = inhS;
      finalResScore = inherentScore;
      finalResTier = inherentTier;
      downgradeBlockedReason =
        'Penurunan risiko (Residual < Inherent) ditolak karena pengendalian berjalan atau bukti efektivitas mitigasi belum terverifikasi.';
    }
  }

  const likelihoodScaleLabel = inhL
    ? `${inhL} (${WHMP_LIKELIHOOD_SCALE[inhL].number}) — ${WHMP_LIKELIHOOD_SCALE[inhL].labelId}`
    : 'Belum dipilih';
  const severityScaleLabel = inhS
    ? `${inhS} — ${WHMP_SEVERITY_SCALE[inhS].labelId}`
    : 'Belum dipilih';

  return {
    matrixConfigured: true,
    likelihoodScaleLabel,
    severityScaleLabel,
    inherentLikelihood: inhL,
    inherentSeverity: inhS,
    inherentScore,
    inherentTier,
    existingControls,
    mitigationEffectivenessVerified: effectivenessVerified,
    mitigationEffectivenessEvidence: effectivenessEvidence,
    residualLikelihood: finalResL,
    residualSeverity: finalResS,
    residualScore: finalResScore,
    residualTier: finalResTier,
    downgradeBlockedReason,
    actionRequired: inherentCell?.actionRequired || 'Lengkapi matriks Likelihood dan Severity.'
  };
}

/**
 * Audits WHR completeness & consistency according to MASTER SYSTEM PROMPT — WHR GENERATOR.
 */
export function auditWhrCompletenessAndConsistency(
  report: OccurrenceReport,
  matrixConfig: RiskMatrixConfig | null = WHMP_RISK_MATRIX
): IntegratedAuditResult {
  const missingFields: string[] = [];
  const inconsistencyWarnings: string[] = [];

  if (!report.hariTanggal?.trim()) missingFields.push('I. Tanggal Identifikasi');
  if (!report.waktuKejadian?.trim()) missingFields.push('I. Waktu Identifikasi');
  if (!report.pod?.trim()) missingFields.push('I. Pelapor (POD)');
  if (!report.lokasi?.trim()) missingFields.push('I. Lokasi Kejadian / Temuan');
  if (!report.sumberInformasi?.trim() && !report.linkedWorNumber?.trim()) {
    missingFields.push('I. Sumber Informasi / Referensi WOR');
  }

  if (!report.jenisOccurrence?.trim()) missingFields.push('II. Jenis Hazard');
  if (!report.jenisSatwa?.trim()) missingFields.push('II. Spesies Satwa');
  if (!report.jumlahSatwa || report.jumlahSatwa <= 0) missingFields.push('II. Jumlah Individu Satwa');
  if (!report.aktivitasPergerakan?.trim() && !report.perilakuSatwa?.trim()) {
    missingFields.push('II. Karakteristik Perilaku / Aktivitas');
  }
  if (!report.frekuensiKemunculan?.trim()) missingFields.push('II. Frekuensi Kemunculan');
  if (!report.durasiKeberadaan?.trim()) missingFields.push('II. Durasi Keberadaan');
  if (!report.coordinates?.latitude && !report.koordinatDeskripsi?.trim()) {
    missingFields.push('II. Koordinat Lokasi');
  }

  if (!report.jenisPotensiHazard?.trim() && !report.kronologi?.trim()) {
    missingFields.push('III. Deskripsi Faktor Bahaya & Kronologi');
  }

  const evalRisk = evaluateWhrRiskAssessment(report.riskAssessment, matrixConfig);
  if (!evalRisk.matrixConfigured) {
    missingFields.push('IV. Konfigurasi Risk Matrix Administrator');
  }
  if (!evalRisk.inherentLikelihood || !evalRisk.inherentSeverity) {
    missingFields.push('IV. Penilaian Risiko Inherent (Likelihood & Severity)');
  }
  if (evalRisk.downgradeBlockedReason) {
    inconsistencyWarnings.push(evalRisk.downgradeBlockedReason);
  }

  const exp = report.operationalExposure;
  const hasAnyExposure =
    exp &&
    (exp.runway ||
      exp.taxiway ||
      exp.apron ||
      exp.approachDeparturePath ||
      exp.runwayStrip ||
      exp.obstacleLimitationSurface ||
      exp.birdMigrationPath ||
      exp.aviationActivity);
  if (!hasAnyExposure) {
    missingFields.push('V. Eksposur Operasional (Runway/Taxiway/Apron/Approach)');
  }

  if (
    (!report.mitigationPlan || report.mitigationPlan.length === 0) &&
    (!report.rekomendasiMitigasi || report.rekomendasiMitigasi.length === 0)
  ) {
    missingFields.push('VI. Rencana Pengendalian Risiko');
  }

  // Consistency check: sighting alone vs hazard qualification
  const isRunwayExposureYes = exp?.runway === 'Ya' || exp?.approachDeparturePath === 'Ya';
  const lowSeverity = evalRisk.inherentSeverity > 0 && evalRisk.inherentSeverity <= 2;
  if (isRunwayExposureYes && lowSeverity && (report.jumlahSatwa || 0) >= 10) {
    inconsistencyWarnings.push(
      'Eksposur Runway/Approach bernilai Ya dengan populasi >= 10 ekor namun Severity <= 2; verifikasi ulang potensi dampak penerbangan.'
    );
  }
  if ((report.frekuensiKemunculan || '').trim() && !report.riskAssessment?.inherentLikelihood) {
    inconsistencyWarnings.push(
      'Frekuensi kemunculan dicatat namun Likelihood pada Risk Matrix belum ditetapkan (jangan menyamakan frekuensi dengan probabilitas strike tanpa metodologi).'
    );
  }

  const nonHazardObservationNote =
    'Catatan Prinsip WHR: Keberadaan satwa hasil observasi (WOR) tidak otomatis menjadi hazard atau strike tanpa evaluasi faktor bahaya, eksposur area pergerakan pesawat, dan Risk Matrix resmi.';

  return {
    statusData: missingFields.length > 0 ? 'INSUFFICIENT DATA' : 'LENGKAP',
    missingFields,
    inconsistencyWarnings,
    nonHazardObservationNote
  };
}

/**
 * Audits WSR completeness, evidence integrity & Chain-of-Custody rules according to MASTER SYSTEM PROMPT — WSR GENERATOR.
 */
export function auditWsrCompletenessAndConsistency(
  report: WildlifeStrikeReport
): IntegratedAuditResult {
  const missingFields: string[] = [];
  const inconsistencyWarnings: string[] = [];

  if (!report.hariTanggal?.trim()) missingFields.push('I. Tanggal Kejadian');
  if (!report.waktuKejadian?.trim()) missingFields.push('I. Waktu Kejadian');
  if (!report.waktuPenerimaanLaporan?.trim()) missingFields.push('I. Waktu Penerimaan Laporan (Dipisahkan dari Waktu Kejadian)');
  if (!report.waktuInvestigasi?.trim()) missingFields.push('I. Waktu Investigasi Lapangan');
  if (!report.operatorAirline?.trim()) missingFields.push('I. Operator / Maskapai');
  if (!report.flightNumber?.trim()) missingFields.push('I. Nomor Penerbangan');
  if (!report.aircraftType?.trim()) missingFields.push('I. Tipe Pesawat');
  if (!report.registration?.trim()) missingFields.push('I. Registrasi Pesawat');
  if (!report.runwayTaxiway?.trim()) missingFields.push('I. Runway / Area Pergerakan');

  const hasChronology =
    Boolean(report.kronologiStrike?.trim()) ||
    Boolean(report.chronologyBySource?.initialReport?.trim()) ||
    Boolean(report.chronologyBySource?.pilot?.trim()) ||
    Boolean(report.chronologyBySource?.atc?.trim());
  if (!hasChronology) missingFields.push('II. Kronologi Kejadian Berdasarkan Sumber');

  if (!report.wildlifeDetails?.certaintyStatus) {
    missingFields.push('III. Status Kepastian Identifikasi Satwa');
  }
  if (report.identifikasi === 'Teridentifikasi' && !report.jenisWildlife?.trim()) {
    inconsistencyWarnings.push(
      'Status identifikasi satwa bertanda Teridentifikasi namun nama spesies kosong.'
    );
  }
  if (
    report.wildlifeDetails?.certaintyStatus === 'Confirmed' &&
    !report.wildlifeDetails?.identificationMethod?.trim() &&
    !report.wildlifeDetails?.scientificName?.trim()
  ) {
    inconsistencyWarnings.push(
      'Status spesies Confirmed namun nama ilmiah / metode identifikasi biologis belum diisi.'
    );
  }

  const impactStatus = report.operationalImpactStatus || report.damageStatus;
  if (!impactStatus) {
    missingFields.push('V. Evaluasi Kerusakan & Status Dampak Pesawat');
  }

  const hasEvidenceRows = Boolean(report.evidenceRegister && report.evidenceRegister.length > 0);
  const hasAnyEvidenceFlag = Boolean(
    report.evidence?.fotoSatwaCarcass ||
      report.evidence?.fotoLokasi ||
      report.evidence?.fotoKerusakan ||
      report.evidence?.video ||
      (report.fotos && report.fotos.length > 0)
  );
  if (!hasEvidenceRows && !hasAnyEvidenceFlag) {
    missingFields.push('VI. Evidence Register & Chain of Custody (Pending Verification)');
  }

  if (!report.incidentClassification) {
    missingFields.push('VIII. Klasifikasi Insiden (Reported/Confirmed/Suspected/Unverified/False)');
  }

  // Mandatory principle: Carcass/feathers alone do NOT prove a wildlife strike
  const hasCarcass =
    report.kondisiWildlife === 'Carcass/Sisa' ||
    report.kondisiWildlife === 'Mati' ||
    Boolean(report.evidence?.fotoSatwaCarcass);
  const hasFlightImpactEvidence =
    Boolean(report.chronologyBySource?.pilot?.trim()) ||
    Boolean(report.chronologyBySource?.engineering?.trim()) ||
    Boolean(report.chronologyBySource?.aircraftInspection?.trim()) ||
    Boolean(report.engineeringInspectionRef?.trim()) ||
    impactStatus === 'Damage' ||
    impactStatus === 'Minor Damage' ||
    impactStatus === 'Substantial Damage' ||
    impactStatus === 'Severe Damage';

  if (
    hasCarcass &&
    !hasFlightImpactEvidence &&
    report.incidentClassification === 'Confirmed Wildlife Strike'
  ) {
    inconsistencyWarnings.push(
      'Temuan bangkai/bulu tidak otomatis membuktikan wildlife strike. Lengkapi konfirmasi pilot, teknisi/engineering, atau bukti benturan pesawat sebelum menetapkan Confirmed Wildlife Strike.'
    );
  }

  // Check discrepancy between damage status & damaged component description
  const damageDescText = [
    report.bagianKerusakan,
    report.damagedComponents?.engineIngestion,
    report.damagedComponents?.windshield,
    report.damagedComponents?.radome,
    report.damagedComponents?.wingFuselage,
    report.damagedComponents?.landingGear
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  if (
    (report.damageStatus === 'No Damage' || report.operationalImpactStatus === 'No Damage') &&
    damageDescText.length > 3 &&
    !/^(nihil|tidak ada|-)$/i.test(damageDescText)
  ) {
    inconsistencyWarnings.push(
      'Status dampak tercatat "No Damage" namun rincian kerusakan komponen pesawat berisi deskripsi kerusakan. Verifikasi ulang dengan Engineering/Maskapai.'
    );
  }

  // Check Chain of Custody completeness on registered evidence rows
  if (hasEvidenceRows) {
    const incompleteCoc = (report.evidenceRegister || []).some(
      (ev) => !ev.sampleNumber?.trim() || !ev.collectorName?.trim() || !ev.collectionLocation?.trim()
    );
    if (incompleteCoc) {
      inconsistencyWarnings.push(
        'Beberapa baris Evidence Register belum melengkapi Nomor Sampel, Lokasi Pengambilan, atau Nama Pengambil untuk menjaga Chain of Custody.'
      );
    }
  }

  return {
    statusData: missingFields.length > 0 ? 'PENDING VERIFICATION' : 'LENGKAP',
    missingFields,
    inconsistencyWarnings
  };
}

/**
 * Computes deterministic population totals and audits WOR completeness without altering observed values.
 */
export function auditWorCompletenessAndConsistency(report: PatrolReport): IntegratedAuditResult {
  const missingFields: string[] = [];
  const inconsistencyWarnings: string[] = [];

  if (!report.hariTanggal?.trim()) missingFields.push('I. Hari & Tanggal Patroli');
  if (!report.waktuPatroli?.trim()) missingFields.push('I. Waktu Patroli');
  if (!report.pod || report.pod.length === 0) missingFields.push('I. Person on Duty (POD)');
  if (!report.rutePatroli?.trim()) missingFields.push('II. Rute Patroli');
  if (!report.cuaca) missingFields.push('I. Kondisi Cuaca');

  const computedFromZoneFindings = (report.zoneFindings || []).reduce(
    (sum, item) => sum + (Number(item.count) || 0),
    0
  );
  const computedFromLegacy = (report.temuanSatwa || []).reduce(
    (sum, item) => sum + (Number(item.jumlah) || 0),
    0
  );
  const computedTotalPopulasi =
    report.zoneFindings && report.zoneFindings.length > 0
      ? computedFromZoneFindings
      : computedFromLegacy;

  if (Number(report.totalPopulasiTeramati || 0) !== computedTotalPopulasi) {
    inconsistencyWarnings.push(
      `Ketidaksesuaian jumlah individu: totalPopulasiTeramati (${report.totalPopulasiTeramati}) berbeda dengan hasil penjumlahan temuan valid (${computedTotalPopulasi}).`
    );
  }

  const lethalMismatch = checkPelumpuhanLethalMismatch(
    report.zoneFindings || [],
    report.selectiveLethal?.items || [],
    report.selectiveLethal?.totalLethal || 0
  );
  if (lethalMismatch.hasMismatch) {
    inconsistencyWarnings.push(
      `Ditemukan perilaku Pelumpuhan (${lethalMismatch.totalPelumpuhanEkor} ekor: ${lethalMismatch.speciesNames.join(', ') || '-'} di Zona ${lethalMismatch.zonesAffected.join(', ')}) namun ringkasan Selective Lethal Control masih 0 ekor.`
    );
  }

  return {
    statusData: missingFields.length > 0 ? 'PERLU VERIFIKASI' : 'LENGKAP',
    missingFields,
    inconsistencyWarnings,
    computedTotalPopulasi
  };
}

/**
 * Computes field-level diff changes for formal report revisions (WOR/WHR/WSR).
 */
export function computeReportRevisionDiff<T extends Record<string, any>>(
  previous: T | null | undefined,
  next: T,
  watchedFields: Array<{ key: keyof T; label: string }>
): ReportRevisionChange[] {
  if (!previous) return [];
  const changes: ReportRevisionChange[] = [];
  for (const item of watchedFields) {
    const rawBefore = previous[item.key];
    const rawAfter = next[item.key];
    const strBefore = typeof rawBefore === 'object' ? JSON.stringify(rawBefore ?? '') : String(rawBefore ?? '');
    const strAfter = typeof rawAfter === 'object' ? JSON.stringify(rawAfter ?? '') : String(rawAfter ?? '');
    if (strBefore !== strAfter) {
      changes.push({
        field: String(item.key),
        label: sanitizeCorporateText(item.label),
        before: strBefore.slice(0, 240) || '-',
        after: strAfter.slice(0, 240) || '-'
      });
    }
  }
  return changes;
}
