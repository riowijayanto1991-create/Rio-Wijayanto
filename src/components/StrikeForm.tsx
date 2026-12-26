import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  AlertTriangle, 
  Save, 
  Download, 
  Share2, 
  CheckCircle2, 
  Plus, 
  Trash2, 
  Edit3,
  X,
  Sparkles,
  Calendar,
  RotateCcw,
  Bookmark,
  ShieldAlert,
  FileCheck2,
  History,
  Send,
  Link2,
  Bot,
  Lock,
  ClipboardList
} from 'lucide-react';
import { 
  WildlifeStrikeReport, 
  PatrolReport,
  OccurrenceReport,
  Pleton, 
  Dinas, 
  SourceInfo, 
  FlightPhase, 
  StrikeDamage, 
  StrikeStatus,
  StrikeDamageCategory,
  DamageConfirmationSource,
  WsrSpeciesCertainty,
  WsrOperationalImpactStatus,
  WsrIncidentClassification,
  WsrEvidenceRegisterItem,
  WsrCapaActionItem,
  WhrActionStatus,
  WsrAiGeneratedReport
} from '../types';
import { exportStrikePDF } from '../utils/pdfExport';
import { DateTimeCalendarPicker } from './DateTimeCalendarPicker';
import { DocumentationUpload } from './DocumentationUpload';
import { IncidentLocationPickerModal } from './IncidentLocationPickerModal';
import { getActiveDutyInfo } from '../utils/dutyRosterService';
import { MapPin, Navigation } from 'lucide-react';
import { generateSequentialReportNumber, formatReportCreationTime } from '../utils/reportNumberGenerator';
import { WHMP_ZONES } from '../config/whmpRiskConfig';
import { getCachedKkopConfig, getCachedKkopSurfaces } from '../services/kkopService';
import { matchReportWithKkop } from '../utils/kkopGeoUtils';
import { Layers } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getUserDraftStorageKey } from '../utils/offlineSyncQueue';
import { useI18n } from '../i18n/I18nContext';
import { resolveCanonicalCode, getDomainLabel, getShiftDisplay } from '../i18n/domainCodes';
import { formatLocaleDateTime, formatLocaleNumber } from '../utils/i18nFormat';
import {
  subscribeToExecutiveReportConfig,
  updateStrikeDamageStatusWithAudit,
  submitStrikeRateProposalToFirestore,
  allocateSequentialReportNumber,
  buildFormalRevisionFields
} from '../services/firestoreService';
import {
  VALID_DAMAGE_CATEGORIES,
  DEFAULT_DAMAGING_CATEGORIES,
  STRIKE_DAMAGE_CATEGORY_META,
  resolveStrikeDamageCategory,
  hasRequiredDamageConfirmation,
  mapDamageCategoryToLegacyIndication,
  normalizeStrikeRateSettings,
  isCategoryConsideredDamaging
} from '../utils/strikeRateEngine';
import {
  auditWsrCompletenessAndConsistency,
  computeReportRevisionDiff
} from '../utils/integratedReportValidators';
import { requestAiWsrGeneration } from '../utils/geminiAiService';
import { sanitizeCorporateText } from '../utils/corporateTextRules';
import type { RegulationDoc, SelectedRegulationRef } from '../types/regulations';
import { RegulationRefSelector } from './regulations/RegulationRefSelector';

interface StrikeFormProps {
  onSaveReport: (report: WildlifeStrikeReport) => Promise<boolean | void> | boolean | void;
  onOpenBroadcast: (report: WildlifeStrikeReport) => void;
  onNavigateToHistory?: () => void;
  initialData?: WildlifeStrikeReport | null;
  prefilledPeriodBanner?: string | null;
  isEditMode?: boolean;
  onCancelEdit?: () => void;
  onOpenDutyRoster?: () => void;
  existingReports?: WildlifeStrikeReport[];
  patrolReports?: PatrolReport[];
  occurrenceReports?: OccurrenceReport[];
  regulations?: RegulationDoc[];
  staleVerificationMonths?: number;
  onOpenRegulationDetail?: (regId: string) => void;
}

export const StrikeForm: React.FC<StrikeFormProps> = ({
  onSaveReport,
  onOpenBroadcast,
  onNavigateToHistory,
  initialData,
  prefilledPeriodBanner,
  isEditMode = false,
  onCancelEdit,
  onOpenDutyRoster,
  existingReports = [],
  patrolReports = [],
  occurrenceReports = [],
  regulations = [],
  staleVerificationMonths = 12,
  onOpenRegulationDetail
}) => {
  const { user, isAdmin, isSupervisor } = useAuth();
  const canEditDamageAuditDirectly = isAdmin || isSupervisor;
  const { lang, t } = useI18n();
  const draftStorageKey = useMemo(() => getUserDraftStorageKey(user?.id, 'strike'), [user?.id]);
  const [damagingCategories, setDamagingCategories] = useState<StrikeDamageCategory[]>(DEFAULT_DAMAGING_CATEGORIES);

  useEffect(() => {
    const unsub = subscribeToExecutiveReportConfig((cfg) => {
      const normalized = normalizeStrikeRateSettings(cfg.strikeRateSettings);
      setDamagingCategories(normalized.damagingCategories);
    });
    return () => unsub();
  }, []);

  const [createdAt] = useState<string>(() => initialData?.createdAt || new Date().toISOString());
  const [reportNumber, setReportNumber] = useState<string>(() => {
    if (initialData?.reportNumber) return initialData.reportNumber;
    return generateSequentialReportNumber('WSR', existingReports, initialData?.createdAt || new Date().toISOString());
  });

  useEffect(() => {
    if (!initialData && !isEditMode) {
      setReportNumber(generateSequentialReportNumber('WSR', existingReports, createdAt));
    }
  }, [existingReports, initialData, isEditMode, createdAt]);

  // I. DATA KEJADIAN
  const [hariTanggal, setHariTanggal] = useState<string>(initialData?.hariTanggal || '');
  const [waktuKejadian, setWaktuKejadian] = useState<string>(initialData?.waktuKejadian || '');
  const [pleton, setPleton] = useState<Pleton>(initialData?.pleton || 'Pleton Alpha');
  const [dinas, setDinas] = useState<Dinas>(initialData?.dinas || 'Dinas Pagi (08:00 - 20:00)');
  const [pod, setPod] = useState<string>(initialData?.pod || '');

  // Auto Roster Synchronization
  const [autoRosterSync, setAutoRosterSync] = useState<boolean>(!initialData?.id);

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
  const [runwayTaxiway, setRunwayTaxiway] = useState<string>(initialData?.runwayTaxiway || '');
  const [coordinates, setCoordinates] = useState<{ latitude: number; longitude: number; distanceFromArpKm?: number } | undefined>(
    initialData?.coordinates
  );
  const [whmpZoneId, setWhmpZoneId] = useState<string>(initialData?.whmpZoneId || 'zone-1');
  const [isMapPickerOpen, setIsMapPickerOpen] = useState<boolean>(false);
  const [sumberInformasi, setSumberInformasi] = useState<SourceInfo>(initialData?.sumberInformasi || 'Pilot/Crew');
  const [sumberLainnya, setSumberLainnya] = useState<string>(initialData?.sumberInformasiLainnya || '');

  // II. DATA PESAWAT
  const [operatorAirline, setOperatorAirline] = useState<string>(initialData?.operatorAirline || '');
  const [flightNumber, setFlightNumber] = useState<string>(initialData?.flightNumber || '');
  const [aircraftType, setAircraftType] = useState<string>(initialData?.aircraftType || '');
  const [registration, setRegistration] = useState<string>(initialData?.registration || '');
  const [origin, setOrigin] = useState<string>(initialData?.origin || '');
  const [destination, setDestination] = useState<string>(initialData?.destination || '');
  const [posisiPesawat, setPosisiPesawat] = useState<string>(initialData?.posisiPesawat || '');

  // III. DATA WILDLIFE
  const [jenisWildlife, setJenisWildlife] = useState<string>(initialData?.jenisWildlife || '');
  const [jumlahWildlife, setJumlahWildlife] = useState<number>(initialData?.jumlahWildlife || 1);
  const [identifikasi, setIdentifikasi] = useState<'Teridentifikasi' | 'Belum teridentifikasi'>(
    initialData?.identifikasi || 'Belum teridentifikasi'
  );
  const [kondisiWildlife, setKondisiWildlife] = useState<'Hidup' | 'Mati' | 'Terluka' | 'Carcass/Sisa' | 'Tidak ditemukan'>(
    initialData?.kondisiWildlife || 'Mati'
  );

  // IV. KRONOLOGI WILDLIFE STRIKE
  const [kronologiStrike, setKronologiStrike] = useState<string>(initialData?.kronologiStrike || '');
  const [fasePenerbangan, setFasePenerbangan] = useState<FlightPhase>(initialData?.fasePenerbangan || 'Landing roll');
  const [bagianPesawatTerdampak, setBagianPesawatTerdampak] = useState<string>(initialData?.bagianPesawatTerdampak || '');

  // V. DAMPAK TERHADAP PESAWAT
  const [damageStatus, setDamageStatus] = useState<StrikeDamageCategory>(() =>
    initialData ? resolveStrikeDamageCategory(initialData) : 'Damage Unknown'
  );
  const [damageConfirmationSource, setDamageConfirmationSource] = useState<DamageConfirmationSource | ''>(
    initialData?.damageConfirmationSource || ''
  );
  const [damageConfirmationDate, setDamageConfirmationDate] = useState<string>(
    initialData?.damageConfirmationDate || ''
  );
  const [damageConfirmationNote, setDamageConfirmationNote] = useState<string>(
    initialData?.damageConfirmationNote || ''
  );
  const [indikasiKerusakan, setIndikasiKerusakan] = useState<StrikeDamage>(
    initialData?.indikasiKerusakan || 'Belum diketahui'
  );
  const [bagianKerusakan, setBagianKerusakan] = useState<string>(initialData?.bagianKerusakan || '');
  const [dampakPenerbangan, setDampakPenerbangan] = useState<string>(initialData?.dampakPenerbangan || '');
  const [keteranganDampak, setKeteranganDampak] = useState<string>(initialData?.keteranganDampak || '');
  const [damageAuditReason, setDamageAuditReason] = useState<string>('');
  const [damageValidationError, setDamageValidationError] = useState<string | null>(null);
  const [isSubmittingDamageAction, setIsSubmittingDamageAction] = useState<boolean>(false);
  const [damageActionMsg, setDamageActionMsg] = useState<string | null>(null);

  // VI. TINDAKAN WILDLIFE HAZARD UNIT
  const [penerimaanInformasi, setPenerimaanInformasi] = useState<string>(initialData?.tindakanUnit?.penerimaanInformasi || '');
  const [verifikasiLokasi, setVerifikasiLokasi] = useState<string>(initialData?.tindakanUnit?.verifikasiLokasi || '');
  const [pengumpulanEvidence, setPengumpulanEvidence] = useState<string>(initialData?.tindakanUnit?.pengumpulanEvidence || '');
  const [pengamananPembersihan, setPengamananPembersihan] = useState<string>(initialData?.tindakanUnit?.pengamananPembersihan || '');
  const [dispersalPengendalian, setDispersalPengendalian] = useState<string>(initialData?.tindakanUnit?.dispersalPengendalian || '');
  const [koordinasi, setKoordinasi] = useState<string>(initialData?.tindakanUnit?.koordinasi || '');
  const [dokumentasi, setDokumentasi] = useState<string>(initialData?.tindakanUnit?.dokumentasi || '');

  // VII. HASIL INVESTIGASI AWAL
  const [investigasiSpesies, setInvestigasiSpesies] = useState<string>(initialData?.investigasiAwal?.spesies || '');
  const [investigasiHotspot, setInvestigasiHotspot] = useState<string>(initialData?.investigasiAwal?.lokasiHotspot || '');
  const [investigasiKondisiHabitat, setInvestigasiKondisiHabitat] = useState<string>(initialData?.investigasiAwal?.kondisiHabitat || '');
  const [investigasiPotensiAttractant, setInvestigasiPotensiAttractant] = useState<string>(initialData?.investigasiAwal?.potensiAttractant || '');
  const [investigasiPolaFlyway, setInvestigasiPolaFlyway] = useState<string>(initialData?.investigasiAwal?.polaFlyway || '');
  const [investigasiIndikasiPenyebab, setInvestigasiIndikasiPenyebab] = useState<string>(initialData?.investigasiAwal?.indikasiPenyebab || '');

  // VIII. MITIGASI DAN TINDAK LANJUT
  const [mitigasiList, setMitigasiList] = useState<string[]>(
    initialData?.mitigasi && initialData.mitigasi.length > 0 ? initialData.mitigasi : ['']
  );
  const [rekomendasi, setRekomendasi] = useState<string>(initialData?.rekomendasi || '');

  // IX. DOKUMENTASI / EVIDENCE
  const [fotoSatwaCarcass, setFotoSatwaCarcass] = useState<boolean>(initialData?.evidence?.fotoSatwaCarcass || false);
  const [fotoLokasi, setFotoLokasi] = useState<boolean>(initialData?.evidence?.fotoLokasi || false);
  const [fotoKerusakan, setFotoKerusakan] = useState<boolean>(initialData?.evidence?.fotoKerusakan || false);
  const [video, setVideo] = useState<boolean>(initialData?.evidence?.video || false);
  const [evidenceLain, setEvidenceLain] = useState<string>(initialData?.evidence?.evidenceLain || '');
  const [fotos, setFotos] = useState<string[]>(initialData?.fotos || []);
  const [keteranganDokumentasi, setKeteranganDokumentasi] = useState<string>(initialData?.keteranganDokumentasi || '');

  // X. STATUS LAPORAN
  const [statusLaporan, setStatusLaporan] = useState<StrikeStatus>(initialData?.statusLaporan || 'Initial Report');
  const [tindakLanjut, setTindakLanjut] = useState<boolean>(initialData?.tindakLanjut || false);
  const [keteranganStatus, setKeteranganStatus] = useState<string>(initialData?.keteranganStatus || '');

  // WSR Tambahan: Relasi WOR/WHR (non-kausal), Waktu Terpisah, Biologis, Multi-Source Kronologi, Komponen, Evidence CoC, 8-Poin, CAPA & AI
  const [linkedWorId, setLinkedWorId] = useState<string>(initialData?.linkedWorId || '');
  const [linkedWorNumber, setLinkedWorNumber] = useState<string>(initialData?.linkedWorNumber || '');
  const [linkedWhrId, setLinkedWhrId] = useState<string>(initialData?.linkedWhrId || '');
  const [linkedWhrNumber, setLinkedWhrNumber] = useState<string>(initialData?.linkedWhrNumber || '');
  const [waktuPenerimaanLaporan, setWaktuPenerimaanLaporan] = useState<string>(initialData?.waktuPenerimaanLaporan || '');
  const [waktuInvestigasi, setWaktuInvestigasi] = useState<string>(initialData?.waktuInvestigasi || '');
  const [cctvInfo, setCctvInfo] = useState<string>(initialData?.cctvInfo || '');
  const [weatherCondition, setWeatherCondition] = useState<string>(initialData?.weatherCondition || '');
  const [wildlifeDetails, setWildlifeDetails] = useState<NonNullable<WildlifeStrikeReport['wildlifeDetails']>>(
    initialData?.wildlifeDetails || { certaintyStatus: 'Pending Laboratory Analysis' }
  );
  const [chronologyBySource, setChronologyBySource] = useState<NonNullable<WildlifeStrikeReport['chronologyBySource']>>(
    initialData?.chronologyBySource || {}
  );
  const [operationalImpactStatus, setOperationalImpactStatus] = useState<WsrOperationalImpactStatus>(
    initialData?.operationalImpactStatus || 'Pending Technical Verification'
  );
  const [damagedComponents, setDamagedComponents] = useState<NonNullable<WildlifeStrikeReport['damagedComponents']>>(
    initialData?.damagedComponents || {}
  );
  const [engineeringInspectionRef, setEngineeringInspectionRef] = useState<string>(initialData?.engineeringInspectionRef || '');
  const [operationalDelayMinutes, setOperationalDelayMinutes] = useState<number | ''>(
    initialData?.operationalDelayMinutes ?? ''
  );
  const [operationalCancelled, setOperationalCancelled] = useState<boolean>(Boolean(initialData?.operationalCancelled));
  const [evidenceRegister, setEvidenceRegister] = useState<WsrEvidenceRegisterItem[]>(
    initialData?.evidenceRegister || []
  );
  const [investigationAnalysis, setInvestigationAnalysis] = useState<NonNullable<WildlifeStrikeReport['investigationAnalysis']>>(
    initialData?.investigationAnalysis || {}
  );
  const [incidentClassification, setIncidentClassification] = useState<WsrIncidentClassification>(
    initialData?.incidentClassification || 'Reported Wildlife Strike'
  );
  const [capaActions, setCapaActions] = useState<WsrCapaActionItem[]>(initialData?.capaActions || []);
  const [conclusionAndRecommendations, setConclusionAndRecommendations] = useState<string>(
    initialData?.conclusionAndRecommendations || ''
  );
  const [aiGeneratedReport, setAiGeneratedReport] = useState<WsrAiGeneratedReport | undefined>(
    initialData?.aiGeneratedReport
  );
  const [isGeneratingAi, setIsGeneratingAi] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [alasanRevisi, setAlasanRevisi] = useState<string>('');
  const [dasarRujukan, setDasarRujukan] = useState<SelectedRegulationRef[]>(initialData?.dasarRujukan || []);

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
      if (initialData.pleton) setPleton(initialData.pleton);
      if (initialData.dinas) setDinas(initialData.dinas);
      setPod(initialData.pod || '');
      setLokasi(initialData.lokasi || '');
      setGridLocation(initialData.gridLocation || '');
      setRunwayTaxiway(initialData.runwayTaxiway || '');
      setSumberInformasi(initialData.sumberInformasi || 'Pilot/Crew');
      setSumberLainnya(initialData.sumberInformasiLainnya || '');
      setOperatorAirline(initialData.operatorAirline || '');
      setFlightNumber(initialData.flightNumber || '');
      setAircraftType(initialData.aircraftType || '');
      setRegistration(initialData.registration || '');
      setOrigin(initialData.origin || '');
      setDestination(initialData.destination || '');
      setPosisiPesawat(initialData.posisiPesawat || '');
      setJenisWildlife(initialData.jenisWildlife || '');
      setJumlahWildlife(initialData.jumlahWildlife ?? 1);
      setIdentifikasi(initialData.identifikasi || 'Teridentifikasi');
      setKondisiWildlife(initialData.kondisiWildlife || 'Carcass/Sisa');
      setKronologiStrike(initialData.kronologiStrike || '');
      setFasePenerbangan(initialData.fasePenerbangan || 'Landing roll');
      setBagianPesawatTerdampak(initialData.bagianPesawatTerdampak || '');
      const resolvedCat = resolveStrikeDamageCategory(initialData);
      setDamageStatus(resolvedCat);
      setDamageConfirmationSource(initialData.damageConfirmationSource || '');
      setDamageConfirmationDate(initialData.damageConfirmationDate || '');
      setDamageConfirmationNote(initialData.damageConfirmationNote || '');
      setIndikasiKerusakan(initialData.indikasiKerusakan || mapDamageCategoryToLegacyIndication(resolvedCat, damagingCategories));
      setBagianKerusakan(initialData.bagianKerusakan || '');
      setDampakPenerbangan(initialData.dampakPenerbangan || '');
      setKeteranganDampak(initialData.keteranganDampak || '');
      setDamageAuditReason('');
      setDamageValidationError(null);
      setDamageActionMsg(null);
      if (initialData.tindakanUnit) {
        setPenerimaanInformasi(initialData.tindakanUnit.penerimaanInformasi || '');
        setVerifikasiLokasi(initialData.tindakanUnit.verifikasiLokasi || '');
        setPengumpulanEvidence(initialData.tindakanUnit.pengumpulanEvidence || '');
        setPengamananPembersihan(initialData.tindakanUnit.pengamananPembersihan || '');
        setDispersalPengendalian(initialData.tindakanUnit.dispersalPengendalian || '');
        setKoordinasi(initialData.tindakanUnit.koordinasi || '');
        setDokumentasi(initialData.tindakanUnit.dokumentasi || '');
      }
      if (initialData.investigasiAwal) {
        setInvestigasiSpesies(initialData.investigasiAwal.spesies || '');
        setInvestigasiHotspot(initialData.investigasiAwal.lokasiHotspot || '');
        setInvestigasiKondisiHabitat(initialData.investigasiAwal.kondisiHabitat || '');
        setInvestigasiPotensiAttractant(initialData.investigasiAwal.potensiAttractant || '');
        setInvestigasiPolaFlyway(initialData.investigasiAwal.polaFlyway || '');
        setInvestigasiIndikasiPenyebab(initialData.investigasiAwal.indikasiPenyebab || '');
      }
      if (initialData.mitigasi) {
        setMitigasiList(initialData.mitigasi);
      }
      setRekomendasi(initialData.rekomendasi || '');
      if (initialData.evidence) {
        setFotoSatwaCarcass(!!initialData.evidence.fotoSatwaCarcass);
        setFotoLokasi(!!initialData.evidence.fotoLokasi);
        setFotoKerusakan(!!initialData.evidence.fotoKerusakan);
        setVideo(!!initialData.evidence.video);
        setEvidenceLain(initialData.evidence.evidenceLain || '');
      }
      setFotos(initialData.fotos || []);
      setKeteranganDokumentasi(initialData.keteranganDokumentasi || '');
      setCoordinates(initialData.coordinates);
      setWhmpZoneId(initialData.whmpZoneId || 'zone-1');
      setStatusLaporan(initialData.statusLaporan || (isEditMode ? 'Final Report' : 'Initial Report'));
      setTindakLanjut(!!initialData.tindakLanjut);
      setKeteranganStatus(initialData.keteranganStatus || '');
      setLinkedWorId(initialData.linkedWorId || '');
      setLinkedWorNumber(initialData.linkedWorNumber || '');
      setLinkedWhrId(initialData.linkedWhrId || '');
      setLinkedWhrNumber(initialData.linkedWhrNumber || '');
      setWaktuPenerimaanLaporan(initialData.waktuPenerimaanLaporan || '');
      setWaktuInvestigasi(initialData.waktuInvestigasi || '');
      setCctvInfo(initialData.cctvInfo || '');
      setWeatherCondition(initialData.weatherCondition || '');
      setWildlifeDetails(initialData.wildlifeDetails || { certaintyStatus: 'Pending Laboratory Analysis' });
      setChronologyBySource(initialData.chronologyBySource || {});
      setOperationalImpactStatus(initialData.operationalImpactStatus || 'Pending Technical Verification');
      setDamagedComponents(initialData.damagedComponents || {});
      setEngineeringInspectionRef(initialData.engineeringInspectionRef || '');
      setOperationalDelayMinutes(initialData.operationalDelayMinutes ?? '');
      setOperationalCancelled(Boolean(initialData.operationalCancelled));
      setEvidenceRegister(initialData.evidenceRegister || []);
      setInvestigationAnalysis(initialData.investigationAnalysis || {});
      setIncidentClassification(initialData.incidentClassification || 'Reported Wildlife Strike');
      setCapaActions(initialData.capaActions || []);
      setConclusionAndRecommendations(initialData.conclusionAndRecommendations || '');
      setAiGeneratedReport(initialData.aiGeneratedReport);
      setAlasanRevisi('');
      setDasarRujukan(initialData.dasarRujukan || []);
      setSavedSuccess(false);
    }
  }, [initialData, damagingCategories]);

  const kkopMatch = useMemo(() => {
    if (!coordinates) return initialData?.kkopInfo;
    const cached = getCachedKkopSurfaces();
    if (cached.surfaces.length === 0) return initialData?.kkopInfo;
    const cfg = getCachedKkopConfig();
    return matchReportWithKkop(coordinates, cached.surfaces, cfg.activeVersion || 0) || initialData?.kkopInfo;
  }, [coordinates, initialData?.kkopInfo]);

  const currentReport: WildlifeStrikeReport = {
    id: initialData?.id || `strike-${Date.now()}`,
    reportNumber,
    createdAt,
    updatedAt: new Date().toISOString(),
    ...(linkedWorId ? { linkedWorId } : {}),
    ...(linkedWorNumber ? { linkedWorNumber } : {}),
    ...(linkedWhrId ? { linkedWhrId } : {}),
    ...(linkedWhrNumber ? { linkedWhrNumber } : {}),
    hariTanggal,
    waktuKejadian,
    waktuPenerimaanLaporan,
    waktuInvestigasi,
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
    runwayTaxiway,
    coordinates,
    ...(kkopMatch ? { kkopInfo: kkopMatch } : {}),
    sumberInformasi,
    sumberInformasiCode: resolveCanonicalCode('sourceInfo', sumberInformasi).code || undefined,
    sumberInformasiLainnya: sumberLainnya,
    cctvInfo,
    weatherCondition,
    operatorAirline,
    flightNumber,
    aircraftType,
    registration,
    origin,
    destination,
    posisiPesawat,
    jenisWildlife,
    jumlahWildlife,
    identifikasi,
    identifikasiCode: resolveCanonicalCode('identification', identifikasi).code || undefined,
    kondisiWildlife,
    kondisiWildlifeCode: resolveCanonicalCode('animalCondition', kondisiWildlife).code || undefined,
    wildlifeDetails,
    kronologiStrike,
    chronologyBySource,
    fasePenerbangan,
    fasePenerbanganCode: resolveCanonicalCode('flightPhase', fasePenerbangan).code || undefined,
    bagianPesawatTerdampak,
    indikasiKerusakan,
    indikasiKerusakanCode: resolveCanonicalCode('damageIndication', indikasiKerusakan).code || undefined,
    operationalImpactStatus,
    damageStatus,
    ...(damageStatus !== 'Damage Unknown' && damageConfirmationSource ? { damageConfirmationSource } : {}),
    ...(damageStatus !== 'Damage Unknown' && damageConfirmationDate ? { damageConfirmationDate } : {}),
    ...(damageStatus !== 'Damage Unknown' && damageConfirmationNote.trim() ? { damageConfirmationNote: damageConfirmationNote.trim() } : {}),
    ...(initialData?.damageAuditHistory ? { damageAuditHistory: initialData.damageAuditHistory } : {}),
    bagianKerusakan,
    damagedComponents,
    engineeringInspectionRef,
    ...(operationalDelayMinutes !== '' ? { operationalDelayMinutes: Number(operationalDelayMinutes) } : {}),
    operationalCancelled,
    dampakPenerbangan,
    keteranganDampak,
    tindakanUnit: {
      penerimaanInformasi,
      verifikasiLokasi,
      pengumpulanEvidence,
      pengamananPembersihan,
      dispersalPengendalian,
      koordinasi,
      dokumentasi
    },
    evidenceRegister,
    investigasiAwal: {
      spesies: investigasiSpesies,
      lokasiHotspot: investigasiHotspot,
      kondisiHabitat: investigasiKondisiHabitat,
      potensiAttractant: investigasiPotensiAttractant,
      polaFlyway: investigasiPolaFlyway,
      indikasiPenyebab: investigasiIndikasiPenyebab
    },
    investigationAnalysis,
    incidentClassification,
    mitigasi: mitigasiList.filter(m => m.trim() !== ''),
    rekomendasi,
    capaActions,
    conclusionAndRecommendations,
    ...(aiGeneratedReport ? { aiGeneratedReport } : {}),
    evidence: {
      fotoSatwaCarcass,
      fotoLokasi,
      fotoKerusakan,
      video,
      evidenceLain
    },
    fotos,
    keteranganDokumentasi,
    statusLaporan,
    statusLaporanCode: resolveCanonicalCode('strikeStatus', statusLaporan).code || undefined,
    tindakLanjut,
    keteranganStatus,
    reportStatusCode: initialData?.reportStatusCode || ((initialData as { validationStatus?: string } | null)?.validationStatus === 'Tervalidasi' ? 'VALIDATED' : 'PENDING_VERIFICATION'),
    ...(dasarRujukan.length > 0 ? { dasarRujukan } : {}),
    ...(initialData?.revisionNumber ? { revisionNumber: initialData.revisionNumber } : {}),
    ...(initialData?.alasanRevisi ? { alasanRevisi: initialData.alasanRevisi } : {}),
    ...(initialData?.revisionHistory ? { revisionHistory: initialData.revisionHistory } : {})
  };

  const wsrAudit = useMemo(
    () => auditWsrCompletenessAndConsistency(currentReport),
    [currentReport]
  );

  const selectedLinkedWor = useMemo(
    () => patrolReports.find((p) => p.id === linkedWorId || p.reportNumber === linkedWorNumber) || null,
    [patrolReports, linkedWorId, linkedWorNumber]
  );

  const selectedLinkedWhr = useMemo(
    () => occurrenceReports.find((o) => o.id === linkedWhrId || o.reportNumber === linkedWhrNumber) || null,
    [occurrenceReports, linkedWhrId, linkedWhrNumber]
  );

  const handleGenerateAiWsr = async () => {
    setIsGeneratingAi(true);
    setAiError(null);
    try {
      const result = await requestAiWsrGeneration({
        report: currentReport,
        linkedWor: selectedLinkedWor,
        linkedWhr: selectedLinkedWhr
      });
      setAiGeneratedReport(result);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Layanan AI Generator WSR belum dapat diakses saat ini.'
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
          if (parsed && (parsed.hariTanggal || parsed.flightNumber || parsed.operatorAirline || parsed.kronologiStrike || (parsed.pod && parsed.pod.trim() !== ''))) {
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
        if (d.runwayTaxiway) setRunwayTaxiway(d.runwayTaxiway);
        if (d.coordinates) setCoordinates(d.coordinates);
        if (d.sumberInformasi) setSumberInformasi(d.sumberInformasi);
        if (d.sumberInformasiLainnya || d.sumberLainnya) setSumberLainnya(d.sumberInformasiLainnya || d.sumberLainnya);
        if (d.operatorAirline) setOperatorAirline(d.operatorAirline);
        if (d.flightNumber) setFlightNumber(d.flightNumber);
        if (d.aircraftType) setAircraftType(d.aircraftType);
        if (d.registration) setRegistration(d.registration);
        if (d.origin) setOrigin(d.origin);
        if (d.destination) setDestination(d.destination);
        if (d.posisiPesawat) setPosisiPesawat(d.posisiPesawat);
        if (d.jenisWildlife) setJenisWildlife(d.jenisWildlife);
        if (d.jumlahWildlife) setJumlahWildlife(d.jumlahWildlife);
        if (d.identifikasi) setIdentifikasi(d.identifikasi);
        if (d.kondisiWildlife) setKondisiWildlife(d.kondisiWildlife);
        if (d.kronologiStrike) setKronologiStrike(d.kronologiStrike);
        if (d.fasePenerbangan) setFasePenerbangan(d.fasePenerbangan);
        if (d.bagianPesawatTerdampak) setBagianPesawatTerdampak(d.bagianPesawatTerdampak);
        if (d.damageStatus) setDamageStatus(d.damageStatus);
        if (d.damageConfirmationSource) setDamageConfirmationSource(d.damageConfirmationSource);
        if (d.damageConfirmationDate) setDamageConfirmationDate(d.damageConfirmationDate);
        if (d.damageConfirmationNote) setDamageConfirmationNote(d.damageConfirmationNote);
        if (d.indikasiKerusakan) setIndikasiKerusakan(d.indikasiKerusakan);
        if (d.bagianKerusakan) setBagianKerusakan(d.bagianKerusakan);
        if (d.dampakPenerbangan) setDampakPenerbangan(d.dampakPenerbangan);
        if (d.keteranganDampak) setKeteranganDampak(d.keteranganDampak);
        if (d.penerimaanInformasi) setPenerimaanInformasi(d.penerimaanInformasi);
        if (d.verifikasiLokasi) setVerifikasiLokasi(d.verifikasiLokasi);
        if (d.pengumpulanEvidence) setPengumpulanEvidence(d.pengumpulanEvidence);
        if (d.pengamananPembersihan) setPengamananPembersihan(d.pengamananPembersihan);
        if (d.dispersalPengendalian) setDispersalPengendalian(d.dispersalPengendalian);
        if (d.koordinasi) setKoordinasi(d.koordinasi);
        if (d.dokumentasi) setDokumentasi(d.dokumentasi);
        if (d.investigasiSpesies) setInvestigasiSpesies(d.investigasiSpesies);
        if (d.investigasiHotspot) setInvestigasiHotspot(d.investigasiHotspot);
        if (d.investigasiKondisiHabitat) setInvestigasiKondisiHabitat(d.investigasiKondisiHabitat);
        if (d.investigasiPotensiAttractant) setInvestigasiPotensiAttractant(d.investigasiPotensiAttractant);
        if (d.investigasiPolaFlyway) setInvestigasiPolaFlyway(d.investigasiPolaFlyway);
        if (d.investigasiIndikasiPenyebab) setInvestigasiIndikasiPenyebab(d.investigasiIndikasiPenyebab);
        if (d.mitigasiList) setMitigasiList(d.mitigasiList);
        if (d.rekomendasi) setRekomendasi(d.rekomendasi);
        if (d.statusLaporan) setStatusLaporan(d.statusLaporan);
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
          if (hariTanggal || flightNumber || operatorAirline || kronologiStrike || pod.trim() !== '') {
            const draftData = {
              hariTanggal,
              waktuKejadian,
              pleton,
              dinas,
              pod,
              lokasi,
              gridLocation,
              whmpZoneId,
              runwayTaxiway,
              coordinates,
              sumberInformasi,
              sumberLainnya,
              operatorAirline,
              flightNumber,
              aircraftType,
              registration,
              origin,
              destination,
              posisiPesawat,
              jenisWildlife,
              jumlahWildlife,
              identifikasi,
              kondisiWildlife,
              kronologiStrike,
              fasePenerbangan,
              bagianPesawatTerdampak,
              damageStatus,
              damageConfirmationSource,
              damageConfirmationDate,
              damageConfirmationNote,
              indikasiKerusakan,
              bagianKerusakan,
              dampakPenerbangan,
              keteranganDampak,
              penerimaanInformasi,
              verifikasiLokasi,
              pengumpulanEvidence,
              pengamananPembersihan,
              dispersalPengendalian,
              koordinasi,
              dokumentasi,
              investigasiSpesies,
              investigasiHotspot,
              investigasiKondisiHabitat,
              investigasiPotensiAttractant,
              investigasiPolaFlyway,
              investigasiIndikasiPenyebab,
              mitigasiList,
              rekomendasi,
              statusLaporan,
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
    lokasi,
    gridLocation,
    runwayTaxiway,
    coordinates,
    sumberInformasi,
    sumberLainnya,
    operatorAirline,
    flightNumber,
    aircraftType,
    registration,
    origin,
    destination,
    posisiPesawat,
    jenisWildlife,
    jumlahWildlife,
    identifikasi,
    kondisiWildlife,
    kronologiStrike,
    fasePenerbangan,
    bagianPesawatTerdampak,
    damageStatus,
    damageConfirmationSource,
    damageConfirmationDate,
    damageConfirmationNote,
    indikasiKerusakan,
    bagianKerusakan,
    dampakPenerbangan,
    keteranganDampak,
    penerimaanInformasi,
    verifikasiLokasi,
    pengumpulanEvidence,
    pengamananPembersihan,
    dispersalPengendalian,
    koordinasi,
    dokumentasi,
    investigasiSpesies,
    investigasiHotspot,
    investigasiKondisiHabitat,
    investigasiPotensiAttractant,
    investigasiPolaFlyway,
    investigasiIndikasiPenyebab,
    mitigasiList,
    rekomendasi,
    statusLaporan,
    keteranganDokumentasi,
    fotos,
    dasarRujukan
  ]);

  const handleDirectDamageAuditUpdate = async () => {
    if (!initialData || !canEditDamageAuditDirectly) return;
    if (!hasRequiredDamageConfirmation({
      damageStatus,
      damageConfirmationSource,
      damageConfirmationDate,
      damageConfirmationNote
    })) {
      setDamageValidationError('Status kerusakan selain "Damage Unknown" wajib menyertakan Sumber Konfirmasi, Tanggal Konfirmasi, dan Catatan/Referensi Pemeriksaan.');
      return;
    }
    if (!damageAuditReason.trim()) {
      setDamageValidationError('Alasan perubahan status kerusakan wajib diisi untuk jejak audit.');
      return;
    }
    setDamageValidationError(null);
    setIsSubmittingDamageAction(true);
    try {
      await updateStrikeDamageStatusWithAudit({
        report: initialData,
        damageStatus,
        damageConfirmationSource: damageStatus === 'Damage Unknown' ? undefined : (damageConfirmationSource as DamageConfirmationSource),
        damageConfirmationDate: damageStatus === 'Damage Unknown' ? undefined : damageConfirmationDate,
        damageConfirmationNote: damageStatus === 'Damage Unknown' ? undefined : damageConfirmationNote.trim(),
        actor: {
          uid: user?.id,
          name: user?.fullName || user?.username || 'Administrator/Supervisor',
          role: user?.role || 'SUPERVISOR'
        },
        reason: damageAuditReason.trim()
      });
      setDamageAuditReason('');
      setDamageActionMsg('Status kerusakan berhasil diperbarui dan dicatat dalam riwayat audit.');
    } catch (err) {
      setDamageValidationError(err instanceof Error ? err.message : 'Gagal memperbarui status kerusakan.');
    } finally {
      setIsSubmittingDamageAction(false);
    }
  };

  const handleOfficerProposeDamageChange = async () => {
    if (!initialData) return;
    if (!hasRequiredDamageConfirmation({
      damageStatus,
      damageConfirmationSource,
      damageConfirmationDate,
      damageConfirmationNote
    })) {
      setDamageValidationError('Status kerusakan selain "Damage Unknown" wajib menyertakan Sumber Konfirmasi, Tanggal Konfirmasi, dan Catatan/Referensi Pemeriksaan sebelum diajukan.');
      return;
    }
    if (!damageAuditReason.trim()) {
      setDamageValidationError('Alasan pengajuan perubahan status kerusakan wajib diisi.');
      return;
    }
    setDamageValidationError(null);
    setIsSubmittingDamageAction(true);
    try {
      const prevCategory = resolveStrikeDamageCategory(initialData);
      await submitStrikeRateProposalToFirestore({
        type: 'STRIKE_DAMAGE_STATUS',
        strikeReportId: initialData.id,
        strikeReportNumber: initialData.reportNumber,
        proposedPayload: {
          damageStatus,
          damageConfirmationSource: damageStatus === 'Damage Unknown' ? undefined : (damageConfirmationSource as DamageConfirmationSource),
          damageConfirmationDate: damageStatus === 'Damage Unknown' ? undefined : damageConfirmationDate,
          damageConfirmationNote: damageStatus === 'Damage Unknown' ? undefined : damageConfirmationNote.trim()
        },
        previousSummary: prevCategory,
        proposedSummary: damageStatus,
        reason: damageAuditReason.trim(),
        submittedByUid: user?.id || 'officer',
        submittedByName: user?.fullName || user?.username || 'Officer WHU',
        submittedByRole: user?.role || 'OFFICER'
      });
      setDamageAuditReason('');
      setDamageActionMsg('Usulan perubahan status kerusakan berhasil dikirim ke Admin / Supervisor untuk ditinjau.');
    } catch (err) {
      setDamageValidationError(err instanceof Error ? err.message : 'Gagal mengirim usulan perubahan.');
    } finally {
      setIsSubmittingDamageAction(false);
    }
  };

  const executeSave = async (asDraft: boolean = false) => {
    if (isSaving) return;
    setDamageValidationError(null);
    setSaveError(null);
    setSavedSuccess(false);

    if (!asDraft) {
      const missing: string[] = [];
      if (!hariTanggal.trim()) missing.push('Hari / Tanggal Kejadian wajib diisi.');
      if (!waktuKejadian.trim()) missing.push('Waktu Kejadian wajib diisi.');
      if (!operatorAirline.trim()) missing.push('Operator / Maskapai Pesawat wajib diisi.');
      if (!flightNumber.trim()) missing.push('Nomor Penerbangan (Flight Number) wajib diisi.');
      if (!lokasi.trim()) missing.push('Lokasi Kejadian wajib diisi.');
      if (!jenisWildlife.trim()) missing.push('Jenis Satwa (Wildlife) wajib diisi.');

      if (!hasRequiredDamageConfirmation({
        damageStatus,
        damageConfirmationSource,
        damageConfirmationDate,
        damageConfirmationNote
      })) {
        const msg = 'Status kerusakan selain "Damage Unknown" wajib dilengkapi Sumber Konfirmasi (Operator Pesawat / Organisasi Perawatan), Tanggal Konfirmasi, dan Catatan/Referensi Pemeriksaan.';
        setDamageValidationError(msg);
        missing.push(msg);
      }

      if (isEditMode && initialData && !initialData.isDraft) {
        const prevCat = resolveStrikeDamageCategory(initialData);
        const statusChanged = damageStatus !== prevCat;
        if (statusChanged && !canEditDamageAuditDirectly) {
          const msg = 'Petugas Officer tidak dapat mengubah status kerusakan laporan terbit secara langsung. Gunakan tombol "Ajukan Usulan ke Admin/Supervisor" di Bagian V.';
          setDamageValidationError(msg);
          missing.push(msg);
        }
        if (statusChanged && canEditDamageAuditDirectly && !damageAuditReason.trim()) {
          const msg = 'Perubahan status kerusakan pada laporan terbit wajib menyertakan alasan perubahan pada Bagian V.';
          setDamageValidationError(msg);
          missing.push(msg);
        }
      }

      if (isValidatedRevisionRequired && alasanRevisi.trim().length < 5) {
        missing.push('Alasan Revisi Formal wajib diisi (minimal 5 karakter) karena laporan WSR ini sudah berstatus VALIDATED.');
      }

      if (missing.length > 0) {
        setValidationErrors(missing);
        formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }

    setValidationErrors([]);
    setIsSaving(true);
    try {
      let resolvedReportNumber = reportNumber;
      if (!asDraft && (!isEditMode || initialData?.isDraft)) {
        resolvedReportNumber = await allocateSequentialReportNumber(
          'WSR',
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
            editorName: user?.fullName || user?.username || user?.email || 'Petugas WHU',
            editorEmail: user?.email,
            editorRole: user?.role,
            changes: computeReportRevisionDiff(initialData, currentReport, [
              { key: 'operatorAirline', label: 'Operator / Maskapai' },
              { key: 'flightNumber', label: 'Nomor Penerbangan' },
              { key: 'jenisWildlife', label: 'Spesies Satwa' },
              { key: 'damageStatus', label: 'Status Kerusakan' },
              { key: 'incidentClassification', label: 'Klasifikasi Insiden' },
              { key: 'capaActions', label: 'Tindakan CAPA' }
            ])
          })
        : {};

      let nextAuditHistory = initialData?.damageAuditHistory;
      if (!asDraft && isEditMode && initialData && !initialData.isDraft && canEditDamageAuditDirectly) {
        const prevCat = resolveStrikeDamageCategory(initialData);
        if (damageStatus !== prevCat && damageAuditReason.trim()) {
          nextAuditHistory = [
            {
              id: `dmaud-${Date.now()}`,
              changedAt: new Date().toISOString(),
              changedByUid: user?.id,
              changedByName: user?.fullName || user?.username || 'Administrator/Supervisor',
              changedByRole: user?.role || 'SUPERVISOR',
              field: 'damageStatus',
              oldValue: prevCat,
              newValue: damageStatus,
              reason: damageAuditReason.trim()
            },
            ...(Array.isArray(initialData.damageAuditHistory) ? initialData.damageAuditHistory : [])
          ].slice(0, 80);
        }
      }

      const finalReport: WildlifeStrikeReport = {
        ...currentReport,
        ...revisionFields,
        id: initialData?.id || `strike-${Date.now()}`,
        reportNumber: resolvedReportNumber,
        createdAt: createdAt,
        updatedAt: new Date().toISOString(),
        isDraft: asDraft,
        draftSavedAt: asDraft ? new Date().toISOString() : undefined,
        ...(nextAuditHistory ? { damageAuditHistory: nextAuditHistory } : {}),
        reportStatusCode: asDraft
          ? 'DRAFT'
          : (initialData?.reportStatusCode && initialData.reportStatusCode !== 'DRAFT'
              ? initialData.reportStatusCode
              : ((initialData as { validationStatus?: string } | null)?.validationStatus === 'Tervalidasi' ? 'VALIDATED' : 'PENDING_VERIFICATION')),
        fotos,
        keteranganDokumentasi,
        pod: pod.trim() !== '' ? pod : (asDraft ? 'Petugas WHU (Draft)' : 'Petugas Pelapor WHU')
      };
      const result = await onSaveReport(finalReport);
      if (result === false) {
        setSaveError('Laporan WSR gagal disimpan ke server. Periksa kelengkapan data, ukuran foto, atau izin akun Anda lalu coba lagi.');
        formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      setIsLastSavedDraft(asDraft);
      setSavedSuccess(true);
      try {
        localStorage.removeItem(draftStorageKey);
      } catch {}
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan laporan WSR.');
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
    void executeSave(false);
  };

  return (
    <form ref={formTopRef} noValidate onSubmit={handleSave} className="max-w-4xl mx-auto bg-white rounded-xl border border-red-200 shadow-sm p-4 sm:p-8 text-slate-800 space-y-6 sm:space-y-8">
      {/* Official Header */}
      <div className="border-b-2 border-red-600 pb-5">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <div>
            <span className="text-xs font-bold text-red-700 uppercase tracking-widest">
              {t('forms.strike.orgBanner')}
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 mt-0.5 uppercase flex items-center justify-center sm:justify-start gap-2">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
              <span>{isEditMode ? t('forms.strike.titleEdit') : t('forms.strike.titleCreate')}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('forms.strike.subtitle')}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-center sm:justify-end">
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSaveDraft}
              className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer disabled:opacity-50"
              title={t('forms.strike.saveDraftTooltip')}
            >
              <Bookmark className="w-4 h-4 fill-current" />
              <span>{isSaving ? 'Menyimpan...' : t('forms.shared.saveDraftBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() => exportStrikePDF(currentReport, currentReport.reportNumber, currentReport.createdAt, lang)}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
              title={t('forms.shared.pdfOfficialTooltip')}
            >
              <Download className="w-3.5 h-3.5 text-rose-600" />
              <span>{t('forms.shared.pdfBtn')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Prefilled Period Reconciliation Context Banner */}
      {prefilledPeriodBanner && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2.5 text-xs">
          <Calendar className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span className="font-medium">{prefilledPeriodBanner}</span>
        </div>
      )}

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
                  formType: 'WSR',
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
                <span className="font-bold text-sm text-slate-900">{t('forms.strike.draftEditTitle')}</span>
                <span className="px-2 py-0.5 bg-amber-200 text-amber-900 font-mono font-bold rounded text-[11px] border border-amber-300">
                  DRAFT WSR • {initialData.reportNumber}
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
                <span className="font-bold text-sm text-slate-900">{t('forms.strike.docEditTitle')}</span>
                <span className="px-2 py-0.5 bg-amber-200 text-amber-900 font-mono font-bold rounded text-[11px] border border-amber-300">
                  {initialData.reportNumber}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                {t('forms.strike.docEditDesc')}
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
              {isEditMode ? t('forms.strike.savedBannerEdit') : t('forms.strike.savedBannerNew')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenBroadcast(currentReport)}
            className="px-3 py-1 bg-red-700 hover:bg-red-800 text-white rounded text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            {t('forms.strike.broadcastFlashBtn')}
          </button>
        </div>
      )}

      {/* Nomor Dokumen Resmi & Urutan Kronologis */}
      <div className="bg-red-50/80 border border-red-200 rounded-xl p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-slate-700">{t('forms.shared.docNumberPdfLabel')}</span>
          <span className="font-mono font-bold text-red-950 bg-white px-2.5 py-1 rounded-md border border-red-300 shadow-2xs">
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

      {/* Relasi Historis WOR & WHR (Opsional — Tanpa Kausalitas Otomatis) */}
      <div className="rounded-xl border border-red-200 bg-rose-50/40 p-3.5 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 font-bold text-red-950">
            <Link2 className="w-4 h-4 text-red-700" />
            <span>Tautan Referensi WOR &amp; WHR (Opsional — Non-Kausal)</span>
          </div>
          <span className="text-[11px] text-rose-800 font-medium">
            Observasi (WOR) / Hazard (WHR) ditautkan untuk ketertelusuran konteks, bukan bukti penyebab strike.
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Referensi WOR Terkait</label>
            <select
              value={linkedWorId}
              onChange={(e) => {
                const chosen = patrolReports.find((p) => p.id === e.target.value);
                setLinkedWorId(chosen?.id || '');
                setLinkedWorNumber(chosen?.reportNumber || '');
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-xs"
            >
              <option value="">-- Tidak terhubung ke WOR --</option>
              {patrolReports
                .filter((p) => !p.isDraft)
                .slice(0, 60)
                .map((wor) => (
                  <option key={wor.id} value={wor.id}>
                    {wor.reportNumber} • {wor.hariTanggal}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Referensi WHR Terkait</label>
            <select
              value={linkedWhrId}
              onChange={(e) => {
                const chosen = occurrenceReports.find((o) => o.id === e.target.value);
                setLinkedWhrId(chosen?.id || '');
                setLinkedWhrNumber(chosen?.reportNumber || '');
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-xs"
            >
              <option value="">-- Tidak terhubung ke WHR --</option>
              {occurrenceReports
                .filter((o) => !o.isDraft)
                .slice(0, 60)
                .map((whr) => (
                  <option key={whr.id} value={whr.id}>
                    {whr.reportNumber} • {whr.hariTanggal} ({whr.jenisOccurrence || whr.lokasi})
                  </option>
                ))}
            </select>
          </div>
        </div>
      </div>

      {/* I. DATA KEJADIAN */}
      <div className="space-y-4">
        <div className="bg-red-50 px-3 py-1.5 rounded text-sm font-bold text-red-900 border-l-4 border-red-600">
          {t('forms.strike.sec1Title')}
        </div>

        {/* Kalender & Waktu Kejadian */}
        <DateTimeCalendarPicker
          hariTanggal={hariTanggal}
          onHariTanggalChange={setHariTanggal}
          mode="single"
          waktu={waktuKejadian}
          onWaktuChange={setWaktuKejadian}
          accentColor="red"
        />

        {/* Pemisahan Waktu Kejadian vs Penerimaan Laporan vs Investigasi + Cuaca & CCTV */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs bg-slate-50/70 p-3 rounded-lg border border-slate-200">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Waktu Penerimaan Laporan</label>
            <input
              type="text"
              value={waktuPenerimaanLaporan}
              onChange={(e) => setWaktuPenerimaanLaporan(e.target.value)}
              placeholder="Mis. 07:12 WIB"
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Waktu Investigasi Lapangan</label>
            <input
              type="text"
              value={waktuInvestigasi}
              onChange={(e) => setWaktuInvestigasi(e.target.value)}
              placeholder="Mis. 07:20 - 07:55 WIB"
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Kondisi Cuaca &amp; Visibilitas</label>
            <input
              type="text"
              value={weatherCondition}
              onChange={(e) => setWeatherCondition(e.target.value)}
              placeholder="Mis. Cerah, >10 km, Angin 080/08KT"
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Rekaman CCTV / Sensor</label>
            <input
              type="text"
              value={cctvInfo}
              onChange={(e) => setCctvInfo(e.target.value)}
              placeholder="Mis. CCTV RWY-07R Tersedia / Pending"
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            />
          </div>
        </div>

        {/* Smart Roster Indicator Banner */}
        <div className="bg-red-50/80 border border-red-200 rounded-lg p-3 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
          <div className="flex items-center space-x-2">
            <div className="p-1.5 bg-red-600 text-white rounded-md shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-red-950">{t('forms.shared.autoRosterLabel')}</span>
                <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-red-100 text-red-900 border border-red-300">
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
                className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white rounded font-semibold text-[11px] flex items-center gap-1 cursor-pointer transition shadow-2xs"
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
                <Calendar className="w-3 h-3 text-red-600" />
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
                <span className="text-[10px] text-red-600 font-medium">{t('forms.shared.autoRosterTag')}</span>
              )}
            </div>
            <select
              value={pleton}
              onChange={e => {
                setPleton(e.target.value as Pleton);
                setAutoRosterSync(false);
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500 bg-white"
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
                <span className="text-[10px] text-red-600 font-medium">{t('forms.shared.autoTimeTag')}</span>
              )}
            </div>
            <select
              value={dinas}
              onChange={e => {
                setDinas(e.target.value as Dinas);
                setAutoRosterSync(false);
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500 bg-white"
            >
              <option value="Dinas Pagi (08:00 - 20:00)">{getShiftDisplay('APME', lang)}</option>
              <option value="Dinas Malam (20:00 - 08:00)">{getShiftDisplay('APMG', lang)}</option>
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-slate-700">
                {t('forms.strike.reporterLabel')}
              </label>
              <span className="text-[10px] text-slate-400">{t('forms.shared.picketWhuTag')}</span>
            </div>
            <input
              type="text"
              value={pod}
              onChange={e => setPod(e.target.value)}
              placeholder={t('forms.strike.reporterPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500 bg-white"
            />
            {/* Quick chips of roster personnel */}
            {calculatedRoster.personnel.length > 0 && (
              <div className="mt-1.5 flex items-center gap-1 flex-wrap">
                <span className="text-[10px] text-slate-500">{t('forms.shared.quickPickLabel')}</span>
                {calculatedRoster.personnel.map((p, pIdx) => {
                  const label = `${p.nama} (${p.nik})`;
                  return (
                    <button
                      key={p.nik || `strike-personnel-${pIdx}`}
                      type="button"
                      onClick={() => setPod(label)}
                      className={`px-1.5 py-0.5 rounded text-[10px] border transition cursor-pointer ${
                        pod === label 
                          ? 'bg-red-700 text-white border-red-800' 
                          : 'bg-white hover:bg-red-50 text-slate-700 border-slate-300'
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
          <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
            <div>
              <div className="flex items-center gap-1.5 font-bold text-rose-900 text-xs">
                <MapPin className="w-4 h-4 text-rose-700" />
                <span>{t('forms.strike.mapPinpointTitle')}</span>
              </div>
              <p className="text-[11px] text-rose-700/80 mt-0.5">
                {coordinates ? (
                  <span className="font-mono font-bold text-rose-900">
                    {t('forms.shared.mapGpsCoords', {
                      lat: coordinates.latitude,
                      lon: coordinates.longitude,
                      km: formatLocaleNumber(coordinates.distanceFromArpKm ?? 0, lang, { maximumFractionDigits: 2 })
                    })}
                  </span>
                ) : (
                  t('forms.strike.mapPinpointEmpty')
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsMapPickerOpen(true)}
              className="px-3.5 py-1.5 bg-rose-700 hover:bg-rose-600 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer shrink-0"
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
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.detailLocationLabel')}</label>
            <input
              type="text"
              value={lokasi}
              onChange={e => setLokasi(e.target.value)}
              placeholder={t('forms.strike.detailLocationPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
              required
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1 flex items-center justify-between">
              <span>{t('forms.shared.gridMapLabel')}</span>
              <span className="text-[10px] text-sky-700 font-mono">{t('forms.shared.gridMapSpec')}</span>
            </label>
            <div className="flex space-x-2">
              <input
                type="text"
                value={gridLocation}
                onChange={e => setGridLocation(e.target.value)}
                placeholder="e.g. Grid C8"
                className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500 font-mono font-bold text-sky-800"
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

          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.runwayTaxiwayLabel')}</label>
            <input
              type="text"
              value={runwayTaxiway}
              onChange={e => setRunwayTaxiway(e.target.value)}
              placeholder={t('forms.strike.runwayTaxiwayPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
              required
            />
          </div>

          {/* Alokasi Zonasi Risiko WHMP (Bab II) */}
          <div className="sm:col-span-2 bg-rose-50/60 border border-rose-200 rounded-lg p-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">{t('forms.shared.whmpAllocationTitle')}</span>
                  {WHMP_ZONES.find(z => z.id === whmpZoneId)?.isCritical ? (
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-bold bg-rose-100 text-rose-700 border border-rose-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-600 animate-pulse"></span>
                      {t('forms.strike.whmpCriticalBadge')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-100 text-emerald-700 border border-emerald-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                      {t('forms.shared.whmpNonCriticalBadge')}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  {t('forms.strike.whmpDesc')}
                </p>
              </div>
              <div className="text-[11px] bg-white border border-rose-200 rounded px-2.5 py-1 text-slate-600 font-mono">
                {t('forms.shared.whmpCoverageLabel')} <span className="font-semibold text-rose-900">{sanitizeCorporateText(WHMP_ZONES.find(z => z.id === whmpZoneId)?.airsideArea || '-')}</span>
              </div>
            </div>
            <select
              value={whmpZoneId}
              onChange={e => setWhmpZoneId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-rose-300 rounded bg-white font-medium text-slate-800 focus:ring-1 focus:ring-rose-500"
            >
              {WHMP_ZONES.map(z => (
                <option key={z.id} value={z.id}>
                  {t(`forms.whmpZones.${z.id}-name`)} {z.isCritical ? `⚠️ ${t('forms.shared.whmpCriticalTag')}` : ''} — {t(`forms.whmpZones.${z.id}-desc`)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Sumber Informasi */}
        <div className="text-xs pt-1">
          <label className="block font-semibold text-slate-700 mb-2">{t('forms.strike.infoSourceLabel')}</label>
          <div className="flex flex-wrap gap-4">
            {(['ATC', 'Pilot/Crew', 'AMC', 'WHU', 'Lainnya'] as const).map(src => (
              <label key={src} className="flex items-center space-x-1.5 cursor-pointer font-medium text-slate-700">
                <input
                  type="radio"
                  name="sumberInformasi"
                  checked={sumberInformasi === src}
                  onChange={() => setSumberInformasi(src)}
                  className="w-4 h-4 text-red-600 focus:ring-red-500"
                />
                <span>■ {getDomainLabel('sourceInfo', src, lang)}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* II. DATA PESAWAT */}
      <div className="space-y-4">
        <div className="bg-red-50 px-3 py-1.5 rounded text-sm font-bold text-red-900 border-l-4 border-red-600">
          {t('forms.strike.sec2Title')}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.airlineLabel')}</label>
            <input
              type="text"
              value={operatorAirline}
              onChange={e => setOperatorAirline(e.target.value)}
              placeholder="e.g. Garuda Indonesia"
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
              required
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.flightNoLabel')}</label>
            <input
              type="text"
              value={flightNumber}
              onChange={e => setFlightNumber(e.target.value)}
              placeholder="e.g. GA-320"
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500 font-bold"
              required
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.aircraftTypeLabel')}</label>
            <input
              type="text"
              value={aircraftType}
              onChange={e => setAircraftType(e.target.value)}
              placeholder="e.g. B737-800 / A320"
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
              required
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.registrationLabel')}</label>
            <input
              type="text"
              value={registration}
              onChange={e => setRegistration(e.target.value)}
              placeholder="e.g. PK-GMF"
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500 font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.originLabel')}</label>
            <input
              type="text"
              value={origin}
              onChange={e => setOrigin(e.target.value)}
              placeholder="SUB (Surabaya)"
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.destinationLabel')}</label>
            <input
              type="text"
              value={destination}
              onChange={e => setDestination(e.target.value)}
              placeholder="CGK (Jakarta)"
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.aircraftPosLabel')}</label>
            <input
              type="text"
              value={posisiPesawat}
              onChange={e => setPosisiPesawat(e.target.value)}
              placeholder={t('forms.strike.aircraftPosPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>
        </div>
      </div>

      {/* III. DATA WILDLIFE */}
      <div className="space-y-4">
        <div className="bg-red-50 px-3 py-1.5 rounded text-sm font-bold text-red-900 border-l-4 border-red-600">
          {t('forms.strike.sec3Title')}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.speciesLabel')}</label>
            <input
              type="text"
              value={jenisWildlife}
              onChange={e => setJenisWildlife(e.target.value)}
              placeholder={t('forms.strike.speciesPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
              required
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.countLabel')}</label>
            <input
              type="number"
              min={1}
              value={jumlahWildlife}
              onChange={e => setJumlahWildlife(parseInt(e.target.value) || 1)}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500 font-bold"
              required
            />
          </div>
        </div>

        {/* Identifikasi & Kondisi */}
        <div className="space-y-2 text-xs">
          <div>
            <span className="font-semibold text-slate-700 mr-4">{t('forms.strike.identificationLabel')}</span>
            {(['Teridentifikasi', 'Belum teridentifikasi'] as const).map(idOpt => (
              <label key={idOpt} className="inline-flex items-center space-x-1.5 mr-4 cursor-pointer">
                <input
                  type="radio"
                  name="identifikasiSatwa"
                  checked={identifikasi === idOpt}
                  onChange={() => setIdentifikasi(idOpt)}
                  className="w-4 h-4 text-red-600 focus:ring-red-500"
                />
                <span>■ {getDomainLabel('identification', idOpt, lang)}</span>
              </label>
            ))}
          </div>

          <div className="pt-2">
            <span className="font-semibold text-slate-700 block mb-1.5">{t('forms.strike.conditionLabel')}</span>
            <div className="flex flex-wrap gap-4">
              {(['Hidup', 'Mati', 'Terluka', 'Carcass/Sisa', 'Tidak ditemukan'] as const).map(cond => (
                <label key={cond} className="inline-flex items-center space-x-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="kondisiWildlife"
                    checked={kondisiWildlife === cond}
                    onChange={() => setKondisiWildlife(cond)}
                    className="w-4 h-4 text-red-600 focus:ring-red-500"
                  />
                  <span>■ {getDomainLabel('animalCondition', cond, lang)}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* III-A. Identifikasi Biologis & Kepastian Spesies */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3 text-xs">
          <div className="font-bold text-slate-900">III-A. Identifikasi Biologis &amp; Tingkat Kepastian Spesies</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Kepastian Identifikasi</label>
              <select
                value={wildlifeDetails.certaintyStatus}
                onChange={(e) =>
                  setWildlifeDetails((prev) => ({ ...prev, certaintyStatus: e.target.value as WsrSpeciesCertainty }))
                }
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value="Confirmed">Confirmed</option>
                <option value="Probable">Probable</option>
                <option value="Unidentified">Unidentified</option>
                <option value="Pending Laboratory Analysis">Pending Laboratory Analysis</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nama Ilmiah (Scientific Name)</label>
              <input
                type="text"
                value={wildlifeDetails.scientificName || ''}
                onChange={(e) => setWildlifeDetails((prev) => ({ ...prev, scientificName: e.target.value }))}
                placeholder="Mis. Bubulcus ibis"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white italic"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Metode Identifikasi Biologis</label>
              <input
                type="text"
                value={wildlifeDetails.identificationMethod || ''}
                onChange={(e) => setWildlifeDetails((prev) => ({ ...prev, identificationMethod: e.target.value }))}
                placeholder="Morfologi / Bulu / DNA Barcoding"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Status Analisis DNA / Lab</label>
              <input
                type="text"
                value={wildlifeDetails.dnaAnalysisStatus || ''}
                onChange={(e) => setWildlifeDetails((prev) => ({ ...prev, dnaAnalysisStatus: e.target.value }))}
                placeholder="Pending / Terkirim / Selesai"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Laboratorium Rujukan</label>
              <input
                type="text"
                value={wildlifeDetails.laboratoryName || ''}
                onChange={(e) => setWildlifeDetails((prev) => ({ ...prev, laboratoryName: e.target.value }))}
                placeholder="BRIN / Lab Karantina"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Kondisi Sampel</label>
              <input
                type="text"
                value={wildlifeDetails.sampleCondition || ''}
                onChange={(e) => setWildlifeDetails((prev) => ({ ...prev, sampleCondition: e.target.value }))}
                placeholder="Bulu utuh / Snarge / Bangkai"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              />
            </div>
          </div>
        </div>
      </div>

      {/* IV. KRONOLOGI WILDLIFE STRIKE */}
      <div className="space-y-4">
        <div className="bg-red-50 px-3 py-1.5 rounded text-sm font-bold text-red-900 border-l-4 border-red-600">
          {t('forms.strike.sec4Title')}
        </div>

        <textarea
          rows={4}
          value={kronologiStrike}
          onChange={e => setKronologiStrike(e.target.value)}
          placeholder={t('forms.strike.chronologyPlaceholder')}
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
          required
        />

        {/* IV-A. Kronologi Terpisah Berdasarkan Sumber */}
        <div className="rounded-xl border border-red-200 bg-rose-50/30 p-3.5 space-y-2.5 text-xs">
          <div className="font-bold text-red-950">IV-A. Kronologi Terverifikasi Berdasarkan Sumber Informasi</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {([
              ['initialReport', '1. Laporan Awal (Initial Report)'],
              ['pilot', '2. Informasi Pilot / Cockpit Crew'],
              ['atc', '3. Informasi ATC Tower'],
              ['groundHandling', '4. Informasi Ground Handling / AMC'],
              ['engineering', '5. Informasi Teknisi / Engineering'],
              ['aircraftInspection', '6. Hasil Pemeriksaan Fisik Pesawat'],
              ['postEventAction', '7. Tindakan Pasca Kejadian']
            ] as const).map(([key, label]) => (
              <div key={key} className={key === 'postEventAction' ? 'sm:col-span-2' : ''}>
                <label className="block font-semibold text-slate-700 mb-1">{label}</label>
                <input
                  type="text"
                  value={chronologyBySource[key] || ''}
                  onChange={(e) => setChronologyBySource((prev) => ({ ...prev, [key]: e.target.value }))}
                  placeholder="Pending Verification jika belum tersedia"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="text-xs">
          <label className="block font-bold text-slate-800 uppercase tracking-wide mb-2">
            {t('forms.strike.flightPhaseLabel')}
          </label>
          <div className="flex flex-wrap gap-4">
            {(['Take-off roll', 'Initial climb', 'Approach', 'Landing roll', 'Taxi', 'Lainnya'] as const).map(phase => (
              <label key={phase} className="flex items-center space-x-1.5 cursor-pointer font-medium text-slate-700">
                <input
                  type="radio"
                  name="fasePenerbangan"
                  checked={fasePenerbangan === phase}
                  onChange={() => setFasePenerbangan(phase)}
                  className="w-4 h-4 text-red-600 focus:ring-red-500"
                />
                <span>■ {getDomainLabel('flightPhase', phase, lang)}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="text-xs">
          <label className="block font-bold text-slate-800 uppercase tracking-wide mb-1">
            {t('forms.strike.impactedPartLabel')}
          </label>
          <input
            type="text"
            value={bagianPesawatTerdampak}
            onChange={e => setBagianPesawatTerdampak(e.target.value)}
            placeholder={t('forms.strike.impactedPartPlaceholder')}
            className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            required
          />
        </div>
      </div>

      {/* V. DAMPAK TERHADAP PESAWAT */}
      <div className="space-y-4">
        <div className="bg-red-50 px-3 py-1.5 rounded text-sm font-bold text-red-900 border-l-4 border-red-600 flex items-center justify-between gap-2">
          <span>{t('forms.strike.sec5Title')}</span>
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white border border-red-200 text-red-800">
            5 Tingkat Klasifikasi Kerusakan
          </span>
        </div>

        {/* 5-Level Damage Category Selection with Inline Definitions */}
        <div className="space-y-2 text-xs">
          <label className="block font-semibold text-slate-700">
            Status Kerusakan Pesawat (Pilih berdasarkan hasil pemeriksaan resmi)
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {VALID_DAMAGE_CATEGORIES.map((cat) => {
              const meta = STRIKE_DAMAGE_CATEGORY_META[cat];
              const isSelected = damageStatus === cat;
              const isDamaging = isCategoryConsideredDamaging(cat, damagingCategories);
              return (
                <label
                  key={cat}
                  className={`flex flex-col justify-between p-3 rounded-xl border cursor-pointer transition ${
                    isSelected
                      ? cat === 'Damage Unknown'
                        ? 'bg-slate-100 border-slate-600 ring-1 ring-slate-500'
                        : isDamaging
                          ? 'bg-rose-50 border-rose-600 ring-1 ring-rose-500'
                          : 'bg-emerald-50 border-emerald-600 ring-1 ring-emerald-500'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <input
                      type="radio"
                      name="damageStatus"
                      checked={isSelected}
                      onChange={() => {
                        setDamageStatus(cat);
                        setIndikasiKerusakan(mapDamageCategoryToLegacyIndication(cat, damagingCategories));
                        setDamageValidationError(null);
                      }}
                      className="mt-0.5 w-4 h-4 text-red-600 focus:ring-red-500 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5 flex-wrap">
                        <span className="font-bold text-slate-900">{lang === 'en' ? meta.labelEn : meta.labelId}</span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                            cat === 'Damage Unknown'
                              ? 'bg-slate-200/80 text-slate-700 border-slate-300'
                              : isDamaging
                                ? 'bg-rose-100 text-rose-800 border-rose-300'
                                : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                          }`}
                        >
                          {cat === 'Damage Unknown' ? 'Belum Terverifikasi' : isDamaging ? 'Damaging' : 'Terkonfirmasi Nihil'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                        {lang === 'en' ? meta.descriptionEn : meta.descriptionId}
                      </p>
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500">
            Catatan: Kategori <strong>Damage Unknown</strong> tidak pernah dihitung sebagai <em>No Damage</em> sampai ada konfirmasi resmi.
          </p>
        </div>

        {/* Mandatory Confirmation Metadata when damageStatus != Damage Unknown */}
        {damageStatus !== 'Damage Unknown' && (
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-300 space-y-3 text-xs">
            <div className="flex items-center gap-2 font-bold text-amber-950">
              <FileCheck2 className="w-4 h-4 text-amber-700 shrink-0" />
              <span>Konfirmasi Resmi Status Kerusakan (Wajib untuk "{damageStatus}")</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Sumber Konfirmasi <span className="text-red-600">*</span>
                </label>
                <select
                  value={damageConfirmationSource}
                  onChange={(e) => {
                    setDamageConfirmationSource(e.target.value as DamageConfirmationSource | '');
                    setDamageValidationError(null);
                  }}
                  className="w-full px-3 py-2 border border-amber-300 rounded bg-white text-slate-800"
                >
                  <option value="">-- Pilih Sumber Resmi --</option>
                  <option value="Operator Pesawat">Operator Pesawat</option>
                  <option value="Organisasi Perawatan">Organisasi Perawatan (AMO/MRO)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tanggal Konfirmasi <span className="text-red-600">*</span>
                </label>
                <input
                  type="date"
                  value={damageConfirmationDate}
                  onChange={(e) => {
                    setDamageConfirmationDate(e.target.value);
                    setDamageValidationError(null);
                  }}
                  className="w-full px-3 py-2 border border-amber-300 rounded bg-white text-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Catatan / Referensi Pemeriksaan <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={damageConfirmationNote}
                  onChange={(e) => {
                    setDamageConfirmationNote(e.target.value);
                    setDamageValidationError(null);
                  }}
                  placeholder="cth. Engineering Release #123 / Konfirmasi PIC Airline"
                  className="w-full px-3 py-2 border border-amber-300 rounded bg-white text-slate-800"
                />
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.damagePartLabel')}</label>
            <input
              type="text"
              value={bagianKerusakan}
              onChange={e => setBagianKerusakan(e.target.value)}
              placeholder={t('forms.strike.damagePartPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.flightImpactLabel')}</label>
            <input
              type="text"
              value={dampakPenerbangan}
              onChange={e => setDampakPenerbangan(e.target.value)}
              placeholder={t('forms.strike.flightImpactPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.notesLabel')}</label>
            <input
              type="text"
              value={keteranganDampak}
              onChange={e => setKeteranganDampak(e.target.value)}
              placeholder={t('forms.strike.notesPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>
        </div>

        {/* V-A. Evaluasi Kerusakan Komponen & Dampak Operasional */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3 text-xs">
          <div className="font-bold text-slate-900">V-A. Evaluasi Kerusakan Komponen &amp; Dampak Operasional</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Status Dampak Operasional</label>
              <select
                value={operationalImpactStatus}
                onChange={(e) => setOperationalImpactStatus(e.target.value as WsrOperationalImpactStatus)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value="No Damage">No Damage</option>
                <option value="Damage">Damage</option>
                <option value="Unknown">Unknown</option>
                <option value="Pending Technical Verification">Pending Technical Verification</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Ref. Inspeksi Engineering / AMO</label>
              <input
                type="text"
                value={engineeringInspectionRef}
                onChange={(e) => setEngineeringInspectionRef(e.target.value)}
                placeholder="No. HIL / Tech Log / Release"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 items-end">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Delay (menit)</label>
                <input
                  type="number"
                  min={0}
                  value={operationalDelayMinutes}
                  onChange={(e) => setOperationalDelayMinutes(e.target.value === '' ? '' : Math.max(0, Number(e.target.value)))}
                  placeholder="0"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <label className="flex items-center gap-1.5 pb-2 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={operationalCancelled}
                  onChange={(e) => setOperationalCancelled(e.target.checked)}
                  className="w-4 h-4 text-red-600 rounded"
                />
                <span>RTA / Cancel</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {([
              ['engineIngestion', 'Engine / Fan Ingestion'],
              ['windshield', 'Windshield / Cockpit'],
              ['radome', 'Radome / Nose Cone'],
              ['wingFuselage', 'Wing / Fuselage / Leading Edge'],
              ['landingGear', 'Landing Gear / Undercarriage'],
              ['other', 'Komponen Lainnya']
            ] as const).map(([key, label]) => (
              <div key={key}>
                <label className="block font-semibold text-slate-600 mb-0.5">{label}</label>
                <input
                  type="text"
                  value={damagedComponents[key] || ''}
                  onChange={(e) => setDamagedComponents((prev) => ({ ...prev, [key]: e.target.value }))}
                  placeholder="Nihil / Rincian temuan"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Audit Reason & RBAC Action Bar for Published Reports */}
        {isEditMode && initialData && !initialData.isDraft && (
          <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-300 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-slate-700" />
                Kontrol Perubahan Status Kerusakan Laporan Terbit
              </span>
              <span className="text-[11px] text-slate-600">
                Status tersimpan saat ini: <strong>{resolveStrikeDamageCategory(initialData)}</strong>
              </span>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Alasan Perubahan / Pembaruan Status Kerusakan <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={damageAuditReason}
                onChange={(e) => {
                  setDamageAuditReason(e.target.value);
                  setDamageValidationError(null);
                }}
                placeholder="Jelaskan dasar pembaruan (cth. Surat konfirmasi teknisi maskapai diterima tgl ...)"
                className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canEditDamageAuditDirectly ? (
                <button
                  type="button"
                  disabled={isSubmittingDamageAction}
                  onClick={handleDirectDamageAuditUpdate}
                  className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition"
                >
                  <FileCheck2 className="w-4 h-4" />
                  <span>{isSubmittingDamageAction ? 'Menyimpan Audit...' : 'Simpan Perubahan Status Kerusakan (Audit)'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isSubmittingDamageAction}
                  onClick={handleOfficerProposeDamageChange}
                  className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition"
                >
                  <Send className="w-4 h-4" />
                  <span>{isSubmittingDamageAction ? 'Mengirim Usulan...' : 'Ajukan Usulan ke Admin/Supervisor'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {damageValidationError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-300 text-red-800 text-xs font-semibold flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{damageValidationError}</span>
          </div>
        )}

        {damageActionMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-semibold flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{damageActionMsg}</span>
          </div>
        )}

        {/* Audit History Display */}
        {initialData?.damageAuditHistory && initialData.damageAuditHistory.length > 0 && (
          <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2 text-xs">
            <div className="font-bold text-slate-800 flex items-center gap-1.5">
              <History className="w-4 h-4 text-slate-600" />
              <span>Riwayat Audit Status Kerusakan ({initialData.damageAuditHistory.length})</span>
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {initialData.damageAuditHistory.map((entry) => (
                <div key={entry.id} className="p-2 rounded bg-slate-50 border border-slate-200 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-1 font-semibold text-slate-800">
                    <span>{entry.oldValue} → {entry.newValue}</span>
                    <span className="font-mono text-slate-500">{formatLocaleDateTime(entry.changedAt, lang)}</span>
                  </div>
                  <div className="text-slate-600 mt-0.5">
                    Oleh: <strong>{entry.changedByName}</strong> ({entry.changedByRole}) • Alasan: {entry.reason}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* VI. TINDAKAN WILDLIFE HAZARD UNIT */}
      <div className="space-y-3">
        <div className="bg-red-50 px-3 py-1.5 rounded text-sm font-bold text-red-900 border-l-4 border-red-600">
          {t('forms.strike.sec6Title')}
        </div>

        <div className="space-y-2 text-xs">
          <div>
            <label className="block text-slate-600 mb-0.5">{t('forms.strike.act1')}</label>
            <input
              type="text"
              value={penerimaanInformasi}
              onChange={e => setPenerimaanInformasi(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-0.5">{t('forms.strike.act2')}</label>
            <input
              type="text"
              value={verifikasiLokasi}
              onChange={e => setVerifikasiLokasi(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-0.5">{t('forms.strike.act3')}</label>
            <input
              type="text"
              value={pengumpulanEvidence}
              onChange={e => setPengumpulanEvidence(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-0.5">{t('forms.strike.act4')}</label>
            <input
              type="text"
              value={pengamananPembersihan}
              onChange={e => setPengamananPembersihan(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-0.5">{t('forms.strike.act5')}</label>
            <input
              type="text"
              value={dispersalPengendalian}
              onChange={e => setDispersalPengendalian(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-0.5">{t('forms.strike.act6')}</label>
            <input
              type="text"
              value={koordinasi}
              onChange={e => setKoordinasi(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>
          <div>
            <label className="block text-slate-600 mb-0.5">{t('forms.strike.act7')}</label>
            <input
              type="text"
              value={dokumentasi}
              onChange={e => setDokumentasi(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>
        </div>
      </div>

      {/* VII. HASIL INVESTIGASI AWAL */}
      <div className="space-y-3">
        <div className="bg-red-50 px-3 py-1.5 rounded text-sm font-bold text-red-900 border-l-4 border-red-600">
          {t('forms.strike.sec7Title')}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.invSpecies')}</label>
            <input
              type="text"
              value={investigasiSpesies}
              onChange={e => setInvestigasiSpesies(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.invHotspot')}</label>
            <input
              type="text"
              value={investigasiHotspot}
              onChange={e => setInvestigasiHotspot(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.invHabitat')}</label>
            <input
              type="text"
              value={investigasiKondisiHabitat}
              onChange={e => setInvestigasiKondisiHabitat(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.invAttractant')}</label>
            <input
              type="text"
              value={investigasiPotensiAttractant}
              onChange={e => setInvestigasiPotensiAttractant(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.invFlyway')}</label>
            <input
              type="text"
              value={investigasiPolaFlyway}
              onChange={e => setInvestigasiPolaFlyway(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.invCause')}</label>
            <input
              type="text"
              value={investigasiIndikasiPenyebab}
              onChange={e => setInvestigasiIndikasiPenyebab(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>
        </div>

        {/* VII-A. Analisis Investigasi 8-Poin WSR */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5 text-xs">
          <div className="font-bold text-slate-900">VII-A. Analisis Investigasi Mendalam (8 Aspek WSR)</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {([
              ['speciesAnalysis', '1. Karakteristik & Perilaku Spesies'],
              ['habitatAttractants', '2. Daya Tarik Habitat / Attractant Area'],
              ['environmentalFactors', '3. Faktor Lingkungan & Cuaca'],
              ['operationalFactors', '4. Faktor Operasional & Fase Terbang'],
              ['hazardRelationshipNote', '5. Keterkaitan dengan WOR/WHR (Non-Kausal)'],
              ['controlEffectiveness', '6. Efektivitas Pengendalian Eksisting'],
              ['rootCause', '7. Akar Masalah Sementara / Faktor Kontributor']
            ] as const).map(([key, label]) => (
              <div key={key} className={key === 'rootCause' ? 'sm:col-span-2' : ''}>
                <label className="block font-semibold text-slate-700 mb-1">{label}</label>
                <input
                  type="text"
                  value={investigationAnalysis[key] || ''}
                  onChange={(e) => setInvestigationAnalysis((prev) => ({ ...prev, [key]: e.target.value }))}
                  placeholder="Pending Verification jika belum tersedia"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* VIII. KLASIFIKASI INSIDEN, MITIGASI CAPA & AI WSR */}
      <div className="space-y-4">
        <div className="flex items-center justify-between bg-red-50 px-3 py-1.5 rounded border-l-4 border-red-600 flex-wrap gap-2">
          <span className="text-sm font-bold text-red-900">{t('forms.strike.sec8Title')}</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() =>
                setCapaActions((prev) => [
                  ...prev,
                  {
                    id: `capa-${Date.now()}`,
                    actionType: 'Corrective',
                    horizon: 'Immediate',
                    description: '',
                    pic: '',
                    targetDate: '',
                    status: 'Belum Dimulai'
                  }
                ])
              }
              className="text-xs text-red-800 hover:underline font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah CAPA
            </button>
            <button
              type="button"
              onClick={() => setMitigasiList([...mitigasiList, ''])}
              className="text-xs text-red-700 hover:text-red-800 font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> {t('forms.strike.addMitigationBtn')}
            </button>
          </div>
        </div>

        {/* Klasifikasi Resmi Insiden WSR */}
        <div className="p-3 rounded-lg border border-red-200 bg-rose-50/40 text-xs space-y-2">
          <label className="block font-bold text-red-950">Klasifikasi Insiden Wildlife Strike</label>
          <select
            value={incidentClassification}
            onChange={(e) => setIncidentClassification(e.target.value as WsrIncidentClassification)}
            className="w-full sm:w-96 px-3 py-2 border border-red-300 rounded bg-white font-semibold text-slate-900"
          >
            <option value="Reported Wildlife Strike">Reported Wildlife Strike</option>
            <option value="Confirmed Wildlife Strike">Confirmed Wildlife Strike</option>
            <option value="Suspected Wildlife Strike">Suspected Wildlife Strike</option>
            <option value="Unverified Report">Unverified Report</option>
            <option value="False/Non-Wildlife Event">False/Non-Wildlife Event</option>
          </select>
          <p className="text-[11px] text-slate-600">
            Prinsip Pembuktian: Temuan bangkai/bulu di runway tanpa konfirmasi pilot/teknisi/kerusakan tidak otomatis menjadi <em>Confirmed Wildlife Strike</em>.
          </p>
        </div>

        {/* Tabel Rencana Tindakan CAPA */}
        {capaActions.length > 0 && (
          <div className="space-y-2 text-xs">
            {capaActions.map((act, idx) => (
              <div key={act.id} className="p-3 rounded-lg border border-red-200 bg-rose-50/20 grid grid-cols-1 sm:grid-cols-6 gap-2 items-center">
                <select
                  value={act.actionType}
                  onChange={(e) => {
                    const next = [...capaActions];
                    next[idx] = { ...act, actionType: e.target.value as WsrCapaActionItem['actionType'] };
                    setCapaActions(next);
                  }}
                  className="px-2 py-1.5 border border-slate-300 rounded bg-white font-semibold"
                >
                  <option value="Corrective">Corrective</option>
                  <option value="Preventive">Preventive</option>
                </select>
                <input
                  type="text"
                  value={act.description}
                  onChange={(e) => {
                    const next = [...capaActions];
                    next[idx] = { ...act, description: e.target.value };
                    setCapaActions(next);
                  }}
                  placeholder="Deskripsi tindakan CAPA"
                  className="sm:col-span-2 px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
                <input
                  type="text"
                  value={act.pic}
                  onChange={(e) => {
                    const next = [...capaActions];
                    next[idx] = { ...act, pic: e.target.value };
                    setCapaActions(next);
                  }}
                  placeholder="PIC / Unit"
                  className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
                <input
                  type="date"
                  value={act.targetDate}
                  onChange={(e) => {
                    const next = [...capaActions];
                    next[idx] = { ...act, targetDate: e.target.value };
                    setCapaActions(next);
                  }}
                  className="px-2 py-1.5 border border-slate-300 rounded bg-white"
                />
                <div className="flex items-center gap-1">
                  <select
                    value={act.status}
                    onChange={(e) => {
                      const next = [...capaActions];
                      next[idx] = { ...act, status: e.target.value as WhrActionStatus };
                      setCapaActions(next);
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
                    onClick={() => setCapaActions(capaActions.filter((_, i) => i !== idx))}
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
                className="flex-1 px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.recLabel')}</label>
            <input
              type="text"
              value={rekomendasi}
              onChange={e => setRekomendasi(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Kesimpulan &amp; Rekomendasi Investigasi Final</label>
            <input
              type="text"
              value={conclusionAndRecommendations}
              onChange={(e) => setConclusionAndRecommendations(e.target.value)}
              placeholder="Kesimpulan objektif investigasi WSR"
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>
        </div>

        {/* Audit Kelengkapan Deterministik & AI Generator WSR */}
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-indigo-950">
              <Bot className="w-4 h-4 text-indigo-700" />
              <span>Audit Integritas Investigasi WSR &amp; Penyusunan Laporan AI</span>
              <span
                className={`px-2 py-0.5 rounded font-bold border ${
                  wsrAudit.statusData === 'LENGKAP'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-amber-100 text-amber-900 border-amber-300'
                }`}
              >
                {wsrAudit.statusData}
              </span>
            </div>
            <button
              type="button"
              disabled={isGeneratingAi}
              onClick={handleGenerateAiWsr}
              className="px-3.5 py-1.5 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isGeneratingAi ? 'Menyusun Laporan WSR...' : 'Generate Laporan WSR (AI)'}</span>
            </button>
          </div>

          {wsrAudit.missingFields.length > 0 && (
            <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-amber-950">
              <span className="font-bold">Pending Verification ({wsrAudit.missingFields.length}): </span>
              {wsrAudit.missingFields.join(' • ')}
            </div>
          )}

          {wsrAudit.inconsistencyWarnings.length > 0 && (
            <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
              {wsrAudit.inconsistencyWarnings.map((w, i) => (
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
                <span>Draft Narasi Investigasi WSR ({aiGeneratedReport.modelUsed})</span>
                <span>{formatLocaleDateTime(aiGeneratedReport.generatedAt, lang)}</span>
              </div>
              <div className="space-y-1.5 text-slate-800">
                <p><strong>Ringkasan Insiden:</strong> {aiGeneratedReport.sections.ringkasanInsiden}</p>
                <p><strong>Kronologi Terverifikasi:</strong> {aiGeneratedReport.sections.kronologiTerverifikasi}</p>
                <p><strong>Identifikasi Biologis:</strong> {aiGeneratedReport.sections.identifikasiBiologis}</p>
                <p><strong>Evaluasi Kerusakan &amp; Dampak:</strong> {aiGeneratedReport.sections.evaluasiKerusakanDampak}</p>
                <p><strong>Kesimpulan &amp; Rekomendasi:</strong> {aiGeneratedReport.sections.kesimpulanRekomendasi}</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* IX. DOKUMENTASI / EVIDENCE */}
      <div className="space-y-3">
        <div className="bg-red-50 px-3 py-1.5 rounded text-sm font-bold text-red-900 border-l-4 border-red-600">
          {t('forms.strike.sec9Title')}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <span className="font-semibold block mb-1">{t('forms.strike.photoWildlife')}</span>
            <div className="space-x-3">
              <label className="cursor-pointer">
                <input type="radio" checked={fotoSatwaCarcass} onChange={() => setFotoSatwaCarcass(true)} className="mr-1 text-red-600" />
                ■ {t('forms.shared.yesAda')}
              </label>
              <label className="cursor-pointer">
                <input type="radio" checked={!fotoSatwaCarcass} onChange={() => setFotoSatwaCarcass(false)} className="mr-1 text-red-600" />
                ■ {t('forms.shared.noTidak')}
              </label>
            </div>
          </div>

          <div>
            <span className="font-semibold block mb-1">{t('forms.strike.photoLocation')}</span>
            <div className="space-x-3">
              <label className="cursor-pointer">
                <input type="radio" checked={fotoLokasi} onChange={() => setFotoLokasi(true)} className="mr-1 text-red-600" />
                ■ {t('forms.shared.yesAda')}
              </label>
              <label className="cursor-pointer">
                <input type="radio" checked={!fotoLokasi} onChange={() => setFotoLokasi(false)} className="mr-1 text-red-600" />
                ■ {t('forms.shared.noTidak')}
              </label>
            </div>
          </div>

          <div>
            <span className="font-semibold block mb-1">{t('forms.strike.photoDamage')}</span>
            <div className="space-x-3">
              <label className="cursor-pointer">
                <input type="radio" checked={fotoKerusakan} onChange={() => setFotoKerusakan(true)} className="mr-1 text-red-600" />
                ■ {t('forms.shared.yesAda')}
              </label>
              <label className="cursor-pointer">
                <input type="radio" checked={!fotoKerusakan} onChange={() => setFotoKerusakan(false)} className="mr-1 text-red-600" />
                ■ {t('forms.shared.noTidak')}
              </label>
            </div>
          </div>

          <div>
            <span className="font-semibold block mb-1">{t('forms.strike.videoLabel')}</span>
            <div className="space-x-3">
              <label className="cursor-pointer">
                <input type="radio" checked={video} onChange={() => setVideo(true)} className="mr-1 text-red-600" />
                ■ {t('forms.shared.yesAda')}
              </label>
              <label className="cursor-pointer">
                <input type="radio" checked={!video} onChange={() => setVideo(false)} className="mr-1 text-red-600" />
                ■ {t('forms.shared.noTidak')}
              </label>
            </div>
          </div>
        </div>

        <div className="text-xs pt-1">
          <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.otherEvidenceLabel')}</label>
          <input
            type="text"
            value={evidenceLain}
            onChange={e => setEvidenceLain(e.target.value)}
            placeholder={t('forms.strike.otherEvidencePlaceholder')}
            className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
          />
        </div>

        {/* IX-A. Evidence Register (Chain of Custody) */}
        <div className="rounded-xl border border-red-200 bg-rose-50/30 p-3.5 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 font-bold text-red-950">
              <ClipboardList className="w-4 h-4 text-red-700" />
              <span>IX-A. Evidence Register &amp; Chain of Custody</span>
            </div>
            <button
              type="button"
              onClick={() =>
                setEvidenceRegister((prev) => [
                  ...prev,
                  {
                    id: `ev-${Date.now()}`,
                    sampleNumber: `SMP-${String(prev.length + 1).padStart(2, '0')}`,
                    evidenceType: 'Bulu / Snarge',
                    collectionTime: waktuKejadian || '',
                    collectionLocation: lokasi || '',
                    collectorName: pod || '',
                    storageCondition: 'Plastik Klip Steril / Dry Envelope',
                    handoverInfo: '',
                    receivingLab: '',
                    examResult: 'Pending Verification'
                  }
                ])
              }
              className="px-2.5 py-1 rounded bg-red-700 hover:bg-red-800 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Item Sampel
            </button>
          </div>
          {evidenceRegister.length === 0 ? (
            <p className="text-[11px] text-slate-500">
              Belum ada item sampel biologis/fisik tercatat pada Chain of Custody. Klik &quot;Tambah Item Sampel&quot; jika ada sampel bulu, snarge, atau sisa bangkai.
            </p>
          ) : (
            <div className="space-y-2">
              {evidenceRegister.map((ev, idx) => (
                <div key={ev.id} className="p-2.5 rounded border border-slate-200 bg-white grid grid-cols-1 sm:grid-cols-6 gap-2 items-center">
                  <input
                    type="text"
                    value={ev.sampleNumber}
                    onChange={(e) => {
                      const next = [...evidenceRegister];
                      next[idx] = { ...ev, sampleNumber: e.target.value };
                      setEvidenceRegister(next);
                    }}
                    placeholder="No. Sampel"
                    className="px-2 py-1 border border-slate-300 rounded font-mono font-bold"
                  />
                  <input
                    type="text"
                    value={ev.evidenceType}
                    onChange={(e) => {
                      const next = [...evidenceRegister];
                      next[idx] = { ...ev, evidenceType: e.target.value };
                      setEvidenceRegister(next);
                    }}
                    placeholder="Jenis Evidence"
                    className="px-2 py-1 border border-slate-300 rounded"
                  />
                  <input
                    type="text"
                    value={ev.collectionLocation}
                    onChange={(e) => {
                      const next = [...evidenceRegister];
                      next[idx] = { ...ev, collectionLocation: e.target.value };
                      setEvidenceRegister(next);
                    }}
                    placeholder="Lokasi Pengambilan"
                    className="px-2 py-1 border border-slate-300 rounded"
                  />
                  <input
                    type="text"
                    value={ev.collectorName}
                    onChange={(e) => {
                      const next = [...evidenceRegister];
                      next[idx] = { ...ev, collectorName: e.target.value };
                      setEvidenceRegister(next);
                    }}
                    placeholder="Petugas Pengambil"
                    className="px-2 py-1 border border-slate-300 rounded"
                  />
                  <input
                    type="text"
                    value={ev.handoverInfo}
                    onChange={(e) => {
                      const next = [...evidenceRegister];
                      next[idx] = { ...ev, handoverInfo: e.target.value };
                      setEvidenceRegister(next);
                    }}
                    placeholder="Serah Terima / CoC"
                    className="px-2 py-1 border border-slate-300 rounded"
                  />
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={ev.examResult}
                      onChange={(e) => {
                        const next = [...evidenceRegister];
                        next[idx] = { ...ev, examResult: e.target.value };
                        setEvidenceRegister(next);
                      }}
                      placeholder="Hasil Lab / Status"
                      className="flex-1 min-w-0 px-2 py-1 border border-slate-300 rounded"
                    />
                    <button
                      type="button"
                      onClick={() => setEvidenceRegister(evidenceRegister.filter((_, i) => i !== idx))}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Unggah Bukti Foto Lapangan (Maksimal 5 Foto) */}
        <div className="pt-2">
          <DocumentationUpload
            photos={fotos}
            onPhotosChange={(newPhotos) => {
              setFotos(newPhotos);
              if (newPhotos.length > 0) {
                setFotoSatwaCarcass(true);
              }
            }}
            keterangan={keteranganDokumentasi}
            onKeteranganChange={setKeteranganDokumentasi}
            maxPhotos={5}
            sectionNumber="IX.B"
            title={t('forms.strike.docsTitle')}
            subtitle={t('forms.strike.docsSubtitle')}
            placeholderKeterangan={t('forms.strike.docsPlaceholder')}
            themeColor="red"
            captureContextLabel={t('forms.strike.cameraContext')}
          />
        </div>
      </div>

      {/* Gate Revisi Formal untuk Laporan WSR Tervalidasi */}
      {isValidatedRevisionRequired && (
        <div className="p-4 rounded-xl border-2 border-indigo-300 bg-indigo-50/70 space-y-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-indigo-950">
            <Lock className="w-4 h-4 text-indigo-700" />
            <span>Revisi Formal Laporan Tervalidasi (WSR)</span>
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

      {/* X. STATUS LAPORAN */}
      <div className="space-y-4">
        <div className="bg-red-50 px-3 py-1.5 rounded text-sm font-bold text-red-900 border-l-4 border-red-600">
          {t('forms.strike.sec10Title')}
        </div>

        <div className="space-y-2 text-xs">
          <div className="flex flex-wrap gap-4">
            {(['Initial Report', 'Preliminary Report', 'Final Report'] as const).map(st => (
              <label key={st} className="flex items-center space-x-1.5 cursor-pointer font-bold text-slate-800">
                <input
                  type="radio"
                  name="statusLaporan"
                  checked={statusLaporan === st}
                  onChange={() => setStatusLaporan(st)}
                  className="w-4 h-4 text-red-600 focus:ring-red-500"
                />
                <span>■ {getDomainLabel('strikeStatus', st, lang)}</span>
              </label>
            ))}
          </div>

          <div className="flex items-center space-x-6 pt-2">
            <span className="font-semibold text-slate-700">{t('forms.strike.followUpLabel')}</span>
            <label className="flex items-center space-x-1.5 cursor-pointer">
              <input
                type="radio"
                name="tindakLanjut"
                checked={tindakLanjut}
                onChange={() => setTindakLanjut(true)}
                className="w-4 h-4 text-red-600"
              />
              <span>■ {t('common.yes')}</span>
            </label>
            <label className="flex items-center space-x-1.5 cursor-pointer">
              <input
                type="radio"
                name="tindakLanjut"
                checked={!tindakLanjut}
                onChange={() => setTindakLanjut(false)}
                className="w-4 h-4 text-red-600"
              />
              <span>■ {t('forms.shared.noTidak')}</span>
            </label>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.strike.notesLabel')}</label>
            <input
              type="text"
              value={keteranganStatus}
              onChange={e => setKeteranganStatus(e.target.value)}
              placeholder={t('forms.strike.statusNotesPlaceholder')}
              className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-red-500"
            />
          </div>
        </div>
      </div>

      {/* Dasar Rujukan Regulasi (Pustaka Regulasi -> Daftar Pustaka PDF Detail) */}
      <RegulationRefSelector
        regulations={regulations}
        selectedRefs={dasarRujukan}
        onChange={setDasarRujukan}
        defaultModuleTag="WSR"
        staleVerificationMonths={staleVerificationMonths}
        onOpenRegulationDetail={onOpenRegulationDetail}
      />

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
                  ? t('forms.strike.footerDraftSaved')
                  : isEditMode 
                  ? t('forms.strike.footerEditSaved')
                  : t('forms.strike.footerNewSaved')}
              </p>
              <p className="text-xs mt-0.5">
                {t('common.number')}: <span className="font-mono font-semibold">{currentReport.reportNumber}</span> • {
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
                className="flex-1 sm:flex-initial px-3 py-1.5 bg-red-700 hover:bg-red-800 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition shadow-xs"
              >
                <Share2 className="w-3.5 h-3.5" />
                {t('forms.strike.flashWaShort')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Action Footer */}
      <div className="pt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => exportStrikePDF(currentReport, currentReport.reportNumber, currentReport.createdAt, lang)}
          className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
        >
          <Download className="w-4 h-4 text-rose-600" />
          {t('forms.shared.pdfOfficialBtn')}
        </button>

        <div className="flex items-center space-x-2 flex-wrap">
          {/* Tombol Simpan Draft */}
          <button
            type="button"
            onClick={handleSaveDraft}
            disabled={isSaving}
            className="px-3.5 py-2 bg-amber-50 hover:bg-amber-100 disabled:opacity-60 disabled:cursor-not-allowed text-amber-900 border border-amber-300 rounded-lg text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer"
            title={t('forms.strike.saveDraftTooltip')}
          >
            <Bookmark className="w-4 h-4 text-amber-600" />
            <span>{isSaving ? 'Menyimpan...' : t('forms.shared.saveDraftAsBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenBroadcast(currentReport)}
            disabled={isSaving}
            className="px-4 py-2 bg-red-700 hover:bg-red-600 disabled:opacity-60 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            {t('forms.strike.broadcastFlashBtn')}
          </button>

          <button
            type="submit"
            disabled={isSaving}
            className={`px-5 py-2 text-white rounded-lg text-xs font-bold flex items-center gap-2 transition shadow-md cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
              initialData?.isDraft 
                ? 'bg-emerald-600 hover:bg-emerald-500' 
                : isEditMode 
                ? 'bg-amber-600 hover:bg-amber-500' 
                : 'bg-rose-800 hover:bg-rose-700'
            }`}
          >
            <Save className="w-4 h-4" />
            <span>
              {isSaving
                ? 'Menyimpan ke Arsip...'
                : initialData?.isDraft 
                ? t('forms.shared.publishOfficialBtn')
                : isEditMode 
                ? t('forms.strike.submitEditBtn')
                : t('forms.strike.submitNewBtn')}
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
          setRunwayTaxiway(data.runwayTaxiway);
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
