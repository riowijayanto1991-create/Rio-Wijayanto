import React, { useState, useMemo, useRef } from 'react';
import {
  Bird,
  CheckCircle2,
  CircleDashed,
  Slash,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Plus,
  Minus,
  Trash2,
  Search,
  AlertTriangle,
  Undo2,
  Clock,
  MapPin,
  Settings2,
  X
} from 'lucide-react';
import {
  ZoneConfigItem,
  PatrolZoneEntry,
  PatrolZoneFinding,
  ZoneStatus,
  ObservationBehavior,
  SpeciesCatalogOption
} from '../types/zoneConfig';
import {
  SPECIES_CATALOG_OPTIONS,
  ZONE_NOT_OBSERVED_REASONS,
  OBSERVATION_BEHAVIOR_OPTIONS
} from '../config/defaultZoneConfig';
import {
  computeZoneSummaries,
  computeSpeciesCrossZoneRecap,
  computeTotalPopulasiFromFindings,
  computeDistinctSpeciesCount,
  checkPelumpuhanLethalMismatch,
  deriveZoneStatus,
  upsertZoneFinding,
  countCompletedZones,
  getSortedActiveZones,
  getHighCountWarnings,
  HIGH_COUNT_WARNING_THRESHOLD
} from '../utils/patrolZoneCalculator';
import { useI18n } from '../i18n/I18nContext';
import {
  formatZoneDisplayName,
  formatSpeciesDisplay,
  matchesSpeciesQuery,
  getDomainLabel
} from '../i18n/domainCodes';
import { formatLocaleNumber } from '../utils/i18nFormat';

interface PatrolZoneObservationSectionProps {
  zones: ZoneConfigItem[];
  zoneConfigVersion: number;
  zoneEntries: PatrolZoneEntry[];
  zoneFindings: PatrolZoneFinding[];
  onChangeZoneEntries: (entries: PatrolZoneEntry[]) => void;
  onChangeZoneFindings: (findings: PatrolZoneFinding[]) => void;
  onChangeZoneState?: (entries: PatrolZoneEntry[], findings: PatrolZoneFinding[]) => void;
  canManageZoneConfig?: boolean;
  onOpenZoneConfigAdmin?: () => void;
  validationErrors?: Array<{ zoneId: number; zoneName: string; message: string }>;
  totalLethal?: number;
}

const SISI_QUICK_CHIPS = [
  'Sisi Selatan',
  'Sisi Utara',
  'Sisi Barat',
  'Sisi Timur',
  'Centerline',
  'Threshold',
  'Infield',
  'Approach'
];

interface UndoSnapshot {
  label: string;
  entries: PatrolZoneEntry[];
  findings: PatrolZoneFinding[];
}

interface PendingConfirmAction {
  type: 'delete_row' | 'reset_zone_to_nihil' | 'reset_zone_to_tidak_diamati';
  zoneId: number;
  findingId?: string;
  title: string;
  description: string;
}

export const PatrolZoneObservationSection: React.FC<PatrolZoneObservationSectionProps> = ({
  zones,
  zoneConfigVersion,
  zoneEntries,
  zoneFindings,
  onChangeZoneEntries,
  onChangeZoneFindings,
  onChangeZoneState,
  canManageZoneConfig = false,
  onOpenZoneConfigAdmin,
  validationErrors = [],
  totalLethal = 0
}) => {
  const { lang, t, speciesOverrides } = useI18n();
  const getZoneLabel = (zoneId: number) => (lang === 'en' ? `Zone ${zoneId}` : `Zona ${zoneId}`);

  const resolveSpeciesLabel = (speciesId: string | undefined, speciesNama: string): string => {
    const matched = SPECIES_CATALOG_OPTIONS.find(
      (s) => (speciesId && s.id === speciesId) || s.nama.toLowerCase() === (speciesNama || '').trim().toLowerCase()
    );
    if (matched) {
      return formatSpeciesDisplay(
        { id: matched.id, nama: matched.nama, namaIlmiah: matched.namaIlmiah },
        lang,
        speciesOverrides
      );
    }
    return speciesNama;
  };

  const activeZones = useMemo(() => getSortedActiveZones(zones), [zones]);

  // Strictly 1 expanded zone accordion at a time
  const [openZoneId, setOpenZoneId] = useState<number>(() => activeZones[0]?.id || 1);
  const [openInfoZoneId, setOpenInfoZoneId] = useState<number | null>(null);

  // Per-zone draft add-finding row state
  const [selectedSpeciesByZone, setSelectedSpeciesByZone] = useState<Record<number, SpeciesCatalogOption | null>>({});
  const [speciesDropdownOpenZone, setSpeciesDropdownOpenZone] = useState<number | null>(null);
  const [speciesSearchByZone, setSpeciesSearchByZone] = useState<Record<number, string>>({});
  const [selectedSubAreaByZone, setSelectedSubAreaByZone] = useState<Record<number, string>>({});
  const [draftSisiByZone, setDraftSisiByZone] = useState<Record<number, string>>({});
  const [draftCountByZone, setDraftCountByZone] = useState<Record<number, number>>({});
  const [draftBehaviorByZone, setDraftBehaviorByZone] = useState<Record<number, ObservationBehavior | ''>>({});
  const [draftNoteByZone, setDraftNoteByZone] = useState<Record<number, string>>({});
  const [mergeFeedback, setMergeFeedback] = useState<{ zoneId: number; message: string } | null>(null);

  // Confirmation & Undo
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<UndoSnapshot | null>(null);
  const zoneCardRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const summaries = useMemo(
    () => computeZoneSummaries(activeZones, zoneEntries, zoneFindings),
    [activeZones, zoneEntries, zoneFindings]
  );

  const speciesRecap = useMemo(
    () => computeSpeciesCrossZoneRecap(activeZones, zoneFindings),
    [activeZones, zoneFindings]
  );

  const totalPopulasi = useMemo(
    () => computeTotalPopulasiFromFindings(zoneFindings),
    [zoneFindings]
  );

  const distinctSpeciesCount = useMemo(
    () => computeDistinctSpeciesCount(zoneFindings),
    [zoneFindings]
  );

  const pelumpuhanMismatch = useMemo(
    () => checkPelumpuhanLethalMismatch(zoneFindings, [], totalLethal),
    [zoneFindings, totalLethal]
  );

  const completedCount = useMemo(() => countCompletedZones(summaries), [summaries]);
  const highWarnings = useMemo(() => getHighCountWarnings(zoneFindings, lang), [zoneFindings, lang]);

  const jumpToZone = (zoneId: number) => {
    setOpenZoneId(zoneId);
    const el = zoneCardRefs.current[zoneId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const getEntryForZone = (zoneId: number): PatrolZoneEntry => {
    return zoneEntries.find((e) => e.zoneId === zoneId) || { zoneId, status: 'belum' };
  };

  const buildPatchedEntries = (
    baseEntries: PatrolZoneEntry[],
    zoneId: number,
    patch: Partial<PatrolZoneEntry>
  ): PatrolZoneEntry[] => {
    const exists = baseEntries.some((e) => e.zoneId === zoneId);
    return exists
      ? baseEntries.map((e) => (e.zoneId === zoneId ? { ...e, ...patch } : e))
      : [...baseEntries, { zoneId, status: 'belum' as ZoneStatus, ...patch }];
  };

  const updateZoneEntry = (zoneId: number, patch: Partial<PatrolZoneEntry>) => {
    const next = buildPatchedEntries(zoneEntries, zoneId, patch);
    onChangeZoneEntries(next);
  };

  const commitZoneState = (nextEntries: PatrolZoneEntry[], nextFindings: PatrolZoneFinding[]) => {
    if (onChangeZoneState) {
      onChangeZoneState(nextEntries, nextFindings);
    } else {
      onChangeZoneFindings(nextFindings);
      onChangeZoneEntries(nextEntries);
    }
  };

  const pushUndo = (label: string) => {
    setUndoSnapshot({
      label,
      entries: JSON.parse(JSON.stringify(zoneEntries)),
      findings: JSON.parse(JSON.stringify(zoneFindings))
    });
  };

  const handleUndo = () => {
    if (!undoSnapshot) return;
    onChangeZoneEntries(undoSnapshot.entries);
    onChangeZoneFindings(undoSnapshot.findings);
    setUndoSnapshot(null);
  };

  const handleToggleNihil = (zone: ZoneConfigItem) => {
    const findingsInZone = zoneFindings.filter((f) => f.zoneId === zone.id);
    const entry = getEntryForZone(zone.id);
    const currentStatus = deriveZoneStatus(entry, findingsInZone);

    if (findingsInZone.length > 0) {
      const zName = getZoneLabel(zone.id);
      setPendingConfirm({
        type: 'reset_zone_to_nihil',
        zoneId: zone.id,
        title: t('forms.zones.confirmResetNoneTitle', { zone: zName }),
        description: t('forms.zones.confirmResetNoneDesc', { count: findingsInZone.length, zone: zName })
      });
      return;
    }

    const nextStatus: ZoneStatus = currentStatus === 'nihil' ? 'belum' : 'nihil';
    updateZoneEntry(zone.id, { status: nextStatus, alasan: undefined });
  };

  const handleSelectTidakDiamati = (zone: ZoneConfigItem) => {
    const findingsInZone = zoneFindings.filter((f) => f.zoneId === zone.id);
    const entry = getEntryForZone(zone.id);
    const currentStatus = deriveZoneStatus(entry, findingsInZone);

    if (findingsInZone.length > 0) {
      const zName = getZoneLabel(zone.id);
      setPendingConfirm({
        type: 'reset_zone_to_tidak_diamati',
        zoneId: zone.id,
        title: t('forms.zones.confirmResetNotObsTitle', { zone: zName }),
        description: t('forms.zones.confirmResetNotObsDesc', { count: findingsInZone.length, zone: zName })
      });
      return;
    }

    const nextStatus: ZoneStatus = currentStatus === 'tidak_diamati' ? 'belum' : 'tidak_diamati';
    updateZoneEntry(zone.id, {
      status: nextStatus,
      alasan: nextStatus === 'tidak_diamati' ? entry.alasan || '' : undefined
    });
  };

  const handleConfirmAction = () => {
    if (!pendingConfirm) return;
    const { type, zoneId, findingId } = pendingConfirm;
    const zName = getZoneLabel(zoneId);

    if (type === 'delete_row' && findingId) {
      const removed = zoneFindings.find((f) => f.id === findingId);
      const removedLabel = removed
        ? resolveSpeciesLabel(removed.speciesId, removed.speciesNama)
        : t('forms.zones.findingRowFallback');
      pushUndo(t('forms.zones.undoDeleteLabel', { species: removedLabel, zone: zName }));
      const nextFindings = zoneFindings.filter((f) => f.id !== findingId);
      const stillHasRows = nextFindings.some((f) => f.zoneId === zoneId && f.count >= 1);
      const nextEntries = stillHasRows
        ? zoneEntries
        : buildPatchedEntries(zoneEntries, zoneId, { status: 'belum' });
      commitZoneState(nextEntries, nextFindings);
    } else if (type === 'reset_zone_to_nihil') {
      pushUndo(t('forms.zones.undoResetNoneLabel', { zone: zName }));
      const nextFindings = zoneFindings.filter((f) => f.zoneId !== zoneId);
      const nextEntries = buildPatchedEntries(zoneEntries, zoneId, {
        status: 'nihil',
        alasan: undefined
      });
      commitZoneState(nextEntries, nextFindings);
    } else if (type === 'reset_zone_to_tidak_diamati') {
      pushUndo(t('forms.zones.undoResetNotObsLabel', { zone: zName }));
      const nextFindings = zoneFindings.filter((f) => f.zoneId !== zoneId);
      const nextEntries = buildPatchedEntries(zoneEntries, zoneId, {
        status: 'tidak_diamati',
        alasan: ''
      });
      commitZoneState(nextEntries, nextFindings);
    }

    setPendingConfirm(null);
  };

  const handleAddFindingToZone = (zone: ZoneConfigItem) => {
    const chosenSpecies = selectedSpeciesByZone[zone.id];
    const queryFallback = (speciesSearchByZone[zone.id] || '').trim();
    const speciesNama = chosenSpecies?.nama || queryFallback;
    const speciesId = chosenSpecies?.id || (queryFallback ? `custom-${queryFallback.toLowerCase().replace(/\s+/g, '-')}` : '');

    if (!speciesNama) {
      setMergeFeedback({ zoneId: zone.id, message: t('forms.zones.selectSpeciesErr') });
      return;
    }

    const activeSubAreas = zone.subAreas.filter((sa) => sa.aktif);
    const chosenSubId = selectedSubAreaByZone[zone.id] || '';
    const chosenSubObj = activeSubAreas.find((sa) => sa.id === chosenSubId);

    if (zone.subAreaWajib && activeSubAreas.length > 0 && !chosenSubId) {
      setMergeFeedback({ zoneId: zone.id, message: t('forms.zones.subAreaRequiredErr') });
      return;
    }

    const countVal = Math.max(1, Math.floor(Number(draftCountByZone[zone.id]) || 1));
    const sisiVal = (draftSisiByZone[zone.id] || '').trim();
    const behavior = draftBehaviorByZone[zone.id] || '';
    const note = (draftNoteByZone[zone.id] || '').trim();

    const result = upsertZoneFinding(zoneFindings, {
      zoneId: zone.id,
      subAreaId: chosenSubObj?.id || undefined,
      subAreaNama: chosenSubObj?.nama || undefined,
      sisi: sisiVal || undefined,
      speciesId,
      speciesNama,
      count: countVal,
      behavior,
      note
    });

    const nextEntries = buildPatchedEntries(zoneEntries, zone.id, {
      status: 'ada_temuan',
      alasan: undefined
    });
    commitZoneState(nextEntries, result.findings);

    setDraftCountByZone((prev) => ({ ...prev, [zone.id]: 1 }));
    setDraftSisiByZone((prev) => ({ ...prev, [zone.id]: '' }));
    setDraftNoteByZone((prev) => ({ ...prev, [zone.id]: '' }));
    setDraftBehaviorByZone((prev) => ({ ...prev, [zone.id]: '' }));
    setSelectedSpeciesByZone((prev) => ({ ...prev, [zone.id]: null }));
    setSpeciesSearchByZone((prev) => ({ ...prev, [zone.id]: '' }));
    setSpeciesDropdownOpenZone(null);

    if (result.merged) {
      const displaySp = resolveSpeciesLabel(speciesId, speciesNama);
      setMergeFeedback({
        zoneId: zone.id,
        message: t('forms.zones.mergedFeedback', {
          species: displaySp,
          subArea: chosenSubObj ? ` (${chosenSubObj.nama})` : '',
          count: countVal
        })
      });
    } else {
      setMergeFeedback(null);
    }
  };

  const handleUpdateFindingRow = (
    findingId: string,
    zoneId: number,
    patch: Partial<PatrolZoneFinding>
  ) => {
    const nextFindings = zoneFindings.map((f) => {
      if (f.id !== findingId) return f;
      const merged = { ...f, ...patch };
      if (patch.count !== undefined) {
        merged.count = Math.max(1, Math.floor(Number(patch.count) || 1));
      }
      return merged;
    });
    const nextEntries = buildPatchedEntries(zoneEntries, zoneId, {
      status: 'ada_temuan',
      alasan: undefined
    });
    commitZoneState(nextEntries, nextFindings);
  };

  const renderStatusBadge = (status: ZoneStatus) => {
    switch (status) {
      case 'ada_temuan':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-sky-100 text-sky-900 border border-sky-300 text-sm font-bold">
            <Bird className="w-4 h-4 text-sky-700 shrink-0" />
            <span>{t('forms.zones.statusObservedBadge')}</span>
          </span>
        );
      case 'nihil':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-300 text-sm font-bold">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{t('forms.zones.statusNoneBadge')}</span>
          </span>
        );
      case 'tidak_diamati':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-100 text-amber-950 border border-amber-300 text-sm font-bold">
            <Slash className="w-4 h-4 text-amber-800 shrink-0" />
            <span>{t('forms.zones.statusNotObservedBadge')}</span>
          </span>
        );
      case 'belum':
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-800 border border-slate-300 text-sm font-semibold">
            <CircleDashed className="w-4 h-4 text-slate-600 shrink-0" />
            <span>{t('forms.zones.statusPendingBadge')}</span>
          </span>
        );
    }
  };

  const renderChipStatusIcon = (status: ZoneStatus) => {
    switch (status) {
      case 'ada_temuan':
        return <Bird className="w-4 h-4 shrink-0" />;
      case 'nihil':
        return <CheckCircle2 className="w-4 h-4 shrink-0" />;
      case 'tidak_diamati':
        return <Slash className="w-4 h-4 shrink-0" />;
      default:
        return <CircleDashed className="w-4 h-4 shrink-0" />;
    }
  };

  return (
    <div className="space-y-4 text-base text-slate-900">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-100 px-3.5 py-2.5 rounded-lg border border-slate-200">
        <div>
          <span className="text-base font-extrabold text-slate-900 block">
            {t('forms.zones.headerTitle')}
          </span>
          <span className="text-sm text-slate-700">
            {t('forms.zones.headerSubtitle', { version: zoneConfigVersion })}
          </span>
        </div>

        {canManageZoneConfig && onOpenZoneConfigAdmin && (
          <button
            type="button"
            onClick={onOpenZoneConfigAdmin}
            className="min-h-[44px] px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
          >
            <Settings2 className="w-4 h-4 text-sky-700" />
            <span>{t('forms.zones.manageZoneConfigBtn')}</span>
          </button>
        )}
      </div>

      {/* Sticky Top Z1-Z6 Quick Jump Chip Bar */}
      <div className="sticky top-14 z-20 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl p-2 shadow-sm">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {summaries.map((sum) => {
            const isOpen = openZoneId === sum.zoneId;
            const hasError = validationErrors.some((err) => err.zoneId === sum.zoneId);
            const chipTone = isOpen
              ? 'bg-slate-900 text-white border-slate-900'
              : sum.status === 'ada_temuan'
              ? 'bg-sky-50 text-sky-900 border-sky-300'
              : sum.status === 'nihil'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
              : sum.status === 'tidak_diamati'
              ? 'bg-amber-50 text-amber-950 border-amber-300'
              : 'bg-white text-slate-800 border-slate-300';

            return (
              <button
                key={sum.zoneId}
                type="button"
                onClick={() => jumpToZone(sum.zoneId)}
                className={`min-h-[44px] px-3 py-1.5 rounded-lg border text-sm font-bold inline-flex items-center gap-1.5 shrink-0 transition cursor-pointer ${chipTone} ${
                  hasError ? 'ring-2 ring-rose-500' : ''
                }`}
              >
                {renderChipStatusIcon(sum.status)}
                <span>Z{sum.zoneId}</span>
                {sum.totalEkor > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-xs font-extrabold ${
                      isOpen ? 'bg-white/20 text-white' : 'bg-sky-700 text-white'
                    }`}
                  >
                    {sum.totalEkor}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Undo Banner */}
      {undoSnapshot && (
        <div className="p-3.5 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-md">
          <span className="text-base font-medium">{undoSnapshot.label}.</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
              <span>{t('forms.undoLastAction')}</span>
            </button>
            <button
              type="button"
              onClick={() => setUndoSnapshot(null)}
              className="min-h-[44px] px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-sm font-semibold cursor-pointer"
            >
              {t('forms.shared.closeBtn')}
            </button>
          </div>
        </div>
      )}

      {/* Blocking Validation Summary if attempted finalize */}
      {validationErrors.length > 0 && (
        <div className="p-4 rounded-xl bg-rose-50 border-2 border-rose-400 text-rose-950 space-y-1.5">
          <div className="flex items-center gap-2 font-extrabold text-base text-rose-900">
            <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0" />
            <span>{t('forms.zones.validationBlockingTitle', { count: validationErrors.length })}</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-sm font-medium">
            {validationErrors.map((err, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => jumpToZone(err.zoneId)}
                  className="text-left underline hover:text-rose-700 cursor-pointer"
                >
                  {err.message}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 6 Accordion Zone Cards */}
      <div className="space-y-3">
        {activeZones.map((zone) => {
          const isOpen = openZoneId === zone.id;
          const isInfoOpen = openInfoZoneId === zone.id;
          const entry = getEntryForZone(zone.id);
          const zoneFindingsList = zoneFindings.filter((f) => f.zoneId === zone.id);
          const status = deriveZoneStatus(entry, zoneFindingsList);
          const summary = summaries.find((s) => s.zoneId === zone.id);
          const subtotal = summary?.totalEkor || 0;
          const activeSubAreas = zone.subAreas.filter((sa) => sa.aktif);
          const zoneErrors = validationErrors.filter((e) => e.zoneId === zone.id);

          const searchText = (speciesSearchByZone[zone.id] || '').trim();
          const filteredSpecies = SPECIES_CATALOG_OPTIONS.filter((sp) =>
            matchesSpeciesQuery(
              { id: sp.id, nama: sp.nama, namaIlmiah: sp.namaIlmiah },
              searchText,
              speciesOverrides
            )
          );
          const frequentMatches = filteredSpecies.filter((s) => s.isFrequent);
          const otherMatches = filteredSpecies.filter((s) => !s.isFrequent);
          const zShortLabel = getZoneLabel(zone.id);
          const zFormattedName = formatZoneDisplayName(zone.nama, lang);

          const chosenSpecies = selectedSpeciesByZone[zone.id];
          const chosenSubAreaId = selectedSubAreaByZone[zone.id] || '';
          const draftCount = draftCountByZone[zone.id] ?? 1;
          const draftBehavior = draftBehaviorByZone[zone.id] ?? '';
          const draftNote = draftNoteByZone[zone.id] ?? '';

          return (
            <div
              key={zone.id}
              ref={(el) => {
                zoneCardRefs.current[zone.id] = el;
              }}
              className={`rounded-xl border transition scroll-mt-32 ${
                zoneErrors.length > 0
                  ? 'border-rose-400 bg-white ring-1 ring-rose-300'
                  : isOpen
                  ? 'border-sky-400 bg-white shadow-sm'
                  : 'border-slate-300 bg-white'
              }`}
            >
              {/* Card Header */}
              <div className="p-3 sm:p-4 flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setOpenZoneId(isOpen ? 0 : zone.id)}
                    aria-expanded={isOpen}
                    className="flex-1 text-left flex items-start gap-2.5 min-h-[44px] cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-lg bg-slate-900 text-white font-extrabold text-sm flex items-center justify-center shrink-0 mt-0.5">
                      Z{zone.id}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-extrabold text-slate-900 leading-snug">
                        {zFormattedName}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5">
                        {renderStatusBadge(status)}
                        <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-slate-100 text-slate-900 border border-slate-300 text-sm font-extrabold">
                          {t('forms.zones.subtotalBadge', { count: formatLocaleNumber(subtotal, lang) })}
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setOpenInfoZoneId(isInfoOpen ? null : zone.id)}
                      aria-label={t('forms.zones.boundaryAria', { zone: zShortLabel })}
                      title={t('forms.zones.boundaryRuleBtnTitle')}
                      className={`min-h-[44px] min-w-[44px] rounded-lg border flex items-center justify-center cursor-pointer transition ${
                        isInfoOpen
                          ? 'bg-sky-700 text-white border-sky-700'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      <HelpCircle className="w-5 h-5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setOpenZoneId(isOpen ? 0 : zone.id)}
                      aria-label={
                        isOpen
                          ? t('forms.zones.closeZoneAria', { zone: zShortLabel })
                          : t('forms.zones.openZoneAria', { zone: zShortLabel })
                      }
                      className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer"
                    >
                      {isOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                    </button>
                  </div>
                </div>

                {/* Boundary Rule Info Popover */}
                {isInfoOpen && (
                  <div className="p-3 rounded-lg bg-sky-50 border border-sky-300 text-sm text-slate-900 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-sky-950">
                        {t('forms.zones.boundaryRuleHeader', { zone: zShortLabel })}
                      </span>
                      <button
                        type="button"
                        onClick={() => setOpenInfoZoneId(null)}
                        className="text-slate-600 hover:text-slate-900 p-1 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-slate-800">{formatZoneDisplayName(zone.aturanBatasZona, lang)}</p>
                    <p className="text-slate-700">
                      <strong>{t('forms.zones.coveragePrefix')}</strong> {formatZoneDisplayName(zone.deskripsi, lang)}
                    </p>
                  </div>
                )}
              </div>

              {/* Expanded Accordion Body */}
              {isOpen && (
                <div className="px-3 pb-4 sm:px-4 space-y-4 border-t border-slate-200 pt-4">
                  <p className="text-sm text-slate-700">{formatZoneDisplayName(zone.deskripsi, lang)}</p>

                  {/* Zone Status Conscious Controls */}
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleToggleNihil(zone)}
                      className={`min-h-[44px] flex-1 px-3.5 py-2.5 rounded-lg border text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition ${
                        status === 'nihil'
                          ? 'bg-emerald-700 text-white border-emerald-800 shadow-xs'
                          : 'bg-white hover:bg-emerald-50 text-slate-900 border-slate-300'
                      }`}
                    >
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                      <span>{t('forms.zones.markZoneNoneBtn')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectTidakDiamati(zone)}
                      className={`min-h-[44px] sm:w-56 px-3.5 py-2.5 rounded-lg border text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition ${
                        status === 'tidak_diamati'
                          ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                          : 'bg-white hover:bg-amber-50 text-slate-900 border-slate-300'
                      }`}
                    >
                      <Slash className="w-5 h-5 shrink-0" />
                      <span>{t('forms.markNotObserved')}</span>
                    </button>
                  </div>

                  {/* Alasan wajib bila Tidak diamati */}
                  {status === 'tidak_diamati' ? (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-2.5">
                      <label className="block text-base font-bold text-amber-950">
                        {t('forms.zones.notObservedReasonRequired')} <span className="text-rose-700">*</span>
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {ZONE_NOT_OBSERVED_REASONS.map((reason) => {
                          const active = (entry.alasan || '').toLowerCase() === reason.toLowerCase();
                          return (
                            <button
                              key={reason}
                              type="button"
                              onClick={() =>
                                updateZoneEntry(zone.id, {
                                  status: 'tidak_diamati',
                                  alasan: reason === 'Lainnya' ? '' : reason
                                })
                              }
                              className={`min-h-[44px] px-3 py-1.5 rounded-lg border text-sm font-semibold cursor-pointer transition ${
                                active
                                  ? 'bg-amber-700 text-white border-amber-800'
                                  : 'bg-white text-slate-900 border-amber-300 hover:bg-amber-100'
                              }`}
                            >
                              {getDomainLabel('zoneNotObservedReason', reason, lang)}
                            </button>
                          );
                        })}
                      </div>
                      <input
                        type="text"
                        value={entry.alasan || ''}
                        onChange={(e) =>
                          updateZoneEntry(zone.id, {
                            status: 'tidak_diamati',
                            alasan: e.target.value
                          })
                        }
                        placeholder={t('forms.zones.notObservedPlaceholder')}
                        className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-amber-400 bg-white text-base text-slate-900"
                      />
                    </div>
                  ) : (
                    /* Upaya pengamatan (wajib bila bukan Tidak diamati) */
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                        <Clock className="w-4 h-4 text-sky-700" />
                        <span>{t('forms.zones.effortTitle', { zone: zShortLabel })}</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-sm font-semibold text-slate-800 mb-1">
                            {t('forms.durationMinutes')} <span className="text-rose-700">*</span>
                          </label>
                          <input
                            type="number"
                            min={1}
                            step={1}
                            inputMode="numeric"
                            value={entry.durasiMenit ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              updateZoneEntry(zone.id, {
                                durasiMenit: raw === '' ? undefined : Math.max(0, Math.floor(Number(raw) || 0))
                              });
                            }}
                            placeholder={t('forms.zones.effortDurationPlaceholder')}
                            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base font-semibold text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-800 mb-1">
                            {t('forms.zones.effortPointsLabel')} <span className="text-rose-700">*</span>
                          </label>
                          <input
                            type="number"
                            min={1}
                            step={1}
                            inputMode="numeric"
                            value={entry.jumlahTitik ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              updateZoneEntry(zone.id, {
                                jumlahTitik: raw === '' ? undefined : Math.max(0, Math.floor(Number(raw) || 0))
                              });
                            }}
                            placeholder={t('forms.zones.effortPointsPlaceholder')}
                            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base font-semibold text-slate-900"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Form Tambah Baris Temuan (hanya bila tidak sedang Tidak diamati) */}
                  {status !== 'tidak_diamati' && (
                    <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200 space-y-3.5">
                      <h4 className="text-base font-extrabold text-slate-900">
                        {t('forms.zones.recordFindingTitle', { zone: zShortLabel })}
                      </h4>

                      {/* 1. Jenis satwa searchable dropdown */}
                      <div className="relative">
                        <label className="block text-sm font-bold text-slate-800 mb-1">
                          {t('forms.zones.speciesLabel')}
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setSpeciesDropdownOpenZone(speciesDropdownOpenZone === zone.id ? null : zone.id)
                          }
                          className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-left text-base flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className={chosenSpecies || speciesSearchByZone[zone.id] ? 'font-bold text-slate-900' : 'text-slate-500'}>
                            {chosenSpecies
                              ? lang === 'en'
                                ? formatSpeciesDisplay(
                                    { id: chosenSpecies.id, nama: chosenSpecies.nama, namaIlmiah: chosenSpecies.namaIlmiah },
                                    lang,
                                    speciesOverrides
                                  )
                                : `${chosenSpecies.nama} (${chosenSpecies.namaIlmiah})`
                              : speciesSearchByZone[zone.id]
                              ? t('forms.zones.customSpeciesPrefix', { name: speciesSearchByZone[zone.id] })
                              : t('forms.zones.chooseSpeciesPlaceholder')}
                          </span>
                          <ChevronDown className="w-5 h-5 text-slate-600 shrink-0" />
                        </button>

                        {speciesDropdownOpenZone === zone.id && (
                          <div className="mt-1.5 rounded-xl border border-slate-300 bg-white shadow-xl overflow-hidden z-30">
                            <div className="p-2 border-b border-slate-200 flex items-center gap-2 bg-slate-50">
                              <Search className="w-4 h-4 text-slate-500 shrink-0" />
                              <input
                                type="text"
                                autoFocus
                                value={speciesSearchByZone[zone.id] || ''}
                                onChange={(e) => {
                                  setSpeciesSearchByZone((prev) => ({ ...prev, [zone.id]: e.target.value }));
                                  setSelectedSpeciesByZone((prev) => ({ ...prev, [zone.id]: null }));
                                }}
                                placeholder={t('forms.zones.searchSpeciesPlaceholder')}
                                className="flex-1 min-h-[40px] bg-transparent text-base text-slate-900 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setSpeciesDropdownOpenZone(null)}
                                className="min-h-[40px] px-2 text-sm font-semibold text-slate-600 cursor-pointer"
                              >
                                {t('forms.shared.closeBtn')}
                              </button>
                            </div>

                            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                              {frequentMatches.length > 0 && (
                                <div>
                                  <div className="px-3 py-1.5 bg-sky-50 text-xs font-extrabold uppercase tracking-wider text-sky-900">
                                    {t('forms.zones.frequentSpeciesHeader')}
                                  </div>
                                  {frequentMatches.map((sp) => {
                                    const primaryLabel = formatSpeciesDisplay(
                                      { id: sp.id, nama: sp.nama, namaIlmiah: sp.namaIlmiah },
                                      lang,
                                      speciesOverrides
                                    );
                                    const hasAdminEn = Boolean((speciesOverrides[sp.id] || '').trim());
                                    return (
                                      <button
                                        key={sp.id}
                                        type="button"
                                        onClick={() => {
                                          setSelectedSpeciesByZone((prev) => ({ ...prev, [zone.id]: sp }));
                                          setSpeciesSearchByZone((prev) => ({ ...prev, [zone.id]: '' }));
                                          setSpeciesDropdownOpenZone(null);
                                        }}
                                        className="w-full min-h-[44px] px-3 py-2 text-left hover:bg-sky-50 flex items-center justify-between gap-2 cursor-pointer"
                                      >
                                        <span className="text-base font-bold text-slate-900">{primaryLabel}</span>
                                        {(lang === 'id' || hasAdminEn) && (
                                          <span className="text-sm text-slate-600 italic">{sp.namaIlmiah}</span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}

                              {otherMatches.length > 0 && (
                                <div>
                                  <div className="px-3 py-1.5 bg-slate-100 text-xs font-extrabold uppercase tracking-wider text-slate-700">
                                    {t('forms.zones.otherSpeciesHeader')}
                                  </div>
                                  {otherMatches.map((sp) => {
                                    const primaryLabel = formatSpeciesDisplay(
                                      { id: sp.id, nama: sp.nama, namaIlmiah: sp.namaIlmiah },
                                      lang,
                                      speciesOverrides
                                    );
                                    const hasAdminEn = Boolean((speciesOverrides[sp.id] || '').trim());
                                    return (
                                      <button
                                        key={sp.id}
                                        type="button"
                                        onClick={() => {
                                          setSelectedSpeciesByZone((prev) => ({ ...prev, [zone.id]: sp }));
                                          setSpeciesSearchByZone((prev) => ({ ...prev, [zone.id]: '' }));
                                          setSpeciesDropdownOpenZone(null);
                                        }}
                                        className="w-full min-h-[44px] px-3 py-2 text-left hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
                                      >
                                        <span className="text-base font-medium text-slate-900">{primaryLabel}</span>
                                        {(lang === 'id' || hasAdminEn) && (
                                          <span className="text-sm text-slate-600 italic">{sp.namaIlmiah}</span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}

                              {(speciesSearchByZone[zone.id] || '').trim().length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedSpeciesByZone((prev) => ({ ...prev, [zone.id]: null }));
                                    setSpeciesDropdownOpenZone(null);
                                  }}
                                  className="w-full min-h-[44px] px-3 py-2.5 text-left bg-amber-50 hover:bg-amber-100 text-amber-950 text-sm font-bold cursor-pointer"
                                >
                                  {t('forms.zones.useCustomSpeciesBtn', { name: speciesSearchByZone[zone.id] || '' })}
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* 2. Sub-area chips */}
                      <div>
                        <label className="block text-sm font-bold text-slate-800 mb-1.5">
                          {t('forms.zones.subAreaLabel')}{' '}
                          {zone.subAreaWajib ? (
                            <span className="text-rose-700">{t('forms.zones.requiredTag')}</span>
                          ) : (
                            <span className="text-slate-600 font-normal">{t('forms.zones.optionalTag')}</span>
                          )}
                        </label>
                        {activeSubAreas.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {!zone.subAreaWajib && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedSubAreaByZone((prev) => ({ ...prev, [zone.id]: '' }))
                                }
                                className={`min-h-[44px] px-3 py-1.5 rounded-lg border text-sm font-semibold cursor-pointer ${
                                  chosenSubAreaId === ''
                                    ? 'bg-slate-800 text-white border-slate-900'
                                    : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                {t('forms.zones.generalZoneSubArea', { zone: zShortLabel })}
                              </button>
                            )}
                            {activeSubAreas.map((sa) => {
                              const selected = chosenSubAreaId === sa.id;
                              return (
                                <button
                                  key={sa.id}
                                  type="button"
                                  onClick={() =>
                                    setSelectedSubAreaByZone((prev) => ({ ...prev, [zone.id]: sa.id }))
                                  }
                                  className={`min-h-[44px] px-3 py-1.5 rounded-lg border text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                                    selected
                                      ? 'bg-sky-700 text-white border-sky-800'
                                      : 'bg-white text-slate-900 border-slate-300 hover:bg-sky-50'
                                  }`}
                                >
                                  <MapPin className="w-4 h-4 shrink-0" />
                                  <span>{sa.nama}</span>
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="text-sm text-slate-700 bg-white px-3 py-2 rounded-lg border border-slate-200">
                            {t('forms.zones.noSubAreasNotice', { zone: zShortLabel })}
                          </p>
                        )}
                      </div>

                      {/* 2b. Sisi / Posisi Pengamatan */}
                      <div>
                        <label className="block text-sm font-bold text-slate-800 mb-1.5">
                          Sisi / Posisi Pengamatan <span className="text-slate-600 font-normal">(Opsional)</span>
                        </label>
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {SISI_QUICK_CHIPS.map((chip) => {
                            const currentSisi = draftSisiByZone[zone.id] || '';
                            const active = currentSisi.toLowerCase() === chip.toLowerCase();
                            return (
                              <button
                                key={chip}
                                type="button"
                                onClick={() =>
                                  setDraftSisiByZone((prev) => ({
                                    ...prev,
                                    [zone.id]: active ? '' : chip
                                  }))
                                }
                                className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer transition ${
                                  active
                                    ? 'bg-sky-700 text-white border-sky-800'
                                    : 'bg-white text-slate-800 border-slate-300 hover:bg-sky-50'
                                }`}
                              >
                                {chip}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          type="text"
                          value={draftSisiByZone[zone.id] || ''}
                          onChange={(e) =>
                            setDraftSisiByZone((prev) => ({ ...prev, [zone.id]: e.target.value }))
                          }
                          placeholder="Ketik sisi/posisi spesifik (mis. Sisi Selatan, Bahu RWY 07R, Dekat TWY N3)..."
                          className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base text-slate-900"
                        />
                      </div>

                      {/* 3. Jumlah Stepper >= 44px + Perilaku */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-sm font-bold text-slate-800 mb-1">
                            {t('forms.zones.countLabel')}
                          </label>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              aria-label={t('forms.zones.decreaseCountAria')}
                              onClick={() =>
                                setDraftCountByZone((prev) => ({
                                  ...prev,
                                  [zone.id]: Math.max(1, (prev[zone.id] ?? 1) - 1)
                                }))
                              }
                              className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-900 flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-5 h-5" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              step={1}
                              inputMode="numeric"
                              value={draftCount}
                              onChange={(e) =>
                                setDraftCountByZone((prev) => ({
                                  ...prev,
                                  [zone.id]: Math.max(1, Math.floor(Number(e.target.value) || 1))
                                }))
                              }
                              className="w-24 min-h-[44px] px-2 py-2 rounded-lg border border-slate-300 bg-white text-center text-base font-extrabold text-slate-900"
                            />
                            <button
                              type="button"
                              aria-label={t('forms.zones.increaseCountAria')}
                              onClick={() =>
                                setDraftCountByZone((prev) => ({
                                  ...prev,
                                  [zone.id]: Math.max(1, (prev[zone.id] ?? 1) + 1)
                                }))
                              }
                              className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-900 flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-5 h-5" />
                            </button>
                          </div>
                          {draftCount > HIGH_COUNT_WARNING_THRESHOLD && (
                            <p className="mt-1.5 text-sm font-bold text-amber-900 bg-amber-100 px-2.5 py-1.5 rounded-lg border border-amber-300">
                              {t('forms.zones.highCountWarning', { threshold: HIGH_COUNT_WARNING_THRESHOLD })}
                            </p>
                          )}
                        </div>

                        <div>
                          <label className="block text-sm font-bold text-slate-800 mb-1">
                            {t('forms.zones.behaviorOptionalLabel')}
                          </label>
                          <select
                            value={draftBehavior}
                            onChange={(e) =>
                              setDraftBehaviorByZone((prev) => ({
                                ...prev,
                                [zone.id]: e.target.value as ObservationBehavior | ''
                              }))
                            }
                            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base text-slate-900"
                          >
                            <option value="">{t('forms.zones.behaviorSelectDefault')}</option>
                            {OBSERVATION_BEHAVIOR_OPTIONS.map((b) => (
                              <option key={b.value} value={b.value}>
                                {getDomainLabel('observationBehavior', b.value, lang)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* 4. Keterangan singkat & Submit Row Button */}
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <input
                          type="text"
                          value={draftNote}
                          onChange={(e) =>
                            setDraftNoteByZone((prev) => ({ ...prev, [zone.id]: e.target.value }))
                          }
                          placeholder={t('forms.zones.notePlaceholder')}
                          className="flex-1 min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base text-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddFindingToZone(zone)}
                          className="min-h-[44px] px-5 py-2.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-base font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 shadow-xs"
                        >
                          <Plus className="w-5 h-5" />
                          <span>{t('forms.zones.addFindingBtn')}</span>
                        </button>
                      </div>

                      {mergeFeedback?.zoneId === zone.id && (
                        <div className="p-2.5 rounded-lg bg-sky-100 border border-sky-300 text-sm font-bold text-sky-950">
                          {mergeFeedback.message}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Recorded Findings List inside this Zone */}
                  {zoneFindingsList.length > 0 && (
                    <div className="space-y-2.5">
                      <h5 className="text-sm font-extrabold text-slate-800 uppercase tracking-wide">
                        {t('forms.zones.recordedListTitle', { zone: zShortLabel, count: zoneFindingsList.length })}
                      </h5>
                      {zoneFindingsList.map((row) => {
                        const rowSpeciesDisplay = resolveSpeciesLabel(row.speciesId, row.speciesNama);
                        return (
                          <div
                            key={row.id}
                            className="p-3 rounded-xl border border-slate-300 bg-white space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-base font-extrabold text-slate-900">
                                  {rowSpeciesDisplay}
                                </p>
                                <div className="flex flex-wrap items-center gap-2 mt-1">
                                  {row.subAreaNama ? (
                                    <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-sm font-bold text-slate-900">
                                      {t('forms.zones.subAreaPrefix', { name: row.subAreaNama })}
                                    </span>
                                  ) : (
                                    <span className="text-sm text-slate-600">
                                      {t('forms.zones.subAreaPrefix', { name: t('forms.zones.generalZoneSubArea', { zone: zShortLabel }) })}
                                    </span>
                                  )}
                                  {row.sisi && (
                                    <span className="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-sm font-semibold text-indigo-900">
                                      Sisi: {row.sisi}
                                    </span>
                                  )}
                                  {row.behavior && (
                                    <span
                                      className={`px-2 py-0.5 rounded border text-sm font-semibold ${
                                        row.behavior === 'pelumpuhan'
                                          ? 'bg-rose-50 border-rose-300 text-rose-900'
                                          : 'bg-sky-50 border-sky-200 text-sky-900'
                                      }`}
                                    >
                                      {getDomainLabel('observationBehavior', row.behavior, lang)}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  setPendingConfirm({
                                    type: 'delete_row',
                                    zoneId: zone.id,
                                    findingId: row.id,
                                    title: t('forms.zones.confirmDeleteTitle', { species: rowSpeciesDisplay }),
                                    description: t('forms.zones.confirmDeleteDesc', {
                                      species: rowSpeciesDisplay,
                                      count: formatLocaleNumber(row.count, lang),
                                      zone: zShortLabel
                                    })
                                  })
                                }
                                aria-label={t('forms.zones.deleteRowAria', { species: rowSpeciesDisplay })}
                                className="min-h-[44px] min-w-[44px] rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-5 h-5" />
                              </button>
                            </div>

                            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-wrap">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  aria-label={t('forms.zones.decreaseRowCountAria', { species: rowSpeciesDisplay })}
                                  onClick={() =>
                                    handleUpdateFindingRow(row.id, zone.id, {
                                      count: Math.max(1, row.count - 1)
                                    })
                                  }
                                  className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-900 flex items-center justify-center cursor-pointer"
                                >
                                  <Minus className="w-5 h-5" />
                                </button>
                                <input
                                  type="number"
                                  min={1}
                                  step={1}
                                  inputMode="numeric"
                                  value={row.count}
                                  onChange={(e) =>
                                    handleUpdateFindingRow(row.id, zone.id, {
                                      count: Math.max(1, Math.floor(Number(e.target.value) || 1))
                                    })
                                  }
                                  className="w-24 min-h-[44px] px-2 py-1.5 rounded-lg border border-slate-300 text-center text-base font-extrabold text-slate-900"
                                />
                                <button
                                  type="button"
                                  aria-label={t('forms.zones.increaseRowCountAria', { species: rowSpeciesDisplay })}
                                  onClick={() =>
                                    handleUpdateFindingRow(row.id, zone.id, {
                                      count: row.count + 1
                                    })
                                  }
                                  className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-900 flex items-center justify-center cursor-pointer"
                                >
                                  <Plus className="w-5 h-5" />
                                </button>
                                <span className="text-sm font-bold text-slate-700">{t('forms.shared.ekorUnit')}</span>
                              </div>

                              <input
                                type="text"
                                value={row.sisi || ''}
                                onChange={(e) =>
                                  handleUpdateFindingRow(row.id, zone.id, { sisi: e.target.value })
                                }
                                placeholder="Sisi / posisi..."
                                className="sm:w-40 min-h-[44px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-base text-slate-900"
                              />

                              <select
                                value={row.behavior || ''}
                                onChange={(e) =>
                                  handleUpdateFindingRow(row.id, zone.id, {
                                    behavior: e.target.value as ObservationBehavior | ''
                                  })
                                }
                                className="min-h-[44px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-base text-slate-900"
                              >
                                <option value="">{t('forms.zones.behaviorSelectRowDefault')}</option>
                                {OBSERVATION_BEHAVIOR_OPTIONS.map((b) => (
                                  <option key={b.value} value={b.value}>
                                    {getDomainLabel('observationBehavior', b.value, lang)}
                                  </option>
                                ))}
                              </select>

                              <input
                                type="text"
                                value={row.note || ''}
                                onChange={(e) =>
                                  handleUpdateFindingRow(row.id, zone.id, { note: e.target.value })
                                }
                                placeholder={t('forms.zones.noteRowPlaceholder')}
                                className="flex-1 min-w-[160px] min-h-[44px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-base text-slate-900"
                              />
                            </div>

                            {row.count > HIGH_COUNT_WARNING_THRESHOLD && (
                              <p className="text-sm font-bold text-amber-950 bg-amber-100 px-3 py-1.5 rounded-lg border border-amber-300">
                                {t('forms.zones.rowHighCountWarning', {
                                  count: formatLocaleNumber(row.count, lang),
                                  threshold: HIGH_COUNT_WARNING_THRESHOLD
                                })}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Pelumpuhan vs Selective Lethal Control Warning */}
      {pelumpuhanMismatch.hasMismatch && (
        <div className="p-3.5 rounded-xl bg-rose-50 border-2 border-rose-400 text-rose-950 text-sm font-semibold flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold text-rose-900">
              Peringatan Konsistensi: Perilaku &quot;Pelumpuhan&quot; tercatat, tetapi Selective Lethal Control masih Nihil
            </p>
            <p className="text-xs sm:text-sm text-rose-800 mt-0.5">
              Terdeteksi pada Zona {pelumpuhanMismatch.zonesAffected.join(', ')} ({pelumpuhanMismatch.speciesNames.join(', ')}). Harap isi bagian 4.2 Selective Lethal Control pada Seksi IV jika dilakukan pelumpuhan satwa, atau perbaiki perilaku temuan bila bukan pelumpuhan.
            </p>
          </div>
        </div>
      )}

      {/* Global High-Count Warnings Summary */}
      {highWarnings.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-sm font-semibold space-y-1">
          {highWarnings.map((w) => (
            <div key={w.findingId} className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>{w.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Ringkasan di akhir Bagian III */}
      <div className="rounded-xl border border-slate-300 bg-slate-50 p-4 space-y-4">
        <h4 className="text-base font-extrabold text-slate-900">
          {t('forms.zones.summaryTitle')}
        </h4>

        {/* Tabel per Zona */}
        <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
          <table className="w-full text-left text-sm sm:text-base">
            <thead className="bg-slate-100 text-slate-900 font-bold border-b border-slate-300">
              <tr>
                <th className="p-2.5">{t('forms.zones.colZone')}</th>
                <th className="p-2.5">{t('forms.zones.colStatus')}</th>
                <th className="p-2.5 text-center">{t('forms.zones.colSpeciesCount')}</th>
                <th className="p-2.5 text-right">{t('forms.zones.colTotalEkor')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {summaries.map((s) => (
                <tr key={s.zoneId} className="hover:bg-slate-50">
                  <td className="p-2.5 font-bold text-slate-900">
                    Z{s.zoneId} — {formatZoneDisplayName(s.zoneName, lang).replace(/^(Zona|Zone) \d+\s*[—-]\s*/i, '')}
                    {s.status === 'tidak_diamati' && s.alasan && (
                      <span className="block text-sm font-normal text-amber-900">
                        {t('forms.zones.reasonPrefix', {
                          reason: getDomainLabel('zoneNotObservedReason', s.alasan, lang)
                        })}
                      </span>
                    )}
                  </td>
                  <td className="p-2.5">{renderStatusBadge(s.status)}</td>
                  <td className="p-2.5 text-center font-semibold">
                    {s.status === 'tidak_diamati' ? (
                      <span className="text-amber-900 font-bold">{t('forms.zones.statusNotObservedBadge')}</span>
                    ) : (
                      formatLocaleNumber(s.speciesCount, lang)
                    )}
                  </td>
                  <td className="p-2.5 text-right font-extrabold text-slate-900">
                    {s.status === 'tidak_diamati' ? (
                      <span className="text-amber-900 font-bold">{t('forms.zones.statusNotObservedBadge')}</span>
                    ) : (
                      formatLocaleNumber(s.totalEkor, lang)
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Rekap per Spesies Lintas Zona */}
        <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
          <table className="w-full text-left text-sm sm:text-base">
            <thead className="bg-slate-100 text-slate-900 font-bold border-b border-slate-300">
              <tr>
                <th className="p-2.5">{t('forms.zones.colSpeciesCross')}</th>
                <th className="p-2.5 text-center">{t('forms.zones.colTotal')}</th>
                <th className="p-2.5">{t('forms.zones.colSpread')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {speciesRecap.length === 0 ? (
                <tr>
                  <td colSpan={3} className="p-3 text-center text-slate-600">
                    {t('forms.zones.noFindingsYet')}
                  </td>
                </tr>
              ) : (
                speciesRecap.map((sp) => (
                  <tr key={sp.speciesId} className="hover:bg-slate-50">
                    <td className="p-2.5 font-bold text-slate-900">
                      {resolveSpeciesLabel(sp.speciesId, sp.speciesName)}
                    </td>
                    <td className="p-2.5 text-center font-extrabold text-sky-900">
                      {formatLocaleNumber(sp.totalEkor, lang)} {t('forms.shared.ekorUnit')}
                    </td>
                    <td className="p-2.5 text-slate-800">{sp.zoneSpreadText}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Total Populasi Teramati & Jumlah Jenis Otomatis */}
        <div className="p-3.5 rounded-xl bg-sky-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="text-base font-bold block">{t('forms.zones.totalPopAutoLabel')}</span>
            <span className="text-xs text-sky-200">
              Jumlah jenis satwa unik: {formatLocaleNumber(distinctSpeciesCount, lang)} jenis
            </span>
          </div>
          <span className="text-xl font-black">
            {formatLocaleNumber(totalPopulasi, lang)} {t('forms.shared.ekorUnit')} ({formatLocaleNumber(distinctSpeciesCount, lang)} jenis)
          </span>
        </div>
      </div>

      {/* Sticky Footer Bar */}
      <div className="sticky bottom-2 z-20 bg-slate-900 text-white rounded-xl px-4 py-3 shadow-lg flex items-center justify-between gap-2 border border-slate-700">
        <span className="text-base font-extrabold">
          {t('forms.zones.stickyFooterTotal', {
            total: formatLocaleNumber(totalPopulasi, lang),
            completed: completedCount,
            active: activeZones.length
          })}
        </span>
        <span className="text-sm text-slate-300 hidden sm:inline">
          {t('forms.zones.stickyFooterHint')}
        </span>
      </div>

      {/* Confirmation Modal */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 border border-slate-300 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-rose-700 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-lg font-extrabold text-slate-900">{pendingConfirm.title}</h4>
                <p className="text-base text-slate-700 mt-1">{pendingConfirm.description}</p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-900 text-base font-semibold cursor-pointer"
              >
                {t('forms.shared.cancelBtn')}
              </button>
              <button
                type="button"
                onClick={handleConfirmAction}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-base font-bold cursor-pointer"
              >
                {t('forms.zones.confirmContinueBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
