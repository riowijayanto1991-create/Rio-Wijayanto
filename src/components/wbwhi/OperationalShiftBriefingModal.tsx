import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  CloudSun,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  Share2,
  Wind,
  X
} from 'lucide-react';
import { NotificationLog } from '../../types';
import { WbwhiOperationalBriefingResponse } from '../../types/wbwhi';
import { fetchWbwhiShiftBriefing } from '../../services/wbwhiService';
import { getActiveDutyInfo } from '../../utils/dutyRosterService';
import { exportWbwhiShiftBriefingPdf } from '../../utils/wbwhiPdfExport';
import { playNotificationSound } from '../../utils/notificationService';
import { useAuth } from '../../context/AuthContext';

interface OperationalShiftBriefingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRecordBroadcastLog?: (log: NotificationLog) => void;
  onNavigateSection?: (section: 'analytics' | 'metar-taf') => void;
}

export const OperationalShiftBriefingModal: React.FC<OperationalShiftBriefingModalProps> = ({
  isOpen,
  onClose,
  onRecordBroadcastLog,
  onNavigateSection
}) => {
  const { user } = useAuth();
  const [briefing, setBriefing] = useState<WbwhiOperationalBriefingResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState<boolean>(false);
  const [logRecorded, setLogRecorded] = useState<boolean>(false);

  const activeDuty = useMemo(() => getActiveDutyInfo(), [isOpen]);
  const dutyLabel = `${activeDuty.pleton} (${activeDuty.shiftType === 'PAGI' ? 'Dinas Pagi APME' : 'Dinas Malam APMG'})`;
  const podNames = activeDuty.podFormattedList?.join(', ') || '';

  const loadBriefing = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await fetchWbwhiShiftBriefing(dutyLabel);
      setBriefing(data);
      setLogRecorded(false);
    } catch (err: any) {
      setError(err?.message || 'Gagal menyusun briefing operasional shift WIII.');
    } finally {
      setLoading(false);
    }
  }, [dutyLabel]);

  useEffect(() => {
    if (isOpen) {
      loadBriefing();
    }
  }, [isOpen, loadBriefing]);

  if (!isOpen) return null;

  const obs = briefing?.actualMetar || briefing?.supplementaryModel || null;

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const completedCount = briefing
    ? briefing.mitigationChecklist.filter((item) => checkedIds[item.id]).length
    : 0;

  const handleRecordDispatchLog = () => {
    if (!briefing || !onRecordBroadcastLog) return;
    const timestamp = new Date().toISOString();
    const docNum = `WHU/BRIEFING/${timestamp.slice(0, 10).replace(/-/g, '')}`;
    onRecordBroadcastLog({
      id: `notif-briefing-${Date.now()}`,
      timestamp,
      reportType: 'PATROL',
      reportNumber: docNum,
      title: `SHIFT BRIEFING OPERASIONAL: ${activeDuty.pleton}`,
      recipientName: 'WAG Operasional WHU & Pimpinan',
      recipientRole: `Shift ${activeDuty.shiftType}`,
      channel: 'WHATSAPP',
      status: 'TERKIRIM',
      messageSummary: briefing.whatsAppBriefingText.slice(0, 160)
    });
    setLogRecorded(true);
  };

  const handleCopyWhatsApp = () => {
    if (!briefing) return;
    navigator.clipboard.writeText(briefing.whatsAppBriefingText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleSendWhatsApp = () => {
    if (!briefing) return;
    playNotificationSound();
    if (!logRecorded && onRecordBroadcastLog) {
      handleRecordDispatchLog();
    }
    const url = `https://wa.me/?text=${encodeURIComponent(briefing.whatsAppBriefingText)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleDownloadPdf = () => {
    if (!briefing) return;
    exportWbwhiShiftBriefingPdf(briefing, {
      dutyLabel,
      operatorName: user?.fullName || user?.username || podNames || undefined
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-sky-700 dark:text-sky-400">Briefing Operasional Shift · WIII / CGK</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{dutyLabel}</span>
              {briefing && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{briefing.generatedAtWib}</span>
                </>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
              Keputusan Taktis Cuaca &amp; Pengawasan Satwa Shift
            </h2>
            {podNames && (
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Personel On-Duty: {podNames}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadBriefing}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Muat Ulang</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={!briefing}
              className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Tutup Modal Briefing"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-5 text-xs">
          {loading && !briefing ? (
            <div className="space-y-3 animate-pulse">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="h-28 rounded-xl bg-slate-100 dark:bg-slate-800" />
                <div className="h-28 rounded-xl bg-slate-100 dark:bg-slate-800" />
              </div>
              <div className="h-36 rounded-xl bg-slate-100 dark:bg-slate-800" />
              <div className="h-44 rounded-xl bg-slate-100 dark:bg-slate-800" />
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={loadBriefing}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold shrink-0 cursor-pointer"
              >
                Coba Lagi
              </button>
            </div>
          ) : briefing ? (
            <>
              {briefing.isWeatherStale && (
                <div className="px-3.5 py-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    <strong>Kualitas Data Cuaca:</strong> {briefing.staleReason || 'Observasi terbaru melewati ambang batas segar.'}
                  </span>
                </div>
              )}

              {/* 1. Wildlife Activity & Weather Summary */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="font-semibold">Aktivitas Satwa 24 Jam &amp; 7 Hari (WOR / WHR / WSR)</span>
                    <span className="font-mono tabular-nums">
                      {briefing.wildlifeActivitySummary.timeBucketWib}
                      {briefing.wildlifeActivitySummary.isCrepuscularWib ? ' · Crepuscular' : ''}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 font-mono tabular-nums pt-1">
                    <div>
                      <span className="font-sans text-[10px] text-slate-500 dark:text-slate-400 block">Event 24J</span>
                      <span className="text-base font-bold text-slate-900 dark:text-white">
                        {briefing.wildlifeActivitySummary.eventsLast24h}
                      </span>
                    </div>
                    <div>
                      <span className="font-sans text-[10px] text-slate-500 dark:text-slate-400 block">Populasi 24J</span>
                      <span className="text-base font-bold text-slate-900 dark:text-white">
                        {briefing.wildlifeActivitySummary.individualsLast24h} ekor
                      </span>
                    </div>
                    <div>
                      <span className="font-sans text-[10px] text-slate-500 dark:text-slate-400 block">Strike 7H</span>
                      <span className={`text-base font-bold ${briefing.wildlifeActivitySummary.strikesLast7d > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>
                        {briefing.wildlifeActivitySummary.strikesLast7d}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="font-semibold inline-flex items-center gap-1.5">
                      <CloudSun className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      <span>
                        {obs
                          ? obs.source === 'METAR_WIII'
                            ? 'Observasi Aktual METAR WIII'
                            : 'Model Suplemen Open-Meteo'
                          : 'Observasi Cuaca WIII'}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums">{obs?.observationTimestampWib || '--'}</span>
                  </div>

                  {obs ? (
                    <div className="grid grid-cols-4 gap-2 font-mono tabular-nums">
                      <div>
                        <span className="font-sans text-[10px] text-slate-500 dark:text-slate-400 block">Suhu / RH</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {obs.temperatureC ?? '--'}°C / {obs.relativeHumidityPct ?? '--'}%
                        </span>
                      </div>
                      <div>
                        <span className="font-sans text-[10px] text-slate-500 dark:text-slate-400 block">Angin</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {obs.windDirectionCardinal} {obs.windSpeedKt ?? '--'} kt
                        </span>
                      </div>
                      <div>
                        <span className="font-sans text-[10px] text-slate-500 dark:text-slate-400 block">Visibilitas</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {obs.visibilityM !== null ? `${obs.visibilityM} m` : '--'}
                        </span>
                      </div>
                      <div>
                        <span className="font-sans text-[10px] text-slate-500 dark:text-slate-400 block">QNH</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {obs.atmosphericPressureHpa ?? '--'} hPa
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-slate-500 dark:text-slate-400">Belum ada observasi cuaca WIII tersimpan.</p>
                  )}

                  <p className="text-[11px] text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-200/80 dark:border-slate-700/60">
                    {briefing.forecastOutlook12h.summaryText}
                  </p>
                </div>
              </div>

              {/* 2. Runway Crosswind / Headwind Advisory */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <h3 className="font-bold text-slate-800 dark:text-white inline-flex items-center gap-1.5">
                    <Wind className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <span>Paparan Angin &amp; Aktivitas per Runway CGK (7 Hari)</span>
                  </h3>
                  {onNavigateSection && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigateSection('metar-taf');
                      }}
                      className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Buka METAR / TAF</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                        <th className="py-2 px-3 font-medium">Runway</th>
                        <th className="py-2 px-3 font-medium">Headwind</th>
                        <th className="py-2 px-3 font-medium">Crosswind</th>
                        <th className="py-2 px-3 font-medium">Status</th>
                        <th className="py-2 px-3 font-medium text-right">Event 7H</th>
                        <th className="py-2 px-3 font-medium text-right">Strike 7H</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                      {briefing.runwayAdvisories.map((r) => (
                        <tr key={r.runwayId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="py-2 px-3 font-sans font-semibold text-slate-900 dark:text-white">{r.runwayLabel}</td>
                          <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                            {r.currentHeadwindKt !== null ? `${r.currentHeadwindKt} kt (${r.primaryEndId})` : '--'}
                          </td>
                          <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                            {r.currentCrosswindKt !== null ? `${r.currentCrosswindKt} kt (${r.crosswindFrom || '-'})` : '--'}
                          </td>
                          <td className="py-2 px-3 font-sans text-slate-600 dark:text-slate-400">{r.windStatus}</td>
                          <td className="py-2 px-3 text-right text-slate-800 dark:text-slate-200">{r.wildlifeEventsNearRunway}</td>
                          <td className={`py-2 px-3 text-right font-bold ${r.strikesOnRunway > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-600 dark:text-slate-400'}`}>
                            {r.strikesOnRunway}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 3. Evidence-Based Zone Focus */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <h3 className="font-bold text-slate-800 dark:text-white">
                    Prioritas Pengawasan Zona 1–6 (Berbasis Bukti WOR/WHR/WSR)
                  </h3>
                  {onNavigateSection && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigateSection('analytics');
                      }}
                      className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Lihat Peta &amp; Analitik</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                        <th className="py-2 px-3 font-medium">Zona</th>
                        <th className="py-2 px-3 font-medium">Fokus</th>
                        <th className="py-2 px-3 font-medium text-right">24J</th>
                        <th className="py-2 px-3 font-medium text-right">7H</th>
                        <th className="py-2 px-3 font-medium">Spesies Dominan</th>
                        <th className="py-2 px-3 font-medium">Dasar Bukti</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {briefing.zoneFocusList.map((z) => {
                        const tierText =
                          z.focusTier === 'PRIORITAS_TINGGI'
                            ? 'text-rose-700 dark:text-rose-300 font-bold'
                            : z.focusTier === 'PEMANTAUAN_AKTIF'
                            ? 'text-amber-700 dark:text-amber-300 font-semibold'
                            : 'text-slate-500 dark:text-slate-400';
                        const tierLabel =
                          z.focusTier === 'PRIORITAS_TINGGI'
                            ? 'Prioritas Tinggi'
                            : z.focusTier === 'PEMANTAUAN_AKTIF'
                            ? 'Pantauan Aktif'
                            : 'Rutin';
                        return (
                          <tr key={z.zoneId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                            <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">{z.zoneLabel}</td>
                            <td className={`py-2 px-3 whitespace-nowrap ${tierText}`}>{tierLabel}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {z.eventsLast24h} ({z.individualsLast24h} ekor)
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {z.eventsLast7d}{z.strikesLast7d > 0 ? ` · ${z.strikesLast7d} strike` : ''}
                            </td>
                            <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{z.dominantSpecies7d || '--'}</td>
                            <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{z.evidenceReasons.join('; ')}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 4. Interactive Shift Handover Mitigation Checklist */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <h3 className="font-bold text-slate-800 dark:text-white inline-flex items-center gap-1.5">
                    <ClipboardCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Checklist Mitigasi Shift (Serah Terima Lapangan)</span>
                  </h3>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                    {completedCount}/{briefing.mitigationChecklist.length} selesai
                  </span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {briefing.mitigationChecklist.map((item) => {
                    const isChecked = Boolean(checkedIds[item.id]);
                    return (
                      <label
                        key={item.id}
                        className="px-4 py-2.5 flex items-start gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleCheck(item.id)}
                          className="mt-0.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span
                              className={`font-bold ${
                                item.priority === 'TINGGI'
                                  ? 'text-rose-700 dark:text-rose-300'
                                  : item.priority === 'SEDANG'
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {item.priority}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-slate-500 dark:text-slate-400">{item.sourceRef}</span>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-500 dark:text-slate-400">
                              Zona {item.targetZones.join(', ')} · RWY {item.targetRunways.join(', ')}
                            </span>
                          </div>
                          <p
                            className={`text-slate-800 dark:text-slate-200 ${
                              isChecked ? 'line-through text-slate-400 dark:text-slate-500' : ''
                            }`}
                          >
                            {item.actionText}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* 5. WhatsApp Dispatch Preview */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    Pratinjau Pesan Briefing WhatsApp (WAG Operasional)
                  </span>
                  {logRecorded && (
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Tercatat di Log Broadcast</span>
                    </span>
                  )}
                </div>
                <pre className="p-3.5 rounded-lg bg-slate-950 text-emerald-400 font-mono text-[11px] border border-slate-800 whitespace-pre-wrap max-h-48 overflow-y-auto select-all leading-relaxed">
                  {briefing.whatsAppBriefingText}
                </pre>
              </div>
            </>
          ) : null}
        </div>

        {/* Footer Dispatch Bar */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyWhatsApp}
              disabled={!briefing}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Tersalin' : 'Salin Briefing WA'}</span>
            </button>

            {onRecordBroadcastLog && (
              <button
                type="button"
                onClick={handleRecordDispatchLog}
                disabled={!briefing || logRecorded}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-sky-600" />
                <span>{logRecorded ? 'Log Tersimpan' : 'Catat Log Broadcast'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSendWhatsApp}
              disabled={!briefing}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Kirim ke WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-700 hover:bg-slate-700 text-white text-xs font-medium cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
