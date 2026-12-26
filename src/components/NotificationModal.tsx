import React, { useState, useEffect, useMemo } from 'react';
import {
  Share2,
  Copy,
  Check,
  X,
  Volume2,
  FileText,
  Download,
  Truck,
  CheckCircle2,
  RotateCcw,
  Users,
  Plus,
  Trash2,
  MessageCircle,
  Loader2
} from 'lucide-react';
import {
  NotificationLog,
  PatrolReport,
  OccurrenceReport,
  WildlifeStrikeReport,
  VehicleCheckReport,
  ManagementRecipient
} from '../types';
import type { DailyMasterConfig } from '../types/dailyReport';
import {
  generateWhatsAppMessage,
  playNotificationSound,
  buildWhatsAppShareUrl,
  normalizeWhatsAppPhone
} from '../utils/notificationService';
import {
  buildVehiclePdfFile,
  buildPatrolPdfFile,
  buildOccurrencePdfFile,
  buildStrikePdfFile,
  exportVehiclePDF,
  exportPatrolPDF,
  exportOccurrencePDF,
  exportStrikePDF
} from '../utils/pdfExport';
import { formatVehicleCheckWhatsApp } from '../utils/vehicleCheckEngine';
import { formatLocaleDateTime } from '../utils/i18nFormat';
import { useI18n } from '../i18n/I18nContext';

interface NotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentReportForBroadcast?: {
    type: 'PATROL' | 'OCCURRENCE' | 'STRIKE' | 'VEHICLE';
    report: PatrolReport | OccurrenceReport | WildlifeStrikeReport | VehicleCheckReport;
  } | null;
  onRecordBroadcastLog?: (log: NotificationLog) => void;
  recipients?: ManagementRecipient[];
  notificationLogs?: NotificationLog[];
  masterConfig?: DailyMasterConfig;
  canManageRecipients?: boolean;
  onUpdateRecipients?: (recipients: ManagementRecipient[]) => Promise<void> | void;
  onDeleteRecipient?: (id: string) => Promise<void> | void;
}

export const NotificationModal: React.FC<NotificationModalProps> = ({
  isOpen,
  onClose,
  currentReportForBroadcast,
  onRecordBroadcastLog,
  recipients = [],
  notificationLogs = [],
  masterConfig,
  canManageRecipients = false,
  onUpdateRecipients,
  onDeleteRecipient
}) => {
  const { lang } = useI18n();
  const [copied, setCopied] = useState<boolean>(false);
  const [broadcastSent, setBroadcastSent] = useState<boolean>(false);
  const [pdfDownloaded, setPdfDownloaded] = useState<boolean>(false);
  const [isSharingPdf, setIsSharingPdf] = useState<boolean>(false);
  const [logSaved, setLogSaved] = useState<boolean>(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [messageMode, setMessageMode] = useState<'DETAILED' | 'CONCISE'>('DETAILED');
  const [selectedRecipientId, setSelectedRecipientId] = useState<string>('WAG_PICKER');

  // Admin quick recipient editor
  const [showRecipientManager, setShowRecipientManager] = useState<boolean>(false);
  const [newRecName, setNewRecName] = useState('');
  const [newRecRole, setNewRecRole] = useState('');
  const [newRecPhone, setNewRecPhone] = useState('');
  const [newRecDept, setNewRecDept] = useState('Wildlife Hazard Management Unit');
  const [recError, setRecError] = useState<string | null>(null);
  const [recSaving, setRecSaving] = useState<boolean>(false);

  const broadcastType = currentReportForBroadcast?.type || 'STRIKE';
  const reportObj = currentReportForBroadcast?.report as any;
  const reportDocNumber = reportObj?.reportNumber || 'WHU/OP/2026';

  const generatedWAMessage = useMemo(() => {
    if (!reportObj) return '';
    if (messageMode === 'DETAILED' && broadcastType === 'VEHICLE') {
      return formatVehicleCheckWhatsApp(reportObj as VehicleCheckReport, { withPdfAttachment: false });
    }
    return generateWhatsAppMessage(broadcastType, reportObj, messageMode);
  }, [reportObj, broadcastType, messageMode]);

  const [editableText, setEditableText] = useState<string>(generatedWAMessage);

  useEffect(() => {
    if (isOpen && generatedWAMessage) {
      setEditableText(generatedWAMessage);
      setLogSaved(false);
      setShareNote(null);
      setBroadcastSent(false);
      setPdfDownloaded(false);
    }
  }, [isOpen, reportDocNumber, generatedWAMessage]);

  const sortedRecipients = useMemo(() => {
    return [...recipients].sort((a, b) => {
      const score = (r: ManagementRecipient) => {
        if (broadcastType === 'STRIKE') return r.notifyOnStrike ? 0 : 1;
        if (broadcastType === 'OCCURRENCE') return r.notifyOnOccurrence ? 0 : 1;
        if (broadcastType === 'PATROL') return r.notifyOnPatrol ? 0 : 1;
        return 0;
      };
      return score(a) - score(b);
    });
  }, [recipients, broadcastType]);

  const selectedRecipient = useMemo(
    () => sortedRecipients.find((r) => r.id === selectedRecipientId) || null,
    [sortedRecipients, selectedRecipientId]
  );

  if (!isOpen) return null;

  const activeMessage = editableText || generatedWAMessage;
  const waHref = buildWhatsAppShareUrl(activeMessage, selectedRecipient?.phone);

  const buildActivePdfFile = async (): Promise<File> => {
    if (broadcastType === 'VEHICLE') {
      return buildVehiclePdfFile(reportObj as VehicleCheckReport, reportObj.reportNumber, reportObj.createdAt, 'id');
    }
    if (broadcastType === 'STRIKE') {
      return buildStrikePdfFile(reportObj as WildlifeStrikeReport, reportObj.reportNumber, reportObj.createdAt, 'id');
    }
    if (broadcastType === 'OCCURRENCE') {
      return buildOccurrencePdfFile(reportObj as OccurrenceReport, reportObj.reportNumber, reportObj.createdAt, 'id');
    }
    return buildPatrolPdfFile(reportObj as PatrolReport, reportObj.reportNumber, reportObj.createdAt, 'id', masterConfig);
  };

  const triggerFileDownload = (file: File) => {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleDownloadPDF = async () => {
    if (!reportObj) return;
    try {
      if (broadcastType === 'VEHICLE') {
        await exportVehiclePDF(reportObj as VehicleCheckReport, reportObj.reportNumber, reportObj.createdAt, 'id');
      } else if (broadcastType === 'STRIKE') {
        await exportStrikePDF(reportObj as WildlifeStrikeReport, reportObj.reportNumber, reportObj.createdAt, 'id');
      } else if (broadcastType === 'OCCURRENCE') {
        await exportOccurrencePDF(reportObj as OccurrenceReport, reportObj.reportNumber, reportObj.createdAt, 'id');
      } else {
        await exportPatrolPDF(reportObj as PatrolReport, reportObj.reportNumber, reportObj.createdAt, 'id', masterConfig);
      }
      setPdfDownloaded(true);
      setTimeout(() => setPdfDownloaded(false), 4000);
    } catch (err) {
      console.error('Gagal mengekspor PDF:', err);
      setShareNote('Gagal membuat file PDF resmi. Coba muat ulang halaman lalu ulangi.');
    }
  };

  const handleRecordLog = () => {
    if (!onRecordBroadcastLog || logSaved || !reportObj) return;
    const title = `BROADCAST ${broadcastType}: ${reportDocNumber}`;
    onRecordBroadcastLog({
      id: `notif-${Date.now()}`,
      timestamp: new Date().toISOString(),
      reportType: broadcastType as NotificationLog['reportType'],
      reportNumber: reportDocNumber,
      title,
      recipientName: selectedRecipient ? selectedRecipient.name : 'WAG Pimpinan & Operasional WHU',
      recipientRole: selectedRecipient ? selectedRecipient.role : 'Command Broadcast',
      channel: 'WHATSAPP',
      status: 'TERKIRIM',
      messageSummary: activeMessage.slice(0, 150)
    });
    setLogSaved(true);
  };

  const copyTextSafely = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) {
          setCopied(true);
          setTimeout(() => setCopied(false), 2500);
        }
        return ok;
      } catch {
        return false;
      }
    }
  };

  const handleCopyText = () => {
    void copyTextSafely(activeMessage);
  };

  const handleWhatsAppLinkClick = () => {
    playNotificationSound();
    handleRecordLog();
    setBroadcastSent(true);
    setTimeout(() => setBroadcastSent(false), 3500);
  };

  // 3-Tier WhatsApp + PDF Flow for ALL 4 operational report types
  const handleSharePdfWithText = async () => {
    if (!reportObj || isSharingPdf) return;
    setShareNote(null);
    setIsSharingPdf(true);
    try {
      const pdfFile = await buildActivePdfFile();
      const shareText =
        broadcastType === 'VEHICLE' && messageMode === 'DETAILED'
          ? formatVehicleCheckWhatsApp(reportObj as VehicleCheckReport, { withPdfAttachment: true })
          : activeMessage;

      const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
      // Tier 1: Native OS Web Share Sheet with PDF file + text
      if (typeof nav.share === 'function' && nav.canShare?.({ files: [pdfFile] })) {
        await nav.share({
          title: `Laporan Resmi WHU ${reportDocNumber}`,
          text: shareText,
          files: [pdfFile]
        });
        playNotificationSound();
        handleRecordLog();
        setBroadcastSent(true);
        return;
      }

      // Tier 2 + Tier 3 fallback (Desktop browsers / WhatsApp Web):
      // Download PDF + copy WhatsApp text + prompt user to click WhatsApp button and attach downloaded PDF.
      triggerFileDownload(pdfFile);
      const copiedOk = await copyTextSafely(activeMessage);
      setPdfDownloaded(true);
      handleRecordLog();
      setShareNote(
        `Perangkat ini tidak mendukung lampiran file otomatis dari browser. File PDF "${pdfFile.name}" sudah otomatis diunduh${copiedOk ? ' dan teks laporan telah disalin' : ''}. Klik tombol "Buka WhatsApp Sekarang" di bawah, pilih kontak/WAG tujuan, lalu lampirkan file PDF tersebut.`
      );
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setShareNote('Gagal menyiapkan file PDF gabungan. Gunakan tombol "1. Unduh Bukti PDF" dan "2. Kirim Teks ke WhatsApp" secara terpisah.');
      }
    } finally {
      setIsSharingPdf(false);
    }
  };

  const handleAddRecipient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageRecipients || !onUpdateRecipients) return;
    setRecError(null);
    const name = newRecName.trim();
    const role = newRecRole.trim() || 'Pimpinan / Operasional';
    const rawPhone = newRecPhone.trim();
    const normalized = normalizeWhatsAppPhone(rawPhone);

    if (name.length < 2) {
      setRecError('Nama kontak/grup minimal 2 karakter.');
      return;
    }
    if (!normalized) {
      setRecError('Nomor WhatsApp tidak valid. Gunakan format 08... atau +628... (8-15 digit).');
      return;
    }

    const newItem: ManagementRecipient = {
      id: `rec-${Date.now()}`,
      name,
      role,
      phone: `+${normalized}`,
      email: '',
      department: newRecDept.trim() || 'Wildlife Hazard Management Unit',
      notifyOnStrike: true,
      notifyOnOccurrence: true,
      notifyOnPatrol: true
    };

    setRecSaving(true);
    try {
      const nextList = [...recipients, newItem];
      await onUpdateRecipients(nextList);
      setSelectedRecipientId(newItem.id);
      setNewRecName('');
      setNewRecRole('');
      setNewRecPhone('');
    } catch {
      setRecError('Gagal menyimpan kontak penerima ke server.');
    } finally {
      setRecSaving(false);
    }
  };

  const handleRemoveRecipient = async (id: string) => {
    if (!canManageRecipients || !onUpdateRecipients) return;
    setRecSaving(true);
    try {
      const nextList = recipients.filter((r) => r.id !== id);
      if (onDeleteRecipient) {
        await onDeleteRecipient(id);
      } else {
        await onUpdateRecipients(nextList);
      }
      if (selectedRecipientId === id) {
        setSelectedRecipientId('WAG_PICKER');
      }
    } finally {
      setRecSaving(false);
    }
  };

  const getReportTypeBadge = () => {
    switch (broadcastType) {
      case 'VEHICLE':
        return { label: 'CHECK KENDARAAN & SERAH TERIMA', color: 'bg-teal-500/20 text-teal-300' };
      case 'STRIKE':
        return { label: 'FLASH REPORT WILDLIFE STRIKE', color: 'bg-rose-500/20 text-rose-300' };
      case 'OCCURRENCE':
        return { label: 'LAPORAN INSIDEN WHR', color: 'bg-amber-500/20 text-amber-300' };
      default:
        return { label: 'WOR — PATROLI SATWA LIAR', color: 'bg-sky-500/20 text-sky-300' };
    }
  };

  const badge = getReportTypeBadge();

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="bg-slate-900 text-white p-4 sm:p-5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center space-x-3">
            <div className={`p-2 rounded-lg text-white shadow-sm ${!reportObj ? 'bg-sky-600' : broadcastType === 'VEHICLE' ? 'bg-teal-600' : 'bg-emerald-600'}`}>
              {!reportObj ? <MessageCircle className="w-5 h-5" /> : broadcastType === 'VEHICLE' ? <Truck className="w-5 h-5" /> : <Share2 className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-semibold uppercase ${reportObj ? badge.color : 'bg-sky-500/20 text-sky-300'}`}>
                  {reportObj ? badge.label : 'PUSAT BROADCAST & KONTAK WHU'}
                </span>
                <span className="text-xs text-slate-400">PT Angkasa Pura Indonesia</span>
              </div>
              <h3 className="font-bold text-base sm:text-lg text-white">
                {!reportObj
                  ? 'Daftar Penerima WhatsApp & Riwayat Broadcast'
                  : broadcastType === 'VEHICLE'
                  ? 'Bukti PDF & Laporan WAG Pimpinan: Pengecekan Kendaraan'
                  : 'Broadcast Laporan Operasional WHU ke WhatsApp'}
              </h3>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={playNotificationSound}
              className="p-2 min-h-[40px] min-w-[40px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs flex items-center justify-center cursor-pointer"
              title="Uji Bunyi Chime Notifikasi"
            >
              <Volume2 className="w-4 h-4 text-amber-400" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 min-h-[40px] min-w-[40px] rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer flex items-center justify-center"
              aria-label="Tutup modal broadcast"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto flex-1 text-slate-800 text-xs space-y-4">
          {!reportObj ? (
            <>
              <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 text-sky-950 text-xs">
                Untuk mengirim laporan spesifik ke WhatsApp beserta lampiran PDF resmi, buka menu <strong>Arsip Laporan</strong> atau tekan tombol <strong>Broadcast WA</strong> setelah menyimpan laporan. Di bawah ini adalah daftar kontak penerima resmi serta riwayat broadcast terakhir.
              </div>

              {/* Saved Recipients Panel */}
              <div className="border border-slate-200 rounded-xl p-3.5 space-y-3 bg-slate-50">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-sky-600" />
                    <span>Daftar Kontak Penerima WhatsApp ({recipients.length})</span>
                  </div>
                  {canManageRecipients && (
                    <button
                      type="button"
                      onClick={() => setShowRecipientManager((v) => !v)}
                      className="px-3 py-1.5 min-h-[36px] rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{showRecipientManager ? 'Tutup Form' : 'Tambah Kontak'}</span>
                    </button>
                  )}
                </div>

                {showRecipientManager && canManageRecipients && (
                  <form onSubmit={handleAddRecipient} className="bg-white border border-slate-200 rounded-lg p-3 space-y-2.5">
                    {recError && (
                      <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5 font-semibold">
                        {recError}
                      </p>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={newRecName}
                        onChange={(e) => setNewRecName(e.target.value)}
                        placeholder="Nama Penerima / Nama Grup"
                        className="px-3 py-2 min-h-[40px] border border-slate-300 rounded-lg text-xs"
                      />
                      <input
                        type="text"
                        value={newRecPhone}
                        onChange={(e) => setNewRecPhone(e.target.value)}
                        placeholder="Nomor WA (cth: 0812... / +628...)"
                        className="px-3 py-2 min-h-[40px] border border-slate-300 rounded-lg text-xs"
                      />
                      <input
                        type="text"
                        value={newRecRole}
                        onChange={(e) => setNewRecRole(e.target.value)}
                        placeholder="Jabatan / Peran"
                        className="px-3 py-2 min-h-[40px] border border-slate-300 rounded-lg text-xs"
                      />
                      <input
                        type="text"
                        value={newRecDept}
                        onChange={(e) => setNewRecDept(e.target.value)}
                        placeholder="Unit / Divisi"
                        className="px-3 py-2 min-h-[40px] border border-slate-300 rounded-lg text-xs"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={recSaving}
                        className="px-3.5 py-2 min-h-[40px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                      >
                        {recSaving ? 'Menyimpan...' : 'Simpan Kontak'}
                      </button>
                    </div>
                  </form>
                )}

                <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg">
                  {recipients.length === 0 ? (
                    <p className="p-3 text-slate-500 text-center">Belum ada daftar kontak tersimpan.</p>
                  ) : (
                    recipients.map((rec) => (
                      <div key={rec.id} className="p-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 truncate">{rec.name}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {rec.role} · <span className="font-mono">{rec.phone}</span>
                          </p>
                        </div>
                        {canManageRecipients && (
                          <button
                            type="button"
                            disabled={recSaving}
                            onClick={() => void handleRemoveRecipient(rec.id)}
                            className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer shrink-0"
                            title="Hapus kontak penerima"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Recent Broadcast Logs */}
              <div className="border border-slate-200 rounded-xl p-3.5 space-y-2">
                <p className="font-bold text-slate-900">
                  Riwayat Broadcast Terbaru ({notificationLogs.length})
                </p>
                {notificationLogs.length === 0 ? (
                  <p className="text-slate-500 text-xs py-2">Belum ada riwayat broadcast WhatsApp tercatat.</p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {notificationLogs.slice(0, 12).map((log) => (
                      <div key={log.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 truncate">{log.title || log.reportNumber}</p>
                          <p className="text-[10px] text-slate-500 truncate">
                            Tujuan: {log.recipientName} • {formatLocaleDateTime(log.timestamp, lang)}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px] shrink-0">
                          {log.status || 'TERKIRIM'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {broadcastSent && (
                <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-lg text-emerald-800 flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>WhatsApp siap dibuka dan riwayat broadcast tercatat!</span>
                </div>
              )}

              {pdfDownloaded && (
                <div className="p-3 bg-sky-50 border border-sky-300 rounded-lg text-sky-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />
                  <span className="font-medium">
                    Bukti PDF Resmi ({reportDocNumber}) berhasil diunduh!
                  </span>
                </div>
              )}

              {shareNote && (
                <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xl text-amber-950 space-y-2.5">
                  <p className="leading-relaxed font-medium">{shareNote}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={handleWhatsAppLinkClick}
                      className="px-4 py-2 min-h-[40px] bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer text-xs"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Buka WhatsApp Sekarang &amp; Lampirkan PDF</span>
                    </a>
                  </div>
                </div>
              )}

              {/* Target Recipient & Message Mode Selector */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
                    <FileText className="w-4 h-4 text-sky-600" />
                    Alur Pelaporan Resmi ke WhatsApp:
                  </span>
                  <span className="text-[11px] font-mono text-slate-700 font-semibold">
                    Dokumen: {reportDocNumber}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="wa-target-select" className="block text-[11px] font-bold text-slate-700 mb-1">
                      Tujuan Pengiriman WhatsApp
                    </label>
                    <select
                      id="wa-target-select"
                      value={selectedRecipientId}
                      onChange={(e) => setSelectedRecipientId(e.target.value)}
                      className="w-full px-3 py-2 min-h-[42px] bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800"
                    >
                      <option value="WAG_PICKER">Pilih Grup / Kontak langsung di WhatsApp (WAG)</option>
                      {sortedRecipients.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} ({r.phone})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <span className="block text-[11px] font-bold text-slate-700 mb-1">
                      Format Teks Pesan
                    </span>
                    <div className="grid grid-cols-2 gap-1.5 bg-slate-200/70 p-1 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setMessageMode('DETAILED')}
                        className={`min-h-[34px] rounded-md text-xs font-bold transition cursor-pointer ${
                          messageMode === 'DETAILED'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Lengkap
                      </button>
                      <button
                        type="button"
                        onClick={() => setMessageMode('CONCISE')}
                        className={`min-h-[34px] rounded-md text-xs font-bold transition cursor-pointer ${
                          messageMode === 'CONCISE'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Ringkas (Flash)
                      </button>
                    </div>
                  </div>
                </div>

                {canManageRecipients && (
                  <div className="pt-1 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setShowRecipientManager((v) => !v)}
                      className="text-[11px] font-semibold text-sky-700 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>{showRecipientManager ? 'Tutup Kelola Kontak Penerima' : 'Kelola / Tambah Kontak Penerima WA'}</span>
                    </button>

                    {showRecipientManager && (
                      <form onSubmit={handleAddRecipient} className="mt-2 bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                        {recError && (
                          <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5 font-semibold">
                            {recError}
                          </p>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={newRecName}
                            onChange={(e) => setNewRecName(e.target.value)}
                            placeholder="Nama Penerima / PIC"
                            className="px-2.5 py-1.5 min-h-[38px] border border-slate-300 rounded-lg text-xs"
                          />
                          <input
                            type="text"
                            value={newRecPhone}
                            onChange={(e) => setNewRecPhone(e.target.value)}
                            placeholder="Nomor WA (+628...)"
                            className="px-2.5 py-1.5 min-h-[38px] border border-slate-300 rounded-lg text-xs"
                          />
                          <button
                            type="submit"
                            disabled={recSaving}
                            className="px-3 py-1.5 min-h-[38px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                          >
                            {recSaving ? 'Menyimpan...' : '+ Tambah Kontak'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleDownloadPDF()}
                    className="p-2.5 bg-white hover:bg-sky-50 border border-sky-300 hover:border-sky-500 rounded-lg text-left transition flex items-start gap-2.5 shadow-xs cursor-pointer group min-h-[44px]"
                  >
                    <div className="p-1.5 bg-sky-100 text-sky-700 rounded-md group-hover:bg-sky-600 group-hover:text-white transition shrink-0">
                      <Download className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="font-bold text-slate-800 text-[11px] group-hover:text-sky-900">
                        1. Unduh Bukti PDF Resmi
                      </p>
                      <p className="text-[10px] text-slate-500">
                        Kop resmi Angkasa Pura &amp; Pengesahan
                      </p>
                    </div>
                  </button>

                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={handleWhatsAppLinkClick}
                    className="p-2.5 bg-white hover:bg-emerald-50 border border-emerald-300 hover:border-emerald-500 rounded-lg text-left transition flex items-start gap-2.5 shadow-xs cursor-pointer group min-h-[44px]"
                  >
                    <div className="p-1.5 bg-emerald-100 text-emerald-700 rounded-md group-hover:bg-emerald-600 group-hover:text-white transition shrink-0">
                      <Share2 className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="font-bold text-slate-800 text-[11px] group-hover:text-emerald-900">
                        2. Kirim Teks Laporan ke WhatsApp
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {selectedRecipient ? `Tujuan: ${selectedRecipient.name}` : 'Pilih grup/kontak di WhatsApp'}
                      </p>
                    </div>
                  </a>
                </div>
              </div>

              {/* Message Preview Box (Directly Editable) */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="wa-editable-preview" className="font-bold text-slate-700">
                    Preview &amp; Edit Teks Pesan WhatsApp:
                  </label>
                  <div className="flex items-center gap-1.5">
                    {editableText !== generatedWAMessage && (
                      <button
                        type="button"
                        onClick={() => setEditableText(generatedWAMessage)}
                        className="flex items-center space-x-1 px-2.5 py-1 min-h-[34px] bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded text-amber-800 font-medium transition cursor-pointer"
                        title="Kembalikan teks sesuai data formulir"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset Teks</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleCopyText}
                      className="flex items-center space-x-1 px-2.5 py-1 min-h-[34px] bg-slate-100 hover:bg-slate-200 rounded text-slate-700 font-medium transition cursor-pointer"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copied ? 'Tersalin!' : 'Salin Teks'}</span>
                    </button>
                  </div>
                </div>
                <textarea
                  id="wa-editable-preview"
                  value={activeMessage}
                  onChange={(e) => setEditableText(e.target.value)}
                  rows={11}
                  className="w-full p-3.5 bg-slate-950 text-emerald-300 font-mono text-[11px] rounded-lg border border-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-y"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Anda dapat mengedit sapaan atau isi teks sebelum menyalin atau mengirim ke WhatsApp.
                </p>
              </div>

              {/* Master Dispatch Actions */}
              <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyText}
                    className="px-3.5 py-2 min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold flex items-center gap-1.5 transition cursor-pointer text-xs"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    <span>{copied ? 'Tersalin' : 'Salin Teks'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSharingPdf}
                    onClick={() => void handleSharePdfWithText()}
                    className="px-3.5 py-2 min-h-[44px] bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-300 rounded-lg font-bold flex items-center gap-1.5 transition cursor-pointer text-xs disabled:opacity-60"
                  >
                    {isSharingPdf ? <Loader2 className="w-4 h-4 animate-spin text-teal-700" /> : <Share2 className="w-4 h-4 text-teal-700" />}
                    <span>{isSharingPdf ? 'Menyiapkan PDF...' : 'Bagikan PDF + Teks'}</span>
                  </button>

                  {onRecordBroadcastLog && (
                    <button
                      type="button"
                      onClick={handleRecordLog}
                      disabled={logSaved}
                      className="px-3 py-2 min-h-[44px] bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg font-semibold flex items-center gap-1.5 transition cursor-pointer text-xs disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4 text-sky-600" />
                      <span>{logSaved ? 'Log Tersimpan' : 'Catat Log'}</span>
                    </button>
                  )}
                </div>

                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleWhatsAppLinkClick}
                  className="px-5 py-2.5 min-h-[44px] bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold flex items-center gap-2 shadow-md transition cursor-pointer text-xs sm:text-sm"
                >
                  <Share2 className="w-4 h-4" />
                  <span>{selectedRecipient ? `Kirim ke ${selectedRecipient.name}` : 'Kirim ke WhatsApp'}</span>
                </a>
              </div>
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 min-h-[40px] bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold transition cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
