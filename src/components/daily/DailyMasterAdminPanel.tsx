import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bird,
  Check,
  ClipboardCheck,
  Layers,
  MapPin,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Truck,
  Users
} from 'lucide-react';
import {
  DailyMasterCheckItem,
  DailyMasterConfig,
  DailyMasterPersonel,
  DailyMasterPleton,
  DailyMasterSpecies,
  DailyMasterVehicle,
  DailyMasterZone
} from '../../types/dailyReport';
import {
  cloneDefaultDailyMasterConfig,
  createDailyReportId
} from '../../config/defaultDailyMasterConfig';

interface DailyMasterAdminPanelProps {
  config: DailyMasterConfig;
  isSaving: boolean;
  onSaveConfig: (nextConfig: DailyMasterConfig) => Promise<void>;
}

type MasterTab = 'personel' | 'pleton' | 'kendaraan' | 'item' | 'zona' | 'satwa';

export const DailyMasterAdminPanel: React.FC<DailyMasterAdminPanelProps> = ({
  config,
  isSaving,
  onSaveConfig
}) => {
  const [draft, setDraft] = useState<DailyMasterConfig>(() => JSON.parse(JSON.stringify(config)));
  const [activeSubTab, setActiveSubTab] = useState<MasterTab>('personel');
  const [speciesSearch, setSpeciesSearch] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setDraft(JSON.parse(JSON.stringify(config)));
  }, [config]);

  // Add states
  const [newPersonel, setNewPersonel] = useState({
    nama: '',
    nik: '',
    pleton: config.pleton[0]?.nama || 'Pleton Alpha',
    jabatan: '',
    isSupervisorLead: false
  });
  const [newPleton, setNewPleton] = useState('');
  const [newVehicle, setNewVehicle] = useState({ kode: '', platNomor: '', merkTipe: '' });
  const [newCheckItem, setNewCheckItem] = useState('');
  const [newZone, setNewZone] = useState({ id: '', nama: '', deskripsi: '' });
  const [newSpecies, setNewSpecies] = useState({
    nama: '',
    namaIlmiah: '',
    kelompok: 'Burung (Aves)',
    isPredator: false
  });

  const filteredSpecies = useMemo(() => {
    const q = speciesSearch.trim().toLowerCase();
    if (!q) return draft.jenisSatwa;
    return draft.jenisSatwa.filter(
      (sp) =>
        sp.nama.toLowerCase().includes(q) ||
        sp.namaIlmiah.toLowerCase().includes(q) ||
        sp.kelompok.toLowerCase().includes(q)
    );
  }, [draft.jenisSatwa, speciesSearch]);

  const clearError = () => setFormError(null);

  // Personel handlers
  const handleAddPersonel = () => {
    clearError();
    const nama = newPersonel.nama.trim();
    if (!nama) {
      setFormError('Nama personel wajib diisi.');
      return;
    }
    const item: DailyMasterPersonel = {
      id: createDailyReportId('pers'),
      nama,
      nik: newPersonel.nik.trim(),
      pleton: newPersonel.pleton.trim() || 'Pleton Alpha',
      jabatan: newPersonel.jabatan.trim(),
      isSupervisorLead: newPersonel.isSupervisorLead,
      aktif: true
    };
    setDraft((prev) => ({ ...prev, personel: [...prev.personel, item] }));
    setNewPersonel((prev) => ({ ...prev, nama: '', nik: '', jabatan: '', isSupervisorLead: false }));
  };

  // Pleton handlers
  const handleAddPleton = () => {
    clearError();
    const nama = newPleton.trim();
    if (!nama) {
      setFormError('Nama peleton wajib diisi.');
      return;
    }
    if (draft.pleton.some((p) => p.nama.toLowerCase() === nama.toLowerCase())) {
      setFormError(`Pleton "${nama}" sudah terdaftar.`);
      return;
    }
    const item: DailyMasterPleton = {
      id: createDailyReportId('plt'),
      nama,
      aktif: true
    };
    setDraft((prev) => ({ ...prev, pleton: [...prev.pleton, item] }));
    setNewPleton('');
  };

  // Kendaraan handlers
  const handleAddVehicle = () => {
    clearError();
    const kode = newVehicle.kode.trim();
    if (!kode) {
      setFormError('Kode unit kendaraan wajib diisi (contoh: BST 3).');
      return;
    }
    if (draft.kendaraan.some((v) => v.kode.toLowerCase() === kode.toLowerCase())) {
      setFormError(`Kendaraan "${kode}" sudah terdaftar.`);
      return;
    }
    const item: DailyMasterVehicle = {
      id: createDailyReportId('veh'),
      kode,
      platNomor: newVehicle.platNomor.trim(),
      merkTipe: newVehicle.merkTipe.trim(),
      aktif: true
    };
    setDraft((prev) => ({ ...prev, kendaraan: [...prev.kendaraan, item] }));
    setNewVehicle({ kode: '', platNomor: '', merkTipe: '' });
  };

  // Item pemeriksaan handlers
  const handleAddCheckItem = () => {
    clearError();
    const nama = newCheckItem.trim();
    if (!nama) {
      setFormError('Nama item pemeriksaan wajib diisi.');
      return;
    }
    if (draft.itemPemeriksaan.some((i) => i.nama.toLowerCase() === nama.toLowerCase())) {
      setFormError(`Item "${nama}" sudah terdaftar.`);
      return;
    }
    const maxOrder = draft.itemPemeriksaan.reduce((acc, it) => Math.max(acc, it.urutan || 0), 0);
    const item: DailyMasterCheckItem = {
      id: createDailyReportId('chk'),
      nama,
      urutan: maxOrder + 1,
      aktif: true
    };
    setDraft((prev) => ({ ...prev, itemPemeriksaan: [...prev.itemPemeriksaan, item] }));
    setNewCheckItem('');
  };

  // Zona handlers
  const handleAddZone = () => {
    clearError();
    const idNum = Number(newZone.id);
    const nama = newZone.nama.trim();
    if (!Number.isInteger(idNum) || idNum <= 0) {
      setFormError('Nomor zona harus berupa bilangan bulat positif.');
      return;
    }
    if (!nama) {
      setFormError('Nama zona wajib diisi.');
      return;
    }
    if (draft.zona.some((z) => z.id === idNum)) {
      setFormError(`Zona nomor ${idNum} sudah ada.`);
      return;
    }
    const item: DailyMasterZone = {
      id: idNum,
      nama,
      deskripsi: newZone.deskripsi.trim(),
      aktif: true
    };
    setDraft((prev) => ({
      ...prev,
      zona: [...prev.zona, item].sort((a, b) => a.id - b.id)
    }));
    setNewZone({ id: '', nama: '', deskripsi: '' });
  };

  // Satwa handlers (with strict case-insensitive anti-duplicate guard)
  const handleAddSpecies = () => {
    clearError();
    const nama = newSpecies.nama.trim();
    if (!nama) {
      setFormError('Nama jenis satwa wajib diisi.');
      return;
    }
    if (draft.jenisSatwa.some((sp) => sp.nama.trim().toLowerCase() === nama.toLowerCase())) {
      setFormError(`Jenis satwa "${nama}" sudah terdaftar (tidak boleh ganda).`);
      return;
    }
    const item: DailyMasterSpecies = {
      id: createDailyReportId('sp'),
      nama,
      namaIlmiah: newSpecies.namaIlmiah.trim(),
      kelompok: newSpecies.kelompok.trim() || 'Burung (Aves)',
      isPredator: newSpecies.isPredator,
      aktif: true
    };
    setDraft((prev) => ({
      ...prev,
      jenisSatwa: [...prev.jenisSatwa, item].sort((a, b) => a.nama.localeCompare(b.nama, 'id-ID'))
    }));
    setNewSpecies({ nama: '', namaIlmiah: '', kelompok: 'Burung (Aves)', isPredator: false });
  };

  const handleSaveAll = async () => {
    clearError();
    // Ensure no duplicate species names exist after inline edits
    const seen = new Set<string>();
    for (const sp of draft.jenisSatwa) {
      const k = sp.nama.trim().toLowerCase();
      if (!k) {
        setFormError('Ada nama jenis satwa yang kosong.');
        setActiveSubTab('satwa');
        return;
      }
      if (seen.has(k)) {
        setFormError(`Terdapat nama satwa ganda: "${sp.nama}". Harap perbaiki sebelum menyimpan.`);
        setActiveSubTab('satwa');
        return;
      }
      seen.add(k);
    }
    await onSaveConfig(draft);
  };

  const handleResetDefault = () => {
    const def = cloneDefaultDailyMasterConfig();
    setDraft(def);
    setConfirmReset(false);
    clearError();
  };

  const tabs: Array<{ id: MasterTab; label: string; count: number; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'personel', label: 'Personel', count: draft.personel.length, icon: Users },
    { id: 'pleton', label: 'Pleton', count: draft.pleton.length, icon: Layers },
    { id: 'kendaraan', label: 'Kendaraan', count: draft.kendaraan.length, icon: Truck },
    { id: 'item', label: 'Item Cek', count: draft.itemPemeriksaan.length, icon: ClipboardCheck },
    { id: 'zona', label: 'Zona', count: draft.zona.length, icon: MapPin },
    { id: 'satwa', label: 'Jenis Satwa', count: draft.jenisSatwa.length, icon: Bird }
  ];

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
      {/* Header */}
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Data Master Laporan Harian (Admin)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Versi {draft.version} · Perubahan berlaku untuk dropdown seluruh petugas WHU.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset Bawaan</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 rounded-xl px-2.5 py-1">
              <span className="text-xs font-semibold text-amber-800 dark:text-amber-200">
                Reset default?
              </span>
              <button
                type="button"
                onClick={handleResetDefault}
                className="min-h-[36px] px-2.5 rounded-lg bg-amber-600 text-white text-xs font-bold cursor-pointer"
              >
                Ya
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[36px] px-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Batal
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={isSaving}
            onClick={handleSaveAll}
            className="min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-xs"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'Menyimpan...' : 'Simpan Data Master'}</span>
          </button>
        </div>
      </div>

      {/* Sub-Tabs (Scrollable on Mobile) */}
      <div className="border-b border-slate-200 dark:border-slate-800 overflow-x-auto bg-slate-50/70 dark:bg-slate-950/40">
        <div className="flex min-w-max px-2 sm:px-4">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveSubTab(tab.id);
                  clearError();
                }}
                className={`min-h-[44px] px-3 sm:px-4 flex items-center gap-2 text-xs font-semibold border-b-2 transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-sky-600 text-sky-700 dark:text-sky-300 bg-white dark:bg-slate-900'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  ({tab.count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {formError && (
        <div className="mx-4 mt-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      <div className="p-4 sm:p-5 space-y-4">
        {/* 1. PERSONEL */}
        {activeSubTab === 'personel' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800">
              <input
                type="text"
                placeholder="Nama lengkap personel"
                value={newPersonel.nama}
                onChange={(e) => setNewPersonel((p) => ({ ...p, nama: e.target.value }))}
                className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <input
                type="text"
                placeholder="NIK (opsional)"
                value={newPersonel.nik}
                onChange={(e) => setNewPersonel((p) => ({ ...p, nik: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <input
                type="text"
                placeholder="Jabatan (mis. Duty Lead)"
                value={newPersonel.jabatan}
                onChange={(e) => setNewPersonel((p) => ({ ...p, jabatan: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <label className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={newPersonel.isSupervisorLead}
                  onChange={(e) => setNewPersonel((p) => ({ ...p, isSupervisorLead: e.target.checked }))}
                  className="w-4 h-4 accent-sky-600"
                />
                <span>Supervisor/Lead</span>
              </label>
              <div className="flex gap-2">
                <select
                  value={newPersonel.pleton}
                  onChange={(e) => setNewPersonel((p) => ({ ...p, pleton: e.target.value }))}
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                >
                  {draft.pleton.map((pl) => (
                    <option key={pl.id} value={pl.nama}>
                      {pl.nama}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddPersonel}
                  className="min-h-[44px] px-3 rounded-lg bg-sky-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah</span>
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {draft.personel.map((p, idx) => (
                <div key={p.id} className="p-3 flex flex-col sm:flex-row sm:items-center gap-2 bg-white dark:bg-slate-900">
                  <input
                    type="text"
                    value={p.nama}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        personel: prev.personel.map((item, i) =>
                          i === idx ? { ...item, nama: e.target.value } : item
                        )
                      }))
                    }
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-sm font-medium"
                  />
                  <input
                    type="text"
                    placeholder="NIK"
                    value={p.nik}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        personel: prev.personel.map((item, i) =>
                          i === idx ? { ...item, nik: e.target.value } : item
                        )
                      }))
                    }
                    className="sm:w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-xs font-mono"
                  />
                  <input
                    type="text"
                    placeholder="Jabatan"
                    value={p.jabatan || ''}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        personel: prev.personel.map((item, i) =>
                          i === idx ? { ...item, jabatan: e.target.value } : item
                        )
                      }))
                    }
                    className="sm:w-32 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
                  />
                  <select
                    value={p.pleton}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        personel: prev.personel.map((item, i) =>
                          i === idx ? { ...item, pleton: e.target.value } : item
                        )
                      }))
                    }
                    className="sm:w-36 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    {draft.pleton.map((pl) => (
                      <option key={pl.id} value={pl.nama}>
                        {pl.nama}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center justify-between sm:justify-end gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          personel: prev.personel.map((item, i) =>
                            i === idx ? { ...item, isSupervisorLead: !item.isSupervisorLead } : item
                          )
                        }))
                      }
                      className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                        p.isSupervisorLead
                          ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-700'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {p.isSupervisorLead ? 'Supervisor/Lead' : 'Petugas'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          personel: prev.personel.map((item, i) =>
                            i === idx ? { ...item, aktif: !item.aktif } : item
                          )
                        }))
                      }
                      className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                        p.aktif
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {p.aktif ? 'Aktif' : 'Nonaktif'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          personel: prev.personel.filter((_, i) => i !== idx)
                        }))
                      }
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      aria-label={`Hapus ${p.nama}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 2. PLETON */}
        {activeSubTab === 'pleton' && (
          <div className="space-y-4">
            <div className="flex gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800">
              <input
                type="text"
                placeholder="Nama peleton baru (mis. Pleton Echo)"
                value={newPleton}
                onChange={(e) => setNewPleton(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <button
                type="button"
                onClick={handleAddPleton}
                className="min-h-[44px] px-3.5 rounded-lg bg-sky-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah</span>
              </button>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {draft.pleton.map((pl, idx) => (
                <div key={pl.id} className="p-3 flex items-center gap-2.5">
                  <input
                    type="text"
                    value={pl.nama}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        pleton: prev.pleton.map((it, i) => (i === idx ? { ...it, nama: e.target.value } : it))
                      }))
                    }
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-sm font-medium"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        pleton: prev.pleton.map((it, i) => (i === idx ? { ...it, aktif: !it.aktif } : it))
                      }))
                    }
                    className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      pl.aktif
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {pl.aktif ? 'Aktif' : 'Nonaktif'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        pleton: prev.pleton.filter((_, i) => i !== idx)
                      }))
                    }
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    aria-label={`Hapus ${pl.nama}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3. KENDARAAN */}
        {activeSubTab === 'kendaraan' && (
          <div className="space-y-4">
            <div className="rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 px-3.5 py-2.5 text-xs text-sky-800 dark:text-sky-200">
              Data kendaraan ini digunakan bersama oleh <strong>Laporan Kegiatan Harian</strong> dan <strong>Berita Acara Pengecekan Kendaraan</strong>. Merk/tipe hanya diisi manual oleh Admin (tidak diisi otomatis).
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800">
              <input
                type="text"
                placeholder="Kode Unit (mis. BST 3)"
                value={newVehicle.kode}
                onChange={(e) => setNewVehicle((v) => ({ ...v, kode: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <input
                type="text"
                placeholder="Plat Nomor (mis. B 1234 XYZ)"
                value={newVehicle.platNomor}
                onChange={(e) => setNewVehicle((v) => ({ ...v, platNomor: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <input
                type="text"
                placeholder="Merk / Tipe (diisi admin, opsional)"
                value={newVehicle.merkTipe}
                onChange={(e) => setNewVehicle((v) => ({ ...v, merkTipe: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <button
                type="button"
                onClick={handleAddVehicle}
                className="min-h-[44px] px-3.5 rounded-lg bg-sky-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Kendaraan</span>
              </button>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {draft.kendaraan.map((v, idx) => (
                <div key={v.id} className="p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <input
                    type="text"
                    value={v.kode}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        kendaraan: prev.kendaraan.map((it, i) => (i === idx ? { ...it, kode: e.target.value } : it))
                      }))
                    }
                    className="sm:w-32 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-sm font-bold"
                  />
                  <input
                    type="text"
                    placeholder="Plat Nomor"
                    value={v.platNomor}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        kendaraan: prev.kendaraan.map((it, i) =>
                          i === idx ? { ...it, platNomor: e.target.value } : it
                        )
                      }))
                    }
                    className="sm:w-40 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-sm font-mono"
                  />
                  <input
                    type="text"
                    placeholder="Merk / Tipe (diisi admin)"
                    value={v.merkTipe || ''}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        kendaraan: prev.kendaraan.map((it, i) =>
                          i === idx ? { ...it, merkTipe: e.target.value } : it
                        )
                      }))
                    }
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-sm"
                  />
                  <div className="flex items-center justify-between sm:justify-end gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          kendaraan: prev.kendaraan.map((it, i) =>
                            i === idx ? { ...it, aktif: !it.aktif } : it
                          )
                        }))
                      }
                      className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                        v.aktif
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {v.aktif ? 'Aktif' : 'Nonaktif'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          kendaraan: prev.kendaraan.filter((_, i) => i !== idx)
                        }))
                      }
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      aria-label={`Hapus ${v.kode}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4. ITEM PEMERIKSAAN */}
        {activeSubTab === 'item' && (
          <div className="space-y-4">
            <div className="flex gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800">
              <input
                type="text"
                placeholder="Nama item pemeriksaan baru"
                value={newCheckItem}
                onChange={(e) => setNewCheckItem(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <button
                type="button"
                onClick={handleAddCheckItem}
                className="min-h-[44px] px-3.5 rounded-lg bg-sky-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah</span>
              </button>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {draft.itemPemeriksaan.map((item, idx) => (
                <div key={item.id} className="p-3 flex items-center gap-2.5">
                  <span className="text-xs font-mono text-slate-400 w-6 text-right shrink-0">
                    {idx + 1}.
                  </span>
                  <input
                    type="text"
                    value={item.nama}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        itemPemeriksaan: prev.itemPemeriksaan.map((it, i) =>
                          i === idx ? { ...it, nama: e.target.value } : it
                        )
                      }))
                    }
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-sm"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        itemPemeriksaan: prev.itemPemeriksaan.map((it, i) =>
                          i === idx ? { ...it, aktif: !it.aktif } : it
                        )
                      }))
                    }
                    className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      item.aktif
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {item.aktif ? 'Aktif' : 'Nonaktif'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        itemPemeriksaan: prev.itemPemeriksaan.filter((_, i) => i !== idx)
                      }))
                    }
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    aria-label={`Hapus ${item.nama}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 5. ZONA */}
        {activeSubTab === 'zona' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800">
              <input
                type="number"
                min={1}
                placeholder="No. Zona (mis. 7)"
                value={newZone.id}
                onChange={(e) => setNewZone((z) => ({ ...z, id: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <input
                type="text"
                placeholder="Nama Zona"
                value={newZone.nama}
                onChange={(e) => setNewZone((z) => ({ ...z, nama: e.target.value }))}
                className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <button
                type="button"
                onClick={handleAddZone}
                className="min-h-[44px] px-3.5 rounded-lg bg-sky-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Zona</span>
              </button>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {draft.zona.map((z, idx) => (
                <div key={z.id} className="p-3 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <span className="text-xs font-mono font-bold text-sky-700 dark:text-sky-300 shrink-0">
                      Zona {z.id}
                    </span>
                    <input
                      type="text"
                      value={z.nama}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          zona: prev.zona.map((it, i) => (i === idx ? { ...it, nama: e.target.value } : it))
                        }))
                      }
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-sm font-medium"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          zona: prev.zona.map((it, i) => (i === idx ? { ...it, aktif: !it.aktif } : it))
                        }))
                      }
                      className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold border cursor-pointer shrink-0 ${
                        z.aktif
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {z.aktif ? 'Aktif' : 'Nonaktif'}
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="Deskripsi area zona"
                    value={z.deskripsi}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        zona: prev.zona.map((it, i) => (i === idx ? { ...it, deskripsi: e.target.value } : it))
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-xs text-slate-600 dark:text-slate-300"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 6. JENIS SATWA (DENGAN PENANDA PREDATOR & ANTI-DUPLIKAT) */}
        {activeSubTab === 'satwa' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800">
              <input
                type="text"
                placeholder="Nama satwa (unik)"
                value={newSpecies.nama}
                onChange={(e) => setNewSpecies((s) => ({ ...s, nama: e.target.value }))}
                className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <input
                type="text"
                placeholder="Nama ilmiah (opsional)"
                value={newSpecies.namaIlmiah}
                onChange={(e) => setNewSpecies((s) => ({ ...s, namaIlmiah: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <label className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={newSpecies.isPredator}
                  onChange={(e) => setNewSpecies((s) => ({ ...s, isPredator: e.target.checked }))}
                  className="w-4 h-4 accent-rose-600"
                />
                <span>Predator</span>
              </label>
              <button
                type="button"
                onClick={handleAddSpecies}
                className="min-h-[44px] px-3.5 rounded-lg bg-sky-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah</span>
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari jenis satwa atau nama ilmiah..."
                value={speciesSearch}
                onChange={(e) => setSpeciesSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
            </div>

            <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {filteredSpecies.map((sp) => (
                <div key={sp.id} className="p-3 flex flex-col sm:flex-row sm:items-center gap-2 bg-white dark:bg-slate-900">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {sp.nama}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 italic truncate">
                      {sp.namaIlmiah || sp.kelompok}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          jenisSatwa: prev.jenisSatwa.map((it) =>
                            it.id === sp.id ? { ...it, isPredator: !it.isPredator } : it
                          )
                        }))
                      }
                      className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold border flex items-center gap-1 cursor-pointer ${
                        sp.isPredator
                          ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {sp.isPredator && <Check className="w-3.5 h-3.5" />}
                      <span>{sp.isPredator ? 'Predator' : 'Non-Predator'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          jenisSatwa: prev.jenisSatwa.map((it) =>
                            it.id === sp.id ? { ...it, aktif: !it.aktif } : it
                          )
                        }))
                      }
                      className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                        sp.aktif
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {sp.aktif ? 'Aktif' : 'Nonaktif'}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          jenisSatwa: prev.jenisSatwa.filter((it) => it.id !== sp.id)
                        }))
                      }
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      aria-label={`Hapus ${sp.nama}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
