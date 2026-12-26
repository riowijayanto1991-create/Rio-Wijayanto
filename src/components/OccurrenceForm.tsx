import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  ShieldAlert, 
  Save, 
  Download, 
  Share2, 
  CheckCircle2, 
  Plus, 
  Trash2, 
  AlertTriangle,
  Edit3,
  X,
  Sparkles,
  Calendar,
  RotateCcw,
  Bookmark,
  Camera,
  Link2,
  Bot,
  ShieldCheck,
  Lock,
  Activity
} from 'lucide-react';
import { getActiveDutyInfo } from '../utils/dutyRosterService';
import {
  OccurrenceReport,
  PatrolReport,
  Pleton,
  Dinas,
  Cuaca,
  OccurrenceStatus,
  WhrOperationalExposureStatus,
  WhrMitigationActionItem,
  WhrActionStatus,
  WhrAiGeneratedReport
} from '../types';
import { exportOccurrencePDF } from '../utils/pdfExport';
import { DateTimeCalendarPicker } from './DateTimeCalendarPicker';
import { DocumentationUpload } from './DocumentationUpload';
import { IncidentLocationPickerModal } from './IncidentLocationPickerModal';
import { MapPin, Navigation } from 'lucide-react';
import { generateSequentialReportNumber, formatReportCreationTime } from '../utils/reportNumberGenerator';
import { WHMP_ZONES, WHMP_LIKELIHOOD_SCALE, WHMP_SEVERITY_SCALE, WHMP_RISK_MATRIX } from '../config/whmpRiskConfig';
import type { LikelihoodLetter, SeverityLevel } from '../types/whmpRisk';
import { getCachedKkopConfig, getCachedKkopSurfaces } from '../services/kkopService';
import { matchReportWithKkop } from '../utils/kkopGeoUtils';
import { Layers } from 'lucide-react';
import { LiveMetarFormSyncBar } from './wbwhi/LiveMetarFormSyncBar';
import { useAuth } from '../context/AuthContext';
import { getUserDraftStorageKey } from '../utils/offlineSyncQueue';
import { useI18n } from '../i18n/I18nContext';
import { resolveCanonicalCode, getDomainLabel, getShiftDisplay } from '../i18n/domainCodes';
import { formatLocaleDateTime, formatLocaleNumber } from '../utils/i18nFormat';
import {
  allocateSequentialReportNumber,
  buildFormalRevisionFields
} from '../services/firestoreService';
import {
  evaluateWhrRiskAssessment,
  auditWhrCompletenessAndConsistency,
  computeReportRevisionDiff
} from '../utils/integratedReportValidators';
import { requestAiWhrGeneration } from '../utils/geminiAiService';
import { sanitizeCorporateText } from '../utils/corporateTextRules';
import type { RegulationDoc, SelectedRegulationRef } from '../types/regulations';
import { RegulationRefSelector } from './regulations/RegulationRefSelector';

interface OccurrenceFormProps {
  onSaveReport: (report: OccurrenceReport) => Promise<boolean | void> | boolean | void;
  onOpenBroadcast: (report: OccurrenceReport) => void;
  onNavigateToHistory?: () => void;
  initialData?: OccurrenceReport | null;
  isEditMode?: boolean;
  onCancelEdit?: () => void;
  onOpenDutyRoster?: () => void;
  existingReports?: OccurrenceReport[];
  patrolReports?: PatrolReport[];
  regulations?: RegulationDoc[];
  staleVerificationMonths?: number;
  onOpenRegulationDetail?: (regId: string) => void;
}

export const OccurrenceForm: React.FC<OccurrenceFormProps> = ({
  onSaveReport,
  onOpenBroadcast,
  onNavigateToHistory,
  initialData,
  isEditMode = false,
  onCancelEdit,
  onOpenDutyRoster,
  existingReports = [],
  patrolReports = [],
  regulations = [],
  staleVerificationMonths = 12,
  onOpenRegulationDetail
}) => {
  const { user } = useAuth();
  const { lang, t } = useI18n();
  const draftStorageKey = useMemo(() => getUserDraftStorageKey(user?.id, 'occurrence'), [user?.id]);
  const [createdAt] = useState<string>(() => initialData?.createdAt || new Date().toISOString());
  const [reportNumber, setReportNumber] = useState<string>(() => {
    if (initialData?.reportNumber) return initialData.reportNumber;
    return generateSequentialReportNumber('WHR', existingReports, initialData?.createdAt || new Date().toISOString());
  });

  useEffect(() => {
    if (!initialData && !isEditMode) {
      setReportNumber(generateSequentialReportNumber('WHR', existingReports, createdAt));
    }
  }, [existingReports, initialData, isEditMode, createdAt]);

  // I. Data Occurrence
  const [hariTanggal, setHariTanggal] = useState<string>(initialData?.hariTanggal || '');
  const [waktuKejadian, setWaktuKejadian] = useState<string>(initialData?.waktuKejadian || '');
  const [pleton, setPleton] = useState<Pleton>(initialData?.pleton || 'Pleton Alpha');
  const [dinas, setDinas] = useState<Dinas>(initialData?.dinas || 'Dinas Pagi (08:00 - 20:00)');
  const [pod, setPod] = useState<string>(initialData?.pod || '');

  // Auto Roster Synchronization
  const [autoRosterSync, setAutoRosterSync] = useState<boolean>(!initialData);

  const startTimeFromKejadian = useMemo(() => {
    const match = waktuKejadian.match(/(\d{1,2}:\d{2})/);
    return match ? match[1] : '';
  }, [waktuKejadian]);

  const calculatedRoster = useMemo(() => {
    return getActiveDutyInfo(hariTanggal, startTimeFromKejadian);
  }, [hariTanggal, startTimeFromKejadian]);

  // Synchronize pleton and dinas automatically when date/time changes
  useEffect(() => {
    if (autoRosterSync && !isEditMode) {
      setPleton(calculatedRoster.pleton);
      setDinas(calculatedRoster.dinas);
    }
  }, [calculatedRoster, autoRosterSync, isEditMode]);
  const [lokasi, setLokasi] = useState<string>(initialData?.lokasi || '');
  const [gridLocation, setGridLocation] = useState<string>(initialData?.gridLocation || '');
  const [runwayTaxiwayArea, setRunwayTaxiwayArea] = useState<string>(initialData?.runwayTaxiwayArea || '');
  const [jenisOccurrence, setJenisOccurrence] = useState<string>(initialData?.jenisOccurrence || '');
  const [coordinates, setCoordinates] = useState<{ latitude: number; longitude: number; distanceFromArpKm?: number } | undefined>(
    initialData?.coordinates
  );
  const [whmpZoneId, setWhmpZoneId] = useState<string>(initialData?.whmpZoneId || 'zone-1');
  const [isMapPickerOpen, setIsMapPickerOpen] = useState<boolean>(false);

  // II. Kronologi Kejadian
  const [kronologi, setKronologi] = useState<string>(initialData?.kronologi || '');

  // III. Identifikasi Satwa
  const [jenisSatwa, setJenisSatwa] = useState<string>(initialData?.jenisSatwa || '');
  const [jumlahSatwa, setJumlahSatwa] = useState<number>(initialData?.jumlahSatwa || 0);
  const [kondisiSatwa, setKondisiSatwa] = useState<'Hidup' | 'Mati' | 'Terluka' | 'Tidak teridentifikasi'>(
    initialData?.kondisiSatwa || 'Hidup'
  );
  const [aktivitasPergerakan, setAktivitasPergerakan] = useState<string>(initialData?.aktivitasPergerakan || '');

  // IV. Kondisi Operasional
  const [cuaca, setCuaca] = useState<Cuaca>(initialData?.cuaca || 'Cerah');
  const [suhu, setSuhu] = useState<string>(initialData?.suhu || '');
  const [visibility, setVisibility] = useState<string>(initialData?.visibility || '');
  const [kondisiRunwayTaxiway, setKondisiRunwayTaxiway] = useState<string>(initialData?.kondisiRunwayTaxiway || '');
  const [aktivitasPergerakanPesawat, setAktivitasPergerakanPesawat] = useState<string>(
    initialData?.aktivitasPergerakanPesawat || ''
  );

  // V. Potensi Hazard
  const [jenisPotensiHazard, setJenisPotensiHazard] = useState<string>(initialData?.jenisPotensiHazard || '');
  const [potensiDampakOperasi, setPotensiDampakOperasi] = useState<string>(initialData?.potensiDampakOperasi || '');

  // VI. Tindakan yang Dilakukan
  const [deteksiMonitoring, setDeteksiMonitoring] = useState<string>(initialData?.tindakan?.deteksiMonitoring || '');
  const [mobileDispersal, setMobileDispersal] = useState<string>(initialData?.tindakan?.mobileDispersal || '');
  const [auditoryVisualDeterrent, setAuditoryVisualDeterrent] = useState<string>(initialData?.tindakan?.auditoryVisualDeterrent || '');
  const [koordinasi, setKoordinasi] = useState<string>(initialData?.tindakan?.koordinasi || '');
  const [tindakanLainnya, setTindakanLainnya] = useState<string>(initialData?.tindakan?.tindakanLainnya || '');

  // VII. Hasil Penanganan
  const [hasilPenanganan, setHasilPenanganan] = useState<string>(initialData?.hasilPenanganan || '');
  const [status, setStatus] = useState<OccurrenceStatus>(initialData?.status || 'Selesai');

  // WHR Relasi & Identifikasi Tambahan
  const [linkedWorId, setLinkedWorId] = useState<string>(initialData?.linkedWorId || '');
  const [linkedWorNumber, setLinkedWorNumber] = useState<string>(initialData?.linkedWorNumber || '');
  const [sumberInformasi, setSumberInformasi] = useState<string>(initialData?.sumberInformasi || 'Observasi Lapangan / WHU');
  const [koordinatDeskripsi, setKoordinatDeskripsi] = useState<string>(initialData?.koordinatDeskripsi || '');
  const [perilakuSatwa, setPerilakuSatwa] = useState<string>(initialData?.perilakuSatwa || '');
  const [frekuensiKemunculan, setFrekuensiKemunculan] = useState<string>(initialData?.frekuensiKemunculan || '');
  const [durasiKeberadaan, setDurasiKeberadaan] = useState<string>(initialData?.durasiKeberadaan || '');

  // III. Analisis 9 Faktor Bahaya
  const [hazardFactors, setHazardFactors] = useState<NonNullable<OccurrenceReport['hazardFactors']>>(
    initialData?.hazardFactors || {}
  );

  // IV. Penilaian Risiko WHMP (Inherent vs Residual)
  const [inherentLikelihood, setInherentLikelihood] = useState<LikelihoodLetter | ''>(
    initialData?.riskAssessment?.inherentLikelihood || ''
  );
  const [inherentSeverity, setInherentSeverity] = useState<SeverityLevel | 0>(
    initialData?.riskAssessment?.inherentSeverity || 0
  );
  const [existingControls, setExistingControls] = useState<string>(
    initialData?.riskAssessment?.existingControls || ''
  );
  const [mitigationEffectivenessVerified, setMitigationEffectivenessVerified] = useState<boolean>(
    Boolean(initialData?.riskAssessment?.mitigationEffectivenessVerified)
  );
  const [mitigationEffectivenessEvidence, setMitigationEffectivenessEvidence] = useState<string>(
    initialData?.riskAssessment?.mitigationEffectivenessEvidence || ''
  );
  const [residualLikelihood, setResidualLikelihood] = useState<LikelihoodLetter | ''>(
    initialData?.riskAssessment?.residualLikelihood || ''
  );
  const [residualSeverity, setResidualSeverity] = useState<SeverityLevel | 0>(
    initialData?.riskAssessment?.residualSeverity || 0
  );

  // V. Eksposur Operasional 8 Zona
  const [operationalExposure, setOperationalExposure] = useState<NonNullable<OccurrenceReport['operationalExposure']>>(
    initialData?.operationalExposure || {
      runway: 'INSUFFICIENT DATA',
      taxiway: 'INSUFFICIENT DATA',
      apron: 'INSUFFICIENT DATA',
      approachDeparturePath: 'INSUFFICIENT DATA',
      runwayStrip: 'INSUFFICIENT DATA',
      obstacleLimitationSurface: 'INSUFFICIENT DATA',
      birdMigrationPath: 'INSUFFICIENT DATA',
      aviationActivity: 'INSUFFICIENT DATA'
    }
  );

  // VIII. Rekomendasi / Rencana Pengendalian 3-Horizon & Monitoring
  const [mitigasiList, setMitigasiList] = useState<string[]>(
    initialData?.rekomendasiMitigasi && initialData.rekomendasiMitigasi.length > 0 ? initialData.rekomendasiMitigasi : ['']
  );
  const [mitigationPlan, setMitigationPlan] = useState<WhrMitigationActionItem[]>(
    initialData?.mitigationPlan || []
  );
  const [monitoringPlan, setMonitoringPlan] = useState<string>(initialData?.monitoringPlan || '');
  const [conclusionAndRecommendations, setConclusionAndRecommendations] = useState<string>(
    initialData?.conclusionAndRecommendations || ''
  );
  const [aiGeneratedReport, setAiGeneratedReport] = useState<WhrAiGeneratedReport | undefined>(
    initialData?.aiGeneratedReport
  );
  const [isGeneratingAi, setIsGeneratingAi] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [alasanRevisi, setAlasanRevisi] = useState<string>('');
  const [dasarRujukan, setDasarRujukan] = useState<SelectedRegulationRef[]>(initialData?.dasarRujukan || []);

  // IX. Dokumentasi
  const [fotoVideoAda, setFotoVideoAda] = useState<boolean>(initialData?.fotoVideoAda ?? (initialData?.fotos && initialData.fotos.length > 0) ?? false);
  const [keteranganDokumentasi, setKeteranganDokumentasi] = useState<string>(initialData?.keteranganDokumentasi || '');
  const [fotos, setFotos] = useState<string[]>(initialData?.fotos || []);
  const [quickCameraNonce, setQuickCameraNonce] = useState<number>(0);

  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const formTopRef = useRef<HTMLFormElement | null>(null);

  const isValidatedRevisionRequired = Boolean(
    isEditMode && initialData && !initialData.isDraft && initialData.reportStatusCode === 'VALIDATED'
  );

  // Populate form if initialData is provided (Edit Mode)
  useEffect(() => {
    if (initialData) {
      setHariTanggal(initialData.hariTanggal || '');
      setWaktuKejadian(initialData.waktuKejadian || '');
      setPleton(initialData.pleton || 'Pleton Alpha');
      setDinas(initialData.dinas || 'Dinas Pagi (08:00 - 20:00)');
      setPod(initialData.pod || '');
      setLinkedWorId(initialData.linkedWorId || '');
      setLinkedWorNumber(initialData.linkedWorNumber || '');
      setSumberInformasi(initialData.sumberInformasi || 'Observasi Lapangan / WHU');
      setLokasi(initialData.lokasi || '');
      setGridLocation(initialData.gridLocation || '');
      setRunwayTaxiwayArea(initialData.runwayTaxiwayArea || '');
      setKoordinatDeskripsi(initialData.koordinatDeskripsi || '');
      setJenisOccurrence(initialData.jenisOccurrence || '');
      setKronologi(initialData.kronologi || '');
      setJenisSatwa(initialData.jenisSatwa || '');
      setJumlahSatwa(initialData.jumlahSatwa ?? 1);
      setKondisiSatwa(initialData.kondisiSatwa || 'Hidup');
      setAktivitasPergerakan(initialData.aktivitasPergerakan || '');
      setPerilakuSatwa(initialData.perilakuSatwa || '');
      setFrekuensiKemunculan(initialData.frekuensiKemunculan || '');
      setDurasiKeberadaan(initialData.durasiKeberadaan || '');
      setCuaca(initialData.cuaca || 'Cerah');
      setSuhu(initialData.suhu || '28°C');
      setVisibility(initialData.visibility || '');
      setKondisiRunwayTaxiway(initialData.kondisiRunwayTaxiway || '');
      setAktivitasPergerakanPesawat(initialData.aktivitasPergerakanPesawat || '');
      setJenisPotensiHazard(initialData.jenisPotensiHazard || '');
      setPotensiDampakOperasi(initialData.potensiDampakOperasi || '');
      setHazardFactors(initialData.hazardFactors || {});
      setInherentLikelihood(initialData.riskAssessment?.inherentLikelihood || '');
      setInherentSeverity(initialData.riskAssessment?.inherentSeverity || 0);
      setExistingControls(initialData.riskAssessment?.existingControls || '');
      setMitigationEffectivenessVerified(Boolean(initialData.riskAssessment?.mitigationEffectivenessVerified));
      setMitigationEffectivenessEvidence(initialData.riskAssessment?.mitigationEffectivenessEvidence || '');
      setResidualLikelihood(initialData.riskAssessment?.residualLikelihood || '');
      setResidualSeverity(initialData.riskAssessment?.residualSeverity || 0);
      if (initialData.operationalExposure) {
        setOperationalExposure(initialData.operationalExposure);
      }
      if (initialData.tindakan) {
        setDeteksiMonitoring(initialData.tindakan.deteksiMonitoring || '');
        setMobileDispersal(initialData.tindakan.mobileDispersal || '');
        setAuditoryVisualDeterrent(initialData.tindakan.auditoryVisualDeterrent || '');
        setKoordinasi(initialData.tindakan.koordinasi || '');
        setTindakanLainnya(initialData.tindakan.tindakanLainnya || '');
      }
      setHasilPenanganan(initialData.hasilPenanganan || '');
      setStatus(initialData.status || 'Selesai');
      if (initialData.rekomendasiMitigasi) {
        setMitigasiList(initialData.rekomendasiMitigasi);
      }
      setMitigationPlan(initialData.mitigationPlan || []);
      setMonitoringPlan(initialData.monitoringPlan || '');
      setConclusionAndRecommendations(initialData.conclusionAndRecommendations || '');
      setAiGeneratedReport(initialData.aiGeneratedReport);
      setAlasanRevisi('');
      setFotoVideoAda(!!(initialData.fotoVideoAda || (initialData.fotos && initialData.fotos.length > 0)));
      setKeteranganDokumentasi(initialData.keteranganDokumentasi || '');
      setFotos(initialData.fotos || []);
      setCoordinates(initialData.coordinates);
      setWhmpZoneId(initialData.whmpZoneId || 'zone-1');
      setDasarRujukan(initialData.dasarRujukan || []);
      setSavedSuccess(false);
    }
  }, [initialData]);

  const kkopMatch = useMemo(() => {
    if (!coordinates) return initialData?.kkopInfo;
    const cached = getCachedKkopSurfaces();
    if (cached.surfaces.length === 0) return initialData?.kkopInfo;
    const cfg = getCachedKkopConfig();
    return matchReportWithKkop(coordinates, cached.surfaces, cfg.activeVersion || 0) || initialData?.kkopInfo;
  }, [coordinates, initialData?.kkopInfo]);

  const evaluatedRisk = useMemo(
    () =>
      evaluateWhrRiskAssessment(
        {
          matrixConfigured: true,
          inherentLikelihood,
          inherentSeverity,
          existingControls,
          mitigationEffectivenessVerified,
          mitigationEffectivenessEvidence,
          residualLikelihood,
          residualSeverity
        },
        WHMP_RISK_MATRIX
      ),
    [
      inherentLikelihood,
      inherentSeverity,
      existingControls,
      mitigationEffectivenessVerified,
      mitigationEffectivenessEvidence,
      residualLikelihood,
      residualSeverity
    ]
  );

  const currentReport: OccurrenceReport = {
    id: initialData?.id || `occ-${Date.now()}`,
    reportNumber,
    createdAt,
    updatedAt: new Date().toISOString(),
    ...(linkedWorId ? { linkedWorId } : {}),
    ...(linkedWorNumber ? { linkedWorNumber } : {}),
    sumberInformasi,
    hariTanggal,
    waktuKejadian,
    pleton,
    pletonCode: resolveCanonicalCode('platoon', pleton).code || undefined,
    dinas,
    dinasCode: resolveCanonicalCode('shift', dinas).code || undefined,
    pod,
    lokasi,
    gridLocation,
    whmpZoneId,
    whmpZoneName: WHMP_ZONES.find(z => z.id === whmpZoneId)?.name || 'Zona 1: Runway Strips & RESA',
    whmpZoneIsCritical: WHMP_ZONES.find(z => z.id === whmpZoneId)?.isCritical ?? true,
    runwayTaxiwayArea,
    koordinatDeskripsi,
    coordinates,
    ...(kkopMatch ? { kkopInfo: kkopMatch } : {}),
    jenisOccurrence,
    kronologi,
    jenisSatwa,
    jumlahSatwa,
    kondisiSatwa,
    kondisiSatwaCode: resolveCanonicalCode('animalCondition', kondisiSatwa).code || undefined,
    aktivitasPergerakan,
    perilakuSatwa,
    frekuensiKemunculan,
    durasiKeberadaan,
    cuaca,
    cuacaCode: resolveCanonicalCode('weather', cuaca).code || undefined,
    suhu,
    visibility,
    kondisiRunwayTaxiway,
    aktivitasPergerakanPesawat,
    jenisPotensiHazard,
    potensiDampakOperasi,
    hazardFactors,
    riskAssessment: {
      matrixConfigured: evaluatedRisk.matrixConfigured,
      likelihoodScaleLabel: evaluatedRisk.likelihoodScaleLabel,
      severityScaleLabel: evaluatedRisk.severityScaleLabel,
      inherentLikelihood: evaluatedRisk.inherentLikelihood,
      inherentSeverity: evaluatedRisk.inherentSeverity,
      inherentScore: evaluatedRisk.inherentScore,
      inherentTier: evaluatedRisk.inherentTier,
      existingControls: evaluatedRisk.existingControls,
      mitigationEffectivenessVerified: evaluatedRisk.mitigationEffectivenessVerified,
      mitigationEffectivenessEvidence: evaluatedRisk.mitigationEffectivenessEvidence,
      residualLikelihood: evaluatedRisk.residualLikelihood,
      residualSeverity: evaluatedRisk.residualSeverity,
      residualScore: evaluatedRisk.residualScore,
      residualTier: evaluatedRisk.residualTier,
      ...(evaluatedRisk.downgradeBlockedReason ? { downgradeBlockedReason: evaluatedRisk.downgradeBlockedReason } : {})
    },
    operationalExposure,
    tindakan: {
      deteksiMonitoring,
      mobileDispersal,
      auditoryVisualDeterrent,
      koordinasi,
      tindakanLainnya
    },
    hasilPenanganan,
    status,
    statusCode: resolveCanonicalCode('occurrenceStatus', status).code || undefined,
    rekomendasiMitigasi: mitigasiList.filter(m => m.trim() !== ''),
    mitigationPlan,
    monitoringPlan,
    conclusionAndRecommendations,
    ...(aiGeneratedReport ? { aiGeneratedReport } : {}),
    fotoVideoAda: fotoVideoAda || (fotos && fotos.length > 0),
    keteranganDokumentasi,
    fotos,
    reportStatusCode: initialData?.reportStatusCode || ((initialData as { validationStatus?: string } | null)?.validationStatus === 'Tervalidasi' ? 'VALIDATED' : 'PENDING_VERIFICATION'),
    ...(dasarRujukan.length > 0 ? { dasarRujukan } : {}),
    ...(initialData?.revisionNumber ? { revisionNumber: initialData.revisionNumber } : {}),
    ...(initialData?.alasanRevisi ? { alasanRevisi: initialData.alasanRevisi } : {}),
    ...(initialData?.revisionHistory ? { revisionHistory: initialData.revisionHistory } : {})
  };

  const whrAudit = useMemo(
    () => auditWhrCompletenessAndConsistency(currentReport, WHMP_RISK_MATRIX),
    [currentReport]
  );

  const selectedLinkedWor = useMemo(
    () => patrolReports.find((p) => p.id === linkedWorId || p.reportNumber === linkedWorNumber) || null,
    [patrolReports, linkedWorId, linkedWorNumber]
  );

  const handleApplyWorReference = (wor: PatrolReport) => {
    setLinkedWorId(wor.id);
    setLinkedWorNumber(wor.reportNumber);
    if (!hariTanggal && wor.hariTanggal) setHariTanggal(wor.hariTanggal);
    if (!lokasi && wor.rutePatroli) setLokasi(wor.rutePatroli);
    if (!gridLocation && wor.gridLocation) setGridLocation(wor.gridLocation);
    if (!whmpZoneId && wor.whmpZoneId) setWhmpZoneId(wor.whmpZoneId);
    if (!coordinates && wor.coordinates) {
      setCoordinates({
        latitude: wor.coordinates.latitude,
        longitude: wor.coordinates.longitude,
        distanceFromArpKm: wor.coordinates.distanceFromArpKm
      });
    }
    if (!jenisSatwa && wor.temuanSatwa && wor.temuanSatwa.length > 0) {
      setJenisSatwa(wor.temuanSatwa.map((s) => s.spesies).filter(Boolean).join(', '));
      const total = wor.temuanSatwa.reduce((sum, s) => sum + (Number(s.jumlah) || 0), 0);
      if (total > 0) setJumlahSatwa(total);
    }
    if (wor.cuaca) setCuaca(wor.cuaca as Cuaca);
    if (!suhu && wor.suhu) setSuhu(wor.suhu);
    if (!sumberInformasi || sumberInformasi === 'Observasi Lapangan / WHU') {
      setSumberInformasi(`Referensi Patroli WOR (${wor.reportNumber})`);
    }
  };

  const handleGenerateAiWhr = async () => {
    setIsGeneratingAi(true);
    setAiError(null);
    try {
      const result = await requestAiWhrGeneration({
        report: currentReport,
        linkedWor: selectedLinkedWor
      });
      setAiGeneratedReport(result);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Layanan AI Generator WHR belum dapat diakses saat ini.'
      );
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const [isLastSavedDraft, setIsLastSavedDraft] = useState<boolean>(false);
  const [hasAutoDraft, setHasAutoDraft] = useState<boolean>(false);
  const [autoDraftTimestamp, setAutoDraftTimestamp] = useState<string>('');

  // Check for auto-saved draft in localStorage on mount (scoped per user UID)
  useEffect(() => {
    if (!initialData) {
      try {
        const raw = localStorage.getItem(draftStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && (parsed.hariTanggal || parsed.kronologi || parsed.jenisSatwa || (parsed.pod && parsed.pod.trim() !== ''))) {
            setHasAutoDraft(true);
            setAutoDraftTimestamp(parsed._savedAt || '');
          }
        }
      } catch {}
    }
  }, [initialData, draftStorageKey]);

  const loadAutoDraft = () => {
    try {
      const raw = localStorage.getItem(draftStorageKey);
      if (raw) {
        const d = JSON.parse(raw);
        if (d.hariTanggal) setHariTanggal(d.hariTanggal);
        if (d.waktuKejadian) setWaktuKejadian(d.waktuKejadian);
        if (d.pleton) setPleton(d.pleton);
        if (d.dinas) setDinas(d.dinas);
        if (d.pod) setPod(d.pod);
        if (d.lokasi) setLokasi(d.lokasi);
        if (d.gridLocation) setGridLocation(d.gridLocation);
        if (d.whmpZoneId) setWhmpZoneId(d.whmpZoneId);
        if (d.runwayTaxiwayArea) setRunwayTaxiwayArea(d.runwayTaxiwayArea);
        if (d.coordinates) setCoordinates(d.coordinates);
        if (d.jenisOccurrence) setJenisOccurrence(d.jenisOccurrence);
        if (d.kronologi) setKronologi(d.kronologi);
        if (d.jenisSatwa) setJenisSatwa(d.jenisSatwa);
        if (d.jumlahSatwa) setJumlahSatwa(d.jumlahSatwa);
        if (d.kondisiSatwa) setKondisiSatwa(d.kondisiSatwa);
        if (d.aktivitasPergerakan) setAktivitasPergerakan(d.aktivitasPergerakan);
        if (d.cuaca) setCuaca(d.cuaca);
        if (d.suhu) setSuhu(d.suhu);
        if (d.visibility) setVisibility(d.visibility);
        if (d.kondisiRunwayTaxiway) setKondisiRunwayTaxiway(d.kondisiRunwayTaxiway);
        if (d.aktivitasPergerakanPesawat) setAktivitasPergerakanPesawat(d.aktivitasPergerakanPesawat);
        if (d.jenisPotensiHazard) setJenisPotensiHazard(d.jenisPotensiHazard);
        if (d.potensiDampakOperasi) setPotensiDampakOperasi(d.potensiDampakOperasi);
        if (d.deteksiMonitoring) setDeteksiMonitoring(d.deteksiMonitoring);
        if (d.mobileDispersal) setMobileDispersal(d.mobileDispersal);
        if (d.auditoryVisualDeterrent) setAuditoryVisualDeterrent(d.auditoryVisualDeterrent);
        if (d.koordinasi) setKoordinasi(d.koordinasi);
        if (d.tindakanLainnya) setTindakanLainnya(d.tindakanLainnya);
        if (d.hasilPenanganan) setHasilPenanganan(d.hasilPenanganan);
        if (d.status) setStatus(d.status);
        if (d.mitigasiList) setMitigasiList(d.mitigasiList);
        if (d.linkedWorId) setLinkedWorId(d.linkedWorId);
        if (d.linkedWorNumber) setLinkedWorNumber(d.linkedWorNumber);
        if (d.sumberInformasi) setSumberInformasi(d.sumberInformasi);
        if (d.koordinatDeskripsi) setKoordinatDeskripsi(d.koordinatDeskripsi);
        if (d.perilakuSatwa) setPerilakuSatwa(d.perilakuSatwa);
        if (d.frekuensiKemunculan) setFrekuensiKemunculan(d.frekuensiKemunculan);
        if (d.durasiKeberadaan) setDurasiKeberadaan(d.durasiKeberadaan);
        if (d.hazardFactors) setHazardFactors(d.hazardFactors);
        if (d.inherentLikelihood) setInherentLikelihood(d.inherentLikelihood);
        if (d.inherentSeverity) setInherentSeverity(d.inherentSeverity);
        if (d.existingControls) setExistingControls(d.existingControls);
        if (d.operationalExposure) setOperationalExposure(d.operationalExposure);
        if (d.mitigationPlan) setMitigationPlan(d.mitigationPlan);
        if (d.monitoringPlan) setMonitoringPlan(d.monitoringPlan);
        if (d.conclusionAndRecommendations) setConclusionAndRecommendations(d.conclusionAndRecommendations);
        if (d.keteranganDokumentasi) setKeteranganDokumentasi(d.keteranganDokumentasi);
        if (d.fotos) setFotos(d.fotos);
        if (Array.isArray(d.dasarRujukan)) setDasarRujukan(d.dasarRujukan);
        setHasAutoDraft(false);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const discardAutoDraft = () => {
    try {
      localStorage.removeItem(draftStorageKey);
    } catch {}
    setHasAutoDraft(false);
  };

  // Debounced auto-save draft locally while filling
  useEffect(() => {
    if (!initialData && !savedSuccess) {
      const timer = setTimeout(() => {
        try {
          if (hariTanggal || kronologi || jenisSatwa || pod.trim() !== '') {
            const draftData = {
              hariTanggal,
              waktuKejadian,
              pleton,
              dinas,
              pod,
              linkedWorId,
              linkedWorNumber,
              sumberInformasi,
              lokasi,
              gridLocation,
              whmpZoneId,
              runwayTaxiwayArea,
              koordinatDeskripsi,
              coordinates,
              jenisOccurrence,
              kronologi,
              jenisSatwa,
              jumlahSatwa,
              kondisiSatwa,
              aktivitasPergerakan,
              perilakuSatwa,
              frekuensiKemunculan,
              durasiKeberadaan,
              cuaca,
              suhu,
              visibility,
              kondisiRunwayTaxiway,
              aktivitasPergerakanPesawat,
              jenisPotensiHazard,
              potensiDampakOperasi,
              hazardFactors,
              inherentLikelihood,
              inherentSeverity,
              existingControls,
              operationalExposure,
              deteksiMonitoring,
              mobileDispersal,
              auditoryVisualDeterrent,
              koordinasi,
              tindakanLainnya,
              hasilPenanganan,
              status,
              mitigasiList,
              mitigationPlan,
              monitoringPlan,
              conclusionAndRecommendations,
              keteranganDokumentasi,
              fotos,
              dasarRujukan,
              _savedAt: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
            };
            localStorage.setItem(draftStorageKey, JSON.stringify(draftData));
          }
        } catch {}
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [
    initialData,
    savedSuccess,
    draftStorageKey,
    hariTanggal,
    waktuKejadian,
    pleton,
    dinas,
    pod,
    linkedWorId,
    linkedWorNumber,
    sumberInformasi,
    lokasi,
    gridLocation,
    whmpZoneId,
    runwayTaxiwayArea,
    koordinatDeskripsi,
    coordinates,
    jenisOccurrence,
    kronologi,
    jenisSatwa,
    jumlahSatwa,
    kondisiSatwa,
    aktivitasPergerakan,
    perilakuSatwa,
    frekuensiKemunculan,
    durasiKeberadaan,
    cuaca,
    suhu,
    visibility,
    kondisiRunwayTaxiway,
    aktivitasPergerakanPesawat,
    jenisPotensiHazard,
    potensiDampakOperasi,
    hazardFactors,
    inherentLikelihood,
    inherentSeverity,
    existingControls,
    operationalExposure,
    deteksiMonitoring,
    mobileDispersal,
    auditoryVisualDeterrent,
    koordinasi,
    tindakanLainnya,
    hasilPenanganan,
    status,
    mitigasiList,
    mitigationPlan,
    monitoringPlan,
    conclusionAndRecommendations,
    keteranganDokumentasi,
    fotos,
    dasarRujukan
  ]);

  const executeSave = async (asDraft: boolean = false) => {
    if (isSaving) return;
    setSaveError(null);
    setSavedSuccess(false);
    setIsSaving(true);
    try {
      let resolvedReportNumber = reportNumber;
      if (!asDraft && (!isEditMode || initialData?.isDraft)) {
        resolvedReportNumber = await allocateSequentialReportNumber(
          'WHR',
          existingReports,
          createdAt,
          user?.email
        );
        setReportNumber(resolvedReportNumber);
      }

      const revisionFields = isValidatedRevisionRequired
        ? buildFormalRevisionFields({
            previousRevisionNumber: initialData?.revisionNumber,
            previousHistory: initialData?.revisionHistory,
            reason: alasanRevisi,
            editorName: user?.fullName || user?.email || 'Petugas WHU',
            editorEmail: user?.email,
            editorRole: user?.role,
            changes: computeReportRevisionDiff(initialData, currentReport, [
              { key: 'lokasi', label: 'Lokasi Kejadian' },
              { key: 'jenisOccurrence', label: 'Jenis Hazard' },
              { key: 'jenisSatwa', label: 'Spesies Satwa' },
              { key: 'jumlahSatwa', label: 'Jumlah Individu' },
              { key: 'status', label: 'Status Penanganan' },
              { key: 'riskAssessment', label: 'Penilaian Risiko WHMP' },
              { key: 'mitigationPlan', label: 'Rencana Pengendalian Risiko' }
            ])
          })
        : {};

      const finalReport: OccurrenceReport = {
        ...currentReport,
        ...revisionFields,
        id: initialData?.id || `occ-${Date.now()}`,
        reportNumber: resolvedReportNumber,
        createdAt: createdAt,
        updatedAt: new Date().toISOString(),
        isDraft: asDraft,
        draftSavedAt: asDraft ? new Date().toISOString() : undefined,
        reportStatusCode: asDraft
          ? 'DRAFT'
          : (initialData?.reportStatusCode && initialData.reportStatusCode !== 'DRAFT'
              ? initialData.reportStatusCode
              : ((initialData as { validationStatus?: string } | null)?.validationStatus === 'Tervalidasi' ? 'VALIDATED' : 'PENDING_VERIFICATION')),
        fotoVideoAda: fotoVideoAda || (fotos && fotos.length > 0),
        keteranganDokumentasi,
        fotos,
        pod: pod.trim() !== '' ? pod : (asDraft ? 'Petugas WHU (Draft)' : 'Petugas Pelapor WHU')
      };
      const result = await onSaveReport(finalReport);
      if (result === false) {
        setSaveError('Laporan WHR gagal disimpan ke server. Periksa kelengkapan data, ukuran foto, atau izin akun Anda lalu coba lagi.');
        formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      setValidationErrors([]);
      setIsLastSavedDraft(asDraft);
      setSavedSuccess(true);
      try {
        localStorage.removeItem(draftStorageKey);
      } catch {}
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan laporan WHR.');
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveDraft = () => {
    setValidationErrors([]);
    void executeSave(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const missing: string[] = [];
    if (!hariTanggal.trim()) missing.push('Hari / Tanggal Kejadian wajib diisi.');
    if (!waktuKejadian.trim()) missing.push('Waktu Kejadian wajib diisi.');
    if (!lokasi.trim()) missing.push('Lokasi Kejadian wajib diisi.');
    if (!pod.trim()) missing.push('Person on Duty (POD) wajib diisi.');
    if (!jenisSatwa.trim()) missing.push('Jenis Satwa wajib diisi.');
    if (isValidatedRevisionRequired && alasanRevisi.trim().length < 5) {
      missing.push('Alasan Revisi Formal wajib diisi (minimal 5 karakter) karena laporan WHR ini sudah berstatus VALIDATED.');
    }

    if (missing.length > 0) {
      setValidationErrors(missing);
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    setValidationErrors([]);
    void executeSave(false);
  };

  return (
    <form ref={formTopRef} noValidate onSubmit={handleSave} className="max-w-4xl mx-auto bg-white rounded-xl border border-slate-200 shadow-sm p-4 sm:p-8 text-slate-800 space-y-6 sm:space-y-8">
      {/* Official Header */}
      <div className="border-b border-amber-300 pb-5">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <div>
            <span className="text-xs font-bold text-amber-800 uppercase tracking-widest">
              {t('forms.occurrence.orgBanner')}
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 mt-0.5 uppercase">
              {isEditMode ? t('forms.occurrence.titleEdit') : t('forms.occurrence.titleCreate')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('forms.occurrence.subtitle')}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-center sm:justify-end">
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSaveDraft}
              className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer disabled:opacity-50"
              title={t('forms.shared.saveDraftTooltip')}
            >
              <Bookmark className="w-4 h-4 fill-current" />
              <span>{isSaving ? 'Menyimpan...' : t('forms.shared.saveDraftBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() => exportOccurrencePDF(currentReport, currentReport.reportNumber, currentReport.createdAt, lang)}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
              title={t('forms.shared.pdfOfficialTooltip')}
            >
              <Download className="w-3.5 h-3.5 text-amber-600" />
              <span>{t('forms.shared.pdfBtn')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Save Error Banner */}
      {saveError && (
        <div className="p-4 rounded-xl bg-rose-50 border-2 border-rose-500 text-rose-950 flex items-start gap-2.5 text-xs sm:text-sm font-semibold">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Validation Error Summary */}
      {validationErrors.length > 0 && (
        <div className="p-4 rounded-xl bg-rose-50 border-2 border-rose-400 text-rose-950 space-y-2">
          <div className="flex items-center gap-2 font-extrabold text-sm text-rose-900">
            <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0" />
            <span>Lengkapi {validationErrors.length} data wajib berikut (atau klik &quot;Simpan Draf&quot;):</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm font-medium">
            {validationErrors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Auto Draft Recovery Banner */}
      {hasAutoDraft && !initialData && (
        <div className="p-4 rounded-xl bg-amber-50 border-2 border-amber-300 text-amber-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm animate-in fade-in">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-amber-600 text-white rounded-lg shrink-0">
              <Bookmark className="w-5 h-5" />
            </div>
            <div>
              <p className="font-bold text-sm text-amber-950">{t('forms.shared.autoDraftFound')}</p>
              <p className="text-xs text-amber-800 mt-0.5">
                {t('forms.shared.autoDraftDesc', {
                  formType: 'WHR',
                  time: autoDraftTimestamp || t('forms.shared.autoDraftPreviousTime')
                })}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={discardAutoDraft}
              className="flex-1 sm:flex-initial px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer transition"
            >
              {t('forms.shared.ignore')}
            </button>
            <button
              type="button"
              onClick={loadAutoDraft}
              className="flex-1 sm:flex-initial px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold cursor-pointer transition shadow-xs"
            >
              {t('forms.shared.restoreDraft')}
            </button>
          </div>
        </div>
      )}

      {/* Draft Mode Alert Banner (opened from History) */}
      {initialData?.isDraft && (
        <div className="p-4 rounded-xl bg-amber-500/15 border-2 border-amber-400 text-amber-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-amber-600 text-white rounded-lg shrink-0">
              <Bookmark className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm text-slate-900">{t('forms.occurrence.draftEditTitle')}</span>
                <span className="px-2 py-0.5 bg-amber-200 text-amber-900 font-mono font-bold rounded text-[11px] border border-amber-300">
                  DRAFT WHR • {initialData.reportNumber}
                </span>
                {initialData.draftSavedAt && (
                  <span className="text-[11px] text-amber-800 font-medium">
                    ({formatLocaleDateTime(initialData.draftSavedAt, lang)})
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                {t('forms.shared.draftSavedBannerDesc')}
              </p>
            </div>
          </div>

          {onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="px-3.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-xs shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>{t('forms.shared.closeDraftBtn')}</span>
            </button>
          )}
        </div>
      )}

      {/* Edit Mode Alert Banner (published) */}
      {isEditMode && initialData && !initialData.isDraft && (
        <div className="p-4 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-amber-500 text-white rounded-lg shrink-0">
              <Edit3 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm text-slate-900">{t('forms.occurrence.docEditTitle')}</span>
                <span className="px-2 py-0.5 bg-amber-200 text-amber-900 font-mono font-bold rounded text-[11px] border border-amber-300">
                  {initialData.reportNumber}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                {t('forms.occurrence.docEditDesc')}
              </p>
            </div>
          </div>

          {onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="px-3.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-xs shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>{t('forms.shared.cancelEditBtn')}</span>
            </button>
          )}
        </div>
      )}

      {savedSuccess && (
        <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 flex items-center justify-between text-sm">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            <span>
              {isEditMode ? t('forms.occurrence.savedBannerEdit') : t('forms.occurrence.savedBannerNew')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenBroadcast(currentReport)}
            className="px-3 py-1 bg-amber-700 hover:bg-amber-800 text-white rounded text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            {t('forms.shared.sendBroadcastWa')}
          </button>
        </div>
      )}

      {/* Nomor Dokumen Resmi & Urutan Kronologis */}
      <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-slate-700">{t('forms.shared.docNumberPdfLabel')}</span>
          <span className="font-mono font-bold text-amber-950 bg-white px-2.5 py-1 rounded-md border border-amber-300 shadow-2xs">
            {reportNumber}
          </span>
          {initialData?.revisionNumber ? (
            <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-300 font-bold">
              Rev-{initialData.revisionNumber}
            </span>
          ) : null}
        </div>
        <span className="text-[11px] text-slate-500">
          {t('forms.shared.autoNumberingHint', { time: formatReportCreationTime(createdAt, lang) })}
        </span>
      </div>

      {/* Referensi WOR (Opsional — WOR tidak otomatis menjadi WHR) */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 font-bold text-amber-950">
            <Link2 className="w-4 h-4 text-amber-700" />
            <span>Referensi Laporan Observasi (WOR) — Opsional</span>
          </div>
          <span className="text-[11px] text-amber-800 font-medium">
            Observasi (WOR) tidak otomatis menjadi Hazard (WHR) tanpa evaluasi risiko.
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Tautkan Nomor WOR (jika tersedia)</label>
            <select
              value={linkedWorId}
              onChange={(e) => {
                const chosenId = e.target.value;
                if (!chosenId) {
                  setLinkedWorId('');
                  setLinkedWorNumber('');
                  return;
                }
                const wor = patrolReports.find((p) => p.id === chosenId);
                if (wor) handleApplyWorReference(wor);
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-xs"
            >
              <option value="">-- Tidak terhubung ke WOR (Input Hazard Mandiri) --</option>
              {patrolReports
                .filter((p) => !p.isDraft)
                .slice(0, 60)
                .map((wor) => (
                  <option key={wor.id} value={wor.id}>
                    {wor.reportNumber} • {wor.hariTanggal} ({wor.rutePatroli || wor.whmpZoneName || 'Patroli WHU'})
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Sumber Informasi Hazard</label>
            <input
              type="text"
              value={sumberInformasi}
              onChange={(e) => setSumberInformasi(e.target.value)}
              placeholder="Mis. Observasi WHU, Laporan ATC, AMC, Inspeksi Habitat"
              className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-xs"
            />
          </div>
        </div>
      </div>

      {/* I. DATA OCCURRENCE */}
      <div className="space-y-4">
        <div className="bg-amber-50 px-3 py-1.5 rounded text-sm font-bold text-amber-900 border-l-4 border-amber-600">
          {t('forms.occurrence.sec1Title')}
        </div>

        {/* Kalender & Waktu Kejadian */}
        <DateTimeCalendarPicker
          hariTanggal={hariTanggal}
          onHariTanggalChange={setHariTanggal}
          mode="single"
          waktu={waktuKejadian}
          onWaktuChange={setWaktuKejadian}
          accentColor="amber"
        />

        {/* Smart Roster Indicator Banner */}
        <div className="bg-amber-50/80 border border-amber-200 rounded-lg p-3 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
          <div className="flex items-center space-x-2">
            <div className="p-1.5 bg-amber-600 text-white rounded-md shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-amber-950">{t('forms.shared.autoRosterLabel')}</span>
                <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                  {getDomainLabel('platoon', calculatedRoster.pleton, lang)}
                </span>
                <span className="text-slate-600">
                  • {getShiftDisplay(calculatedRoster.shiftCode || calculatedRoster.dinas, lang)}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {autoRosterSync 
                  ? t('forms.shared.autoRosterActive') 
                  : t('forms.shared.autoRosterManual')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {!autoRosterSync ? (
              <button
                type="button"
                onClick={() => {
                  setAutoRosterSync(true);
                  setPleton(calculatedRoster.pleton);
                  setDinas(calculatedRoster.dinas);
                }}
                className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded font-semibold text-[11px] flex items-center gap-1 cursor-pointer transition shadow-2xs"
                title={t('forms.shared.resetToRosterTooltip')}
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t('forms.shared.resetToRoster')}</span>
              </button>
            ) : null}

            {onOpenDutyRoster && (
              <button
                type="button"
                onClick={onOpenDutyRoster}
                className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded font-semibold text-[11px] flex items-center gap-1 cursor-pointer transition"
                title={t('forms.shared.dutyRosterTooltip')}
              >
                <Calendar className="w-3 h-3 text-amber-600" />
                <span>{t('forms.shared.dutyRosterBtn')}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-slate-700">{t('forms.shared.platoonLabel')}</label>
              {autoRosterSync && (
                <span className="text-[10px] text-amber-600 font-medium">{t('forms.shared.autoRosterTag')}</span>
              )}
            </div>
            <select
              value={pleton}
              onChange={e => {
                setPleton(e.target.value as Pleton);
                setAutoRosterSync(false);
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500 bg-white"
            >
              {(['Pleton Alpha', 'Pleton Bravo', 'Pleton Charlie', 'Pleton Delta'] as Pleton[]).map((pl) => (
                <option key={pl} value={pl}>{getDomainLabel('platoon', pl, lang)}</option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-slate-700">{t('forms.shared.shiftLabel')}</label>
              {autoRosterSync && (
                <span className="text-[10px] text-amber-600 font-medium">{t('forms.shared.autoTimeTag')}</span>
              )}
            </div>
            <select
              value={dinas}
              onChange={e => {
                setDinas(e.target.value as Dinas);
                setAutoRosterSync(false);
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500 bg-white"
            >
              <option value="Dinas Pagi (08:00 - 20:00)">{getShiftDisplay('APME', lang)}</option>
              <option value="Dinas Malam (20:00 - 08:00)">{getShiftDisplay('APMG', lang)}</option>
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-slate-700">
                {t('forms.occurrence.reporterLabel')}
              </label>
              <span className="text-[10px] text-slate-400">{t('forms.shared.picketWhuTag')}</span>
            </div>
            <input
              type="text"
              value={pod}
              onChange={e => setPod(e.target.value)}
              placeholder={t('forms.occurrence.reporterPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500 bg-white"
            />
            {/* Quick chips of roster personnel */}
            {calculatedRoster.personnel.length > 0 && (
              <div className="mt-1.5 flex items-center gap-1 flex-wrap">
                <span className="text-[10px] text-slate-500">{t('forms.shared.quickPickLabel')}</span>
                {calculatedRoster.personnel.map((p, pIdx) => {
                  const label = `${p.nama} (${p.nik})`;
                  return (
                    <button
                      key={p.nik || `occurrence-personnel-${pIdx}`}
                      type="button"
                      onClick={() => setPod(label)}
                      className={`px-1.5 py-0.5 rounded text-[10px] border transition cursor-pointer ${
                        pod === label 
                          ? 'bg-amber-700 text-white border-amber-800' 
                          : 'bg-white hover:bg-amber-50 text-slate-700 border-slate-300'
                      }`}
                    >
                      {p.nama}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Interactive Map Location Pinpoint Trigger */}
          <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
            <div>
              <div className="flex items-center gap-1.5 font-bold text-amber-900 text-xs">
                <MapPin className="w-4 h-4 text-amber-700" />
                <span>{t('forms.shared.mapPinpointTitle')}</span>
              </div>
              <p className="text-[11px] text-amber-700/80 mt-0.5">
                {coordinates ? (
                  <span className="font-mono font-bold text-amber-900">
                    {t('forms.shared.mapGpsCoords', {
                      lat: coordinates.latitude,
                      lon: coordinates.longitude,
                      km: formatLocaleNumber(coordinates.distanceFromArpKm ?? 0, lang, { maximumFractionDigits: 2 })
                    })}
                  </span>
                ) : (
                  t('forms.shared.mapPinpointEmpty')
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsMapPickerOpen(true)}
              className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer shrink-0"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>{coordinates ? t('forms.shared.mapEditPoint') : t('forms.shared.mapPickPoint')}</span>
            </button>
          </div>

          {coordinates && kkopMatch && (
            <div className="sm:col-span-2 p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 text-base space-y-1">
              <div className="font-bold flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-700 shrink-0" />
                <span>
                  {kkopMatch.matchedSurfaceNames.length > 0
                    ? t('forms.shared.kkopInsideBanner', {
                        version: kkopMatch.kkopVersion,
                        surfaces: kkopMatch.matchedSurfaceNames.join(', ')
                      })
                    : t('forms.shared.kkopOutsideBanner', { version: kkopMatch.kkopVersion })}
                </span>
              </div>
              {kkopMatch.matchedSurfaceNames.length > 0 && (
                <div className="text-base text-indigo-900">
                  {t('forms.shared.kkopRunwayLabel')} <strong>{kkopMatch.matchedRunways.join(', ')}</strong>
                  {kkopMatch.strictestLimitM !== null && (
                    <> • {t('forms.shared.kkopStrictestLimit')} <strong className="font-mono">{kkopMatch.strictestLimitM} m {kkopMatch.strictestLimitDatum}</strong></>
                  )}
                </div>
              )}
              <div className="text-base text-amber-900">{kkopMatch.disclaimer}</div>
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.occurrence.detailLocationLabel')}</label>
            <input
              type="text"
              value={lokasi}
              onChange={e => setLokasi(e.target.value)}
              placeholder={t('forms.occurrence.detailLocationPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
              required
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1 flex items-center justify-between">
              <span>{t('forms.shared.gridMapLabel')}</span>
              <span className="text-[10px] text-amber-700 font-mono">{t('forms.shared.gridMapSpec')}</span>
            </label>
            <div className="flex space-x-2">
              <input
                type="text"
                value={gridLocation}
                onChange={e => setGridLocation(e.target.value)}
                placeholder="e.g. Grid G12"
                className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500 font-mono font-bold text-amber-900"
              />
              <select
                onChange={e => setGridLocation(e.target.value)}
                className="px-2 py-2 border border-slate-300 rounded bg-slate-50 text-xs font-mono"
                defaultValue=""
              >
                <option value="" disabled>{t('forms.shared.chooseGridOption')}</option>
                <optgroup label="Runway 3 (06-24)">
                  <option value="Grid A4">Grid A4 (THR 06)</option>
                  <option value="Grid A7">Grid A7 (Mid RWY 3)</option>
                  <option value="Grid A11">Grid A11 (THR 24)</option>
                </optgroup>
                <optgroup label="Runway 2 (07L-25R)">
                  <option value="Grid B3">Grid B3 (THR 07L)</option>
                  <option value="Grid C5">Grid C5 (TWY Alpha 2)</option>
                  <option value="Grid C8">Grid C8 (TWY C3)</option>
                  <option value="Grid C12">Grid C12 (THR 25R)</option>
                </optgroup>
                <optgroup label="Runway 1 (07R-25L)">
                  <option value="Grid F3">Grid F3 (THR 07R)</option>
                  <option value="Grid F7">Grid F7 (Infield RWY 1)</option>
                  <option value="Grid G12">Grid G12 (THR 25L)</option>
                </optgroup>
                <optgroup label="Apron & Terminals">
                  <option value="Grid E7">Grid E7 (Terminal 1)</option>
                  <option value="Grid D7">Grid D7 (Terminal 2)</option>
                  <option value="Grid D11">Grid D11 (Terminal 3)</option>
                </optgroup>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.occurrence.runwayAreaLabel')}</label>
            <input
              type="text"
              value={runwayTaxiwayArea}
              onChange={e => setRunwayTaxiwayArea(e.target.value)}
              placeholder={t('forms.occurrence.runwayAreaPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.occurrence.occurrenceTypeLabel')}</label>
            <input
              type="text"
              value={jenisOccurrence}
              onChange={e => setJenisOccurrence(e.target.value)}
              placeholder={t('forms.occurrence.occurrenceTypePlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
              required
            />
          </div>

          {/* Alokasi Zonasi Risiko WHMP (Bab II) */}
          <div className="sm:col-span-2 bg-amber-50/70 border border-amber-200 rounded-lg p-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">{t('forms.shared.whmpAllocationTitle')}</span>
                  {WHMP_ZONES.find(z => z.id === whmpZoneId)?.isCritical ? (
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-bold bg-rose-100 text-rose-700 border border-rose-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-600 animate-pulse"></span>
                      {t('forms.shared.whmpCriticalBadge')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-100 text-emerald-700 border border-emerald-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                      {t('forms.shared.whmpNonCriticalBadge')}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  {t('forms.occurrence.whmpDesc')}
                </p>
              </div>
              <div className="text-[11px] bg-white border border-amber-200 rounded px-2.5 py-1 text-slate-600 font-mono">
                {t('forms.shared.whmpCoverageLabel')} <span className="font-semibold text-amber-900">{sanitizeCorporateText(WHMP_ZONES.find(z => z.id === whmpZoneId)?.airsideArea || '-')}</span>
              </div>
            </div>
            <select
              value={whmpZoneId}
              onChange={e => setWhmpZoneId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-amber-300 rounded bg-white font-medium text-slate-800 focus:ring-1 focus:ring-amber-500"
            >
              {WHMP_ZONES.map(z => (
                <option key={z.id} value={z.id}>
                  {t(`forms.whmpZones.${z.id}-name`)} {z.isCritical ? `⚠️ ${t('forms.shared.whmpCriticalTag')}` : ''} — {t(`forms.whmpZones.${z.id}-desc`)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* II. KRONOLOGI KEJADIAN */}
      <div className="space-y-3">
        <div className="bg-amber-50 px-3 py-1.5 rounded text-sm font-bold text-amber-900 border-l-4 border-amber-600">
          {t('forms.occurrence.sec2Title')}
        </div>
        <textarea
          rows={4}
          value={kronologi}
          onChange={e => setKronologi(e.target.value)}
          placeholder={t('forms.occurrence.chronologyPlaceholder')}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
          required
        />
      </div>

      {/* III. IDENTIFIKASI SATWA */}
      <div className="space-y-3">
        <div className="bg-amber-50 px-3 py-1.5 rounded border-l-4 border-amber-600 flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-amber-900">{t('forms.occurrence.sec3Title')}</span>
          <button
            type="button"
            onClick={() => setQuickCameraNonce((n) => n + 1)}
            disabled={fotos.length >= 5}
            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 disabled:text-slate-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs transition"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{fotos.length > 0 ? t('forms.shared.takePhotoCount', { count: fotos.length, max: 5 }) : t('forms.takePhoto')}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.occurrence.speciesInputLabel')}</label>
            <input
              type="text"
              value={jenisSatwa}
              onChange={e => setJenisSatwa(e.target.value)}
              placeholder={t('forms.occurrence.speciesInputPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
              required
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.occurrence.countInputLabel')}</label>
            <input
              type="number"
              min={1}
              value={jumlahSatwa}
              onChange={e => setJumlahSatwa(parseInt(e.target.value) || 1)}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500 font-bold"
              required
            />
          </div>
        </div>

        {/* Checkbox Options for Kondisi */}
        <div className="text-xs">
          <label className="block font-semibold text-slate-700 mb-2">{t('forms.occurrence.conditionLabel')}</label>
          <div className="flex flex-wrap gap-4">
            {(['Hidup', 'Mati', 'Terluka', 'Tidak teridentifikasi'] as const).map(option => (
              <label key={option} className="flex items-center space-x-1.5 cursor-pointer font-medium text-slate-700">
                <input
                  type="radio"
                  name="kondisiSatwa"
                  checked={kondisiSatwa === option}
                  onChange={() => setKondisiSatwa(option)}
                  className="w-4 h-4 text-amber-600 focus:ring-amber-500"
                />
                <span>■ {getDomainLabel('animalCondition', option, lang)}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.occurrence.activityLabel')}</label>
            <input
              type="text"
              value={aktivitasPergerakan}
              onChange={e => setAktivitasPergerakan(e.target.value)}
              placeholder={t('forms.occurrence.activityPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Karakteristik Perilaku &amp; Pola Aktivitas</label>
            <input
              type="text"
              value={perilakuSatwa}
              onChange={e => setPerilakuSatwa(e.target.value)}
              placeholder="Mis. Flocking, foraging pagi, soaring melintasi runway"
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Frekuensi</label>
              <input
                type="text"
                value={frekuensiKemunculan}
                onChange={e => setFrekuensiKemunculan(e.target.value)}
                placeholder="Mis. 3x/minggu"
                className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Durasi</label>
              <input
                type="text"
                value={durasiKeberadaan}
                onChange={e => setDurasiKeberadaan(e.target.value)}
                placeholder="Mis. 45 menit"
                className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* IV. KONDISI OPERASIONAL */}
      <div className="space-y-3">
        <div className="bg-amber-50 px-3 py-1.5 rounded text-sm font-bold text-amber-900 border-l-4 border-amber-600">
          {t('forms.occurrence.sec4Title')}
        </div>

        <LiveMetarFormSyncBar
          accentTone="amber"
          isEditMode={isEditMode}
          onApplyWeather={(s) => {
            setCuaca(s.cuaca);
            if (s.suhu) setSuhu(s.suhu);
            if (s.visibilityText && (!isEditMode || !visibility.trim())) {
              setVisibility(s.visibilityText);
            }
            if (s.runwayConditionHint && (!isEditMode || !kondisiRunwayTaxiway.trim())) {
              setKondisiRunwayTaxiway(s.runwayConditionHint);
            }
          }}
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.occurrence.weatherLabel')}</label>
            <select
              value={cuaca}
              onChange={e => setCuaca(e.target.value as Cuaca)}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500 bg-white"
            >
              {(['Cerah', 'Berawan', 'Hujan Ringan', 'Hujan Lebat', 'Berkabut'] as Cuaca[]).map((w) => (
                <option key={w} value={w}>{getDomainLabel('weather', w, lang)}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.occurrence.tempLabel')}</label>
            <input
              type="text"
              value={suhu}
              onChange={e => setSuhu(e.target.value)}
              placeholder="28°C"
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.occurrence.visibilityLabel')}</label>
            <input
              type="text"
              value={visibility}
              onChange={e => setVisibility(e.target.value)}
              placeholder="> 10 km"
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.occurrence.runwayCondLabel')}</label>
            <input
              type="text"
              value={kondisiRunwayTaxiway}
              onChange={e => setKondisiRunwayTaxiway(e.target.value)}
              placeholder={t('forms.occurrence.runwayCondPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.occurrence.trafficLabel')}</label>
            <input
              type="text"
              value={aktivitasPergerakanPesawat}
              onChange={e => setAktivitasPergerakanPesawat(e.target.value)}
              placeholder={t('forms.occurrence.trafficPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
            />
          </div>
        </div>
      </div>

      {/* V. POTENSI HAZARD */}
      <div className="space-y-3">
        <div className="bg-amber-50 px-3 py-1.5 rounded border-l-4 border-amber-600 flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-amber-900">{t('forms.occurrence.sec5Title')}</span>
          <button
            type="button"
            onClick={() => setQuickCameraNonce((n) => n + 1)}
            disabled={fotos.length >= 5}
            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 disabled:text-slate-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs transition"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{fotos.length > 0 ? t('forms.shared.takePhotoCount', { count: fotos.length, max: 5 }) : t('forms.takePhoto')}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.occurrence.hazardTypeLabel')}</label>
            <input
              type="text"
              value={jenisPotensiHazard}
              onChange={e => setJenisPotensiHazard(e.target.value)}
              placeholder={t('forms.occurrence.hazardTypePlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.occurrence.impactLabel')}</label>
            <input
              type="text"
              value={potensiDampakOperasi}
              onChange={e => setPotensiDampakOperasi(e.target.value)}
              placeholder={t('forms.occurrence.impactPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
            />
          </div>
        </div>

        {/* III-WHR. Analisis 9 Faktor Bahaya */}
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-3 text-xs">
          <div className="font-bold text-amber-950">III-A. Evaluasi 9 Faktor Bahaya WHR (Hazard Factor Analysis)</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {([
              ['birdWildlifeConcentration', '1. Bird / Wildlife Concentration'],
              ['flightPathInteraction', '2. Flight Path Interaction'],
              ['runwayTaxiwayExposure', '3. Runway & Taxiway Exposure'],
              ['habitatAttractants', '4. Habitat Attractants'],
              ['feedingRoostingActivity', '5. Feeding & Roosting Activity'],
              ['nestingActivity', '6. Nesting Activity'],
              ['seasonalEnvironmentalInfluence', '7. Seasonal & Environmental'],
              ['drainageWasteVegetation', '8. Drainage / Waste / Vegetation'],
              ['controlFailureWeakness', '9. Control Failure / Weakness']
            ] as const).map(([key, label]) => (
              <div key={key}>
                <label className="block font-semibold text-slate-700 mb-1">{label}</label>
                <input
                  type="text"
                  value={hazardFactors[key] || ''}
                  onChange={(e) => setHazardFactors((prev) => ({ ...prev, [key]: e.target.value }))}
                  placeholder="INSUFFICIENT DATA jika belum diamati"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
            ))}
          </div>
        </div>

        {/* IV-WHR. Penilaian Risiko WHMP (Inherent vs Residual) */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-amber-700" />
              <span>IV-A. Penilaian Risiko WHMP (Inherent vs Residual Risk Matrix)</span>
            </div>
            <span className="px-2 py-0.5 rounded font-bold bg-white border border-slate-300 text-slate-700">
              Inherent: {evaluatedRisk.inherentTier} ({evaluatedRisk.inherentScore || '-'}) • Residual: {evaluatedRisk.residualTier} ({evaluatedRisk.residualScore || '-'})
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white rounded-lg border border-slate-200 p-3 space-y-2">
              <div className="font-bold text-slate-800">Risiko Inherent (Sebelum Kontrol Tambahan)</div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Likelihood (A–E)</label>
                  <select
                    value={inherentLikelihood}
                    onChange={(e) => setInherentLikelihood(e.target.value as LikelihoodLetter | '')}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="">-- Pilih --</option>
                    {(['E', 'D', 'C', 'B', 'A'] as LikelihoodLetter[]).map((l) => (
                      <option key={l} value={l}>
                        {l} ({WHMP_LIKELIHOOD_SCALE[l].number}) — {WHMP_LIKELIHOOD_SCALE[l].labelId}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Severity (1–5)</label>
                  <select
                    value={inherentSeverity}
                    onChange={(e) => setInherentSeverity(Number(e.target.value) as SeverityLevel | 0)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value={0}>-- Pilih --</option>
                    {([1, 2, 3, 4, 5] as SeverityLevel[]).map((s) => (
                      <option key={s} value={s}>
                        {s} — {WHMP_SEVERITY_SCALE[s].labelId}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <p className="text-[11px] text-slate-600">
                Rekomendasi Matriks: <strong>{evaluatedRisk.actionRequired}</strong>
              </p>
            </div>

            <div className="bg-white rounded-lg border border-slate-200 p-3 space-y-2">
              <div className="font-bold text-slate-800">Risiko Residual (Setelah Kontrol &amp; Bukti Efektivitas)</div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Residual Likelihood</label>
                  <select
                    value={residualLikelihood}
                    onChange={(e) => setResidualLikelihood(e.target.value as LikelihoodLetter | '')}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="">-- Ikuti Inherent --</option>
                    {(['E', 'D', 'C', 'B', 'A'] as LikelihoodLetter[]).map((l) => (
                      <option key={l} value={l}>
                        {l} ({WHMP_LIKELIHOOD_SCALE[l].number}) — {WHMP_LIKELIHOOD_SCALE[l].labelId}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Residual Severity</label>
                  <select
                    value={residualSeverity}
                    onChange={(e) => setResidualSeverity(Number(e.target.value) as SeverityLevel | 0)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value={0}>-- Ikuti Inherent --</option>
                    {([1, 2, 3, 4, 5] as SeverityLevel[]).map((s) => (
                      <option key={s} value={s}>
                        {s} — {WHMP_SEVERITY_SCALE[s].labelId}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <input
                type="text"
                value={existingControls}
                onChange={(e) => setExistingControls(e.target.value)}
                placeholder="Pengendalian berjalan yang sudah diterapkan (wajib isi untuk penurunan risiko)"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
              />
              <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mitigationEffectivenessVerified}
                  onChange={(e) => setMitigationEffectivenessVerified(e.target.checked)}
                  className="w-4 h-4 text-amber-600 rounded"
                />
                <span>Efektivitas mitigasi sudah diverifikasi di lapangan</span>
              </label>
              <input
                type="text"
                value={mitigationEffectivenessEvidence}
                onChange={(e) => setMitigationEffectivenessEvidence(e.target.value)}
                placeholder="Bukti efektivitas mitigasi (mis. log pemantauan, foto pemangkasan habitat)"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
              />
            </div>
          </div>

          {evaluatedRisk.downgradeBlockedReason && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-300 text-rose-900 font-semibold">
              {evaluatedRisk.downgradeBlockedReason}
            </div>
          )}
        </div>

        {/* V-WHR. Eksposur Operasional 8 Zona */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
          <div className="font-bold text-slate-900 flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-amber-700" />
            <span>V-A. Eksposur Operasional 8 Zona Keselamatan</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {([
              ['runway', '1. Runway'],
              ['taxiway', '2. Taxiway'],
              ['apron', '3. Apron'],
              ['approachDeparturePath', '4. Approach / Departure Path'],
              ['runwayStrip', '5. Runway Strip / RESA'],
              ['obstacleLimitationSurface', '6. Kawasan OLS / KKOP'],
              ['birdMigrationPath', '7. Jalur Migrasi / Flyway'],
              ['aviationActivity', '8. Pergerakan Pesawat Aktif']
            ] as const).map(([key, label]) => (
              <div key={key} className="p-2 rounded border border-slate-200 bg-slate-50/70">
                <label className="block font-semibold text-slate-700 mb-1">{label}</label>
                <select
                  value={(operationalExposure[key] as WhrOperationalExposureStatus) || 'INSUFFICIENT DATA'}
                  onChange={(e) =>
                    setOperationalExposure((prev) => ({
                      ...prev,
                      [key]: e.target.value as WhrOperationalExposureStatus
                    }))
                  }
                  className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                >
                  <option value="Ya">Ya (Terdampak)</option>
                  <option value="Tidak">Tidak</option>
                  <option value="INSUFFICIENT DATA">INSUFFICIENT DATA</option>
                </select>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* VI. TINDAKAN YANG DILAKUKAN */}
      <div className="space-y-3">
        <div className="bg-amber-50 px-3 py-1.5 rounded text-sm font-bold text-amber-900 border-l-4 border-amber-600">
          {t('forms.occurrence.sec6Title')}
        </div>

        <div className="space-y-2 text-xs">
          <div>
            <label className="block text-slate-600 mb-0.5">{t('forms.occurrence.act1')}</label>
            <input
              type="text"
              value={deteksiMonitoring}
              onChange={e => setDeteksiMonitoring(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-0.5">{t('forms.occurrence.act2')}</label>
            <input
              type="text"
              value={mobileDispersal}
              onChange={e => setMobileDispersal(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-0.5">{t('forms.occurrence.act3')}</label>
            <input
              type="text"
              value={auditoryVisualDeterrent}
              onChange={e => setAuditoryVisualDeterrent(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-0.5">{t('forms.occurrence.act4')}</label>
            <input
              type="text"
              value={koordinasi}
              onChange={e => setKoordinasi(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-0.5">{t('forms.occurrence.act5')}</label>
            <input
              type="text"
              value={tindakanLainnya}
              onChange={e => setTindakanLainnya(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
            />
          </div>
        </div>
      </div>

      {/* VII. HASIL PENANGANAN */}
      <div className="space-y-3">
        <div className="bg-amber-50 px-3 py-1.5 rounded text-sm font-bold text-amber-900 border-l-4 border-amber-600">
          {t('forms.occurrence.sec7Title')}
        </div>
        <textarea
          rows={3}
          value={hasilPenanganan}
          onChange={e => setHasilPenanganan(e.target.value)}
          placeholder={t('forms.occurrence.resultPlaceholder')}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
        />

        <div className="text-xs pt-2">
          <label className="block font-semibold text-slate-700 mb-2">{t('forms.occurrence.handlingStatusLabel')}</label>
          <div className="flex flex-wrap gap-4">
            {(['Selesai', 'Dalam Monitoring', 'Perlu Tindak Lanjut'] as const).map(opt => (
              <label key={opt} className="flex items-center space-x-1.5 cursor-pointer font-semibold text-slate-800">
                <input
                  type="radio"
                  name="statusOccurrence"
                  checked={status === opt}
                  onChange={() => setStatus(opt)}
                  className="w-4 h-4 text-amber-600 focus:ring-amber-500"
                />
                <span>■ {getDomainLabel('occurrenceStatus', opt, lang)}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* VIII. REKOMENDASI / RENCANA PENGENDALIAN 3 HORIZON & AI WHR */}
      <div className="space-y-4">
        <div className="flex items-center justify-between bg-amber-50 px-3 py-1.5 rounded border-l-4 border-amber-600">
          <span className="text-sm font-bold text-amber-900">{t('forms.occurrence.sec8Title')}</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() =>
                setMitigationPlan((prev) => [
                  ...prev,
                  {
                    id: `whr-act-${Date.now()}`,
                    horizon: 'Immediate',
                    action: '',
                    location: lokasi || '',
                    pic: '',
                    targetDate: '',
                    kpi: '',
                    status: 'Belum Dimulai'
                  }
                ])
              }
              className="text-xs text-amber-900 hover:underline font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Aksi 3-Horizon
            </button>
            <button
              type="button"
              onClick={() => setMitigasiList([...mitigasiList, ''])}
              className="text-xs text-amber-800 hover:text-amber-900 font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> {t('forms.occurrence.addRecBtn')}
            </button>
          </div>
        </div>

        {/* Rencana Pengendalian Terstruktur 3 Horizon */}
        {mitigationPlan.length > 0 && (
          <div className="space-y-2.5 text-xs">
            {mitigationPlan.map((act, idx) => (
              <div key={act.id} className="p-3 rounded-lg border border-amber-200 bg-amber-50/30 grid grid-cols-1 sm:grid-cols-6 gap-2 items-center">
                <select
                  value={act.horizon}
                  onChange={(e) => {
                    const next = [...mitigationPlan];
                    next[idx] = { ...act, horizon: e.target.value as WhrMitigationActionItem['horizon'] };
                    setMitigationPlan(next);
                  }}
                  className="px-2 py-1.5 border border-slate-300 rounded bg-white font-semibold"
                >
                  <option value="Immediate">Immediate (&lt; 24 Jam)</option>
                  <option value="Short-Term">Short-Term (1–30 Hari)</option>
                  <option value="Long-Term">Long-Term (&gt; 30 Hari)</option>
                </select>
                <input
                  type="text"
                  value={act.action}
                  onChange={(e) => {
                    const next = [...mitigationPlan];
                    next[idx] = { ...act, action: e.target.value };
                    setMitigationPlan(next);
                  }}
                  placeholder="Tindakan pengendalian"
                  className="sm:col-span-2 px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
                <input
                  type="text"
                  value={act.pic}
                  onChange={(e) => {
                    const next = [...mitigationPlan];
                    next[idx] = { ...act, pic: e.target.value };
                    setMitigationPlan(next);
                  }}
                  placeholder="PIC / Unit"
                  className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
                <input
                  type="date"
                  value={act.targetDate}
                  onChange={(e) => {
                    const next = [...mitigationPlan];
                    next[idx] = { ...act, targetDate: e.target.value };
                    setMitigationPlan(next);
                  }}
                  className="px-2 py-1.5 border border-slate-300 rounded bg-white"
                />
                <div className="flex items-center gap-1">
                  <select
                    value={act.status}
                    onChange={(e) => {
                      const next = [...mitigationPlan];
                      next[idx] = { ...act, status: e.target.value as WhrActionStatus };
                      setMitigationPlan(next);
                    }}
                    className="flex-1 px-2 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="Belum Dimulai">Belum Dimulai</option>
                    <option value="Berjalan">Berjalan</option>
                    <option value="Selesai">Selesai</option>
                    <option value="Tertunda">Tertunda</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setMitigationPlan(mitigationPlan.filter((_, i) => i !== idx))}
                    className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2">
          {mitigasiList.map((item, idx) => (
            <div key={idx} className="flex items-start space-x-2 text-xs">
              <span className="font-bold text-slate-600 mt-2">{idx + 1}.</span>
              <input
                type="text"
                value={item}
                onChange={e => {
                  const next = [...mitigasiList];
                  next[idx] = e.target.value;
                  setMitigasiList(next);
                }}
                placeholder={t('forms.occurrence.recPlaceholder')}
                className="flex-1 px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-amber-500"
              />
              {mitigasiList.length > 1 && (
                <button
                  type="button"
                  onClick={() => setMitigasiList(mitigasiList.filter((_, i) => i !== idx))}
                  className="p-2 text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">VII-A. Rencana Monitoring &amp; Evaluasi Lanjutan</label>
            <textarea
              rows={2}
              value={monitoringPlan}
              onChange={(e) => setMonitoringPlan(e.target.value)}
              placeholder="Jadwal inspeksi ulang, indikator keberhasilan mitigasi, atau target penurunan konsentrasi"
              className="w-full px-3 py-2 border border-slate-300 rounded"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">VIII-A. Kesimpulan &amp; Rekomendasi Teknis</label>
            <textarea
              rows={2}
              value={conclusionAndRecommendations}
              onChange={(e) => setConclusionAndRecommendations(e.target.value)}
              placeholder="Kesimpulan objektif tingkat risiko hazard & rekomendasi lintas unit"
              className="w-full px-3 py-2 border border-slate-300 rounded"
            />
          </div>
        </div>
      </div>

      {/* Audit Kelengkapan Deterministik & WHR Generator AI */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-indigo-950">
            <Bot className="w-4 h-4 text-indigo-700" />
            <span>Audit Kelengkapan WHR &amp; Penyusunan Laporan AI</span>
            <span
              className={`px-2 py-0.5 rounded font-bold border ${
                whrAudit.statusData === 'LENGKAP'
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                  : 'bg-amber-100 text-amber-900 border-amber-300'
              }`}
            >
              {whrAudit.statusData}
            </span>
          </div>
          <button
            type="button"
            disabled={isGeneratingAi}
            onClick={handleGenerateAiWhr}
            className="px-3.5 py-1.5 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isGeneratingAi ? 'Menyusun Laporan WHR...' : 'Generate Laporan WHR (AI)'}</span>
          </button>
        </div>

        {whrAudit.nonHazardObservationNote && (
          <p className="text-[11px] text-slate-700 bg-white border border-slate-200 rounded p-2">
            {whrAudit.nonHazardObservationNote}
          </p>
        )}

        {whrAudit.missingFields.length > 0 && (
          <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-amber-950">
            <span className="font-bold">Data belum lengkap ({whrAudit.missingFields.length}): </span>
            {whrAudit.missingFields.join(' • ')}
          </div>
        )}

        {whrAudit.inconsistencyWarnings.length > 0 && (
          <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
            {whrAudit.inconsistencyWarnings.map((w, i) => (
              <div key={i}>• {w}</div>
            ))}
          </div>
        )}

        {aiError && (
          <div className="p-2.5 rounded bg-rose-50 border border-rose-300 text-rose-900 font-semibold">
            {aiError}
          </div>
        )}

        {aiGeneratedReport && (
          <div className="bg-white border border-indigo-200 rounded-lg p-3.5 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-indigo-800 font-semibold">
              <span>Draft Narasi Resmi WHR ({aiGeneratedReport.modelUsed})</span>
              <span>{formatLocaleDateTime(aiGeneratedReport.generatedAt, lang)}</span>
            </div>
            <div className="space-y-1.5 text-slate-800">
              <p><strong>Ringkasan Eksekutif:</strong> {aiGeneratedReport.sections.ringkasanEksekutif}</p>
              <p><strong>Evaluasi Risiko:</strong> {aiGeneratedReport.sections.evaluasiRisiko}</p>
              <p><strong>Rencana Pengendalian:</strong> {aiGeneratedReport.sections.rencanaPengendalian}</p>
              <p><strong>Kesimpulan &amp; Rekomendasi:</strong> {aiGeneratedReport.sections.kesimpulanRekomendasi}</p>
            </div>
          </div>
        )}
      </div>

      {/* Dasar Rujukan Regulasi (Pustaka Regulasi -> Daftar Pustaka PDF Detail) */}
      <RegulationRefSelector
        regulations={regulations}
        selectedRefs={dasarRujukan}
        onChange={setDasarRujukan}
        defaultModuleTag="WHR"
        staleVerificationMonths={staleVerificationMonths}
        onOpenRegulationDetail={onOpenRegulationDetail}
      />

      {/* IX. DOKUMENTASI */}
      <DocumentationUpload
        photos={fotos}
        onPhotosChange={(newPhotos) => {
          setFotos(newPhotos);
          if (newPhotos.length > 0) setFotoVideoAda(true);
        }}
        keterangan={keteranganDokumentasi}
        onKeteranganChange={setKeteranganDokumentasi}
        maxPhotos={5}
        sectionNumber="IX"
        title={t('forms.occurrence.docsTitle')}
        subtitle={t('forms.occurrence.docsSubtitle')}
        placeholderKeterangan={t('forms.occurrence.docsPlaceholder')}
        themeColor="amber"
        captureContextLabel={t('forms.occurrence.cameraContext')}
        openCameraNonce={quickCameraNonce}
      />

      {/* Gate Revisi Formal untuk Laporan WHR Tervalidasi */}
      {isValidatedRevisionRequired && (
        <div className="p-4 rounded-xl border-2 border-indigo-300 bg-indigo-50/70 space-y-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-indigo-950">
            <Lock className="w-4 h-4 text-indigo-700" />
            <span>Revisi Formal Laporan Tervalidasi (WHR)</span>
          </div>
          <p className="text-slate-600">
            Laporan ini berstatus <strong>VALIDATED</strong>. Perubahan akan mencatat nomor revisi baru dan riwayat diff audit.
          </p>
          <input
            type="text"
            value={alasanRevisi}
            onChange={(e) => setAlasanRevisi(e.target.value)}
            placeholder="Tuliskan alasan revisi resmi (wajib diisi, min. 5 karakter)..."
            className="w-full px-3 py-2 border border-indigo-300 rounded bg-white"
            required
          />
        </div>
      )}

      {savedSuccess && (
        <div className={`p-4 rounded-xl border-2 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in ${
          isLastSavedDraft 
            ? 'bg-amber-50 border-amber-400 text-amber-900' 
            : 'bg-emerald-50 border-emerald-400 text-emerald-900'
        }`}>
          <div className="flex items-center space-x-2.5">
            {isLastSavedDraft ? (
              <Bookmark className="w-6 h-6 text-amber-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
            )}
            <div>
              <p className="font-bold text-sm">
                {isLastSavedDraft 
                  ? t('forms.occurrence.footerDraftSaved') 
                  : isEditMode 
                  ? t('forms.occurrence.footerEditSaved') 
                  : t('forms.occurrence.footerNewSaved')}
              </p>
              <p className="text-xs mt-0.5">
                {t('forms.shared.docNumberPdfLabel')} <span className="font-mono font-semibold">{currentReport.reportNumber}</span> • {
                  isLastSavedDraft 
                    ? t('forms.shared.draftSavedShortInfo') 
                    : t('forms.shared.cloudSyncedShortInfo')
                }
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            {onNavigateToHistory && (
              <button
                type="button"
                onClick={onNavigateToHistory}
                className="flex-1 sm:flex-initial px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition shadow-xs"
              >
                {t('forms.shared.viewInHistory')}
              </button>
            )}
            {!isLastSavedDraft && (
              <button
                type="button"
                onClick={() => onOpenBroadcast(currentReport)}
                className="flex-1 sm:flex-initial px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition shadow-xs"
              >
                <Share2 className="w-3.5 h-3.5" />
                {t('forms.shared.sendWaShort')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Action Footer */}
      <div className="pt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => exportOccurrencePDF(currentReport, currentReport.reportNumber, currentReport.createdAt, lang)}
          className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
        >
          <Download className="w-4 h-4 text-amber-600" />
          {t('forms.shared.pdfOfficialBtn')}
        </button>

        <div className="flex items-center space-x-2 flex-wrap">
          {/* Tombol Simpan Draft */}
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSaveDraft}
            className="px-3.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer disabled:opacity-50"
            title={t('forms.shared.saveDraftTooltip')}
          >
            <Bookmark className="w-4 h-4 text-amber-600" />
            <span>{isSaving ? 'Menyimpan...' : t('forms.shared.saveDraftAsBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenBroadcast(currentReport)}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            {t('forms.shared.whatsappNotifBtn')}
          </button>

          <button
            type="submit"
            disabled={isSaving}
            className={`px-5 py-2 text-white rounded-lg text-xs font-bold flex items-center gap-2 transition shadow-md cursor-pointer disabled:opacity-50 ${
              initialData?.isDraft 
                ? 'bg-emerald-600 hover:bg-emerald-500' 
                : isEditMode 
                ? 'bg-amber-600 hover:bg-amber-500' 
                : 'bg-amber-700 hover:bg-amber-600'
            }`}
          >
            <Save className="w-4 h-4" />
            <span>
              {isSaving
                ? 'Menyimpan...'
                : initialData?.isDraft 
                ? t('forms.shared.publishOfficialBtn') 
                : isEditMode 
                ? t('forms.occurrence.submitEditBtn') 
                : t('forms.occurrence.submitNewBtn')}
            </span>
          </button>
        </div>
      </div>

      {/* Interactive Leaflet Airside Map Modal */}
      <IncidentLocationPickerModal
        isOpen={isMapPickerOpen}
        onClose={() => setIsMapPickerOpen(false)}
        initialLatitude={coordinates?.latitude}
        initialLongitude={coordinates?.longitude}
        onSelectLocation={(data) => {
          setLokasi(data.lokasi);
          setGridLocation(data.gridLocation);
          setRunwayTaxiwayArea(data.runwayTaxiway);
          setCoordinates({
            latitude: data.latitude,
            longitude: data.longitude,
            distanceFromArpKm: data.distanceFromArpKm
          });
        }}
      />
    </form>
  );
};
