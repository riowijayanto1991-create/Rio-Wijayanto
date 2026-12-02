import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Compass,
  Crosshair,
  Info,
  Layers,
  MapPin,
  Navigation,
  Ruler,
  ShieldAlert,
  X,
  XCircle
} from 'lucide-react';
import {
  KKOP_DISCLAIMER_TEXT,
  KkopHeightDatum,
  KkopObjectType,
  KkopPointCheckResult,
  KkopSurface
} from '../types/kkop';
import { KKOP_OBJECT_TYPE_OPTIONS } from '../config/defaultKkopConfig';
import { evaluateKkopAtPoint } from '../utils/kkopGeoUtils';

interface KkopPointCheckDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  surfaces: KkopSurface[];
  kkopVersion: number;
  initialLat?: number;
  initialLng?: number;
  isStaleOrOffline?: boolean;
  onPickFromMap?: () => void;
  onCreateHazardReport?: (payload: {
    latitude: number;
    longitude: number;
    result: KkopPointCheckResult;
  }) => void;
}

const KKOP_CHECK_HISTORY_KEY = 'whms_kkop_point_checks_v1';

export const KkopPointCheckDrawer: React.FC<KkopPointCheckDrawerProps> = ({
  isOpen,
  onClose,
  surfaces,
  kkopVersion,
  initialLat,
  initialLng,
  isStaleOrOffline = false,
  onPickFromMap,
  onCreateHazardReport
}) => {
  const [latInput, setLatInput] = useState<string>(
    initialLat !== undefined ? String(initialLat) : '-6.12560'
  );
  const [lngInput, setLngInput] = useState<string>(
    initialLng !== undefined ? String(initialLng) : '106.65580'
  );
  const [tinggiInput, setTinggiInput] = useState<string>('15');
  const [datumInput, setDatumInput] = useState<KkopHeightDatum>('AGL');
  const [jenisObjek, setJenisObjek] = useState<KkopObjectType>('pohon');
  const [elevasiTanahInput, setElevasiTanahInput] = useState<string>('');
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [savedHistoryNote, setSavedHistoryNote] = useState<string | null>(null);

  useEffect(() => {
    if (initialLat !== undefined && Number.isFinite(initialLat)) {
      setLatInput(initialLat.toFixed(6));
    }
    if (initialLng !== undefined && Number.isFinite(initialLng)) {
      setLngInput(initialLng.toFixed(6));
    }
  }, [initialLat, initialLng]);

  const parsedLat = Number(latInput.replace(',', '.'));
  const parsedLng = Number(lngInput.replace(',', '.'));
  const parsedTinggi = Number(tinggiInput.replace(',', '.'));
  const parsedElevasiTanah =
    elevasiTanahInput.trim() === ''
      ? null
      : Number(elevasiTanahInput.replace(',', '.'));

  const coordsValid =
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng) &&
    parsedLat >= -90 &&
    parsedLat <= 90 &&
    parsedLng >= -180 &&
    parsedLng <= 180;

  const heightValid = Number.isFinite(parsedTinggi) && parsedTinggi >= 0;

  const evaluation: KkopPointCheckResult | null = useMemo(() => {
    if (!coordsValid || !heightValid || surfaces.length === 0) return null;
    return evaluateKkopAtPoint(
      {
        latitude: parsedLat,
        longitude: parsedLng,
        tinggiObjekM: parsedTinggi,
        datumTinggiInput: datumInput,
        jenisObjek,
        elevasiTanahM:
          parsedElevasiTanah !== null && Number.isFinite(parsedElevasiTanah)
            ? parsedElevasiTanah
            : null
      },
      surfaces,
      kkopVersion
    );
  }, [
    coordsValid,
    heightValid,
    surfaces,
    parsedLat,
    parsedLng,
    parsedTinggi,
    datumInput,
    jenisObjek,
    parsedElevasiTanah,
    kkopVersion
  ]);

  if (!isOpen) return null;

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Perangkat ini tidak mendukung GPS browser.');
      return;
    }
    setGpsStatus('Mengambil koordinat GPS perangkat...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatInput(pos.coords.latitude.toFixed(6));
        setLngInput(pos.coords.longitude.toFixed(6));
        setGpsStatus(
          `GPS diperoleh (akurasi ±${Math.round(pos.coords.accuracy)} m).`
        );
      },
      (err) => {
        setGpsStatus(`Gagal mengambil GPS: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSaveCheckLog = () => {
    if (!evaluation) return;
    try {
      const existingRaw = localStorage.getItem(KKOP_CHECK_HISTORY_KEY);
      const existing = existingRaw ? (JSON.parse(existingRaw) as any[]) : [];
      const updated = [evaluation, ...existing].slice(0, 30);
      localStorage.setItem(KKOP_CHECK_HISTORY_KEY, JSON.stringify(updated));
      setSavedHistoryNote(
        `Hasil Cek KKOP tersimpan (Versi KKOP v${evaluation.kkopVersion}).`
      );
      setTimeout(() => setSavedHistoryNote(null), 4000);
    } catch {
      setSavedHistoryNote('Gagal menyimpan log pemeriksaan lokal.');
    }
  };

  const renderStatusBanner = (res: KkopPointCheckResult) => {
    if (res.status === 'melebihi_batas') {
      return (
        <div className="p-4 rounded-xl bg-rose-50 border-2 border-rose-500 text-rose-950 space-y-2">
          <div className="flex items-center gap-2.5">
            <XCircle className="w-6 h-6 text-rose-600 shrink-0" />
            <span className="text-lg font-extrabold">{res.statusLabel}</span>
          </div>
          <p className="text-base text-rose-900">
            Tinggi objek <strong>{res.tinggiObjekM} m ({res.datumTinggiInput})</strong> melebihi batas paling ketat sebesar{' '}
            <strong>{Math.abs(res.selisihM ?? 0).toFixed(2)} m</strong>.
          </p>
        </div>
      );
    }

    if (res.status === 'mendekati_batas') {
      return (
        <div className="p-4 rounded-xl bg-amber-50 border-2 border-amber-500 text-amber-950 space-y-2">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0" />
            <span className="text-lg font-extrabold">{res.statusLabel}</span>
          </div>
          <p className="text-base text-amber-900">
            Tinggi objek masih di bawah batas, tetapi margin vertikal tersisa{' '}
            <strong>{(res.selisihM ?? 0).toFixed(2)} m</strong> (≤ 5 m).
          </p>
        </div>
      );
    }

    if (res.status === 'di_bawah_batas') {
      return (
        <div className="p-4 rounded-xl bg-emerald-50 border-2 border-emerald-500 text-emerald-950 space-y-2">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
            <span className="text-lg font-extrabold">{res.statusLabel}</span>
          </div>
          <p className="text-base text-emerald-900">
            Sisa ruang vertikal aman di bawah batas paling ketat:{' '}
            <strong>+{(res.selisihM ?? 0).toFixed(2)} m</strong>.
          </p>
        </div>
      );
    }

    if (res.status === 'perlu_elevasi_tanah') {
      return (
        <div className="p-4 rounded-xl bg-amber-50 border-2 border-amber-600 text-amber-950 space-y-2">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-6 h-6 text-amber-700 shrink-0" />
            <span className="text-lg font-extrabold">{res.statusLabel}</span>
          </div>
          <p className="text-base text-amber-900 leading-relaxed">
            {res.datumWarning}
          </p>
        </div>
      );
    }

    return (
      <div className="p-4 rounded-xl bg-slate-100 border-2 border-slate-400 text-slate-900 space-y-2">
        <div className="flex items-center gap-2.5">
          <Info className="w-6 h-6 text-slate-700 shrink-0" />
          <span className="text-lg font-extrabold">{res.statusLabel}</span>
        </div>
        <p className="text-base text-slate-700">
          Koordinat titik tidak berada di dalam poligon permukaan KKOP aktif (Versi KKOP v{res.kkopVersion}).
        </p>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[1050] bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Cek KKOP"
    >
      <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <Ruler className="w-6 h-6 text-sky-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-lg font-bold truncate">Cek KKOP — Pemeriksaan Titik</h3>
              <p className="text-base text-slate-300 truncate">
                Versi Data KKOP: v{kkopVersion || 0}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
            aria-label="Tutup Cek KKOP"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Body (scrolls cleanly on 360-390px screens, minimum text-base = 16px) */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-5 text-base">
          {/* Mandatory Non-Official Disclaimer */}
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-100 flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0 mt-1" />
            <p className="text-base font-semibold leading-snug">
              {KKOP_DISCLAIMER_TEXT}
            </p>
          </div>

          {isStaleOrOffline && (
            <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
              <span className="text-base font-bold">data tersimpan, dapat tertinggal</span>
            </div>
          )}

          {surfaces.length === 0 && (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-200 space-y-1">
              <div className="flex items-center gap-2 font-bold text-base">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <span>Data Resmi KKOP Belum Diunggah</span>
              </div>
              <p className="text-base leading-relaxed">
                Belum ada poligon GeoJSON KKOP CGK resmi pada koleksi <code className="font-mono">kkop_surfaces</code>. Administrator perlu mengunggah dokumen GeoJSON KKOP CGK terlebih dahulu agar pemeriksaan titik dapat dijalankan.
              </p>
            </div>
          )}

          {/* Input Coordinates */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-bold text-base flex items-center gap-1.5">
                <MapPin className="w-5 h-5 text-sky-600" />
                <span>Koordinat Titik (WGS84)</span>
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleUseGps}
                  className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-base flex items-center gap-1.5 cursor-pointer"
                >
                  <Navigation className="w-4 h-4" />
                  <span>Gunakan GPS</span>
                </button>
                {onPickFromMap && (
                  <button
                    type="button"
                    onClick={() => {
                      onPickFromMap();
                      onClose();
                    }}
                    className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold text-base flex items-center gap-1.5 cursor-pointer"
                  >
                    <Crosshair className="w-4 h-4" />
                    <span>Ketuk Peta</span>
                  </button>
                )}
              </div>
            </div>

            {gpsStatus && (
              <p className="text-base text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/30 px-3 py-2 rounded-lg border border-sky-200 dark:border-sky-800">
                {gpsStatus}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-base mb-1" htmlFor="kkop-lat">
                  Latitude (Lintang)
                </label>
                <input
                  id="kkop-lat"
                  type="text"
                  inputMode="decimal"
                  value={latInput}
                  onChange={(e) => setLatInput(e.target.value)}
                  placeholder="-6.125600"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-base"
                />
              </div>
              <div>
                <label className="block font-semibold text-base mb-1" htmlFor="kkop-lng">
                  Longitude (Bujur)
                </label>
                <input
                  id="kkop-lng"
                  type="text"
                  inputMode="decimal"
                  value={lngInput}
                  onChange={(e) => setLngInput(e.target.value)}
                  placeholder="106.655800"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-base"
                />
              </div>
            </div>

            {!coordsValid && (
              <p className="text-base text-rose-700 font-semibold">
                Koordinat harus dalam rentang Latitude [-90, 90] dan Longitude [-180, 180].
              </p>
            )}
          </div>

          {/* Height, Datum & Object Type */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-base mb-1" htmlFor="kkop-height">
                Tinggi Objek (m)
              </label>
              <input
                id="kkop-height"
                type="number"
                min="0"
                step="0.1"
                value={tinggiInput}
                onChange={(e) => setTinggiInput(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-base"
              />
            </div>

            <div>
              <label className="block font-semibold text-base mb-1" htmlFor="kkop-datum">
                Datum Tinggi Input
              </label>
              <select
                id="kkop-datum"
                value={datumInput}
                onChange={(e) => setDatumInput(e.target.value as KkopHeightDatum)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base"
              >
                <option value="AGL">AGL (Di atas tanah)</option>
                <option value="MSL">MSL (Di atas permukaan laut)</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-base mb-1" htmlFor="kkop-objek">
                Jenis Objek / Aktivitas
              </label>
              <select
                id="kkop-objek"
                value={jenisObjek}
                onChange={(e) => setJenisObjek(e.target.value as KkopObjectType)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-base"
              >
                {KKOP_OBJECT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Explicit Ground Elevation Input (shown prominently whenever needed or optionally available) */}
          {(evaluation?.requiresGroundElevation || elevasiTanahInput.trim() !== '') && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border-2 border-amber-400 space-y-2.5">
              <label
                className="block font-bold text-base text-amber-950 dark:text-amber-200"
                htmlFor="kkop-elev-tanah"
              >
                Elevasi Tanah di Titik Ini (m MSL) — Konversi Datum Eksplisit
              </label>
              <p className="text-base text-amber-900 dark:text-amber-300 leading-snug">
                Batas ketinggian dokumen KKOP menggunakan datum berbeda dari input tinggi Anda. Isi elevasi tanah setempat dalam meter di atas permukaan laut (MSL) untuk menghitung batas setara secara eksplisit.
              </p>
              <input
                id="kkop-elev-tanah"
                type="number"
                step="0.1"
                value={elevasiTanahInput}
                onChange={(e) => setElevasiTanahInput(e.target.value)}
                placeholder="Contoh: 10 (dalam m MSL)"
                className="w-full px-3 py-2.5 rounded-xl border border-amber-500 bg-white dark:bg-slate-800 font-mono text-base"
              />
            </div>
          )}

          {/* Optional Ground Elevation toggle when datums already match */}
          {!evaluation?.requiresGroundElevation && elevasiTanahInput.trim() === '' && surfaces.length > 0 && (
            <details className="text-base text-slate-600 dark:text-slate-300">
              <summary className="cursor-pointer font-semibold underline">
                Opsional: Masukkan elevasi tanah setempat (m MSL)
              </summary>
              <div className="mt-2">
                <input
                  type="number"
                  step="0.1"
                  value={elevasiTanahInput}
                  onChange={(e) => setElevasiTanahInput(e.target.value)}
                  placeholder="Elevasi tanah dalam m MSL"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-base"
                />
              </div>
            </details>
          )}

          {/* Evaluation Output */}
          {evaluation && (
            <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-700">
              <h4 className="font-bold text-lg flex items-center gap-2">
                <Compass className="w-5 h-5 text-sky-600" />
                <span>Hasil Pemeriksaan Awal KKOP</span>
              </h4>

              {renderStatusBanner(evaluation)}

              {evaluation.datumWarning && !evaluation.requiresGroundElevation && (
                <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-300 dark:border-sky-700 text-sky-900 dark:text-sky-200 text-base">
                  {evaluation.datumWarning}
                </div>
              )}

              {/* Strictest Summary Grid */}
              {evaluation.strictestSurface && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <span className="text-base text-slate-500 dark:text-slate-400 block">
                      Batas Paling Ketat
                    </span>
                    <strong className="text-lg font-mono text-slate-900 dark:text-white">
                      {evaluation.strictestLimitM} m ({evaluation.strictestLimitDatum})
                    </strong>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <span className="text-base text-slate-500 dark:text-slate-400 block">
                      Selisih Ketinggian
                    </span>
                    <strong
                      className={`text-lg font-mono ${
                        (evaluation.selisihM ?? 0) < 0
                          ? 'text-rose-600'
                          : (evaluation.selisihM ?? 0) <= 5
                          ? 'text-amber-600'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {(evaluation.selisihM ?? 0) >= 0 ? '+' : ''}
                      {evaluation.selisihM} m
                    </strong>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <span className="text-base text-slate-500 dark:text-slate-400 block">
                      Kawasan Paling Menentukan
                    </span>
                    <strong className="text-base text-slate-900 dark:text-white">
                      {evaluation.strictestSurface.jenisKawasan} ({evaluation.strictestSurface.runwayTerkait})
                    </strong>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <span className="text-base text-slate-500 dark:text-slate-400 block">
                      Sumber Dokumen &amp; Versi
                    </span>
                    <strong className="text-base text-slate-900 dark:text-white">
                      {evaluation.strictestSurface.sumberDokumen.nomor} ({evaluation.strictestSurface.sumberDokumen.tanggal}) • v{evaluation.kkopVersion}
                    </strong>
                  </div>
                </div>
              )}

              {/* All Overlapping Surfaces List */}
              {evaluation.matchedSurfaces.length > 0 && (
                <div className="space-y-2">
                  <div className="font-bold text-base flex items-center gap-2">
                    <Layers className="w-5 h-5 text-sky-600" />
                    <span>
                      Semua Kawasan KKOP yang Mencakup Titik Ini ({evaluation.matchedSurfaces.length})
                    </span>
                  </div>
                  <div className="space-y-2">
                    {evaluation.matchedSurfaces.map((m) => (
                      <div
                        key={m.surfaceId}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-bold text-base">{m.jenisKawasan}</div>
                          <div className="text-base text-slate-600 dark:text-slate-300">
                            Runway: <strong>{m.runwayTerkait}</strong> • Dokumen: {m.sumberDokumen.nomor} ({m.sumberDokumen.tanggal})
                          </div>
                        </div>
                        <div className="font-mono font-bold text-base text-sky-700 dark:text-sky-300 shrink-0">
                          Batas: {m.batasKetinggian.nilai} m {m.batasKetinggian.datum}
                          {m.comparableLimitInInputDatumM !== null &&
                            m.batasKetinggian.datum !== datumInput && (
                              <span className="block text-base text-slate-600 dark:text-slate-300">
                                (= {m.comparableLimitInInputDatumM} m {datumInput})
                              </span>
                            )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Action buttons */}
              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleSaveCheckLog}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-base cursor-pointer"
                >
                  Simpan Log Cek (v{evaluation.kkopVersion})
                </button>
                {onCreateHazardReport && (
                  <button
                    type="button"
                    onClick={() => {
                      onCreateHazardReport({
                        latitude: evaluation.latitude,
                        longitude: evaluation.longitude,
                        result: evaluation
                      });
                      onClose();
                    }}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-base cursor-pointer"
                  >
                    Buat Laporan WHR di Titik Ini
                  </button>
                )}
              </div>

              {savedHistoryNote && (
                <p className="text-base font-semibold text-emerald-700 dark:text-emerald-400">
                  {savedHistoryNote}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
