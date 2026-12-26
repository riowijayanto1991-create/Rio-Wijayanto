import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  CopyPlus,
  Edit3,
  FileDown,
  MessageCircle,
  X
} from 'lucide-react';
import { DailyActivityReport, DailyMasterConfig } from '../../types/dailyReport';
import {
  formatDailyIndonesianDate,
  formatDailyReportWhatsApp
} from '../../utils/dailyReportCalculator';
import { exportDailyActivityPDF } from '../../utils/dailyReportPdf';

interface DailyReportPreviewModalProps {
  report: DailyActivityReport;
  masterConfig: DailyMasterConfig;
  canEdit: boolean;
  onClose: () => void;
  onEdit: (report: DailyActivityReport) => void;
  onDuplicate: (report: DailyActivityReport) => void;
}

export const DailyReportPreviewModal: React.FC<DailyReportPreviewModalProps> = ({
  report,
  masterConfig,
  canEdit,
  onClose,
  onEdit,
  onDuplicate
}) => {
  const [copied, setCopied] = useState(false);

  const whatsappText = useMemo(
    () => formatDailyReportWhatsApp(report, masterConfig),
    [report, masterConfig]
  );

  const whatsappHref = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(whatsappText)}`,
    [whatsappText]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(whatsappText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = whatsappText;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pratinjau Laporan Harian"
    >
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-2xl max-h-[92vh] sm:rounded-2xl rounded-t-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              Pratinjau Format WhatsApp
            </p>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
              {report.reportNumber} · {report.isDraft ? 'Draf' : 'Resmi'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {report.tanggal ? formatDailyIndonesianDate(report.tanggal) : 'Tanggal belum diisi'} ·{' '}
              {report.dinas || 'Dinas belum dipilih'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            aria-label="Tutup pratinjau"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* WhatsApp Text Preview Body */}
        <div className="flex-1 overflow-y-auto p-4 bg-slate-50 dark:bg-slate-950/60">
          <pre className="whitespace-pre-wrap break-words font-mono text-[12px] sm:text-[13px] leading-relaxed text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4 select-all">
            {whatsappText}
          </pre>
        </div>

        {/* Action Bar */}
        <div className="p-3 sm:px-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="flex-1 min-w-[130px] min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400 dark:text-emerald-600" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Teks Tersalin' : 'Salin Teks'}</span>
          </button>

          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 min-w-[155px] min-h-[44px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition whitespace-nowrap"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Bagikan ke WhatsApp</span>
          </a>

          <button
            type="button"
            onClick={() => exportDailyActivityPDF(report, masterConfig)}
            className="flex-1 min-w-[120px] min-h-[44px] px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            <span>Unduh PDF</span>
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={() => onEdit(report)}
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <Edit3 className="w-4 h-4" />
              <span>Edit</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onDuplicate(report)}
            className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            title="Buat laporan baru dengan susunan dinas tanpa menyalin data pengamatan"
          >
            <CopyPlus className="w-4 h-4" />
            <span>Duplikasi</span>
          </button>
        </div>
      </div>
    </div>
  );
};
