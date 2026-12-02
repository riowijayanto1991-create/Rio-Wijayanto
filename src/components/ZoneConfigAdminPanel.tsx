import React, { useState, useEffect } from 'react';
import {
  MapPin,
  Plus,
  Trash2,
  Save,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Layers,
  Info
} from 'lucide-react';
import { ZoneConfigDocument, ZoneConfigItem, ZoneSubArea } from '../types/zoneConfig';
import { cloneDefaultZoneConfig } from '../config/defaultZoneConfig';
import { saveZoneConfigToFirestore } from '../services/firestoreService';

interface ZoneConfigAdminPanelProps {
  zoneConfig: ZoneConfigDocument;
  updatedByName?: string;
  onSaved?: (savedConfig: ZoneConfigDocument) => void;
}

export const ZoneConfigAdminPanel: React.FC<ZoneConfigAdminPanelProps> = ({
  zoneConfig,
  updatedByName = 'Administrator WHU',
  onSaved
}) => {
  const [draftConfig, setDraftConfig] = useState<ZoneConfigDocument>(() =>
    JSON.parse(JSON.stringify(zoneConfig)) as ZoneConfigDocument
  );
  const [newSubAreaInputs, setNewSubAreaInputs] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setDraftConfig(JSON.parse(JSON.stringify(zoneConfig)) as ZoneConfigDocument);
  }, [zoneConfig]);

  const updateZoneField = <K extends keyof ZoneConfigItem>(
    zoneId: number,
    field: K,
    value: ZoneConfigItem[K]
  ) => {
    setDraftConfig((prev) => ({
      ...prev,
      zones: prev.zones.map((z) => (z.id === zoneId ? { ...z, [field]: value } : z))
    }));
  };

  const handleAddSubArea = (zoneId: number) => {
    const rawName = (newSubAreaInputs[zoneId] || '').trim();
    if (!rawName) return;

    const newId = `z${zoneId}-${rawName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')}-${Date.now().toString(36).slice(-3)}`;

    const newItem: ZoneSubArea = {
      id: newId,
      nama: rawName,
      aktif: true
    };

    setDraftConfig((prev) => ({
      ...prev,
      zones: prev.zones.map((z) =>
        z.id === zoneId ? { ...z, subAreas: [...z.subAreas, newItem] } : z
      )
    }));
    setNewSubAreaInputs((prev) => ({ ...prev, [zoneId]: '' }));
  };

  const handleToggleSubArea = (zoneId: number, subAreaId: string) => {
    setDraftConfig((prev) => ({
      ...prev,
      zones: prev.zones.map((z) =>
        z.id === zoneId
          ? {
              ...z,
              subAreas: z.subAreas.map((sa) =>
                sa.id === subAreaId ? { ...sa, aktif: !sa.aktif } : sa
              )
            }
          : z
      )
    }));
  };

  const handleRenameSubArea = (zoneId: number, subAreaId: string, nama: string) => {
    setDraftConfig((prev) => ({
      ...prev,
      zones: prev.zones.map((z) =>
        z.id === zoneId
          ? {
              ...z,
              subAreas: z.subAreas.map((sa) =>
                sa.id === subAreaId ? { ...sa, nama } : sa
              )
            }
          : z
      )
    }));
  };

  const handleDeleteSubArea = (zoneId: number, subAreaId: string) => {
    setDraftConfig((prev) => ({
      ...prev,
      zones: prev.zones.map((z) =>
        z.id === zoneId
          ? {
              ...z,
              subAreas: z.subAreas.filter((sa) => sa.id !== subAreaId)
            }
          : z
      )
    }));
  };

  const handleResetDefault = () => {
    const def = cloneDefaultZoneConfig();
    setDraftConfig({
      ...def,
      version: draftConfig.version
    });
    setStatusMsg({
      type: 'success',
      text: 'Konfigurasi dimuat ulang ke template awal Zona 1–6. Klik "Simpan Perubahan" untuk menerapkan.'
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const cleanedZones = draftConfig.zones.map((z) => ({
        ...z,
        nama: z.nama.trim() || `Zona ${z.id}`,
        deskripsi: z.deskripsi.trim(),
        aturanBatasZona: z.aturanBatasZona.trim(),
        subAreas: z.subAreas
          .map((sa) => ({ ...sa, nama: sa.nama.trim() }))
          .filter((sa) => sa.nama.length > 0)
      }));

      const saved = await saveZoneConfigToFirestore(
        { ...draftConfig, zones: cleanedZones },
        updatedByName
      );
      setStatusMsg({
        type: 'success',
        text: `Konfigurasi Zona berhasil disimpan (Versi ${saved.version}). Laporan WOR baru akan merekam zoneConfigVersion: ${saved.version}.`
      });
      if (onSaved) onSaved(saved);
    } catch (err: any) {
      setStatusMsg({
        type: 'error',
        text: `Gagal menyimpan konfigurasi ke cloud: ${err?.message || 'Periksa koneksi.'}`
      });
    } finally {
      setSaving(false);
    }
  };

  const sortedZones = [...draftConfig.zones].sort((a, b) => a.urutan - b.urutan || a.id - b.id);

  return (
    <div className="space-y-4 text-slate-800 dark:text-slate-100">
      <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <Layers className="w-4 h-4 text-sky-700 dark:text-sky-400" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">
              Konfigurasi Zona &amp; Sub-Area Pengamatan WOR (koleksi: zone_config)
            </h3>
            <span className="px-2 py-0.5 rounded bg-sky-700 text-white text-xs font-mono font-bold">
              Versi Aktif: v{draftConfig.version}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
            Perubahan zona, sub-area/titik pengamatan, aturan batas zona, dan kewajiban sub-area langsung sinkron ke form WOR tanpa redeploy.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={handleResetDefault}
            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Template Awal</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="min-h-[40px] px-4 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Konfigurasi Zona'}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            statusMsg.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          {statusMsg.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
          )}
          <span className="font-medium">{statusMsg.text}</span>
        </div>
      )}

      <div className="space-y-4">
        {sortedZones.map((zone) => (
          <div
            key={zone.id}
            className={`rounded-xl border p-4 space-y-3 transition ${
              zone.aktif
                ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 opacity-80'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-sky-700 text-white font-bold text-xs flex items-center justify-center">
                  Z{zone.id}
                </span>
                <span className="font-bold text-sm text-slate-900 dark:text-white">
                  Zona {zone.id}
                </span>
              </div>

              <div className="flex items-center gap-3 flex-wrap text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={zone.subAreaWajib}
                    onChange={(e) => updateZoneField(zone.id, 'subAreaWajib', e.target.checked)}
                    className="w-4 h-4 rounded accent-sky-700"
                  />
                  <span>Sub-area wajib dipilih</span>
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={zone.aktif}
                    onChange={(e) => updateZoneField(zone.id, 'aktif', e.target.checked)}
                    className="w-4 h-4 rounded accent-emerald-600"
                  />
                  <span>{zone.aktif ? 'Zona Aktif' : 'Nonaktif'}</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nama Zona
                </label>
                <input
                  type="text"
                  value={zone.nama}
                  onChange={(e) => updateZoneField(zone.id, 'nama', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Deskripsi Zona
                </label>
                <input
                  type="text"
                  value={zone.deskripsi}
                  onChange={(e) => updateZoneField(zone.id, 'deskripsi', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                <Info className="w-3.5 h-3.5 text-sky-600" />
                <span>Aturan Batas Zona (ditampilkan pada ikon info &quot;?&quot; di kartu zona)</span>
              </label>
              <textarea
                rows={2}
                value={zone.aturanBatasZona}
                onChange={(e) => updateZoneField(zone.id, 'aturanBatasZona', e.target.value)}
                placeholder="Misal: Taxiway penghubung masuk Zona 1–3, Area Taxiway West/East masuk Zona 4..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            {/* Sub-areas */}
            <div className="bg-slate-50 dark:bg-slate-800/60 rounded-lg p-3 border border-slate-200 dark:border-slate-700 space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-sky-600" />
                  Daftar Sub-Area / Titik Pengamatan ({zone.subAreas.length})
                </span>
                {zone.id <= 3 && zone.subAreas.length === 0 && (
                  <span className="text-[11px] text-amber-800 bg-amber-100 px-2 py-0.5 rounded font-medium">
                    Zona 1–3 menunggu daftar titik pengamatan dari Administrator
                  </span>
                )}
              </div>

              {zone.subAreas.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {zone.subAreas.map((sa) => (
                    <div
                      key={sa.id}
                      className="flex items-center gap-2 bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={sa.aktif}
                        onChange={() => handleToggleSubArea(zone.id, sa.id)}
                        title={sa.aktif ? 'Sub-area aktif' : 'Sub-area nonaktif'}
                        className="w-4 h-4 accent-emerald-600 shrink-0"
                      />
                      <input
                        type="text"
                        value={sa.nama}
                        onChange={(e) => handleRenameSubArea(zone.id, sa.id, e.target.value)}
                        className={`flex-1 min-w-0 text-xs bg-transparent border-b border-transparent focus:border-sky-500 focus:outline-none ${
                          sa.aktif ? 'text-slate-900 dark:text-white font-medium' : 'text-slate-400 line-through'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => handleDeleteSubArea(zone.id, sa.id)}
                        className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                        title="Hapus sub-area"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={newSubAreaInputs[zone.id] || ''}
                  onChange={(e) =>
                    setNewSubAreaInputs((prev) => ({ ...prev, [zone.id]: e.target.value }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddSubArea(zone.id);
                    }
                  }}
                  placeholder={`Tambah titik pengamatan / sub-area untuk Zona ${zone.id}...`}
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => handleAddSubArea(zone.id)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah</span>
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
