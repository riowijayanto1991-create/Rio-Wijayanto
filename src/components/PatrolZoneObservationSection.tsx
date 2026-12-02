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
  deriveZoneStatus,
  upsertZoneFinding,
  countCompletedZones,
  getSortedActiveZones,
  getHighCountWarnings,
  HIGH_COUNT_WARNING_THRESHOLD
} from '../utils/patrolZoneCalculator';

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
}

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
  validationErrors = []
}) => {
  const activeZones = useMemo(() => getSortedActiveZones(zones), [zones]);

  // Strictly 1 expanded zone accordion at a time
  const [openZoneId, setOpenZoneId] = useState<number>(() => activeZones[0]?.id || 1);
  const [openInfoZoneId, setOpenInfoZoneId] = useState<number | null>(null);

  // Per-zone draft add-finding row state
  const [selectedSpeciesByZone, setSelectedSpeciesByZone] = useState<Record<number, SpeciesCatalogOption | null>>({});
  const [speciesDropdownOpenZone, setSpeciesDropdownOpenZone] = useState<number | null>(null);
  const [speciesSearchByZone, setSpeciesSearchByZone] = useState<Record<number, string>>({});
  const [selectedSubAreaByZone, setSelectedSubAreaByZone] = useState<Record<number, string>>({});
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

  const completedCount = useMemo(() => countCompletedZones(summaries), [summaries]);
  const highWarnings = useMemo(() => getHighCountWarnings(zoneFindings), [zoneFindings]);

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
      setPendingConfirm({
        type: 'reset_zone_to_nihil',
        zoneId: zone.id,
        title: `Ubah Zona ${zone.id} menjadi Nihil (0 ekor)?`,
        description: `${findingsInZone.length} baris temuan di Zona ${zone.id} akan dihapus. Anda dapat menggunakan tombol "Urungkan" setelahnya.`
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
      setPendingConfirm({
        type: 'reset_zone_to_tidak_diamati',
        zoneId: zone.id,
        title: `Tandai Zona ${zone.id} sebagai Tidak Diamati?`,
        description: `${findingsInZone.length} baris temuan di Zona ${zone.id} akan dihapus dan Anda wajib mengisi alasan tidak diamati.`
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

    if (type === 'delete_row' && findingId) {
      const removed = zoneFindings.find((f) => f.id === findingId);
      pushUndo(`Penghapusan ${removed?.speciesNama || 'baris temuan'} di Zona ${zoneId}`);
      const nextFindings = zoneFindings.filter((f) => f.id !== findingId);
      const stillHasRows = nextFindings.some((f) => f.zoneId === zoneId && f.count >= 1);
      const nextEntries = stillHasRows
        ? zoneEntries
        : buildPatchedEntries(zoneEntries, zoneId, { status: 'belum' });
      commitZoneState(nextEntries, nextFindings);
    } else if (type === 'reset_zone_to_nihil') {
      pushUndo(`Reset temuan Zona ${zoneId} menjadi Nihil`);
      const nextFindings = zoneFindings.filter((f) => f.zoneId !== zoneId);
      const nextEntries = buildPatchedEntries(zoneEntries, zoneId, {
        status: 'nihil',
        alasan: undefined
      });
      commitZoneState(nextEntries, nextFindings);
    } else if (type === 'reset_zone_to_tidak_diamati') {
      pushUndo(`Reset temuan Zona ${zoneId} menjadi Tidak diamati`);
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
      setMergeFeedback({ zoneId: zone.id, message: 'Pilih atau ketik jenis satwa terlebih dahulu.' });
      return;
    }

    const activeSubAreas = zone.subAreas.filter((sa) => sa.aktif);
    const chosenSubId = selectedSubAreaByZone[zone.id] || '';
    const chosenSubObj = activeSubAreas.find((sa) => sa.id === chosenSubId);

    if (zone.subAreaWajib && activeSubAreas.length > 0 && !chosenSubId) {
      setMergeFeedback({ zoneId: zone.id, message: 'Sub-area wajib dipilih untuk zona ini sebelum menambah temuan.' });
      return;
    }

    const countVal = Math.max(1, Math.floor(Number(draftCountByZone[zone.id]) || 1));
    const behavior = draftBehaviorByZone[zone.id] || '';
    const note = (draftNoteByZone[zone.id] || '').trim();

    const result = upsertZoneFinding(zoneFindings, {
      zoneId: zone.id,
      subAreaId: chosenSubObj?.id || undefined,
      subAreaNama: chosenSubObj?.nama || undefined,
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
    setDraftNoteByZone((prev) => ({ ...prev, [zone.id]: '' }));
    setDraftBehaviorByZone((prev) => ({ ...prev, [zone.id]: '' }));
    setSelectedSpeciesByZone((prev) => ({ ...prev, [zone.id]: null }));
    setSpeciesSearchByZone((prev) => ({ ...prev, [zone.id]: '' }));
    setSpeciesDropdownOpenZone(null);

    if (result.merged) {
      setMergeFeedback({
        zoneId: zone.id,
        message: `${speciesNama}${chosenSubObj ? ` (${chosenSubObj.nama})` : ''} sudah tercatat di zona ini — jumlah ditambahkan otomatis (+${countVal}).`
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
            <span>Ada temuan</span>
          </span>
        );
      case 'nihil':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-300 text-sm font-bold">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Nihil</span>
          </span>
        );
      case 'tidak_diamati':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-100 text-amber-950 border border-amber-300 text-sm font-bold">
            <Slash className="w-4 h-4 text-amber-800 shrink-0" />
            <span>Tidak diamati</span>
          </span>
        );
      case 'belum':
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-800 border border-slate-300 text-sm font-semibold">
            <CircleDashed className="w-4 h-4 text-slate-600 shrink-0" />
            <span>Belum diamati</span>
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
            III. TEMUAN SATWA LIAR (PER ZONA 1–6 &amp; SUB-AREA)
          </span>
          <span className="text-sm text-slate-700">
            Konfigurasi Zona v{zoneConfigVersion} • Unit terkecil: Sub-area / titik pengamatan
          </span>
        </div>

        {canManageZoneConfig && onOpenZoneConfigAdmin && (
          <button
            type="button"
            onClick={onOpenZoneConfigAdmin}
            className="min-h-[44px] px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
          >
            <Settings2 className="w-4 h-4 text-sky-700" />
            <span>Kelola Konfigurasi Zona</span>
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
              <span>Urungkan</span>
            </button>
            <button
              type="button"
              onClick={() => setUndoSnapshot(null)}
              className="min-h-[44px] px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-sm font-semibold cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Blocking Validation Summary if attempted finalize */}
      {validationErrors.length > 0 && (
        <div className="p-4 rounded-xl bg-rose-50 border-2 border-rose-400 text-rose-950 space-y-1.5">
          <div className="flex items-center gap-2 font-extrabold text-base text-rose-900">
            <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0" />
            <span>Laporan belum dapat difinalisasi ({validationErrors.length} hal perlu dilengkapi):</span>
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

          const searchText = (speciesSearchByZone[zone.id] || '').trim().toLowerCase();
          const filteredSpecies = SPECIES_CATALOG_OPTIONS.filter((sp) => {
            if (!searchText) return true;
            return (
              sp.nama.toLowerCase().includes(searchText) ||
              sp.namaIlmiah.toLowerCase().includes(searchText) ||
              sp.namaInggris.toLowerCase().includes(searchText)
            );
          });
          const frequentMatches = filteredSpecies.filter((s) => s.isFrequent);
          const otherMatches = filteredSpecies.filter((s) => !s.isFrequent);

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
                        {zone.nama}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5">
                        {renderStatusBadge(status)}
                        <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-slate-100 text-slate-900 border border-slate-300 text-sm font-extrabold">
                          Subtotal: {subtotal} ekor
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setOpenInfoZoneId(isInfoOpen ? null : zone.id)}
                      aria-label={`Aturan batas Zona ${zone.id}`}
                      title="Lihat aturan batas zona & cakupan area"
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
                      aria-label={isOpen ? `Tutup Zona ${zone.id}` : `Buka Zona ${zone.id}`}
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
                      <span className="font-extrabold text-sky-950">Aturan Batas Zona {zone.id}</span>
                      <button
                        type="button"
                        onClick={() => setOpenInfoZoneId(null)}
                        className="text-slate-600 hover:text-slate-900 p-1 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-slate-800">{zone.aturanBatasZona}</p>
                    <p className="text-slate-700">
                      <strong>Cakupan:</strong> {zone.deskripsi}
                    </p>
                  </div>
                )}
              </div>

              {/* Expanded Accordion Body */}
              {isOpen && (
                <div className="px-3 pb-4 sm:px-4 space-y-4 border-t border-slate-200 pt-4">
                  <p className="text-sm text-slate-700">{zone.deskripsi}</p>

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
                      <span>Zona ini nihil satwa (0 ekor)</span>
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
                      <span>Tidak diamati</span>
                    </button>
                  </div>

                  {/* Alasan wajib bila Tidak diamati */}
                  {status === 'tidak_diamati' ? (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-2.5">
                      <label className="block text-base font-bold text-amber-950">
                        Alasan Zona Tidak Diamati <span className="text-rose-700">*</span>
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
                              {reason}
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
                        placeholder="Tuliskan alasan spesifik (mis. hujan lebat, penutupan akses, di luar rute)..."
                        className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-amber-400 bg-white text-base text-slate-900"
                      />
                    </div>
                  ) : (
                    /* Upaya pengamatan (wajib bila bukan Tidak diamati) */
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                        <Clock className="w-4 h-4 text-sky-700" />
                        <span>Upaya Pengamatan Zona {zone.id} (Wajib untuk normalisasi data)</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-sm font-semibold text-slate-800 mb-1">
                            Durasi (menit) <span className="text-rose-700">*</span>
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
                            placeholder="Contoh: 20"
                            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base font-semibold text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-slate-800 mb-1">
                            Jumlah titik dikunjungi <span className="text-rose-700">*</span>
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
                            placeholder="Contoh: 4"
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
                        Catat Temuan Satwa di Zona {zone.id}
                      </h4>

                      {/* 1. Jenis satwa searchable dropdown */}
                      <div className="relative">
                        <label className="block text-sm font-bold text-slate-800 mb-1">
                          Jenis Satwa (spesies sering muncul di atas)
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
                              ? `${chosenSpecies.nama} (${chosenSpecies.namaIlmiah})`
                              : speciesSearchByZone[zone.id]
                              ? `Spesies kustom: ${speciesSearchByZone[zone.id]}`
                              : 'Pilih jenis satwa...'}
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
                                placeholder="Cari nama burung/satwa atau nama latin..."
                                className="flex-1 min-h-[40px] bg-transparent text-base text-slate-900 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setSpeciesDropdownOpenZone(null)}
                                className="min-h-[40px] px-2 text-sm font-semibold text-slate-600 cursor-pointer"
                              >
                                Tutup
                              </button>
                            </div>

                            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                              {frequentMatches.length > 0 && (
                                <div>
                                  <div className="px-3 py-1.5 bg-sky-50 text-xs font-extrabold uppercase tracking-wider text-sky-900">
                                    Spesies Sering Teramati
                                  </div>
                                  {frequentMatches.map((sp) => (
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
                                      <span className="text-base font-bold text-slate-900">{sp.nama}</span>
                                      <span className="text-sm text-slate-600 italic">{sp.namaIlmiah}</span>
                                    </button>
                                  ))}
                                </div>
                              )}

                              {otherMatches.length > 0 && (
                                <div>
                                  <div className="px-3 py-1.5 bg-slate-100 text-xs font-extrabold uppercase tracking-wider text-slate-700">
                                    Katalog Satwa Lainnya
                                  </div>
                                  {otherMatches.map((sp) => (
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
                                      <span className="text-base font-medium text-slate-900">{sp.nama}</span>
                                      <span className="text-sm text-slate-600 italic">{sp.namaIlmiah}</span>
                                    </button>
                                  ))}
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
                                  + Gunakan nama kustom: &quot;{speciesSearchByZone[zone.id]}&quot;
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* 2. Sub-area chips */}
                      <div>
                        <label className="block text-sm font-bold text-slate-800 mb-1.5">
                          Sub-area / Titik Pengamatan{' '}
                          {zone.subAreaWajib ? (
                            <span className="text-rose-700">(Wajib)</span>
                          ) : (
                            <span className="text-slate-600 font-normal">(Opsional)</span>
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
                                Umum Zona {zone.id}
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
                            Belum ada sub-area terdaftar untuk Zona {zone.id}. (Administrator dapat menambahkannya di menu Konfigurasi Zona).
                          </p>
                        )}
                      </div>

                      {/* 3. Jumlah Stepper >= 44px + Perilaku */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-sm font-bold text-slate-800 mb-1">
                            Jumlah (ekor, bilangan bulat ≥ 1)
                          </label>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              aria-label="Kurangi jumlah"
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
                              aria-label="Tambah jumlah"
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
                              Peringatan: Jumlah &gt; {HIGH_COUNT_WARNING_THRESHOLD} ekor. Pastikan angka pengamatan sudah benar.
                            </p>
                          )}
                        </div>

                        <div>
                          <label className="block text-sm font-bold text-slate-800 mb-1">
                            Perilaku (Opsional)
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
                            <option value="">-- Pilih perilaku --</option>
                            {OBSERVATION_BEHAVIOR_OPTIONS.map((b) => (
                              <option key={b.value} value={b.value}>
                                {b.label}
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
                          placeholder="Keterangan singkat (mis. melintas di dekat bahu runway)..."
                          className="flex-1 min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-base text-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddFindingToZone(zone)}
                          className="min-h-[44px] px-5 py-2.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-base font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 shadow-xs"
                        >
                          <Plus className="w-5 h-5" />
                          <span>Tambahkan Temuan</span>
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
                        Daftar Temuan Tercatat di Zona {zone.id} ({zoneFindingsList.length} baris)
                      </h5>
                      {zoneFindingsList.map((row) => (
                        <div
                          key={row.id}
                          className="p-3 rounded-xl border border-slate-300 bg-white space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-base font-extrabold text-slate-900">
                                {row.speciesNama}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 mt-1">
                                {row.subAreaNama ? (
                                  <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-sm font-bold text-slate-900">
                                    Sub-area: {row.subAreaNama}
                                  </span>
                                ) : (
                                  <span className="text-sm text-slate-600">Sub-area: Umum Zona {zone.id}</span>
                                )}
                                {row.behavior && (
                                  <span className="px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sm font-semibold text-sky-900 capitalize">
                                    {row.behavior}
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
                                  title: `Hapus temuan "${row.speciesNama}"?`,
                                  description: `Data ${row.speciesNama} (${row.count} ekor) pada Zona ${zone.id} akan dihapus. Anda dapat mengurungkannya setelah dihapus.`
                                })
                              }
                              aria-label={`Hapus ${row.speciesNama}`}
                              className="min-h-[44px] min-w-[44px] rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-5 h-5" />
                            </button>
                          </div>

                          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                aria-label={`Kurangi jumlah ${row.speciesNama}`}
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
                                aria-label={`Tambah jumlah ${row.speciesNama}`}
                                onClick={() =>
                                  handleUpdateFindingRow(row.id, zone.id, {
                                    count: row.count + 1
                                  })
                                }
                                className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-900 flex items-center justify-center cursor-pointer"
                              >
                                <Plus className="w-5 h-5" />
                              </button>
                              <span className="text-sm font-bold text-slate-700">ekor</span>
                            </div>

                            <select
                              value={row.behavior || ''}
                              onChange={(e) =>
                                handleUpdateFindingRow(row.id, zone.id, {
                                  behavior: e.target.value as ObservationBehavior | ''
                                })
                              }
                              className="min-h-[44px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-base text-slate-900"
                            >
                              <option value="">Perilaku (opsional)</option>
                              {OBSERVATION_BEHAVIOR_OPTIONS.map((b) => (
                                <option key={b.value} value={b.value}>
                                  {b.label}
                                </option>
                              ))}
                            </select>

                            <input
                              type="text"
                              value={row.note || ''}
                              onChange={(e) =>
                                handleUpdateFindingRow(row.id, zone.id, { note: e.target.value })
                              }
                              placeholder="Keterangan singkat..."
                              className="flex-1 min-h-[44px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-base text-slate-900"
                            />
                          </div>

                          {row.count > HIGH_COUNT_WARNING_THRESHOLD && (
                            <p className="text-sm font-bold text-amber-950 bg-amber-100 px-3 py-1.5 rounded-lg border border-amber-300">
                              Peringatan: Angka {row.count} ekor melebihi {HIGH_COUNT_WARNING_THRESHOLD}. Pastikan jumlah valid (tidak memblokir simpan).
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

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
          Ringkasan Pengamatan Satwa Liar (Dihitung Otomatis)
        </h4>

        {/* Tabel per Zona */}
        <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
          <table className="w-full text-left text-sm sm:text-base">
            <thead className="bg-slate-100 text-slate-900 font-bold border-b border-slate-300">
              <tr>
                <th className="p-2.5">Zona</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5 text-center">Jml Spesies</th>
                <th className="p-2.5 text-right">Total Ekor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {summaries.map((s) => (
                <tr key={s.zoneId} className="hover:bg-slate-50">
                  <td className="p-2.5 font-bold text-slate-900">
                    Z{s.zoneId} — {s.zoneName.replace(/^Zona \d+\s*[—-]\s*/i, '')}
                    {s.status === 'tidak_diamati' && s.alasan && (
                      <span className="block text-sm font-normal text-amber-900">
                        Alasan: {s.alasan}
                      </span>
                    )}
                  </td>
                  <td className="p-2.5">{renderStatusBadge(s.status)}</td>
                  <td className="p-2.5 text-center font-semibold">{s.speciesCount}</td>
                  <td className="p-2.5 text-right font-extrabold text-slate-900">{s.totalEkor}</td>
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
                <th className="p-2.5">Spesies (Lintas Zona)</th>
                <th className="p-2.5 text-center">Total</th>
                <th className="p-2.5">Sebaran Zona</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {speciesRecap.length === 0 ? (
                <tr>
                  <td colSpan={3} className="p-3 text-center text-slate-600">
                    Belum ada temuan satwa di seluruh zona.
                  </td>
                </tr>
              ) : (
                speciesRecap.map((sp) => (
                  <tr key={sp.speciesId} className="hover:bg-slate-50">
                    <td className="p-2.5 font-bold text-slate-900">{sp.speciesName}</td>
                    <td className="p-2.5 text-center font-extrabold text-sky-900">{sp.totalEkor} ekor</td>
                    <td className="p-2.5 text-slate-800">{sp.zoneSpreadText}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Total Populasi Teramati Otomatis */}
        <div className="p-3.5 rounded-xl bg-sky-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="text-base font-bold">Total Populasi Teramati (Otomatis Lintas Zona):</span>
          <span className="text-xl font-black">{totalPopulasi} ekor</span>
        </div>
      </div>

      {/* Sticky Footer Bar */}
      <div className="sticky bottom-2 z-20 bg-slate-900 text-white rounded-xl px-4 py-3 shadow-lg flex items-center justify-between gap-2 border border-slate-700">
        <span className="text-base font-extrabold">
          Total: {totalPopulasi} ekor | Zona terisi: {completedCount}/{activeZones.length}
        </span>
        <span className="text-sm text-slate-300 hidden sm:inline">
          Dihitung otomatis dari data sub-area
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
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmAction}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-base font-bold cursor-pointer"
              >
                Ya, Lanjutkan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
