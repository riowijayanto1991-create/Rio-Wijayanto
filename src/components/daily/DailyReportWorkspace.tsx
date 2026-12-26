import React, { useState } from 'react';
import {
  ClipboardList,
  Database,
  FilePlus2,
  History
} from 'lucide-react';
import {
  DailyActivityReport,
  DailyMasterConfig
} from '../../types/dailyReport';
import { VehicleCheckReport } from '../../types';
import { createBlankDailyReport } from '../../config/defaultDailyMasterConfig';
import { duplicateDailyReportWithoutObservations } from '../../utils/dailyReportCalculator';
import { DailyReportFormWizard } from './DailyReportFormWizard';
import { DailyReportHistory } from './DailyReportHistory';
import { DailyMasterAdminPanel } from './DailyMasterAdminPanel';
import { DailyReportPreviewModal } from './DailyReportPreviewModal';

interface DailyReportWorkspaceProps {
  reports: DailyActivityReport[];
  vehicleReports?: VehicleCheckReport[];
  masterConfig: DailyMasterConfig;
  currentUserId: string;
  isAdmin: boolean;
  onSaveReport: (report: DailyActivityReport, isEdit: boolean) => Promise<boolean | void>;
  onDeleteReport: (id: string, reportNumber: string) => Promise<void>;
  onSaveMasterConfig: (config: DailyMasterConfig) => Promise<void>;
}

type WorkspaceSection = 'form' | 'history' | 'master';

export const DailyReportWorkspace: React.FC<DailyReportWorkspaceProps> = ({
  reports,
  vehicleReports = [],
  masterConfig,
  currentUserId,
  isAdmin,
  onSaveReport,
  onDeleteReport,
  onSaveMasterConfig
}) => {
  const [section, setSection] = useState<WorkspaceSection>('form');
  const [formReport, setFormReport] = useState<DailyActivityReport>(() =>
    createBlankDailyReport(masterConfig)
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [previewReport, setPreviewReport] = useState<DailyActivityReport | null>(null);

  const [saveError, setSaveError] = useState<string | null>(null);

  const handleStartNew = () => {
    setSaveError(null);
    setEditingId(null);
    setFormReport(createBlankDailyReport(masterConfig));
    setSection('form');
  };

  const handleEdit = (rep: DailyActivityReport) => {
    setSaveError(null);
    setEditingId(rep.id);
    setFormReport(JSON.parse(JSON.stringify(rep)));
    setPreviewReport(null);
    setSection('form');
  };

  const handleDuplicate = (rep: DailyActivityReport) => {
    setSaveError(null);
    const dup = duplicateDailyReportWithoutObservations(rep, masterConfig);
    setEditingId(null);
    setFormReport(dup);
    setPreviewReport(null);
    setSection('form');
  };

  const handlePersistReport = async (reportToSave: DailyActivityReport) => {
    setSaveError(null);
    setIsSaving(true);
    try {
      const isEdit = Boolean(editingId && editingId === reportToSave.id);
      const result = await onSaveReport(reportToSave, isEdit);
      if (result === false) {
        setSaveError('Laporan Kegiatan Harian gagal disimpan ke server. Periksa izin akun atau koneksi lalu coba lagi.');
        return;
      }
      setPreviewReport(reportToSave);
      if (!reportToSave.isDraft) {
        setEditingId(null);
        setFormReport(createBlankDailyReport(masterConfig));
        setSection('history');
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan Laporan Kegiatan Harian.');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePersistMaster = async (nextConfig: DailyMasterConfig) => {
    setIsSaving(true);
    try {
      await onSaveMasterConfig(nextConfig);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Top Navigation Tabs (Mobile-First) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight">
                Laporan Harian Unit Wildlife Hazard
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ARFF Division · Bandara Internasional Soekarno-Hatta (CGK/WIII)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleStartNew}
            className="min-h-[42px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>Buat Baru</span>
          </button>
        </div>

        {/* Sub-Navigation */}
        <div className="flex gap-1.5 overflow-x-auto pt-1">
          <button
            type="button"
            onClick={() => setSection('form')}
            className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer whitespace-nowrap shrink-0 ${
              section === 'form'
                ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-700'
                : 'bg-slate-50 dark:bg-slate-950/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
            }`}
          >
            <FilePlus2 className="w-4 h-4" />
            <span>{editingId ? 'Edit Laporan' : 'Form Input'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSection('history')}
            className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer whitespace-nowrap shrink-0 ${
              section === 'history'
                ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-700'
                : 'bg-slate-50 dark:bg-slate-950/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
            }`}
          >
            <History className="w-4 h-4" />
            <span className="tabular-nums">Riwayat ({reports.length})</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setSection('master')}
              className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer whitespace-nowrap shrink-0 ${
                section === 'master'
                  ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-700'
                  : 'bg-slate-50 dark:bg-slate-950/40 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
              }`}
            >
              <Database className="w-4 h-4" />
              <span>Data Master</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      {saveError && (
        <div className="rounded-xl bg-rose-50 border-2 border-rose-500 p-3.5 text-xs sm:text-sm font-semibold text-rose-900">
          {saveError}
        </div>
      )}
      {section === 'form' && (
        <DailyReportFormWizard
          report={formReport}
          isEditMode={Boolean(editingId)}
          existingReports={reports}
          vehicleReports={vehicleReports}
          masterConfig={masterConfig}
          isSaving={isSaving}
          onChangeReport={setFormReport}
          onSaveDraft={handlePersistReport}
          onSaveFinal={handlePersistReport}
          onCancelEdit={handleStartNew}
        />
      )}

      {section === 'history' && (
        <DailyReportHistory
          reports={reports}
          masterConfig={masterConfig}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
          onCreateNew={handleStartNew}
          onPreview={(rep) => setPreviewReport(rep)}
          onEdit={handleEdit}
          onDuplicate={handleDuplicate}
          onDelete={onDeleteReport}
        />
      )}

      {section === 'master' && isAdmin && (
        <DailyMasterAdminPanel
          config={masterConfig}
          isSaving={isSaving}
          onSaveConfig={handlePersistMaster}
        />
      )}

      {previewReport && (
        <DailyReportPreviewModal
          report={previewReport}
          masterConfig={masterConfig}
          canEdit={isAdmin || !previewReport.createdByUid || previewReport.createdByUid === currentUserId}
          onClose={() => setPreviewReport(null)}
          onEdit={handleEdit}
          onDuplicate={handleDuplicate}
        />
      )}
    </div>
  );
};
