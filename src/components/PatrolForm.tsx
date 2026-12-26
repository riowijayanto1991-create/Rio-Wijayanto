import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  FileText, 
  Plus, 
  Trash2, 
  Save, 
  Download, 
  Share2, 
  CheckCircle2, 
  FileSpreadsheet,
  AlertCircle,
  AlertTriangle,
  Edit3,
  X,
  Compass,
  MapPin,
  RotateCcw,
  Sparkles,
  Calendar,
  Users,
  Sun,
  Moon,
  Bookmark,
  Slash,
  Camera,
  Bot,
  Lock,
  Scale,
  BookOpen
} from 'lucide-react';
import { getActiveDutyInfo } from '../utils/dutyRosterService';
import { PatrolReport, PatrolTrackData, Pleton, Dinas, Cuaca, SpeciesObservation, SelectiveLethalItem, WorAiGeneratedReport } from '../types';
import { DailyMasterConfig } from '../types/dailyReport';
import { DEFAULT_DAILY_VEHICLES, DEFAULT_DAILY_PERSONEL } from '../config/defaultDailyMasterConfig';
import { ZoneConfigDocument, PatrolZoneEntry, PatrolZoneFinding } from '../types/zoneConfig';
import { exportPatrolPDF } from '../utils/pdfExport';
import { exportSinglePatrolToExcel } from '../utils/excelExport';
import { CoordinateChecker } from './CoordinateChecker';
import { StravaPatrolTracker } from './StravaPatrolTracker';
import { DateTimeCalendarPicker } from './DateTimeCalendarPicker';
import { DocumentationUpload } from './DocumentationUpload';
import { PatrolZoneObservationSection } from './PatrolZoneObservationSection';
import { ZoneConfigAdminPanel } from './ZoneConfigAdminPanel';
import { LiveMetarFormSyncBar } from './wbwhi/LiveMetarFormSyncBar';
import { useAuth } from '../context/AuthContext';
import { getUserDraftStorageKey } from '../utils/offlineSyncQueue';
import {
  getLocalZoneConfig,
  subscribeToZoneConfig,
  allocateSequentialReportNumber,
  buildFormalRevisionFields
} from '../services/firestoreService';
import {
  initializeZoneEntries,
  normalizeEntriesWithFindings,
  syncLegacyTemuanSatwaFromZones,
  validatePatrolZonesForFinalization,
  getSortedActiveZones,
  deriveZoneStatus,
  isLegacyPatrolReport,
  checkPelumpuhanLethalMismatch,
  generateWorConclusionAndMitigationDraft,
  ZoneValidationError
} from '../utils/patrolZoneCalculator';
import { 
  DEFAULT_AIRPORT_ARP, 
  evaluatePatrolCoordinates, 
  AIRPORT_COORDINATE_PRESETS 
} from '../utils/geoUtils';
import { generateSequentialReportNumber, formatReportCreationTime } from '../utils/reportNumberGenerator';
import { WHMP_ZONES } from '../config/whmpRiskConfig';
import { useI18n } from '../i18n/I18nContext';
import {
  resolveCanonicalCode,
  getDomainLabel,
  getShiftDisplay,
  formatZoneDisplayName
} from '../i18n/domainCodes';
import { formatLocaleDateTime, formatLocaleNumber } from '../utils/i18nFormat';
import {
  auditWorCompletenessAndConsistency,
  computeReportRevisionDiff
} from '../utils/integratedReportValidators';
import { requestAiWorGeneration } from '../utils/geminiAiService';
import {
  formatLocalDateYMD,
  formatShortDurationLabel,
  formatTimeHHMM
} from '../utils/patrolTrackUtils';
import type { RegulationDoc } from '../types/regulations';

interface PatrolFormProps {
  onSaveReport: (report: PatrolReport) => Promise<boolean | void> | boolean | void;
  onOpenBroadcast: (report: PatrolReport) => void;
  onNavigateToHistory?: () => void;
  initialData?: PatrolReport | null;
  isEditMode?: boolean;
  onCancelEdit?: () => void;
  onOpenDutyRoster?: () => void;
  existingReports?: PatrolReport[];
  isAdmin?: boolean;
  masterConfig?: DailyMasterConfig;
  regulations?: RegulationDoc[];
  onOpenRegulationDetail?: (regId: string) => void;
}

export const PatrolForm: React.FC<PatrolFormProps> = ({
  onSaveReport,
  onOpenBroadcast,
  onNavigateToHistory,
  initialData,
  isEditMode = false,
  onCancelEdit,
  onOpenDutyRoster,
  existingReports = [],
  isAdmin = false,
  masterConfig,
  regulations = [],
  onOpenRegulationDetail
}) => {
  const { user, currentUser, isSuperAdmin, isAirportAdmin, hasPerm } = useAuth();
  const { lang, t } = useI18n();
  const draftStorageKey = useMemo(() => getUserDraftStorageKey(user?.id, 'patrol'), [user?.id]);
  const [createdAt] = useState<string>(() => initialData?.createdAt || new Date().toISOString());
  const [reportNumber, setReportNumber] = useState<string>(() => {
    if (initialData?.reportNumber) return initialData.reportNumber;
    return generateSequentialReportNumber('WOR', existingReports, initialData?.createdAt || new Date().toISOString());
  });

  useEffect(() => {
    if (!initialData && !isEditMode) {
      setReportNumber(generateSequentialReportNumber('WOR', existingReports, createdAt));
    }
  }, [existingReports, initialData, isEditMode, createdAt]);

  const masterVehicles = useMemo(() => {
    const list = masterConfig?.kendaraan && masterConfig.kendaraan.length > 0 ? masterConfig.kendaraan : DEFAULT_DAILY_VEHICLES;
    return list.filter((v) => v.aktif);
  }, [masterConfig]);

  const masterPersonnel = useMemo(() => {
    const list = masterConfig?.personel && masterConfig.personel.length > 0 ? masterConfig.personel : DEFAULT_DAILY_PERSONEL;
    return list.filter((p) => p.aktif);
  }, [masterConfig]);

  const masterPlatoonNames = useMemo(() => {
    const list = masterConfig?.pleton?.filter((p) => p.aktif).map((p) => p.nama) || [];
    return list.length > 0 ? list : ['Pleton Alpha', 'Pleton Bravo', 'Pleton Charlie', 'Pleton Delta'];
  }, [masterConfig]);

  const [hariTanggal, setHariTanggal] = useState<string>(initialData?.hariTanggal || '');
  const [pleton, setPleton] = useState<Pleton | ''>(initialData?.pleton || '');
  const [dinas, setDinas] = useState<Dinas | ''>(initialData?.dinas || '');
  const [periodePatroli, setPeriodePatroli] = useState<'Awal' | 'Akhir' | ''>(initialData?.periodePatroli || '');
  const [kendaraanId, setKendaraanId] = useState<string>(initialData?.kendaraanId || '');
  const [kendaraanKode, setKendaraanKode] = useState<string>(initialData?.kendaraanKode || '');
  const [kendaraanPlat, setKendaraanPlat] = useState<string>(initialData?.kendaraanPlat || '');
  const [podList, setPodList] = useState<string[]>(initialData?.pod && initialData.pod.length > 0 ? initialData.pod : ['']);
  const [waktuPatroli, setWaktuPatroli] = useState<string>(initialData?.waktuPatroli || '');
  const [durasi, setDurasi] = useState<string>(initialData?.durasi || '');
  const [cuaca, setCuaca] = useState<Cuaca | ''>(initialData?.cuaca || '');
  const [suhu, setSuhu] = useState<string>(initialData?.suhu || '');
  const [arahAngin, setArahAngin] = useState<string>(initialData?.arahAngin || '');
  const [variasiArahAngin, setVariasiArahAngin] = useState<string>(initialData?.variasiArahAngin || '');
  const [kecepatanAngin, setKecepatanAngin] = useState<string>(initialData?.kecepatanAngin || '');
  const [visibilitas, setVisibilitas] = useState<string>(initialData?.visibilitas || '');
  const [awan, setAwan] = useState<string>(initialData?.awan || '');
  const [fenomenaCuaca, setFenomenaCuaca] = useState<string>(initialData?.fenomenaCuaca || '');
  const [sumberCuaca, setSumberCuaca] = useState<string>(initialData?.sumberCuaca || '');
  const [jamMetar, setJamMetar] = useState<string>(initialData?.jamMetar || '');
  const [situasiOperasional, setSituasiOperasional] = useState<string>(initialData?.situasiOperasional || '');
  const [sapaanWhatsApp, setSapaanWhatsApp] = useState<string>(initialData?.sapaanWhatsApp || '');

  const startTimeFromPatroli = useMemo(() => {
    const match = waktuPatroli.match(/(\d{1,2}:\d{2})/);
    return match ? match[1] : '';
  }, [waktuPatroli]);

  const calculatedRoster = useMemo(() => {
    return getActiveDutyInfo(hariTanggal, startTimeFromPatroli);
  }, [hariTanggal, startTimeFromPatroli]);

  const handleApplyRosterSuggestion = () => {
    setPleton(calculatedRoster.pleton);
    setDinas(calculatedRoster.dinas);
  };

  const handleApplyRosterPersonnel = () => {
    setPodList(calculatedRoster.podFormattedList);
  };

  const handleFillPodFromAccount = () => {
    if (!user) return;
    const masterMatch = masterPersonnel.find(
      (p) =>
        (user.nip && p.nik === user.nip) ||
        p.nama.toLowerCase() === (user.fullName || '').trim().toLowerCase()
    );
    const resolvedName = (user.fullName || masterMatch?.nama || user.email || '').trim();
    const resolvedNip = (user.nip || masterMatch?.nik || '').trim();
    if (!resolvedName) return;
    const entry = resolvedNip ? `${resolvedName} (${resolvedNip})` : resolvedName;
    setPodList((prev) => {
      const cleaned = prev.filter((item) => item.trim() !== '');
      if (cleaned.includes(entry)) return prev;
      return cleaned.length === 0 ? [entry] : [...cleaned, entry];
    });
  };

  const canManageZoneConfig = isSuperAdmin || isAirportAdmin || hasPerm('Users.Manage') || isAdmin;

  // Zone Configuration (from zone_config Firestore collection + localStorage cache)
  const [zoneConfig, setZoneConfig] = useState<ZoneConfigDocument>(() => getLocalZoneConfig());
  const [isZoneConfigModalOpen, setIsZoneConfigModalOpen] = useState<boolean>(false);

  useEffect(() => {
    const unsub = subscribeToZoneConfig((cfg) => setZoneConfig(cfg));
    return () => unsub();
  }, []);

  const effectiveZones = useMemo(() => {
    if (initialData?.zoneConfigSnapshot && initialData.zoneConfigSnapshot.length > 0) {
      return initialData.zoneConfigSnapshot;
    }
    return zoneConfig.zones;
  }, [initialData, zoneConfig.zones]);

  const activeZones = useMemo(() => getSortedActiveZones(effectiveZones), [effectiveZones]);

  // II. Rute Patroli (Zero pre-filled defaults)
  const [rutePatroli, setRutePatroli] = useState<string>(initialData?.rutePatroli || '');
  const [ruteZonaIds, setRuteZonaIds] = useState<number[]>(initialData?.ruteZonaIds || []);
  const [routeMarkNotice, setRouteMarkNotice] = useState<string | null>(null);
  const [gridLocation, setGridLocation] = useState<string>(initialData?.gridLocation || '');
  const [whmpZoneId, setWhmpZoneId] = useState<string>(initialData?.whmpZoneId || '');
  const [patrolTrack, setPatrolTrack] = useState<PatrolTrackData | undefined>(initialData?.patrolTrack);

  // II.B Koordinat & Radius Operasional Bandara
  const [patrolLatitude, setPatrolLatitude] = useState<string>(
    initialData?.coordinates?.latitude ? String(initialData.coordinates.latitude) : ''
  );
  const [patrolLongitude, setPatrolLongitude] = useState<string>(
    initialData?.coordinates?.longitude ? String(initialData.coordinates.longitude) : ''
  );
  const [operationalRadiusKm, setOperationalRadiusKm] = useState<number>(
    initialData?.coordinates?.maxRadiusAllowedKm || 8.0
  );
  const [confirmedOutsideReason, setConfirmedOutsideReason] = useState<string>(
    initialData?.coordinates?.confirmedOutsideReason || ''
  );
  const [showOutsideRadiusWarningModal, setShowOutsideRadiusWarningModal] = useState<boolean>(false);

  // Evaluasi Geospasial terhadap Radius Operasional Bandara
  const coordEval = useMemo(() => {
    return evaluatePatrolCoordinates(
      patrolLatitude,
      patrolLongitude,
      operationalRadiusKm,
      DEFAULT_AIRPORT_ARP,
      lang
    );
  }, [patrolLatitude, patrolLongitude, operationalRadiusKm, lang]);

  // III. Temuan Satwa Liar (Berbasis Zona 1-6 & Sub-Area)
  const [zoneEntries, setZoneEntries] = useState<PatrolZoneEntry[]>(() =>
    initializeZoneEntries(effectiveZones, initialData?.zoneEntries)
  );
  const [zoneFindings, setZoneFindings] = useState<PatrolZoneFinding[]>(
    initialData?.zoneFindings || []
  );
  const [temuanSatwa, setTemuanSatwa] = useState<SpeciesObservation[]>(initialData?.temuanSatwa || []);
  const [zoneValidationErrors, setZoneValidationErrors] = useState<ZoneValidationError[]>([]);
  const sectionIIIRef = useRef<HTMLDivElement | null>(null);

  // Keep zoneEntries synced if zoneConfig loads more zones cleanly
  useEffect(() => {
    setZoneEntries((prev) => normalizeEntriesWithFindings(effectiveZones, prev, zoneFindings));
  }, [effectiveZones, zoneFindings]);

  // IV. Monitoring Habitat dan Vegetasi
  const [kondisiVegetasi, setKondisiVegetasi] = useState<string>(initialData?.kondisiVegetasi || '');
  const [kondisiDrainase, setKondisiDrainase] = useState<string>(initialData?.kondisiDrainase || '');
  const [potensiAttractant, setPotensiAttractant] = useState<string>(initialData?.potensiAttractant || '');
  const [habitatManagement, setHabitatManagement] = useState<string>(initialData?.habitatManagement || '');
  const [areaPerhatian, setAreaPerhatian] = useState<string>(initialData?.areaPerhatian || '');

  // V. Tindakan Pengendalian
  const [mobileDispersal, setMobileDispersal] = useState<string>(initialData?.nonLethal?.mobileDispersal || '');
  const [auditoryDeterrent, setAuditoryDeterrent] = useState<string>(initialData?.nonLethal?.auditoryDeterrent || '');
  const [visualDeterrent, setVisualDeterrent] = useState<string>(initialData?.nonLethal?.visualDeterrent || '');
  const [monitoringFlyway, setMonitoringFlyway] = useState<string>(initialData?.nonLethal?.monitoringFlyway || '');

  // 5.2 Selective Lethal Control
  const [lethalItems, setLethalItems] = useState<SelectiveLethalItem[]>(initialData?.selectiveLethal?.items || []);

  // VI. Kesimpulan
  const [kesimpulanList, setKesimpulanList] = useState<string[]>(
    initialData?.kesimpulan && initialData.kesimpulan.length > 0 ? initialData.kesimpulan : ['']
  );

  // VII. Mitigasi
  const [mitigasiList, setMitigasiList] = useState<string[]>(
    initialData?.mitigasi && initialData.mitigasi.length > 0 ? initialData.mitigasi : ['']
  );

  // VIII. Dokumentasi & Foto
  const [keteranganDokumentasi, setKeteranganDokumentasi] = useState<string>(initialData?.keteranganDokumentasi || '');
  const [fotos, setFotos] = useState<string[]>(initialData?.fotos || []);
  const [quickCameraNonce, setQuickCameraNonce] = useState<number>(0);

  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [aiGeneratedReport, setAiGeneratedReport] = useState<WorAiGeneratedReport | undefined>(
    initialData?.aiGeneratedReport
  );
  const [isGeneratingAi, setIsGeneratingAi] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [alasanRevisi, setAlasanRevisi] = useState<string>('');

  const isValidatedRevisionRequired = Boolean(
    isEditMode && initialData && !initialData.isDraft && initialData.reportStatusCode === 'VALIDATED'
  );

  // Populate form if initialData is provided (Edit Mode)
  useEffect(() => {
    if (initialData) {
      setHariTanggal(initialData.hariTanggal || '');
      setPleton(initialData.pleton || '');
      setDinas(initialData.dinas || '');
      setPeriodePatroli(initialData.periodePatroli || '');
      setKendaraanId(initialData.kendaraanId || '');
      setKendaraanKode(initialData.kendaraanKode || '');
      setKendaraanPlat(initialData.kendaraanPlat || '');
      setPodList(initialData.pod && initialData.pod.length > 0 ? initialData.pod : ['']);
      setWaktuPatroli(initialData.waktuPatroli || '');
      setDurasi(initialData.durasi || '');
      setCuaca(initialData.cuaca || '');
      setSuhu(initialData.suhu || '');
      setArahAngin(initialData.arahAngin || '');
      setVariasiArahAngin(initialData.variasiArahAngin || '');
      setKecepatanAngin(initialData.kecepatanAngin || '');
      setVisibilitas(initialData.visibilitas || '');
      setAwan(initialData.awan || '');
      setFenomenaCuaca(initialData.fenomenaCuaca || '');
      setSumberCuaca(initialData.sumberCuaca || '');
      setJamMetar(initialData.jamMetar || '');
      setSituasiOperasional(initialData.situasiOperasional || '');
      setSapaanWhatsApp(initialData.sapaanWhatsApp || '');
      setRutePatroli(initialData.rutePatroli || '');
      setGridLocation(initialData.gridLocation || '');
      setWhmpZoneId(initialData.whmpZoneId || '');
      setPatrolTrack(initialData.patrolTrack);
      if (initialData.coordinates) {
        setPatrolLatitude(String(initialData.coordinates.latitude));
        setPatrolLongitude(String(initialData.coordinates.longitude));
        setOperationalRadiusKm(initialData.coordinates.maxRadiusAllowedKm || 8.0);
        setConfirmedOutsideReason(initialData.coordinates.confirmedOutsideReason || '');
      }
      setRuteZonaIds(Array.isArray(initialData.ruteZonaIds) ? initialData.ruteZonaIds : []);
      if (initialData.zoneEntries) {
        setZoneEntries(initializeZoneEntries(effectiveZones, initialData.zoneEntries));
      } else {
        setZoneEntries(initializeZoneEntries(effectiveZones));
      }
      if (initialData.zoneFindings) {
        setZoneFindings(initialData.zoneFindings);
      } else {
        setZoneFindings([]);
      }
      if (initialData.temuanSatwa) {
        setTemuanSatwa(initialData.temuanSatwa);
      }
      setKondisiVegetasi(initialData.kondisiVegetasi || '');
      setKondisiDrainase(initialData.kondisiDrainase || '');
      setPotensiAttractant(initialData.potensiAttractant || '');
      setHabitatManagement(initialData.habitatManagement || '');
      setAreaPerhatian(initialData.areaPerhatian || '');
      if (initialData.nonLethal) {
        setMobileDispersal(initialData.nonLethal.mobileDispersal || '');
        setAuditoryDeterrent(initialData.nonLethal.auditoryDeterrent || '');
        setVisualDeterrent(initialData.nonLethal.visualDeterrent || '');
        setMonitoringFlyway(initialData.nonLethal.monitoringFlyway || '');
      }
      if (initialData.selectiveLethal?.items) {
        setLethalItems(initialData.selectiveLethal.items);
      }
      if (initialData.kesimpulan && initialData.kesimpulan.length > 0) {
        setKesimpulanList(initialData.kesimpulan);
      } else {
        setKesimpulanList(['']);
      }
      if (initialData.mitigasi && initialData.mitigasi.length > 0) {
        setMitigasiList(initialData.mitigasi);
      } else {
        setMitigasiList(['']);
      }
      setKeteranganDokumentasi(initialData.keteranganDokumentasi || '');
      setFotos(initialData.fotos || []);
      setAiGeneratedReport(initialData.aiGeneratedReport);
      setAlasanRevisi('');
      setSavedSuccess(false);
    }
  }, [initialData]);

  // Derived Calculations (Always computed from data)
  const isEditingLegacyWithoutZoneData = Boolean(initialData && isLegacyPatrolReport(initialData) && zoneEntries.every(e => e.status === 'belum') && zoneFindings.length === 0);

  const syncedSpeciesSummary = useMemo(() => {
    if (isEditingLegacyWithoutZoneData && temuanSatwa.length > 0) {
      return {
        temuanSatwa,
        totalPopulasiTeramati: temuanSatwa.reduce((acc, curr) => acc + (Number(curr.jumlah) || 0), 0)
      };
    }
    return syncLegacyTemuanSatwaFromZones(effectiveZones, zoneFindings);
  }, [isEditingLegacyWithoutZoneData, temuanSatwa, effectiveZones, zoneFindings]);

  const totalLethal = lethalItems.reduce((acc, curr) => acc + (Number(curr.jumlah) || 0), 0);
  const pelumpuhanMismatch = useMemo(
    () => checkPelumpuhanLethalMismatch(zoneFindings, lethalItems, totalLethal),
    [zoneFindings, lethalItems, totalLethal]
  );
  const [submitValidationErrors, setSubmitValidationErrors] = useState<string[]>([]);
  const formTopRef = useRef<HTMLFormElement | null>(null);

  // Handlers for Lethal
  const handleAddLethal = () => {
    setLethalItems([
      ...lethalItems,
      {
        id: String(Date.now()),
        spesies: '',
        jumlah: 1,
        zoneId: activeZones[0]?.id || 1,
        zoneNama: activeZones[0]?.nama || 'Zona 1'
      }
    ]);
  };

  const handleRemoveLethal = (index: number) => {
    setLethalItems(lethalItems.filter((_, i) => i !== index));
  };

  const handleMarkUncoveredZonesNotObserved = () => {
    const uncoveredIds = activeZones
      .filter((z) => !ruteZonaIds.includes(z.id))
      .map((z) => z.id);

    if (uncoveredIds.length === 0) {
      setRouteMarkNotice(t('forms.patrol.allZonesInRouteNotice'));
      return;
    }

    let skippedCount = 0;
    const nextEntries = zoneEntries.map((entry) => {
      if (!uncoveredIds.includes(entry.zoneId)) return entry;
      const zoneFindingsList = zoneFindings.filter((f) => f.zoneId === entry.zoneId);
      const currentStatus = deriveZoneStatus(entry, zoneFindingsList);
      if (currentStatus === 'ada_temuan') {
        skippedCount++;
        return entry;
      }
      return {
        ...entry,
        status: 'tidak_diamati' as const,
        alasan: 'Di luar rute'
      };
    });

    onChangeEntriesSafe(nextEntries);
    const markedCount = uncoveredIds.length - skippedCount;
    setRouteMarkNotice(
      skippedCount > 0
        ? t('forms.patrol.markedOutsideWithSkippedNotice', { marked: markedCount, skipped: skippedCount })
        : t('forms.patrol.markedOutsideNotice', { marked: markedCount })
    );
  };

  const onChangeEntriesSafe = (nextEntries: PatrolZoneEntry[]) => {
    setZoneEntries(normalizeEntriesWithFindings(effectiveZones, nextEntries, zoneFindings));
    if (zoneValidationErrors.length > 0) {
      setZoneValidationErrors([]);
    }
  };

  const onChangeFindingsSafe = (nextFindings: PatrolZoneFinding[]) => {
    setZoneFindings(nextFindings);
    setZoneEntries((prev) => normalizeEntriesWithFindings(effectiveZones, prev, nextFindings));
    if (zoneValidationErrors.length > 0) {
      setZoneValidationErrors([]);
    }
  };

  const onChangeZoneStateSafe = (nextEntries: PatrolZoneEntry[], nextFindings: PatrolZoneFinding[]) => {
    setZoneFindings(nextFindings);
    setZoneEntries(normalizeEntriesWithFindings(effectiveZones, nextEntries, nextFindings));
    if (zoneValidationErrors.length > 0) {
      setZoneValidationErrors([]);
    }
  };

  // Build Report Object (strictly from real user inputs, zero fabricated defaults)
  const cleanedPodList = podList.map((p) => p.trim()).filter(Boolean);
  const currentStatusCode: 'DRAFT' | 'PENDING_VERIFICATION' | 'VALIDATED' = initialData?.isDraft
    ? 'DRAFT'
    : initialData?.reportStatusCode === 'VALIDATED'
    ? 'VALIDATED'
    : 'PENDING_VERIFICATION';

  const currentReport: PatrolReport = {
    id: initialData?.id || `patrol-${Date.now()}`,
    reportNumber,
    createdAt,
    updatedAt: new Date().toISOString(),
    hariTanggal,
    pleton,
    pletonCode: pleton ? resolveCanonicalCode('platoon', pleton).code || undefined : undefined,
    dinas,
    dinasCode: dinas ? resolveCanonicalCode('shift', dinas).code || undefined : undefined,
    periodePatroli: periodePatroli || undefined,
    kendaraanId: kendaraanId || undefined,
    kendaraanKode: kendaraanKode || undefined,
    kendaraanPlat: kendaraanPlat || undefined,
    pod: cleanedPodList,
    waktuPatroli,
    durasi,
    cuaca,
    cuacaCode: cuaca ? resolveCanonicalCode('weather', cuaca).code || undefined : undefined,
    suhu,
    arahAngin: arahAngin || undefined,
    variasiArahAngin: variasiArahAngin || undefined,
    kecepatanAngin: kecepatanAngin || undefined,
    visibilitas: visibilitas || undefined,
    awan: awan || undefined,
    fenomenaCuaca: fenomenaCuaca || undefined,
    sumberCuaca: sumberCuaca || undefined,
    jamMetar: jamMetar || undefined,
    sapaanWhatsApp: sapaanWhatsApp || undefined,
    situasiOperasional,
    rutePatroli,
    ruteZonaIds,
    gridLocation,
    coordinates: coordEval.isValidCoordinate ? {
      latitude: coordEval.latitude,
      longitude: coordEval.longitude,
      distanceFromArpKm: coordEval.distanceFromArpKm,
      isWithinOperationalRadius: coordEval.isWithinRadius,
      maxRadiusAllowedKm: coordEval.maxRadiusAllowedKm,
      bearingDegree: coordEval.bearingDegree,
      cardinalDirection: coordEval.cardinalDirection,
      verifiedAt: new Date().toISOString(),
      confirmedOutsideReason: !coordEval.isWithinRadius ? confirmedOutsideReason : undefined
    } : undefined,
    ...(patrolTrack ? { patrolTrack } : {}),
    zoneConfigVersion: initialData?.zoneConfigVersion || zoneConfig.version,
    zoneConfigSnapshot: effectiveZones,
    zoneEntries: isEditingLegacyWithoutZoneData ? undefined : zoneEntries,
    zoneFindings: isEditingLegacyWithoutZoneData ? undefined : zoneFindings,
    temuanSatwa: syncedSpeciesSummary.temuanSatwa,
    totalPopulasiTeramati: syncedSpeciesSummary.totalPopulasiTeramati,
    kondisiVegetasi,
    kondisiDrainase,
    potensiAttractant,
    habitatManagement,
    areaPerhatian,
    nonLethal: {
      mobileDispersal,
      auditoryDeterrent,
      visualDeterrent,
      monitoringFlyway
    },
    selectiveLethal: {
      items: lethalItems,
      totalLethal
    },
    kesimpulan: kesimpulanList.map((k) => k.trim()).filter(Boolean),
    mitigasi: mitigasiList.map((m) => m.trim()).filter(Boolean),
    ...(aiGeneratedReport ? { aiGeneratedReport } : {}),
    keteranganDokumentasi,
    fotos,
    signatures: initialData?.signatures,
    validatedBy: initialData?.validatedBy,
    validatedByNip: initialData?.validatedByNip,
    validatedAt: initialData?.validatedAt,
    reportStatusCode: currentStatusCode,
    ...(initialData?.revisionNumber ? { revisionNumber: initialData.revisionNumber } : {}),
    ...(initialData?.alasanRevisi ? { alasanRevisi: initialData.alasanRevisi } : {}),
    ...(initialData?.revisionHistory ? { revisionHistory: initialData.revisionHistory } : {})
  };

  const worAudit = useMemo(
    () => auditWorCompletenessAndConsistency(currentReport),
    [currentReport]
  );

  const handleGenerateAiWor = async () => {
    setIsGeneratingAi(true);
    setAiError(null);
    try {
      const result = await requestAiWorGeneration({ report: currentReport });
      setAiGeneratedReport(result);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Layanan AI Generator WOR belum dapat diakses saat ini.'
      );
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const [isLastSavedDraft, setIsLastSavedDraft] = useState<boolean>(false);
  const [hasAutoDraft, setHasAutoDraft] = useState<boolean>(false);
  const [autoDraftTimestamp, setAutoDraftTimestamp] = useState<string>('');
  const [outsideReasonError, setOutsideReasonError] = useState<string | null>(null);

  // Check for auto-saved draft in localStorage on mount (scoped per user UID)
  useEffect(() => {
    if (!initialData) {
      try {
        const raw = localStorage.getItem(draftStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && (parsed.hariTanggal || parsed.rutePatroli || (parsed.podList && parsed.podList.some((p: string) => p.trim() !== '')))) {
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
        if (d.waktuPatroli) setWaktuPatroli(d.waktuPatroli);
        if (d.durasi) setDurasi(d.durasi);
        if (d.pleton) setPleton(d.pleton);
        if (d.dinas) setDinas(d.dinas);
        if (d.periodePatroli) setPeriodePatroli(d.periodePatroli);
        if (d.kendaraanId) setKendaraanId(d.kendaraanId);
        if (d.kendaraanKode) setKendaraanKode(d.kendaraanKode);
        if (d.kendaraanPlat) setKendaraanPlat(d.kendaraanPlat);
        if (d.podList && Array.isArray(d.podList)) setPodList(d.podList);
        if (d.cuaca) setCuaca(d.cuaca);
        if (d.suhu) setSuhu(d.suhu);
        if (d.arahAngin) setArahAngin(d.arahAngin);
        if (d.variasiArahAngin) setVariasiArahAngin(d.variasiArahAngin);
        if (d.kecepatanAngin) setKecepatanAngin(d.kecepatanAngin);
        if (d.visibilitas) setVisibilitas(d.visibilitas);
        if (d.awan) setAwan(d.awan);
        if (d.fenomenaCuaca) setFenomenaCuaca(d.fenomenaCuaca);
        if (d.sumberCuaca) setSumberCuaca(d.sumberCuaca);
        if (d.jamMetar) setJamMetar(d.jamMetar);
        if (d.sapaanWhatsApp) setSapaanWhatsApp(d.sapaanWhatsApp);
        if (d.situasiOperasional) setSituasiOperasional(d.situasiOperasional);
        if (d.rutePatroli) setRutePatroli(d.rutePatroli);
        if (Array.isArray(d.ruteZonaIds)) setRuteZonaIds(d.ruteZonaIds);
        if (d.gridLocation) setGridLocation(d.gridLocation);
        if (d.whmpZoneId) setWhmpZoneId(d.whmpZoneId);
        if (d.patrolTrack) setPatrolTrack(d.patrolTrack);
        if (d.patrolLatitude) setPatrolLatitude(d.patrolLatitude);
        if (d.patrolLongitude) setPatrolLongitude(d.patrolLongitude);
        if (Array.isArray(d.zoneEntries)) setZoneEntries(d.zoneEntries);
        if (Array.isArray(d.zoneFindings)) setZoneFindings(d.zoneFindings);
        if (d.temuanSatwa || d.observations) setTemuanSatwa(d.temuanSatwa || d.observations);
        if (d.kondisiVegetasi) setKondisiVegetasi(d.kondisiVegetasi);
        if (d.kondisiDrainase) setKondisiDrainase(d.kondisiDrainase);
        if (d.potensiAttractant) setPotensiAttractant(d.potensiAttractant);
        if (d.habitatManagement) setHabitatManagement(d.habitatManagement);
        if (d.areaPerhatian) setAreaPerhatian(d.areaPerhatian);
        if (d.mobileDispersal) setMobileDispersal(d.mobileDispersal);
        if (d.auditoryDeterrent) setAuditoryDeterrent(d.auditoryDeterrent);
        if (d.visualDeterrent) setVisualDeterrent(d.visualDeterrent);
        if (d.monitoringFlyway) setMonitoringFlyway(d.monitoringFlyway);
        if (d.lethalItems) setLethalItems(d.lethalItems);
        if (d.kesimpulanList) setKesimpulanList(d.kesimpulanList);
        if (d.mitigasiList) setMitigasiList(d.mitigasiList);
        if (d.keteranganDokumentasi) setKeteranganDokumentasi(d.keteranganDokumentasi);
        if (d.fotos) setFotos(d.fotos);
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
          if (
            hariTanggal ||
            rutePatroli ||
            zoneFindings.length > 0 ||
            zoneEntries.some((e) => e.status !== 'belum') ||
            (podList.length > 0 && podList[0].trim() !== '')
          ) {
            const draftData = {
              hariTanggal,
              waktuPatroli,
              durasi,
              pleton,
              dinas,
              periodePatroli,
              kendaraanId,
              kendaraanKode,
              kendaraanPlat,
              podList,
              cuaca,
              suhu,
              arahAngin,
              variasiArahAngin,
              kecepatanAngin,
              visibilitas,
              awan,
              fenomenaCuaca,
              sumberCuaca,
              jamMetar,
              sapaanWhatsApp,
              situasiOperasional,
              rutePatroli,
              ruteZonaIds,
              gridLocation,
              whmpZoneId,
              patrolTrack,
              patrolLatitude,
              patrolLongitude,
              zoneEntries,
              zoneFindings,
              temuanSatwa,
              kondisiVegetasi,
              kondisiDrainase,
              potensiAttractant,
              habitatManagement,
              areaPerhatian,
              mobileDispersal,
              auditoryDeterrent,
              visualDeterrent,
              monitoringFlyway,
              lethalItems,
              kesimpulanList,
              mitigasiList,
              keteranganDokumentasi,
              fotos,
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
    waktuPatroli,
    durasi,
    pleton,
    dinas,
    periodePatroli,
    kendaraanId,
    kendaraanKode,
    kendaraanPlat,
    podList,
    cuaca,
    suhu,
    arahAngin,
    variasiArahAngin,
    kecepatanAngin,
    visibilitas,
    awan,
    fenomenaCuaca,
    sumberCuaca,
    jamMetar,
    sapaanWhatsApp,
    situasiOperasional,
    rutePatroli,
    ruteZonaIds,
    gridLocation,
    patrolLatitude,
    patrolLongitude,
    zoneEntries,
    zoneFindings,
    temuanSatwa,
    kondisiVegetasi,
    kondisiDrainase,
    potensiAttractant,
    habitatManagement,
    areaPerhatian,
    mobileDispersal,
    auditoryDeterrent,
    visualDeterrent,
    monitoringFlyway,
    lethalItems,
    kesimpulanList,
    mitigasiList,
    keteranganDokumentasi,
    fotos,
    patrolTrack
  ]);

  const handleGenerateDraftConclusionMitigation = () => {
    const draft = generateWorConclusionAndMitigationDraft({
      zones: effectiveZones,
      entries: zoneEntries,
      findings: zoneFindings,
      cuaca,
      fenomenaCuaca,
      situasiOperasional,
      habitat: {
        kondisiVegetasi,
        kondisiDrainase,
        potensiAttractant,
        habitatManagement,
        areaPerhatian
      },
      nonLethal: {
        mobileDispersal,
        auditoryDeterrent,
        visualDeterrent,
        monitoringFlyway
      },
      lethalItems
    });
    setKesimpulanList(draft.kesimpulan.length > 0 ? draft.kesimpulan : ['']);
    setMitigasiList(draft.mitigasi.length > 0 ? draft.mitigasi : ['']);
  };

  const executeSave = async (asDraft: boolean = false) => {
    if (isSaving) return;
    setSaveError(null);
    setSavedSuccess(false);
    setIsSaving(true);
    try {
      let resolvedReportNumber = reportNumber;
      if (!asDraft && (!isEditMode || initialData?.isDraft)) {
        resolvedReportNumber = await allocateSequentialReportNumber(
          'WOR',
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
            editorName: currentUser?.fullName || user?.fullName || user?.email || 'Petugas WHU',
            editorEmail: user?.email,
            editorRole: user?.role,
            changes: computeReportRevisionDiff(initialData, currentReport, [
              { key: 'hariTanggal', label: 'Tanggal Patroli' },
              { key: 'rutePatroli', label: 'Rute Patroli' },
              { key: 'totalPopulasiTeramati', label: 'Total Populasi Teramati' },
              { key: 'kesimpulan', label: 'Kesimpulan Patroli' },
              { key: 'mitigasi', label: 'Mitigasi Lapangan' }
            ])
          })
        : {};

      const coordinatesData = coordEval.isValidCoordinate ? {
        latitude: coordEval.latitude,
        longitude: coordEval.longitude,
        distanceFromArpKm: coordEval.distanceFromArpKm,
        isWithinOperationalRadius: coordEval.isWithinRadius,
        maxRadiusAllowedKm: coordEval.maxRadiusAllowedKm,
        bearingDegree: coordEval.bearingDegree,
        cardinalDirection: coordEval.cardinalDirection,
        verifiedAt: new Date().toISOString(),
        confirmedOutsideReason: !coordEval.isWithinRadius ? confirmedOutsideReason : undefined
      } : undefined;

      const nextStatusCode: 'DRAFT' | 'PENDING_VERIFICATION' | 'VALIDATED' = asDraft
        ? 'DRAFT'
        : initialData?.reportStatusCode === 'VALIDATED'
        ? 'VALIDATED'
        : 'PENDING_VERIFICATION';

      const matchedWhmp = WHMP_ZONES.find(z => z.id === whmpZoneId);
      const finalReport: PatrolReport = {
        ...currentReport,
        ...revisionFields,
        id: initialData?.id || `patrol-${Date.now()}`,
        reportNumber: resolvedReportNumber,
        createdAt,
        updatedAt: new Date().toISOString(),
        isDraft: asDraft,
        reportStatusCode: nextStatusCode,
        draftSavedAt: asDraft ? new Date().toISOString() : undefined,
        coordinates: coordinatesData,
        whmpZoneId: whmpZoneId || undefined,
        whmpZoneName: matchedWhmp?.name,
        whmpZoneIsCritical: matchedWhmp?.isCritical,
        keteranganDokumentasi,
        fotos,
        pod: cleanedPodList
      };
      const result = await onSaveReport(finalReport);
      if (result === false) {
        setSaveError('Laporan WOR gagal disimpan ke server. Periksa kelengkapan data, ukuran foto, atau izin akun Anda lalu coba lagi.');
        formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      setZoneValidationErrors([]);
      setSubmitValidationErrors([]);
      setIsLastSavedDraft(asDraft);
      setSavedSuccess(true);
      setShowOutsideRadiusWarningModal(false);
      try {
        localStorage.removeItem(draftStorageKey);
      } catch {}
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan laporan WOR.');
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveDraft = () => {
    setSubmitValidationErrors([]);
    setZoneValidationErrors([]);
    void executeSave(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();

    const missingFields: string[] = [];
    if (!hariTanggal.trim()) missingFields.push('Hari / Tanggal Patroli wajib diisi.');
    if (!waktuPatroli.trim()) missingFields.push('Waktu Patroli (jam mulai – selesai) wajib diisi.');
    if (!dinas) missingFields.push('Dinas (Pagi / Malam) wajib dipilih.');
    if (!pleton) missingFields.push('Pleton wajib dipilih.');
    if (!kendaraanKode.trim() && !kendaraanId.trim()) missingFields.push('Kendaraan Patroli (BST 1 / BST 2) wajib dipilih.');
    if (cleanedPodList.length === 0) missingFields.push('Person on Duty (POD) minimal 1 petugas wajib diisi.');
    if (!rutePatroli.trim()) missingFields.push('Deskripsi Rute Patroli wajib diisi.');
    if (kesimpulanList.map((k) => k.trim()).filter(Boolean).length === 0) {
      missingFields.push('Kesimpulan minimal 1 poin wajib diisi.');
    }
    if (mitigasiList.map((m) => m.trim()).filter(Boolean).length === 0) {
      missingFields.push('Mitigasi minimal 1 poin wajib diisi.');
    }
    if (isValidatedRevisionRequired && alasanRevisi.trim().length < 5) {
      missingFields.push('Alasan Revisi Formal wajib diisi (minimal 5 karakter) karena laporan WOR ini sudah berstatus VALIDATED.');
    }

    let zoneErrors: ZoneValidationError[] = [];
    if (!isEditingLegacyWithoutZoneData) {
      const validation = validatePatrolZonesForFinalization(effectiveZones, zoneEntries, zoneFindings, lang);
      if (!validation.isValid) {
        zoneErrors = validation.errors;
        setZoneValidationErrors(validation.errors);
      }
    }

    if (missingFields.length > 0 || zoneErrors.length > 0) {
      setSubmitValidationErrors(missingFields);
      if (missingFields.length > 0) {
        formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        sectionIIIRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }

    setSubmitValidationErrors([]);

    // Jika koordinat berada di luar radius operasional dan belum diisi justifikasi alasan luar perimeter
    if (coordEval.isValidCoordinate && !coordEval.isWithinRadius && !confirmedOutsideReason.trim()) {
      setShowOutsideRadiusWarningModal(true);
      return;
    }
    void executeSave(false);
  };

  return (
    <form
      ref={formTopRef}
      noValidate
      onSubmit={handleSave}
      className="max-w-4xl mx-auto bg-white rounded-xl border border-slate-200 shadow-sm p-4 sm:p-8 text-slate-800 space-y-6 sm:space-y-8"
    >
      {/* Official Header */}
      <div className="border-b border-slate-200 pb-5">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <div>
            <span className="text-xs font-bold text-sky-800 uppercase tracking-widest">
              {t('forms.patrol.orgBanner')}
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 mt-0.5 uppercase">
              {isEditMode ? t('forms.patrol.titleEdit') : t('forms.patrol.titleCreate')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('forms.patrol.subtitle')}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-center sm:justify-end">
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSaveDraft}
              className="px-3.5 py-2 min-h-[44px] bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer disabled:opacity-50"
              title={t('forms.shared.saveDraftTooltip')}
            >
              <Bookmark className="w-4 h-4 fill-current" />
              <span>{isSaving ? 'Menyimpan...' : t('forms.shared.saveDraftBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() => exportPatrolPDF(currentReport, currentReport.reportNumber, currentReport.createdAt, lang, masterConfig)}
              className="px-3 py-2 min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
              title={t('forms.shared.pdfOfficialTooltip')}
            >
              <Download className="w-3.5 h-3.5 text-rose-600" />
              <span>{t('forms.shared.pdfBtn')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Cloud Save Error Banner */}
      {saveError && (
        <div className="p-4 rounded-xl bg-rose-50 border-2 border-rose-500 text-rose-950 flex items-start gap-2.5 text-xs sm:text-sm font-semibold">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Validation Summary Banner on Submit */}
      {(submitValidationErrors.length > 0 || zoneValidationErrors.length > 0) && (
        <div className="p-4 rounded-xl bg-rose-50 border-2 border-rose-400 text-rose-950 space-y-2">
          <div className="flex items-center gap-2 font-extrabold text-sm text-rose-900">
            <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0" />
            <span>
              Pengajuan laporan belum dapat dilakukan. Lengkapi {submitValidationErrors.length + zoneValidationErrors.length} bagian wajib berikut (atau gunakan &quot;Simpan Draf&quot;):
            </span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm font-medium">
            {submitValidationErrors.map((err, i) => (
              <li key={`f-${i}`}>{err}</li>
            ))}
            {zoneValidationErrors.map((err, i) => (
              <li key={`z-${i}`}>{err.message}</li>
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
                  formType: 'WOR',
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

      {/* Draft Mode Alert Banner (when opened from History) */}
      {initialData?.isDraft && (
        <div className="p-4 rounded-xl bg-amber-500/15 border-2 border-amber-400 text-amber-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-amber-600 text-white rounded-lg shrink-0">
              <Bookmark className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm text-slate-900">{t('forms.patrol.draftEditTitle')}</span>
                <span className="px-2 py-0.5 bg-amber-200 text-amber-900 font-mono font-bold rounded text-[11px] border border-amber-300">
                  DRAFT • {initialData.reportNumber}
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

      {/* Edit Mode Alert Banner (for published reports) */}
      {isEditMode && initialData && !initialData.isDraft && (
        <div className="p-4 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-amber-500 text-white rounded-lg shrink-0">
              <Edit3 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm text-slate-900">{t('forms.patrol.docEditTitle')}</span>
                <span className="px-2 py-0.5 bg-amber-200 text-amber-900 font-mono font-bold rounded text-[11px] border border-amber-300">
                  {initialData.reportNumber}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                {t('forms.patrol.docEditDesc')}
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
              {isEditMode ? t('forms.patrol.savedBannerEdit') : t('forms.patrol.savedBannerNew')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenBroadcast(currentReport)}
            className="px-3 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            {t('forms.shared.sendBroadcastWa')}
          </button>
        </div>
      )}

      {/* Nomor Dokumen Resmi & Urutan Kronologis */}
      <div className="bg-sky-50/80 border border-sky-200 rounded-xl p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-700">{t('forms.shared.docNumberPdfLabel')}</span>
          <span className="font-mono font-bold text-sky-900 bg-white px-2.5 py-1 rounded-md border border-sky-300 shadow-2xs">
            {reportNumber}
          </span>
        </div>
        <span className="text-[11px] text-slate-500">
          {t('forms.shared.autoNumberingHint', { time: formatReportCreationTime(createdAt, lang) })}
        </span>
      </div>

      {/* I. DATA KEGIATAN */}
      <div className="space-y-4">
        <div className="bg-slate-100 px-3 py-1.5 rounded text-sm font-bold text-slate-800 border-l-4 border-sky-600">
          {t('forms.patrol.sec1Title')}
        </div>

        {/* Kalender & Waktu Patroli */}
        <DateTimeCalendarPicker
          hariTanggal={hariTanggal}
          onHariTanggalChange={setHariTanggal}
          mode="range"
          waktuPatroli={waktuPatroli}
          onWaktuPatroliChange={setWaktuPatroli}
          durasi={durasi}
          onDurasiChange={setDurasi}
          accentColor="sky"
        />

        {/* Saran Jadwal Roster (Opsional - hanya diterapkan bila diklik) */}
        <div className="bg-sky-50/80 border border-sky-200 rounded-lg p-3 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
          <div className="flex items-center space-x-2">
            <div className="p-1.5 bg-sky-600 text-white rounded-md shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sky-950">Saran Jadwal Roster:</span>
                <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-sky-100 text-sky-800 border border-sky-300">
                  {getDomainLabel('platoon', calculatedRoster.pleton, lang)}
                </span>
                <span className="text-slate-600">
                  • {getShiftDisplay(calculatedRoster.dinas, lang)}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Tidak diisi otomatis — klik tombol di samping jika ingin menerapkan pleton, dinas, atau personel dari roster.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={handleApplyRosterSuggestion}
              className="min-h-[40px] px-3 py-1.5 bg-white hover:bg-sky-100 text-sky-800 border border-sky-300 rounded-lg font-semibold text-xs flex items-center gap-1 cursor-pointer transition shadow-2xs"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Terapkan Pleton &amp; Dinas Roster</span>
            </button>

            <button
              type="button"
              onClick={handleApplyRosterPersonnel}
              className="min-h-[40px] px-3 py-1.5 bg-sky-700 hover:bg-sky-800 text-white rounded-lg font-semibold text-xs flex items-center gap-1 cursor-pointer transition shadow-2xs"
              title={t('forms.patrol.applyRosterPersonnelTooltip')}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{t('forms.patrol.applyRosterPersonnelBtn')}</span>
            </button>

            {onOpenDutyRoster && (
              <button
                type="button"
                onClick={onOpenDutyRoster}
                className="min-h-[40px] px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg font-semibold text-xs flex items-center gap-1 cursor-pointer transition"
                title={t('forms.shared.dutyRosterTooltip')}
              >
                <Calendar className="w-3.5 h-3.5 text-sky-600" />
                <span>{t('forms.shared.dutyRosterBtn')}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {t('forms.shared.platoonLabel')} <span className="text-rose-600">*</span>
            </label>
            <select
              value={pleton}
              onChange={e => setPleton(e.target.value as Pleton | '')}
              className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 bg-white text-sm"
            >
              <option value="">-- Pilih Pleton --</option>
              {masterPlatoonNames.map((pName) => (
                <option key={pName} value={pName}>
                  {getDomainLabel('platoon', pName, lang)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {t('forms.shared.shiftLabel')} <span className="text-rose-600">*</span>
            </label>
            <select
              value={dinas}
              onChange={e => setDinas(e.target.value as Dinas | '')}
              className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 bg-white text-sm"
            >
              <option value="">-- Pilih Dinas --</option>
              <option value="Dinas Pagi (08:00 - 20:00)">{getShiftDisplay('Dinas Pagi (08:00 - 20:00)', lang)}</option>
              <option value="Dinas Malam (20:00 - 08:00)">{getShiftDisplay('Dinas Malam (20:00 - 08:00)', lang)}</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Periode Patroli (Awal / Akhir)
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['Awal', 'Akhir'] as const).map((per) => {
                const active = periodePatroli === per;
                return (
                  <button
                    key={per}
                    type="button"
                    onClick={() => setPeriodePatroli(active ? '' : per)}
                    className={`min-h-[44px] px-3 py-2 rounded-lg border text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                      active
                        ? 'bg-sky-700 text-white border-sky-800 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-sky-50'
                    }`}
                  >
                    {per === 'Awal' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                    <span>Patroli {per}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Kendaraan Patroli <span className="text-rose-600">*</span>
            </label>
            <select
              value={kendaraanId}
              onChange={(e) => {
                const vId = e.target.value;
                setKendaraanId(vId);
                const found = masterVehicles.find((v) => v.id === vId);
                if (found) {
                  setKendaraanKode(found.kode);
                  setKendaraanPlat(found.platNomor);
                } else {
                  setKendaraanKode('');
                  setKendaraanPlat('');
                }
              }}
              className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 bg-white text-sm"
            >
              <option value="">-- Pilih Kendaraan Patroli --</option>
              {masterVehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.kode} ({v.platNomor}){v.merkTipe ? ` — ${v.merkTipe}` : ''}
                </option>
              ))}
              {kendaraanId && !masterVehicles.some((v) => v.id === kendaraanId) && kendaraanKode && (
                <option value={kendaraanId}>
                  {kendaraanKode} {kendaraanPlat ? `(${kendaraanPlat})` : ''}
                </option>
              )}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">{t('forms.patrol.opsSituationLabel')}</label>
            <input
              type="text"
              value={situasiOperasional}
              onChange={e => setSituasiOperasional(e.target.value)}
              placeholder={t('forms.patrol.opsSituationPlaceholder')}
              className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 text-sm"
            />
          </div>
        </div>

        {/* Informasi Cuaca Lengkap + METAR Sync */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wide text-slate-800">
              Informasi Cuaca (Lapangan &amp; METAR WIII)
            </span>
          </div>

          <LiveMetarFormSyncBar
            accentTone="sky"
            isEditMode={isEditMode}
            onApplyWeather={(s) => {
              setCuaca(s.cuaca);
              if (s.suhu) setSuhu(s.suhu);
              if (s.arahAngin) setArahAngin(s.arahAngin);
              if (s.variasiArahAngin) setVariasiArahAngin(s.variasiArahAngin);
              if (s.kecepatanAngin) setKecepatanAngin(s.kecepatanAngin);
              if (s.visibilityText) setVisibilitas(s.visibilityText);
              if (s.awan) setAwan(s.awan);
              if (s.fenomenaCuaca) setFenomenaCuaca(s.fenomenaCuaca);
              if (s.sourceLabel) setSumberCuaca(s.sourceLabel);
              if (s.jamMetar) setJamMetar(s.jamMetar);
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Kondisi Cuaca</label>
              <select
                value={cuaca}
                onChange={e => setCuaca(e.target.value as Cuaca | '')}
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 bg-white text-sm"
              >
                <option value="">-- Pilih Cuaca --</option>
                <option value="Cerah">{getDomainLabel('weather', 'Cerah', lang)}</option>
                <option value="Berawan">{getDomainLabel('weather', 'Berawan', lang)}</option>
                <option value="Hujan Ringan">{getDomainLabel('weather', 'Hujan Ringan', lang)}</option>
                <option value="Hujan Lebat">{getDomainLabel('weather', 'Hujan Lebat', lang)}</option>
                <option value="Berkabut">{getDomainLabel('weather', 'Berkabut', lang)}</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Suhu (°C)</label>
              <input
                type="text"
                value={suhu}
                onChange={e => setSuhu(e.target.value)}
                placeholder="mis. 29°C"
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 bg-white text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Visibilitas</label>
              <input
                type="text"
                value={visibilitas}
                onChange={e => setVisibilitas(e.target.value)}
                placeholder="mis. 10 km / >= 10 km"
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 bg-white text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Arah Angin</label>
              <input
                type="text"
                value={arahAngin}
                onChange={e => setArahAngin(e.target.value)}
                placeholder="mis. 140° / VRB"
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 bg-white text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Variasi Arah Angin</label>
              <input
                type="text"
                value={variasiArahAngin}
                onChange={e => setVariasiArahAngin(e.target.value)}
                placeholder="mis. 100° - 180° / Tidak ada"
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 bg-white text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Kecepatan Angin</label>
              <input
                type="text"
                value={kecepatanAngin}
                onChange={e => setKecepatanAngin(e.target.value)}
                placeholder="mis. 8 kt"
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 bg-white text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Awan (Cloud Cover)</label>
              <input
                type="text"
                value={awan}
                onChange={e => setAwan(e.target.value)}
                placeholder="mis. FEW 1800ft / SCT"
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 bg-white text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Fenomena Cuaca</label>
              <input
                type="text"
                value={fenomenaCuaca}
                onChange={e => setFenomenaCuaca(e.target.value)}
                placeholder="mis. NSW / RA / TS / HZ"
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 bg-white text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Sumber</label>
                <input
                  type="text"
                  value={sumberCuaca}
                  onChange={e => setSumberCuaca(e.target.value)}
                  placeholder="mis. METAR WIII"
                  className="w-full min-h-[44px] px-2.5 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 bg-white text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Jam METAR</label>
                <input
                  type="text"
                  value={jamMetar}
                  onChange={e => setJamMetar(e.target.value)}
                  placeholder="mis. 07:00 UTC"
                  className="w-full min-h-[44px] px-2.5 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 bg-white text-sm"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Sapaan WhatsApp (Opsional, dapat diedit) */}
        <div className="p-3 bg-emerald-50/70 rounded-lg border border-emerald-200 text-xs">
          <label className="block font-semibold text-emerald-950 mb-1">
            Sapaan Pembuka WhatsApp <span className="font-normal text-emerald-800">(opsional, dapat diedit)</span>
          </label>
          <input
            type="text"
            value={sapaanWhatsApp}
            onChange={(e) => setSapaanWhatsApp(e.target.value)}
            placeholder="mis. Selamat pagi Bapak/Ibu Pimpinan dan Rekan-rekan,"
            className="w-full min-h-[44px] px-3 py-2 border border-emerald-300 rounded-lg bg-white text-sm text-slate-900"
          />
        </div>

        {/* Nama Pelapor Pelaksana / Person on Duty (POD) */}
        <div className="mt-3 p-3.5 bg-sky-50/60 rounded-lg border border-sky-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
            <label className="block font-semibold text-slate-800 text-xs">
              Person on Duty (POD) — Nama &amp; NIP <span className="text-rose-600">*</span>
            </label>
            <div className="flex items-center gap-2 flex-wrap">
              {user && (
                <button
                  type="button"
                  onClick={handleFillPodFromAccount}
                  className="min-h-[36px] px-2.5 py-1 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                >
                  <Plus className="w-3 h-3" />
                  <span>
                    Isi dari Akun Saya ({user.fullName}{user.nip ? ` - NIP ${user.nip}` : ''})
                  </span>
                </button>
              )}
            </div>
          </div>
          <div className="space-y-2">
            {podList.map((pod, idx) => (
              <div key={idx} className="flex items-center space-x-2">
                <span className="text-xs text-sky-700 font-bold w-5 text-right font-mono">{idx + 1}.</span>
                <input
                  type="text"
                  value={pod}
                  onChange={e => {
                    const next = [...podList];
                    next[idx] = e.target.value;
                    setPodList(next);
                  }}
                  placeholder="Nama Lengkap (NIP), mis. Nurjaya (20242880)"
                  className="flex-1 min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 bg-white shadow-2xs"
                />
                {podList.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPodList(podList.filter((_, i) => i !== idx))}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 cursor-pointer"
                    title={t('forms.patrol.removeOfficerTitle')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
            <div className="flex items-center justify-between pt-1 flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPodList([...podList, ''])}
                className="min-h-[40px] text-xs text-sky-700 hover:text-sky-800 font-semibold flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-100/70 hover:bg-sky-100 cursor-pointer transition"
              >
                <Plus className="w-3.5 h-3.5" /> {t('forms.patrol.addOfficerBtn')}
              </button>
              <button
                type="button"
                onClick={handleApplyRosterPersonnel}
                className="min-h-[40px] px-2.5 py-1.5 text-xs text-slate-600 hover:text-sky-700 font-medium flex items-center gap-1 cursor-pointer transition"
              >
                <RotateCcw className="w-3 h-3" /> {t('forms.patrol.loadAllPlatoonBtn', { platoon: getDomainLabel('platoon', calculatedRoster.pleton, lang) })}
              </button>
            </div>

            {/* Quick Chips from Data Master Personel */}
            {masterPersonnel.length > 0 && (
              <div className="pt-2 mt-1 border-t border-sky-200/60 flex items-center gap-1.5 flex-wrap text-xs">
                <span className="text-[11px] font-semibold text-sky-900">Pilih Cepat Personel Master:</span>
                {masterPersonnel
                  .filter((p) => !pleton || p.pleton === pleton || podList.some((x) => x.includes(p.nama)))
                  .slice(0, 14)
                  .map((p, pIdx) => {
                    const label = p.nik ? `${p.nama} (${p.nik})` : p.nama;
                    const isSelected = podList.includes(label);
                    return (
                      <button
                        key={p.id || p.nik || `master-pers-${pIdx}`}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            const remaining = podList.filter(item => item !== label);
                            setPodList(remaining.length > 0 ? remaining : ['']);
                          } else {
                            if (podList.length === 1 && podList[0].trim() === '') {
                              setPodList([label]);
                            } else {
                              setPodList([...podList, label]);
                            }
                          }
                        }}
                        className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer border flex items-center gap-1 ${
                          isSelected 
                            ? 'bg-sky-700 text-white border-sky-800' 
                            : 'bg-white hover:bg-sky-100 text-sky-800 border-sky-300 shadow-2xs'
                        }`}
                      >
                        {isSelected ? <CheckCircle2 className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                        <span>{p.nama}</span>
                      </button>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* II. RUTE PATROLI */}
      <div className="space-y-3">
        <div className="bg-slate-100 px-3 py-1.5 rounded text-sm font-bold text-slate-800 border-l-4 border-sky-600 flex items-center justify-between">
          <span>{t('forms.patrol.sec2Title')}</span>
          <span className="text-xs text-sky-700 font-mono">
            {t('forms.patrol.zoneConfigTag', { version: currentReport.zoneConfigVersion || zoneConfig.version })}
          </span>
        </div>

        {/* Pelacak GPS Live Bergaya Strava (Google Maps) */}
        <StravaPatrolTracker
          initialTrack={patrolTrack}
          onTrackChange={setPatrolTrack}
          onStartPatrol={({ timestampMs, lat, lng }) => {
            if (!hariTanggal.trim()) {
              setHariTanggal(formatLocalDateYMD(timestampMs));
            }
            if (!waktuPatroli.trim()) {
              setWaktuPatroli(`${formatTimeHHMM(timestampMs)} - `);
            }
            if (lat !== undefined && lng !== undefined) {
              setPatrolLatitude(lat.toFixed(5));
              setPatrolLongitude(lng.toFixed(5));
            }
          }}
          onPositionSample={({ lat, lng }) => {
            setPatrolLatitude(lat.toFixed(5));
            setPatrolLongitude(lng.toFixed(5));
          }}
          onFinishPatrol={(completedTrack, suggestedNote, detectedZoneIds) => {
            setPatrolTrack(completedTrack);
            if (completedTrack.startedAt && completedTrack.endedAt) {
              const startStr = formatTimeHHMM(new Date(completedTrack.startedAt).getTime());
              const endStr = formatTimeHHMM(new Date(completedTrack.endedAt).getTime());
              if (startStr && endStr) {
                setWaktuPatroli(`${startStr} - ${endStr}`);
              }
            }
            if (completedTrack.durationSeconds > 0) {
              setDurasi(formatShortDurationLabel(completedTrack.durationSeconds, lang));
            }
            setRutePatroli((prev) => {
              const cleaned = prev
                .split('\n')
                .filter((line) => !line.trim().startsWith('[GPS Track]'))
                .join('\n')
                .trim();
              return cleaned ? `${cleaned}\n${suggestedNote}` : suggestedNote;
            });
            if (detectedZoneIds.length > 0) {
              setRuteZonaIds((prev) =>
                Array.from(new Set([...prev, ...detectedZoneIds])).sort((a, b) => a - b)
              );
            }
          }}
          onApplyRouteNote={(note, detectedZoneIds) => {
            setRutePatroli((prev) => {
              const cleaned = prev
                .split('\n')
                .filter((line) => !line.trim().startsWith('[GPS Track]'))
                .join('\n')
                .trim();
              return cleaned ? `${cleaned}\n${note}` : note;
            });
            if (detectedZoneIds.length > 0) {
              setRuteZonaIds((prev) =>
                Array.from(new Set([...prev, ...detectedZoneIds])).sort((a, b) => a - b)
              );
            }
          }}
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 text-xs mb-1">{t('forms.patrol.routeDescLabel')}</label>
            <textarea
              rows={2}
              value={rutePatroli}
              onChange={e => setRutePatroli(e.target.value)}
              placeholder={t('forms.patrol.routeDescPlaceholder')}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-sky-500"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 text-xs mb-1">{t('forms.patrol.gridFocusLabel')}</label>
            <div className="flex space-x-1.5">
              <input
                type="text"
                value={gridLocation}
                onChange={e => setGridLocation(e.target.value)}
                placeholder="e.g. Grid E7"
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-sky-500 font-mono font-bold text-sky-900"
              />
              <select
                onChange={e => {
                  const val = e.target.value;
                  setGridLocation(val);
                  const matched = AIRPORT_COORDINATE_PRESETS.find(p => p.grid === val);
                  if (matched) {
                    setPatrolLatitude(matched.latitude.toFixed(5));
                    setPatrolLongitude(matched.longitude.toFixed(5));
                  }
                }}
                className="px-2 py-1 text-xs border border-slate-300 rounded bg-slate-50 font-mono"
                defaultValue=""
              >
                <option value="" disabled>{t('forms.shared.gridChooseOpt')}</option>
                <option value="Grid E7">Grid E7 (RWY 1 Infield)</option>
                <option value="Grid C8">Grid C8 (RWY 2 / TWY C3)</option>
                <option value="Grid A7">Grid A7 (RWY 3 Central)</option>
                <option value="Grid G12">Grid G12 (Threshold 25L)</option>
                <option value="Grid B3">Grid B3 (Threshold 07L)</option>
                <option value="Grid D2">Grid D2 (Kolam Retensi Barat)</option>
                <option value="Grid D13">Grid D13 (Water Storage Timur)</option>
              </select>
            </div>
            <p className="text-[10px] text-slate-500 mt-1">{t('forms.patrol.gridHelperText')}</p>
          </div>
        </div>

        {/* Cakupan Zona 1-6 pada Rute Patroli */}
        <div className="bg-white border border-slate-300 rounded-xl p-3.5 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-sm font-extrabold text-slate-900">
                {t('forms.patrol.routeZonesHeading')}
              </p>
              <p className="text-xs text-slate-600">
                {t('forms.patrol.routeZonesSub')}
              </p>
            </div>
            <button
              type="button"
              onClick={handleMarkUncoveredZonesNotObserved}
              className="min-h-[44px] px-3 py-2 rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Slash className="w-4 h-4 text-amber-800 shrink-0" />
              <span>{t('forms.patrol.markOutsideZonesBtn')}</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {activeZones.map((z) => {
              const checked = ruteZonaIds.includes(z.id);
              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={() =>
                    setRuteZonaIds((prev) =>
                      prev.includes(z.id)
                        ? prev.filter((id) => id !== z.id)
                        : [...prev, z.id].sort((a, b) => a - b)
                    )
                  }
                  className={`min-h-[44px] px-3 py-1.5 rounded-lg border text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                    checked
                      ? 'bg-sky-700 text-white border-sky-800'
                      : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <span>Z{z.id}</span>
                  <span className="font-medium text-xs sm:text-sm">
                    {formatZoneDisplayName(z.nama, lang).replace(/^(Zona|Zone) \d+\s*[—-]\s*/i, '')}
                  </span>
                </button>
              );
            })}
          </div>

          {routeMarkNotice && (
            <p className="text-xs font-semibold text-amber-950 bg-amber-50 border border-amber-200 px-3 py-2 rounded-lg">
              {routeMarkNotice}
            </p>
          )}
        </div>

        {/* Pemeriksaan Koordinat GPS & Validasi Radius Operasional */}
        <div className="mt-3">
          <CoordinateChecker
            latitude={patrolLatitude}
            longitude={patrolLongitude}
            onLatitudeChange={setPatrolLatitude}
            onLongitudeChange={setPatrolLongitude}
            operationalRadiusKm={operationalRadiusKm}
            onOperationalRadiusChange={setOperationalRadiusKm}
            onPresetSelect={(preset) => {
              if (preset.grid && preset.grid !== 'ARP' && !preset.grid.startsWith('Off')) {
                setGridLocation(preset.grid);
              }
            }}
            confirmedOutsideReason={confirmedOutsideReason}
            onConfirmedOutsideReasonChange={setConfirmedOutsideReason}
          />
        </div>
      </div>

      {/* III. TEMUAN SATWA LIAR (PER ZONA 1-6 & SUB-AREA) */}
      <div ref={sectionIIIRef} className="scroll-mt-20 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-sky-50 border border-sky-200 rounded-xl px-3.5 py-2.5">
          <div className="text-xs text-slate-700">
            {t('forms.shared.quickPhotoBar', { count: fotos.length, max: 5 })}
          </div>
          <button
            type="button"
            onClick={() => setQuickCameraNonce((n) => n + 1)}
            disabled={fotos.length >= 5}
            className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 disabled:text-slate-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer shrink-0"
          >
            <Camera className="w-4 h-4" />
            <span>
              {fotos.length > 0
                ? t('forms.shared.takePhotoCount', { count: fotos.length, max: 5 })
                : t('forms.takePhoto')}
            </span>
          </button>
        </div>

        {isEditingLegacyWithoutZoneData && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-sm space-y-1">
            <p className="font-extrabold">{t('forms.patrol.legacyBannerTitle')}</p>
            <p className="text-xs sm:text-sm">
              {t('forms.patrol.legacyBannerDesc', {
                speciesCount: temuanSatwa.length,
                totalCount: formatLocaleNumber(syncedSpeciesSummary.totalPopulasiTeramati, lang)
              })}
            </p>
          </div>
        )}

        <PatrolZoneObservationSection
          zones={effectiveZones}
          zoneConfigVersion={currentReport.zoneConfigVersion || zoneConfig.version}
          zoneEntries={zoneEntries}
          zoneFindings={zoneFindings}
          onChangeZoneEntries={onChangeEntriesSafe}
          onChangeZoneFindings={onChangeFindingsSafe}
          onChangeZoneState={onChangeZoneStateSafe}
          canManageZoneConfig={canManageZoneConfig}
          onOpenZoneConfigAdmin={() => setIsZoneConfigModalOpen(true)}
          validationErrors={zoneValidationErrors}
          totalLethal={totalLethal}
        />
      </div>

      {/* IV. TINDAKAN PENGENDALIAN */}
      <div className="space-y-4">
        <div className="bg-slate-100 px-3 py-1.5 rounded text-sm font-bold text-slate-800 border-l-4 border-sky-600">
          IV. TINDAKAN PENGENDALIAN
        </div>

        <div className="space-y-3">
          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
            4.1 Pengendalian Non-Lethal
          </h4>
          <div className="space-y-2 text-xs">
            <div>
              <label className="block text-slate-600 mb-0.5">• Mobile dispersal :</label>
              <input
                type="text"
                value={mobileDispersal}
                onChange={e => setMobileDispersal(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 text-sm"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-0.5">• Auditory deterrent :</label>
              <input
                type="text"
                value={auditoryDeterrent}
                onChange={e => setAuditoryDeterrent(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 text-sm"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-0.5">• Visual deterrent :</label>
              <input
                type="text"
                value={visualDeterrent}
                onChange={e => setVisualDeterrent(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 text-sm"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-0.5">• Monitoring flyway movement :</label>
              <input
                type="text"
                value={monitoringFlyway}
                onChange={e => setMonitoringFlyway(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 text-sm"
              />
            </div>
          </div>
        </div>

        {/* 4.2 Selective Lethal Control */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
              4.2 Selective Lethal Control
            </h4>
            <button
              type="button"
              onClick={handleAddLethal}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-xs text-sky-700 hover:text-sky-800 font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> {t('forms.shared.addRowBtn')}
            </button>
          </div>

          {pelumpuhanMismatch.hasMismatch && (
            <div className="p-3 rounded-xl bg-rose-50 border-2 border-rose-400 text-rose-950 text-xs sm:text-sm font-semibold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <span>
                Peringatan: Zona {pelumpuhanMismatch.zonesAffected.join(', ')} mencatat perilaku &quot;Pelumpuhan&quot; ({pelumpuhanMismatch.speciesNames.join(', ')}), namun Selective Lethal Control masih nihil. Tambahkan rincian pelumpuhan di bawah jika dilakukan.
              </span>
            </div>
          )}

          {/* Pengingat Non-Memutuskan Status Perlindungan Satwa Liar (Pustaka Regulasi) */}
          <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-950 text-xs space-y-2">
            <div className="flex items-start gap-2">
              <Scale className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1 flex-1">
                <p className="font-bold text-amber-900">
                  Pengingat Kepatuhan Konservasi (Pemeriksaan Status Satwa Dilindungi)
                </p>
                <p className="text-[11px] text-amber-900/90 leading-relaxed">
                  Sebelum melaksanakan atau mencatat tindakan <em>Selective Lethal Control</em>, pastikan status perlindungan spesies telah diperiksa pada regulasi konservasi di Pustaka Regulasi. Catatan ini bersifat pengingat informasional, bukan keputusan hukum atau otorisasi resmi.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 pl-6">
              {[
                { id: 'reg-uu-32-2024-konservasi', fallback: 'UU No. 32 Tahun 2024 (KSDA Hayati & Ekosistem)' },
                { id: 'reg-pp-7-1999-pengawetan-satwa', fallback: 'PP No. 7 Tahun 1999 (Pengawetan Tumbuhan & Satwa)' },
                { id: 'reg-permen-lhk-p106-2018-satwa-dilindungi', fallback: 'Permen LHK No. P.106/2018 (Jenis TSL Dilindungi)' }
              ].map((item) => {
                const reg = regulations.find((r) => r.id === item.id);
                const label = reg ? `${reg.nomor} (${reg.status})` : item.fallback;
                const textReady = reg?.textStatus === 'Tersedia';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenRegulationDetail?.(item.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 transition cursor-pointer"
                    title={
                      reg
                        ? `${reg.judulResmi} — Teks: ${reg.textStatus}`
                        : 'Buka dokumen terkait di Pustaka Regulasi'
                    }
                  >
                    <BookOpen className="w-3 h-3 text-amber-700" />
                    <span>{label}</span>
                    {reg && (
                      <span
                        className={`ml-0.5 px-1 rounded text-[9px] font-bold ${
                          textReady ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {textReady ? 'Teks Ada' : 'Belum Diunggah'}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            {lethalItems.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-2.5 bg-slate-50 px-3 rounded-lg border border-dashed border-slate-200">
                {t('forms.patrol.noSelectiveLethal')}
              </p>
            ) : (
              lethalItems.map((item, idx) => {
                const selectedZoneObj = activeZones.find((z) => z.id === item.zoneId);
                const subAreasForLethal = selectedZoneObj?.subAreas.filter((sa) => sa.aktif) || [];
                return (
                  <div key={item.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <input
                        type="text"
                        value={item.spesies}
                        onChange={e => {
                          const next = [...lethalItems];
                          next[idx] = { ...next[idx], spesies: e.target.value };
                          setLethalItems(next);
                        }}
                        placeholder={t('forms.patrol.lethalSpeciesPlaceholder')}
                        className="flex-1 min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          value={item.jumlah}
                          onChange={e => {
                            const next = [...lethalItems];
                            next[idx] = { ...next[idx], jumlah: Math.max(1, parseInt(e.target.value, 10) || 1) };
                            setLethalItems(next);
                          }}
                          className="w-20 min-h-[44px] px-2 py-2 border border-slate-300 rounded-lg text-center font-bold bg-white text-sm"
                        />
                        <span className="text-slate-600 font-semibold">{t('forms.shared.ekorUnit')}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveLethal(idx)}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-red-600 cursor-pointer"
                          title={t('forms.shared.deleteRowTooltip')}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={item.zoneId || ''}
                        onChange={e => {
                          const zId = Number(e.target.value) || undefined;
                          const zObj = activeZones.find((z) => z.id === zId);
                          const next = [...lethalItems];
                          next[idx] = {
                            ...next[idx],
                            zoneId: zId,
                            zoneNama: zObj?.nama,
                            subAreaId: undefined,
                            subAreaNama: undefined
                          };
                          setLethalItems(next);
                        }}
                        className="min-h-[44px] px-2.5 py-2 border border-slate-300 rounded-lg bg-white text-sm"
                      >
                        <option value="">{t('forms.patrol.chooseZoneOpt')}</option>
                        {activeZones.map((z) => (
                          <option key={z.id} value={z.id}>
                            {formatZoneDisplayName(z.nama, lang)}
                          </option>
                        ))}
                      </select>

                      <select
                        value={item.subAreaId || ''}
                        disabled={subAreasForLethal.length === 0}
                        onChange={e => {
                          const saId = e.target.value || undefined;
                          const saObj = subAreasForLethal.find((sa) => sa.id === saId);
                          const next = [...lethalItems];
                          next[idx] = {
                            ...next[idx],
                            subAreaId: saId,
                            subAreaNama: saObj?.nama
                          };
                          setLethalItems(next);
                        }}
                        className="min-h-[44px] px-2.5 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-400 text-sm"
                      >
                        <option value="">
                          {subAreasForLethal.length === 0
                            ? t('forms.patrol.noSubAreaOpt')
                            : t('forms.patrol.chooseSubAreaOpt')}
                        </option>
                        {subAreasForLethal.map((sa) => (
                          <option key={sa.id} value={sa.id}>
                            {sa.nama}
                          </option>
                        ))}
                      </select>

                      <input
                        type="text"
                        value={item.metode || ''}
                        onChange={e => {
                          const next = [...lethalItems];
                          next[idx] = { ...next[idx], metode: e.target.value };
                          setLethalItems(next);
                        }}
                        placeholder="Metode pelumpuhan (mis. Senapan Angin, Jaring)"
                        className="min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm"
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <p className="text-xs font-bold text-slate-700 text-right">
            {t('forms.patrol.totalSelectiveLethal')}{' '}
            <span className="text-slate-900">
              {formatLocaleNumber(totalLethal, lang)} {t('forms.shared.ekorUnit')}
            </span>
          </p>
        </div>
      </div>

      {/* V. PENGAWASAN HABITAT MANAGEMENT */}
      <div className="space-y-3">
        <div className="bg-slate-100 px-3 py-1.5 rounded text-sm font-bold text-slate-800 border-l-4 border-sky-600">
          V. PENGAWASAN HABITAT MANAGEMENT
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {t('forms.patrol.habVegLabel')}
            </label>
            <input
              type="text"
              value={kondisiVegetasi}
              onChange={e => setKondisiVegetasi(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 text-sm"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {t('forms.patrol.habDrainageLabel')}
            </label>
            <input
              type="text"
              value={kondisiDrainase}
              onChange={e => setKondisiDrainase(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 text-sm"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {t('forms.patrol.habAttractantLabel')}
            </label>
            <input
              type="text"
              value={potensiAttractant}
              onChange={e => setPotensiAttractant(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 text-sm"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {t('forms.patrol.habManagementLabel')}
            </label>
            <input
              type="text"
              value={habitatManagement}
              onChange={e => setHabitatManagement(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 text-sm"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {t('forms.patrol.habAttentionLabel')}
            </label>
            <input
              type="text"
              value={areaPerhatian}
              onChange={e => setAreaPerhatian(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 text-sm"
            />
          </div>
        </div>
      </div>

      {/* Auto Draft Kesimpulan & Mitigasi dari Data */}
      <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="text-xs text-slate-700">
          <p className="font-bold text-sky-950">Draf Otomatis Kesimpulan &amp; Mitigasi</p>
          <p className="text-slate-600 mt-0.5">
            Susun draf poin kesimpulan dan mitigasi langsung dari data pengamatan, pengendalian, habitat, dan cuaca yang sudah diisi. Semua poin tetap bisa diedit.
          </p>
        </div>
        <button
          type="button"
          onClick={handleGenerateDraftConclusionMitigation}
          className="min-h-[44px] px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
        >
          <Sparkles className="w-4 h-4" />
          <span>Buat Draf dari Data</span>
        </button>
      </div>

      {/* VI. KESIMPULAN */}
      <div className="space-y-3">
        <div className="flex items-center justify-between bg-slate-100 px-3 py-1.5 rounded border-l-4 border-sky-600">
          <span className="text-sm font-bold text-slate-800">
            {t('forms.patrol.sec6Title')} <span className="text-rose-600">*</span>
          </span>
          <button
            type="button"
            onClick={() => setKesimpulanList([...kesimpulanList, ''])}
            className="min-h-[36px] text-xs text-sky-700 hover:text-sky-800 font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> {t('forms.patrol.addConclusionBtn')}
          </button>
        </div>

        <div className="space-y-2">
          {kesimpulanList.map((item, idx) => (
            <div key={idx} className="flex items-start space-x-2 text-xs">
              <span className="font-bold text-slate-600 mt-3">{idx + 1}.</span>
              <input
                type="text"
                value={item}
                onChange={e => {
                  const next = [...kesimpulanList];
                  next[idx] = e.target.value;
                  setKesimpulanList(next);
                }}
                placeholder={t('forms.patrol.conclusionPlaceholder')}
                className="flex-1 min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 text-sm"
              />
              {kesimpulanList.length > 1 && (
                <button
                  type="button"
                  onClick={() => setKesimpulanList(kesimpulanList.filter((_, i) => i !== idx))}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* VII. MITIGASI */}
      <div className="space-y-3">
        <div className="flex items-center justify-between bg-slate-100 px-3 py-1.5 rounded border-l-4 border-sky-600">
          <span className="text-sm font-bold text-slate-800">
            {t('forms.patrol.sec7Title')} <span className="text-rose-600">*</span>
          </span>
          <button
            type="button"
            onClick={() => setMitigasiList([...mitigasiList, ''])}
            className="min-h-[36px] text-xs text-sky-700 hover:text-sky-800 font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> {t('forms.patrol.addMitigationBtn')}
          </button>
        </div>

        <div className="space-y-2">
          {mitigasiList.map((item, idx) => (
            <div key={idx} className="flex items-start space-x-2 text-xs">
              <span className="font-bold text-slate-600 mt-3">{idx + 1}.</span>
              <input
                type="text"
                value={item}
                onChange={e => {
                  const next = [...mitigasiList];
                  next[idx] = e.target.value;
                  setMitigasiList(next);
                }}
                placeholder={t('forms.patrol.mitigationPlaceholder')}
                className="flex-1 min-h-[44px] px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-sky-500 text-sm"
              />
              {mitigasiList.length > 1 && (
                <button
                  type="button"
                  onClick={() => setMitigasiList(mitigasiList.filter((_, i) => i !== idx))}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* VIII. DOKUMENTASI KEGIATAN & FOTO LAPANGAN (MAKSIMAL 5 FOTO) */}
      <DocumentationUpload
        photos={fotos}
        onPhotosChange={setFotos}
        keterangan={keteranganDokumentasi}
        onKeteranganChange={setKeteranganDokumentasi}
        maxPhotos={5}
        sectionNumber="VIII"
        title={t('forms.patrol.docsTitle')}
        subtitle={t('forms.patrol.docsSubtitle')}
        placeholderKeterangan={t('forms.patrol.docsPlaceholder')}
        themeColor="sky"
        captureContextLabel={t('forms.patrol.cameraContext')}
        openCameraNonce={quickCameraNonce}
      />

      {/* Audit Kelengkapan & Ringkasan AI (WOR) */}
      <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-sky-950">
            <Bot className="w-4 h-4 text-sky-700" />
            <span>Audit Kelengkapan WOR &amp; Ringkasan AI</span>
            <span
              className={`px-2 py-0.5 rounded font-bold border ${
                worAudit.statusData === 'LENGKAP'
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                  : 'bg-amber-100 text-amber-900 border-amber-300'
              }`}
            >
              {worAudit.statusData}
            </span>
            <span className="px-2 py-0.5 rounded bg-white border border-sky-200 text-sky-900 font-mono">
              Populasi Valid: {worAudit.computedTotalPopulasi ?? currentReport.totalPopulasiTeramati} ekor
            </span>
          </div>
          <button
            type="button"
            disabled={isGeneratingAi}
            onClick={handleGenerateAiWor}
            className="px-3.5 py-1.5 bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isGeneratingAi ? 'Menyusun Ringkasan WOR...' : 'Ringkasan Observasi AI (WOR)'}</span>
          </button>
        </div>

        {worAudit.missingFields.length > 0 && (
          <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-amber-950">
            <span className="font-bold">Data wajib belum lengkap ({worAudit.missingFields.length}): </span>
            {worAudit.missingFields.join(' • ')}
          </div>
        )}

        {worAudit.inconsistencyWarnings.length > 0 && (
          <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
            {worAudit.inconsistencyWarnings.map((w, i) => (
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
          <div className="bg-white border border-sky-200 rounded-lg p-3.5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-sky-800 font-semibold">
              <span>Ringkasan Resmi Observasi WOR ({aiGeneratedReport.modelUsed})</span>
              <span>{formatLocaleDateTime(aiGeneratedReport.generatedAt, lang)}</span>
            </div>
            <p className="text-slate-800 leading-relaxed">{aiGeneratedReport.narrativeSummary}</p>
          </div>
        )}
      </div>

      {/* Gate Revisi Formal untuk Laporan WOR Tervalidasi */}
      {isValidatedRevisionRequired && (
        <div className="p-4 rounded-xl border-2 border-indigo-300 bg-indigo-50/70 space-y-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-indigo-950">
            <Lock className="w-4 h-4 text-indigo-700" />
            <span>Revisi Formal Laporan Tervalidasi (WOR)</span>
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
                  ? t('forms.patrol.footerDraftSaved')
                  : isEditMode
                  ? t('forms.patrol.footerEditSaved')
                  : t('forms.patrol.footerNewSaved')}
              </p>
              <p className="text-xs mt-0.5">
                {t('common.number')}: <span className="font-mono font-semibold">{currentReport.reportNumber}</span> •{' '}
                {isLastSavedDraft
                  ? t('forms.shared.draftSavedShortInfo')
                  : t('forms.shared.cloudSyncedShortInfo')}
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
                className="flex-1 sm:flex-initial px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition shadow-xs"
              >
                <Share2 className="w-3.5 h-3.5" />
                {t('forms.shared.sendWaShort')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Form Action Controls */}
      <div className="pt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center space-x-2 flex-wrap">
          <button
            type="button"
            onClick={() => exportPatrolPDF(currentReport, currentReport.reportNumber, currentReport.createdAt, lang, masterConfig)}
            className="min-h-[44px] px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
            title={t('forms.shared.pdfOfficialTooltip')}
          >
            <Download className="w-4 h-4 text-rose-600" />
            {t('forms.shared.pdfOfficialBtn')}
          </button>
          <button
            type="button"
            onClick={() => exportSinglePatrolToExcel(currentReport, lang)}
            className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer border border-emerald-200"
            title={t('forms.shared.exportExcelTooltip')}
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            {t('forms.shared.exportExcelBtn')}
          </button>
        </div>

        <div className="flex items-center space-x-2 flex-wrap">
          {/* Tombol Simpan Draft */}
          <button
            type="button"
            onClick={handleSaveDraft}
            disabled={isSaving}
            className="px-3.5 py-2 bg-amber-50 hover:bg-amber-100 disabled:opacity-60 disabled:cursor-not-allowed text-amber-900 border border-amber-300 rounded-lg text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer"
            title={t('forms.shared.saveDraftTooltip')}
          >
            <Bookmark className="w-4 h-4 text-amber-600" />
            <span>{isSaving ? 'Menyimpan...' : t('forms.shared.saveDraftAsBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenBroadcast(currentReport)}
            disabled={isSaving}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            {t('forms.shared.whatsappNotifBtn')}
          </button>

          <button
            type="submit"
            disabled={isSaving}
            className={`px-5 py-2 text-white rounded-lg text-xs font-bold flex items-center gap-2 transition shadow-md cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
              initialData?.isDraft 
                ? 'bg-emerald-600 hover:bg-emerald-500' 
                : isEditMode 
                ? 'bg-amber-600 hover:bg-amber-500' 
                : 'bg-sky-600 hover:bg-sky-500'
            }`}
          >
            <Save className="w-4 h-4" />
            <span>
              {isSaving
                ? 'Menyimpan ke Arsip...'
                : initialData?.isDraft
                ? t('forms.shared.publishOfficialBtn')
                : isEditMode
                ? t('forms.patrol.submitEditBtn')
                : t('forms.patrol.submitNewBtn')}
            </span>
          </button>
        </div>
      </div>

      {/* Outside Operational Radius Warning Confirmation Modal */}
      {showOutsideRadiusWarningModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full overflow-hidden border border-rose-300">
            <div className="bg-rose-700 px-5 py-3.5 text-white flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <AlertTriangle className="w-5 h-5 text-amber-300 animate-pulse" />
                <h3 className="font-bold text-sm uppercase tracking-wide">
                  {t('forms.patrol.outsideModalTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowOutsideRadiusWarningModal(false)}
                className="text-white/80 hover:text-white text-lg font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700">
              <div className="p-3 bg-rose-50 rounded-lg border border-rose-200">
                <p className="font-bold text-rose-900 mb-1">
                  {t('forms.patrol.outsideModalHeading')}
                </p>
                <div className="grid grid-cols-2 gap-2 mt-2 font-mono text-[11px]">
                  <div>
                    <span className="text-slate-500 block font-sans">{t('forms.patrol.outsideDistanceLabel')}</span>
                    <strong className="text-rose-700 text-sm">
                      {formatLocaleNumber(coordEval.distanceFromArpKm, lang, { maximumFractionDigits: 2 })} km
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block font-sans">{t('forms.patrol.outsideLimitLabel')}</span>
                    <strong className="text-slate-800 text-sm">
                      {formatLocaleNumber(coordEval.maxRadiusAllowedKm, lang, { maximumFractionDigits: 2 })} km
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block font-sans">{t('forms.patrol.outsideExcessLabel')}</span>
                    <strong className="text-rose-700 font-bold">
                      +{formatLocaleNumber(coordEval.excessDistanceKm, lang, { maximumFractionDigits: 2 })} km
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block font-sans">{t('forms.patrol.outsideBearingLabel')}</span>
                    <strong className="text-slate-800">{coordEval.cardinalDirection} ({coordEval.bearingDegree}°)</strong>
                  </div>
                </div>
              </div>

              <p className="leading-relaxed">
                {t('forms.patrol.outsideExplanation')}
              </p>

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  {t('forms.patrol.outsideReasonLabel')} <span className="text-red-600">*</span>
                </label>
                <textarea
                  rows={2}
                  value={confirmedOutsideReason}
                  onChange={(e) => {
                    setConfirmedOutsideReason(e.target.value);
                    if (outsideReasonError) setOutsideReasonError(null);
                  }}
                  placeholder={t('forms.patrol.outsideReasonPlaceholder')}
                  className="w-full px-3 py-2 border border-slate-300 rounded focus:ring-1 focus:ring-rose-500 bg-white"
                />
                {outsideReasonError && (
                  <p className="mt-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5">
                    {outsideReasonError}
                  </p>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setOutsideReasonError(null);
                    setShowOutsideRadiusWarningModal(false);
                  }}
                  className="w-full sm:w-auto px-4 py-2 min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-semibold transition cursor-pointer"
                >
                  {t('forms.patrol.backCorrectBtn')}
                </button>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setPatrolLatitude('-6.12850');
                      setPatrolLongitude('106.66200');
                      setGridLocation('Grid E7');
                      setOutsideReasonError(null);
                      setShowOutsideRadiusWarningModal(false);
                    }}
                    className="w-full sm:w-auto px-3 py-2 min-h-[44px] bg-slate-200 hover:bg-slate-300 text-slate-800 rounded font-semibold transition cursor-pointer"
                  >
                    {t('forms.patrol.resetInfieldBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => {
                      if (!confirmedOutsideReason.trim()) {
                        setOutsideReasonError(t('forms.patrol.outsideReasonRequiredErr'));
                        return;
                      }
                      setOutsideReasonError(null);
                      void executeSave(false);
                    }}
                    className="w-full sm:w-auto px-4 py-2 min-h-[44px] bg-rose-700 hover:bg-rose-600 text-white rounded font-bold transition shadow cursor-pointer disabled:opacity-50"
                  >
                    {isSaving ? 'Menyimpan...' : t('forms.patrol.confirmSaveOutsideBtn')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Zone Config Admin Modal (accessible directly by Admin from PatrolForm) */}
      {isZoneConfigModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-5">
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-300">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <span className="font-bold text-sm">{t('forms.patrol.zoneConfigModalTitle')}</span>
              <button
                type="button"
                onClick={() => setIsZoneConfigModalOpen(false)}
                className="p-1 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 sm:p-5 overflow-y-auto flex-1">
              <ZoneConfigAdminPanel
                zoneConfig={zoneConfig}
                updatedByName={currentUser?.fullName || currentUser?.email || 'Administrator WHU'}
                onSaved={(saved) => setZoneConfig(saved)}
              />
            </div>
          </div>
        </div>
      )}
    </form>
  );
};
