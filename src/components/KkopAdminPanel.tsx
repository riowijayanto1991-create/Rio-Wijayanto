import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileUp,
  History,
  Layers,
  Lock,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  Upload
} from 'lucide-react';
import {
  KkopConfigDocument,
  KkopHatchPatternType,
  KkopHeightDatum,
  KkopRunwayCode,
  KkopSurface,
  KkopSurfaceTypeConfig,
  KkopVersionRecord
} from '../types/kkop';
import {
  KKOP_RUNWAY_OPTIONS,
  matchSurfaceTypeConfig
} from '../config/defaultKkopConfig';
import {
  computeGeoJsonBounds,
  geoJsonGeometryToLeafletLatLngs,
  KkopGeoJsonValidationResult,
  parseAndValidateKkopGeoJson
} from '../utils/kkopGeoUtils';
import {
  publishKkopGeoJsonVersion,
  saveKkopSurfaceTypesConfig,
  subscribeToKkopLayer,
  subscribeToKkopVersions
} from '../services/kkopService';

interface KkopAdminPanelProps {
  canManage: boolean;
  updatedByName: string;
}

const HATCH_LABELS: Record<KkopHatchPatternType, string> = {
  'diagonal-pos': 'Arsir Diagonal (/)',
  'diagonal-neg': 'Arsir Diagonal (\\)',
  crosshatch: 'Arsir Silang (X)',
  horizontal: 'Garis Horizontal',
  vertical: 'Garis Vertikal',
  dots: 'Pola Titik'
};

export const KkopAdminPanel: React.FC<KkopAdminPanelProps> = ({
  canManage,
  updatedByName
}) => {
  const [subTab, setSubTab] = useState<'upload' | 'types' | 'history'>('upload');
  const [activeSurfaces, setActiveSurfaces] = useState<KkopSurface[]>([]);
  const [kkopConfig, setKkopConfig] = useState<KkopConfigDocument | null>(null);
  const [versions, setVersions] = useState<KkopVersionRecord[]>([]);

  // Upload & metadata form state
  const [rawGeoJsonText, setRawGeoJsonText] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [docNomor, setDocNomor] = useState<string>('');
  const [docTanggal, setDocTanggal] = useState<string>('');
  const [versionNotes, setVersionNotes] = useState<string>('');

  // Optional fallback properties when GeoJSON features omit metadata properties
  const [defaultJenisKawasan, setDefaultJenisKawasan] = useState<string>('');
  const [defaultRunway, setDefaultRunway] = useState<KkopRunwayCode | ''>('');
  const [defaultHeightM, setDefaultHeightM] = useState<string>('');
  const [defaultDatum, setDefaultDatum] = useState<KkopHeightDatum>('MSL');

  const [validationResult, setValidationResult] = useState<KkopGeoJsonValidationResult | null>(
    null
  );
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [publishFeedback, setPublishFeedback] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);

  // Configurable surface types draft
  const [typesDraft, setTypesDraft] = useState<KkopSurfaceTypeConfig[]>([]);
  const [isSavingTypes, setIsSavingTypes] = useState<boolean>(false);
  const [typesFeedback, setTypesFeedback] = useState<string | null>(null);

  // Preview map refs
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewMapRef = useRef<L.Map | null>(null);
  const previewLayerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    const unsubLayer = subscribeToKkopLayer((snap) => {
      setActiveSurfaces(snap.surfaces);
      setKkopConfig(snap.config);
      setTypesDraft(snap.config.surfaceTypes.map((t) => ({ ...t })));
      if (snap.config.sumberDokumen) {
        setDocNomor((prev) => prev || snap.config.sumberDokumen?.nomor || '');
        setDocTanggal((prev) => prev || snap.config.sumberDokumen?.tanggal || '');
      }
    });
    const unsubVersions = subscribeToKkopVersions((list) => {
      setVersions(list);
    });
    return () => {
      unsubLayer();
      unsubVersions();
    };
  }, []);

  // Re-validate whenever inputs change and GeoJSON is present
  const handleValidateGeoJson = (textOverride?: string) => {
    const src = textOverride !== undefined ? textOverride : rawGeoJsonText;
    if (!src.trim() || !kkopConfig) {
      setValidationResult(null);
      return;
    }
    const numericDefaultH =
      defaultHeightM.trim() !== '' && Number.isFinite(Number(defaultHeightM))
        ? Number(defaultHeightM)
        : null;
    const res = parseAndValidateKkopGeoJson(src, {
      defaultJenisKawasan: defaultJenisKawasan || undefined,
      defaultRunway: defaultRunway || undefined,
      defaultBatasKetinggianM: numericDefaultH,
      defaultDatum,
      sumberDokumen: {
        nomor: docNomor.trim(),
        tanggal: docTanggal.trim()
      },
      nextVersion: Number(kkopConfig.activeVersion || 0) + 1,
      surfaceTypes: kkopConfig.surfaceTypes
    });
    setValidationResult(res);
  };

  // Render preview Leaflet map before publishing
  useEffect(() => {
    const surfacesToPreview = validationResult?.valid
      ? validationResult.surfaces
      : activeSurfaces;

    if (subTab !== 'upload' || !previewContainerRef.current) return;

    if (!previewMapRef.current) {
      const map = L.map(previewContainerRef.current, {
        center: [-6.1256, 106.6558],
        zoom: 12,
        zoomControl: true
      });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
        maxZoom: 18
      }).addTo(map);
      const group = L.layerGroup().addTo(map);
      previewMapRef.current = map;
      previewLayerGroupRef.current = group;
    }

    const map = previewMapRef.current;
    const group = previewLayerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    if (surfacesToPreview.length > 0 && kkopConfig) {
      surfacesToPreview.forEach((surf) => {
        const typeCfg = matchSurfaceTypeConfig(kkopConfig.surfaceTypes, surf.jenisKawasan);
        const color = typeCfg?.color || '#0284c7';
        const latLngs = geoJsonGeometryToLeafletLatLngs(surf.geometry, 0);
        const poly = L.polygon(latLngs as any, {
          color,
          weight: 2,
          fillColor: color,
          fillOpacity: 0.25
        });
        poly.bindTooltip(
          `<strong>${surf.jenisKawasan}</strong><br/>Runway: ${surf.runwayTerkait}<br/>Batas: ${surf.batasKetinggian.nilai} m ${surf.batasKetinggian.datum}`,
          { sticky: true }
        );
        group.addLayer(poly);
      });

      const bounds = computeGeoJsonBounds(surfacesToPreview);
      if (bounds) {
        map.fitBounds(
          [
            [bounds.minLat, bounds.minLng],
            [bounds.maxLat, bounds.maxLng]
          ],
          { padding: [20, 20] }
        );
      }
    }

    setTimeout(() => {
      map.invalidateSize();
    }, 100);
  }, [subTab, validationResult, activeSurfaces, kkopConfig]);

  useEffect(() => {
    return () => {
      if (previewMapRef.current) {
        previewMapRef.current.remove();
        previewMapRef.current = null;
        previewLayerGroupRef.current = null;
      }
    };
  }, []);

  if (!canManage) {
    return (
      <div className="p-5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 flex items-start gap-3 text-base">
        <Lock className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
        <div>
          <h4 className="font-bold text-lg">Akses Ditolak (Khusus Administrator)</h4>
          <p className="text-base mt-1">
            Unggah GeoJSON KKOP dan pengaturan jenis kawasan hanya dapat diakses oleh pengguna dengan izin Administrator (<code className="font-mono">Users.Manage</code>).
          </p>
        </div>
      </div>
    );
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setRawGeoJsonText(content);
      handleValidateGeoJson(content);
    };
    reader.readAsText(file);
  };

  const handlePublish = async () => {
    if (!kkopConfig || !validationResult?.valid) return;
    setIsPublishing(true);
    setPublishError(null);
    setPublishFeedback(null);
    try {
      const result = await publishKkopGeoJsonVersion({
        surfaces: validationResult.surfaces,
        sumberDokumen: {
          nomor: docNomor.trim(),
          tanggal: docTanggal.trim()
        },
        currentConfig: kkopConfig,
        uploadedBy: updatedByName,
        notes: versionNotes.trim()
      });
      setPublishFeedback(
        `Berhasil menerbitkan KKOP Versi v${result.config.activeVersion} (${result.surfaces.length} poligon permukaan, dokumen ${result.config.sumberDokumen?.nomor}).`
      );
      setVersionNotes('');
    } catch (err) {
      setPublishError(
        `Gagal menerbitkan data KKOP: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setIsPublishing(false);
    }
  };

  const handleSaveTypes = async () => {
    if (!kkopConfig) return;
    setIsSavingTypes(true);
    setTypesFeedback(null);
    try {
      const saved = await saveKkopSurfaceTypesConfig(kkopConfig, typesDraft, updatedByName);
      setKkopConfig(saved);
      setTypesFeedback('Daftar konfigurasi jenis kawasan KKOP berhasil disimpan.');
    } catch (err) {
      setTypesFeedback(
        `Gagal menyimpan jenis kawasan: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setIsSavingTypes(false);
    }
  };

  return (
    <div className="space-y-5 text-base">
      {/* Header status */}
      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 className="font-bold text-lg text-slate-900 dark:text-white flex items-center gap-2">
            <Layers className="w-5 h-5 text-sky-600" />
            <span>Manajemen Data KKOP CGK (GeoJSON Resmi)</span>
          </h4>
          <p className="text-base text-slate-600 dark:text-slate-300 mt-0.5">
            Versi Aktif: <strong>v{kkopConfig?.activeVersion || 0}</strong> •{' '}
            {activeSurfaces.length} permukaan aktif
            {kkopConfig?.sumberDokumen
              ? ` • Dokumen: ${kkopConfig.sumberDokumen.nomor} (${kkopConfig.sumberDokumen.tanggal})`
              : ' • Belum ada dokumen resmi terunggah'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab('upload')}
            className={`px-3.5 py-2 rounded-xl font-semibold text-base flex items-center gap-1.5 cursor-pointer ${
              subTab === 'upload'
                ? 'bg-sky-600 text-white'
                : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Upload className="w-4 h-4" />
            <span>Unggah &amp; Preview</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('types')}
            className={`px-3.5 py-2 rounded-xl font-semibold text-base flex items-center gap-1.5 cursor-pointer ${
              subTab === 'types'
                ? 'bg-sky-600 text-white'
                : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Jenis Kawasan</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`px-3.5 py-2 rounded-xl font-semibold text-base flex items-center gap-1.5 cursor-pointer ${
              subTab === 'history'
                ? 'bg-sky-600 text-white'
                : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Riwayat ({versions.length})</span>
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: UPLOAD & PREVIEW */}
      {subTab === 'upload' && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-100 flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-1" />
            <p className="text-base leading-snug">
              Gunakan hanya berkas GeoJSON (CRS <strong>WGS84</strong>) dari dokumen KKOP CGK resmi yang ditetapkan otoritas penerbangan. Sistem memvalidasi bounds koordinat, geometri Polygon/MultiPolygon, batas ketinggian, datum acuan, dan sumber dokumen sebelum dipublikasikan.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-base mb-1" htmlFor="kkop-doc-nomor">
                Nomor Dokumen Sumber Resmi *
              </label>
              <input
                id="kkop-doc-nomor"
                type="text"
                value={docNomor}
                onChange={(e) => setDocNomor(e.target.value)}
                placeholder="Contoh: KM / SK Penetapan KKOP CGK"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base"
              />
            </div>
            <div>
              <label className="block font-semibold text-base mb-1" htmlFor="kkop-doc-tgl">
                Tanggal Dokumen Sumber *
              </label>
              <input
                id="kkop-doc-tgl"
                type="date"
                value={docTanggal}
                onChange={(e) => setDocTanggal(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base"
              />
            </div>
          </div>

          {/* Optional fallback properties if GeoJSON features don't carry metadata */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="font-semibold text-base text-slate-800 dark:text-slate-200">
              Metadata Bawaan Fitur (dipakai hanya jika properti GeoJSON tidak menyertakan nilai)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-base font-medium mb-1">Jenis Kawasan</label>
                <select
                  value={defaultJenisKawasan}
                  onChange={(e) => setDefaultJenisKawasan(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base"
                >
                  <option value="">Ambil dari properti GeoJSON</option>
                  {(kkopConfig?.surfaceTypes || []).map((t) => (
                    <option key={t.id} value={t.nama}>
                      {t.nama}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-base font-medium mb-1">Runway Terkait</label>
                <select
                  value={defaultRunway}
                  onChange={(e) => setDefaultRunway(e.target.value as KkopRunwayCode | '')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base"
                >
                  <option value="">Ambil dari properti GeoJSON</option>
                  {KKOP_RUNWAY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.value}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-base font-medium mb-1">Batas Tinggi (m)</label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={defaultHeightM}
                  onChange={(e) => setDefaultHeightM(e.target.value)}
                  placeholder="Dari GeoJSON"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base font-mono"
                />
              </div>
              <div>
                <label className="block text-base font-medium mb-1">Datum Bawaan</label>
                <select
                  value={defaultDatum}
                  onChange={(e) => setDefaultDatum(e.target.value as KkopHeightDatum)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base"
                >
                  <option value="MSL">MSL</option>
                  <option value="AGL">AGL</option>
                </select>
              </div>
            </div>
          </div>

          {/* File picker + raw GeoJSON textarea */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-bold text-base flex items-center gap-2">
                <FileUp className="w-5 h-5 text-sky-600" />
                <span>Berkas GeoJSON Resmi (.geojson / .json)</span>
              </label>
              <label className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold text-base cursor-pointer inline-flex items-center gap-2">
                <Upload className="w-4 h-4" />
                <span>{fileName ? `Ganti File (${fileName})` : 'Pilih File GeoJSON'}</span>
                <input
                  type="file"
                  accept=".geojson,.json,application/geo+json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>

            <textarea
              rows={5}
              value={rawGeoJsonText}
              onChange={(e) => setRawGeoJsonText(e.target.value)}
              placeholder='Tempel isi FeatureCollection GeoJSON WGS84 di sini atau unggah berkas di atas...'
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-base"
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
              <div>
                <label className="block font-semibold text-base mb-1">
                  Catatan Pembaruan Versi (Opsional)
                </label>
                <input
                  type="text"
                  value={versionNotes}
                  onChange={(e) => setVersionNotes(e.target.value)}
                  placeholder="Mis. Pembaruan peta KKOP CGK sesuai SK terbaru"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleValidateGeoJson()}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-base flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Eye className="w-5 h-5" />
                  <span>Validasi &amp; Preview Peta</span>
                </button>
                <button
                  type="button"
                  disabled={!validationResult?.valid || isPublishing}
                  onClick={handlePublish}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white font-bold text-base flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Save className="w-5 h-5" />
                  <span>{isPublishing ? 'Menerbitkan...' : 'Terbitkan Versi Baru'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Validation Output */}
          {validationResult && (
            <div className="space-y-2.5">
              {validationResult.errors.length > 0 && (
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 space-y-1.5">
                  <div className="font-bold text-base flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                    <span>Validasi Gagal ({validationResult.errors.length} galat)</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-1 text-base">
                    {validationResult.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              {validationResult.warnings.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 space-y-1">
                  {validationResult.warnings.map((w, i) => (
                    <p key={i} className="text-base">
                      • {w}
                    </p>
                  ))}
                </div>
              )}

              {validationResult.valid && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 flex items-center gap-2.5">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                  <span className="text-base font-bold">
                    GeoJSON Valid: {validationResult.surfaces.length} permukaan KKOP siap dipratinjau &amp; diterbitkan sebagai Versi v
                    {Number(kkopConfig?.activeVersion || 0) + 1}.
                  </span>
                </div>
              )}
            </div>
          )}

          {publishFeedback && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold text-base">
              {publishFeedback}
            </div>
          )}
          {publishError && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 font-bold text-base">
              {publishError}
            </div>
          )}

          {/* Embedded Map Preview Before Publish */}
          <div className="space-y-2">
            <div className="font-bold text-base flex items-center justify-between">
              <span>
                Pratinjau Peta ({validationResult?.valid ? 'Calon Versi Baru' : 'Data KKOP Aktif'})
              </span>
              <span className="text-base font-normal text-slate-500">
                {(validationResult?.valid ? validationResult.surfaces : activeSurfaces).length} poligon
              </span>
            </div>
            <div
              ref={previewContainerRef}
              className="w-full h-72 rounded-xl border border-slate-300 dark:border-slate-700 overflow-hidden bg-slate-100"
            />
          </div>
        </div>
      )}

      {/* SUB-TAB 2: CONFIGURABLE SURFACE TYPES */}
      {subTab === 'types' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-base text-slate-600 dark:text-slate-300">
              Konfigurasi daftar jenis kawasan KKOP, warna, pola arsir, dan status aktif.
            </p>
            <button
              type="button"
              onClick={() =>
                setTypesDraft((prev) => [
                  ...prev,
                  {
                    id: `kawasan-kustom-${Date.now()}`,
                    nama: 'Kawasan KKOP Baru',
                    kode: 'KUSTOM',
                    color: '#0284c7',
                    hatchPattern: 'diagonal-pos',
                    urutan: prev.length + 1,
                    aktif: true
                  }
                ])
              }
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold text-base flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Jenis Kawasan</span>
            </button>
          </div>

          <div className="space-y-3">
            {typesDraft.map((item, idx) => (
              <div
                key={item.id}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
              >
                <div className="md:col-span-5">
                  <label className="block text-base font-medium mb-1">Nama Kawasan</label>
                  <input
                    type="text"
                    value={item.nama}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTypesDraft((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, nama: val } : row))
                      );
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-base font-medium mb-1">Kode</label>
                  <input
                    type="text"
                    value={item.kode}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTypesDraft((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, kode: val } : row))
                      );
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-base"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-base font-medium mb-1">Pola Arsir</label>
                  <select
                    value={item.hatchPattern}
                    onChange={(e) => {
                      const val = e.target.value as KkopHatchPatternType;
                      setTypesDraft((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, hatchPattern: val } : row))
                      );
                    }}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base"
                  >
                    {Object.entries(HATCH_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-1">
                  <label className="block text-base font-medium mb-1">Warna</label>
                  <input
                    type="color"
                    value={item.color}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTypesDraft((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, color: val } : row))
                      );
                    }}
                    className="w-full h-10 rounded-lg border border-slate-300 cursor-pointer"
                  />
                </div>
                <div className="md:col-span-2 flex items-center justify-between gap-2 pt-4 md:pt-0">
                  <label className="flex items-center gap-1.5 text-base font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={item.aktif}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setTypesDraft((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, aktif: checked } : row))
                        );
                      }}
                    />
                    <span>Aktif</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setTypesDraft((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                    title="Hapus jenis kawasan"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-3">
            {typesFeedback && (
              <span className="text-base font-semibold text-emerald-700 dark:text-emerald-400">
                {typesFeedback}
              </span>
            )}
            <button
              type="button"
              disabled={isSavingTypes}
              onClick={handleSaveTypes}
              className="ml-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-base flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-5 h-5" />
              <span>{isSavingTypes ? 'Menyimpan...' : 'Simpan Konfigurasi Kawasan'}</span>
            </button>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: VERSION HISTORY */}
      {subTab === 'history' && (
        <div className="space-y-3">
          {versions.length === 0 ? (
            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-700 text-center text-base text-slate-500">
              Belum ada riwayat publikasi versi KKOP.
            </div>
          ) : (
            versions.map((v) => (
              <div
                key={v.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-base text-slate-900 dark:text-white">
                    Versi v{v.versi} (dari v{v.previousVersion}) • {v.surfaceCount} permukaan
                  </div>
                  <span className="text-base text-slate-500 font-mono">
                    {new Date(v.uploadedAt).toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="text-base text-slate-700 dark:text-slate-300">
                  Pengunggah: <strong>{v.uploadedBy}</strong> • Dokumen:{' '}
                  <strong>{v.sumberDokumen.nomor}</strong> ({v.sumberDokumen.tanggal})
                </div>
                {v.notes && (
                  <p className="text-base text-slate-600 dark:text-slate-400">{v.notes}</p>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
