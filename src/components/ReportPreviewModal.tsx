import React, { useState, useEffect, useMemo } from 'react';
import { 
  X, 
  Download, 
  FileSpreadsheet, 
  Share2, 
  Printer, 
  CheckCircle2, 
  FileText,
  Edit3,
  Camera,
  Maximize2,
  Bookmark,
  Languages,
  Image as ImageIcon
} from 'lucide-react';
import { 
  PatrolReport, 
  OccurrenceReport, 
  WildlifeStrikeReport, 
  VehicleCheckReport, 
  OfficerDigitalSignature,
  ReportRevisionEntry
} from '../types';
import type { SelectedRegulationRef } from '../types/regulations';
import type { DailyMasterConfig } from '../types/dailyReport';
import { exportPatrolPDF, exportOccurrencePDF, exportStrikePDF, exportVehiclePDF } from '../utils/pdfExport';
import {
  exportSinglePatrolToExcel,
  exportSingleOccurrenceToExcel,
  exportSingleStrikeToExcel
} from '../utils/excelExport';
import {
  exportPatrolDocx,
  exportOccurrenceDocx,
  exportStrikeDocx
} from '../utils/docxExport';
import { exportReportSummaryPng } from '../utils/pngSummaryExport';
import { 
  getSoekarnoHattaLogoDataUrl, 
  getAirsideSafetySealDataUrl
} from '../utils/airportAssets';
import { findExactPersonnelNip, lookupPersonnelNip, parseNameAndNip } from '../utils/personnelHelper';
import {
  checkPelumpuhanLethalMismatch,
  computeDistinctSpeciesCount,
  computeZoneSummaries,
  computeSpeciesCrossZoneRecap,
  computeTotalPopulasiFromFindings,
  formatZoneStatusLabel,
  isLegacyPatrolReport,
  resolveZonesForReport
} from '../utils/patrolZoneCalculator';
import { parseExistingDocNumber } from '../utils/reportNumberGenerator';
import { getLocalZoneConfig } from '../services/firestoreService';
import {
  formatOfficialFooter,
  getRuntimeAcuanRegulasi,
  getRuntimeKopNamaDivisi
} from '../utils/corporateTextRules';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { AppLanguage, LEGAL_DOC_LANGUAGE_CONFIG } from '../i18n/types';
import {
  formatOtherOptionLabel,
  formatSpeciesDisplay,
  formatZoneDisplayName,
  getDomainLabel,
  getShiftDisplay,
  resolveCanonicalCode
} from '../i18n/domainCodes';
import {
  VEHICLE_KELAYAKAN_ITEMS,
  VEHICLE_INVENTARIS_ITEMS,
  buildAutoVehicleNotes,
  computeVehicleWarnings,
  evaluateVehicleServiceability,
  formatFuelDisplay,
  formatVehicleTimeSingleWib
} from '../utils/vehicleCheckEngine';
import {
  formatDurationText,
  formatLocaleDate,
  formatLocaleDateTime,
  formatLocaleNumber,
  formatLocaleTime
} from '../utils/i18nFormat';
import { formatTrackDuration } from '../utils/patrolTrackUtils';
import { WHMP_60_SPECIES } from '../config/whmpRiskConfig';
import { resolveStrikeDamageCategory } from '../utils/strikeRateEngine';

interface PhotoPreviewGalleryProps {
  title?: string;
  fotos?: string[];
  keterangan?: string;
  docLang: AppLanguage;
  onSelectPhoto: (photoUrl: string) => void;
}

const PhotoPreviewGallery: React.FC<PhotoPreviewGalleryProps> = ({
  title,
  fotos,
  keterangan,
  docLang,
  onSelectPhoto
}) => {
  const { tFor } = useI18n();
  const validPhotos = (fotos || []).filter(p => typeof p === 'string' && p.trim().length > 0);
  const hasPhotos = validPhotos.length > 0;
  const hasKeterangan = !!(keterangan && keterangan.trim().length > 0);

  if (!hasPhotos && !hasKeterangan) {
    return null;
  }

  return (
    <div className="mt-3 space-y-2">
      {hasKeterangan && (
        <div className="bg-slate-50 border border-slate-200 rounded p-2.5 text-xs text-slate-800">
          <p className="font-semibold text-slate-700 text-[11px] mb-0.5 uppercase tracking-wide">
            {tFor(docLang, 'preview.photoCaptionLabel')}
          </p>
          <p className="whitespace-pre-line text-slate-700">{keterangan}</p>
        </div>
      )}

      {hasPhotos && (
        <div className="mt-2">
          <div className="flex items-center justify-between mb-2">
            <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
              <Camera className="w-3.5 h-3.5 text-sky-600" />
              {title || tFor(docLang, 'preview.photoDocsTitle')}
            </span>
            <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200">
              {tFor(docLang, 'preview.photoAttachedCount', { count: validPhotos.length })}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
            {validPhotos.map((photo, index) => (
              <div
                key={index}
                onClick={() => onSelectPhoto(photo)}
                className="group relative rounded-lg overflow-hidden border border-slate-200 hover:border-sky-500 bg-slate-900 cursor-pointer transition-all shadow-xs hover:shadow-md aspect-4/3 flex items-center justify-center"
              >
                <img
                  src={photo}
                  alt={tFor(docLang, 'preview.photoItemLabel', { index: index + 1 })}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-80 group-hover:opacity-90 transition-opacity" />
                <span className="absolute bottom-1.5 left-1.5 right-1.5 text-[10px] font-bold text-white truncate drop-shadow-sm flex items-center justify-between">
                  <span>{tFor(docLang, 'preview.photoItemLabel', { index: index + 1 })}</span>
                  <Maximize2 className="w-3 h-3 text-sky-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                </span>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-slate-400 mt-1 italic no-print">
            {tFor(docLang, 'preview.photoLightboxHint')}
          </p>
        </div>
      )}
    </div>
  );
};

interface ReportPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  reportType: 'patrol' | 'occurrence' | 'strike' | 'vehicle';
  reportData: PatrolReport | OccurrenceReport | WildlifeStrikeReport | VehicleCheckReport | null;
  onOpenBroadcast: (type: 'PATROL' | 'OCCURRENCE' | 'STRIKE' | 'VEHICLE', report: any) => void;
  onEditReport?: (type: 'patrol' | 'occurrence' | 'strike' | 'vehicle', report: any) => void;
  onSaveReportSignature?: (type: 'patrol' | 'occurrence' | 'strike' | 'vehicle', reportId: string, roleKey: 'officer' | 'receiver' | 'supervisor', signature: OfficerDigitalSignature) => void;
  sequentialDocNumber?: string;
  masterConfig?: DailyMasterConfig;
}

export const ReportPreviewModal: React.FC<ReportPreviewModalProps> = ({
  isOpen,
  onClose,
  reportType,
  reportData,
  onOpenBroadcast,
  onEditReport,
  onSaveReportSignature,
  sequentialDocNumber,
  masterConfig
}) => {
  const { user, isAdmin, isSupervisor } = useAuth();
  const { lang, t, tFor, speciesOverrides } = useI18n();
  const isViewerUser = user?.role === 'Viewer';
  const canApproveSupervisor = (isAdmin || isSupervisor) && !isViewerUser;
  const isDeptHeadUser =
    !isViewerUser &&
    (isAdmin || /(department\s*head|dept\.?\s*head|kepala\s*departemen)/i.test(user?.jabatan || ''));
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const [logoDataUrl, setLogoDataUrl] = useState<string>('');
  const [sealDataUrl, setSealDataUrl] = useState<string>('');
  const [docLang, setDocLang] = useState<AppLanguage>(lang);

  useEffect(() => {
    setDocLang(lang);
  }, [lang, isOpen]);

  useEffect(() => {
    if (isOpen) {
      setLogoDataUrl(getSoekarnoHattaLogoDataUrl());
      setSealDataUrl(getAirsideSafetySealDataUrl());
    }
  }, [isOpen]);

  const speciesById = useMemo(() => {
    const map = new Map<string, typeof WHMP_60_SPECIES[number]>();
    WHMP_60_SPECIES.forEach((sp) => map.set(sp.id, sp));
    return map;
  }, []);

  const speciesByLocalLower = useMemo(() => {
    const map = new Map<string, typeof WHMP_60_SPECIES[number]>();
    WHMP_60_SPECIES.forEach((sp) => {
      if (sp.common_name_id) map.set(sp.common_name_id.trim().toLowerCase(), sp);
      if (sp.latin_name_corrected) map.set(sp.latin_name_corrected.trim().toLowerCase(), sp);
      if (sp.latin_name_as_written) map.set(sp.latin_name_as_written.trim().toLowerCase(), sp);
    });
    return map;
  }, []);

  const resolveSpeciesLabel = (speciesName: string, speciesId?: string, targetLang: AppLanguage = docLang): string => {
    const cleanName = (speciesName || '').trim();
    if (!cleanName && !speciesId) return '-';
    if (cleanName.toLowerCase().startsWith('lainnya (belum terdaftar)')) {
      return formatOtherOptionLabel(targetLang);
    }
    const matched =
      (speciesId ? speciesById.get(speciesId) : undefined) ||
      (cleanName ? speciesByLocalLower.get(cleanName.toLowerCase()) : undefined);
    if (matched) {
      return formatSpeciesDisplay(
        {
          id: matched.id,
          latin_name_corrected: matched.latin_name_corrected,
          latin_name_as_written: matched.latin_name_as_written,
          common_name_id: matched.common_name_id,
          nama_inggris: matched.nama_inggris
        },
        targetLang,
        speciesOverrides
      );
    }
    return formatSpeciesDisplay({ id: speciesId, nama: cleanName }, targetLang, speciesOverrides) || cleanName;
  };

  const rawDocNum = (reportData && (sequentialDocNumber || reportData.reportNumber)) || 'WHU-DOC';
  const parsedWorDoc = reportType === 'patrol' ? parseExistingDocNumber(rawDocNum) : { isValid: false };
  const activeDocNum =
    reportType === 'patrol' &&
    parsedWorDoc.isValid &&
    parsedWorDoc.prefix === 'WHU/PATROL' &&
    parsedWorDoc.year &&
    parsedWorDoc.month &&
    parsedWorDoc.seq !== undefined
      ? `WHU/WOR/${parsedWorDoc.year}/${parsedWorDoc.month}/${String(parsedWorDoc.seq).padStart(4, '0')}`
      : rawDocNum;

  if (!isOpen || !reportData) return null;

  const handleDownloadPDF = () => {
    if (reportType === 'strike') exportStrikePDF(reportData as WildlifeStrikeReport, activeDocNum, reportData.createdAt, docLang);
    else if (reportType === 'occurrence') exportOccurrencePDF(reportData as OccurrenceReport, activeDocNum, reportData.createdAt, docLang);
    else if (reportType === 'vehicle') exportVehiclePDF(reportData as VehicleCheckReport, activeDocNum, reportData.createdAt, docLang);
    else exportPatrolPDF(reportData as PatrolReport, activeDocNum, reportData.createdAt, docLang, masterConfig);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadExcel = () => {
    if (reportType === 'patrol') {
      exportSinglePatrolToExcel(reportData as PatrolReport, docLang);
    } else if (reportType === 'occurrence') {
      exportSingleOccurrenceToExcel(reportData as OccurrenceReport, docLang);
    } else if (reportType === 'strike') {
      exportSingleStrikeToExcel(reportData as WildlifeStrikeReport, docLang);
    }
  };

  const handleDownloadDocx = () => {
    if (reportType === 'patrol') {
      void exportPatrolDocx(reportData as PatrolReport, docLang);
    } else if (reportType === 'occurrence') {
      void exportOccurrenceDocx(reportData as OccurrenceReport, docLang);
    } else if (reportType === 'strike') {
      void exportStrikeDocx(reportData as WildlifeStrikeReport, docLang);
    }
  };

  const handleDownloadPng = () => {
    if (reportType === 'patrol' || reportType === 'occurrence' || reportType === 'strike') {
      void exportReportSummaryPng(reportType, reportData as any, docLang);
    }
  };

  const renderRevisionHistoryCard = (history?: ReportRevisionEntry[]) => {
    if (!history || history.length === 0) return null;
    return (
      <div className="border border-amber-300 rounded overflow-hidden bg-amber-50/40">
        <div className="bg-amber-100/80 px-3 py-1.5 border-b border-amber-300 font-bold text-amber-950 text-[11px] uppercase tracking-wide">
          Riwayat Revisi Dokumen Resmi ({history.length})
        </div>
        <div className="p-3 space-y-2 text-[11px]">
          {history.map((rev) => (
            <div key={rev.revisionNumber} className="bg-white border border-amber-200 rounded p-2.5 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-900">
                  Revisi #{rev.revisionNumber} · {rev.revisedBy}{rev.revisedByRole ? ` (${rev.revisedByRole})` : ''}
                </span>
                <span className="text-[10px] font-mono text-slate-500">
                  {formatLocaleDateTime(rev.revisedAt, docLang)}
                </span>
              </div>
              <p className="text-slate-700">Alasan: {rev.reason}</p>
              {rev.changes && rev.changes.length > 0 && (
                <ul className="text-[10px] text-slate-600 list-disc pl-4 space-y-0.5">
                  {rev.changes.map((c, idx) => (
                    <li key={idx}>
                      <strong>{c.label}:</strong> {c.before} → {c.after}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderDasarRujukanCard = (refs?: SelectedRegulationRef[]) => {
    if (!refs || refs.length === 0) return null;
    return (
      <div className="border border-sky-200 rounded overflow-hidden bg-sky-50/40">
        <div className="bg-sky-100/80 px-3 py-1.5 border-b border-sky-200 font-bold text-sky-950 text-[11px] uppercase tracking-wide">
          {docLang === 'en' ? `BIBLIOGRAPHY / REGULATORY REFERENCES (${refs.length})` : `DAFTAR PUSTAKA (${refs.length})`}
        </div>
        <div className="p-3 space-y-1.5 text-[11px]">
          {refs.map((ref, idx) => (
            <div key={`${ref.regId}-${idx}`} className="bg-white border border-sky-100 rounded p-2 space-y-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-900">
                  {idx + 1}. {ref.judulResmi} ({ref.jenis})
                </span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                  {ref.status}
                </span>
              </div>
              <p className="text-[10px] text-slate-600">
                {ref.nomor} • Tahun {ref.tahun} • {ref.edisiAmandemen}
                {ref.tautanSumberResmi ? ` • ${ref.tautanSumberResmi}` : ''}
              </p>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      {/* Print Stylesheet */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-report-document, #printable-report-document * {
            visibility: visible;
          }
          #printable-report-document {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 8mm 12mm;
            border: none !important;
            box-shadow: none !important;
            background: white !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Action Bar */}
        <div className="bg-slate-900 text-white p-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 no-print">
          <div className="flex items-center space-x-2.5">
            <FileText className="w-5 h-5 text-sky-400" />
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs text-sky-400 font-mono font-semibold">{t('preview.officialPreviewTitle')}</p>
                {reportData.isDraft && (
                  <span className="text-[10px] bg-amber-500 text-slate-950 px-2 py-0.5 rounded-full font-black flex items-center gap-1 uppercase tracking-wider shadow-xs">
                    <Bookmark className="w-2.5 h-2.5 fill-current" />
                    {t('common.draftBadge')}
                  </span>
                )}
                {reportData.isTestData && (
                  <span className="text-[10px] bg-amber-200 text-amber-950 px-2 py-0.5 rounded font-black uppercase tracking-wider">
                    {t('common.testDataBadge')}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm sm:text-base text-white font-mono">{activeDocNum}</h3>
                {reportData.createdAt && (
                  <span className="text-[10px] text-slate-300 font-sans bg-slate-800 px-2 py-0.5 rounded border border-slate-700">
                    {t('preview.createdAtLabel', { time: formatLocaleDateTime(reportData.createdAt, lang) })}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Independent Document Language Selector */}
            <div
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-800 border border-slate-700 text-xs"
              title={t('common.docLanguageHint')}
            >
              <Languages className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="text-slate-300 text-[11px] hidden md:inline">{t('common.docLanguage')}:</span>
              <select
                value={docLang}
                onChange={(e) => setDocLang(e.target.value === 'en' ? 'en' : 'id')}
                aria-label={t('common.docLanguage')}
                className="bg-slate-800 text-white font-bold text-xs focus:outline-none cursor-pointer"
              >
                <option value="id">{t('common.languageIndonesian')}</option>
                <option value="en">{t('common.languageEnglish')}</option>
              </select>
            </div>

            {!isViewerUser && onEditReport && (
              reportData.isDraft ||
              isAdmin ||
              isSupervisor ||
              !(
                (reportData as any).reportStatusCode === 'VALIDATED' ||
                Boolean((reportData as any).validatedAt) ||
                Boolean((reportData as any).signatures?.supervisor?.signedAt)
              )
            ) && (
              <button
                onClick={() => {
                  onClose();
                  onEditReport(reportType, reportData);
                }}
                className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-xs ${
                  reportData.isDraft
                    ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold'
                    : 'bg-amber-600 hover:bg-amber-500 text-white'
                }`}
                title={reportData.isDraft ? t('preview.continueDraftTooltip') : t('preview.editReportTooltip')}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{reportData.isDraft ? t('preview.continueDraft') : t('preview.editReport')}</span>
              </button>
            )}

            <button
              onClick={handlePrint}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-white rounded text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
              title={t('preview.printTooltip')}
            >
              <Printer className="w-3.5 h-3.5 text-slate-300" />
              <span>{t('preview.print')}</span>
            </button>

            <button
              onClick={handleDownloadPDF}
              className="px-3 py-1.5 bg-rose-700 hover:bg-rose-600 text-white rounded text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
              title={t('preview.downloadPdfTooltip')}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{reportType === 'vehicle' ? t('preview.downloadVehiclePdf') : t('preview.downloadPdf')}</span>
            </button>

            {reportType !== 'vehicle' && (
              <>
                <button
                  onClick={handleDownloadDocx}
                  className="px-3 py-1.5 bg-sky-700 hover:bg-sky-600 text-white rounded text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                  title="Unduh Dokumen Word (.docx)"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">DOCX</span>
                </button>

                <button
                  onClick={handleDownloadExcel}
                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                  title="Unduh Workbook Excel (.xlsx)"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t('preview.downloadExcel')}</span>
                </button>

                <button
                  onClick={handleDownloadPng}
                  className="px-3 py-1.5 bg-indigo-700 hover:bg-indigo-600 text-white rounded text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                  title="Unduh Kartu Ringkasan Visual (.png)"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">PNG</span>
                </button>
              </>
            )}

            <button
              onClick={() => onOpenBroadcast(reportType.toUpperCase() as any, reportData)}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
              title={t('preview.broadcastTooltip')}
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{reportType === 'vehicle' ? t('preview.broadcastVehicle') : t('preview.broadcast')}</span>
            </button>

            <button
              onClick={onClose}
              className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Draft Notice Banner */}
        {reportData.isDraft && (
          <div className="bg-amber-400 text-slate-950 px-4 py-2.5 font-medium text-xs flex flex-wrap items-center justify-between gap-3 shadow-md border-b border-amber-500 shrink-0 no-print">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 bg-slate-950 text-amber-400 rounded-md shrink-0">
                <Bookmark className="w-4 h-4 fill-current" />
              </div>
              <div>
                <span className="font-extrabold uppercase tracking-wide">
                  {t('preview.draftBannerStatus')}
                </span>
                <span className="text-slate-800 ml-2">
                  {reportData.draftSavedAt
                    ? t('preview.draftBannerSavedAt', { time: formatLocaleDateTime(reportData.draftSavedAt, lang) })
                    : '— '}
                  {t('preview.draftBannerUnpublished')}
                </span>
              </div>
            </div>

            {!isViewerUser && onEditReport && (
              <button
                onClick={() => {
                  onClose();
                  onEditReport(reportType, reportData);
                }}
                className="px-3 py-1.5 bg-slate-950 hover:bg-slate-900 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs ml-auto"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{t('preview.draftBannerResumeBtn')}</span>
              </button>
            )}
          </div>
        )}

        {/* Modal Document Body (Rendered as paper document layout in docLang) */}
        <div className="p-6 sm:p-10 overflow-y-auto flex-1 bg-slate-50 font-sans text-slate-900 text-xs">
          <div id="printable-report-document" className="max-w-3xl mx-auto bg-white p-8 sm:p-12 shadow-md border border-slate-300 space-y-6">
            {/* Draft Watermark Banner on Printable Document */}
            {reportData.isDraft && (
              <div className="bg-amber-50 border-2 border-dashed border-amber-400 text-amber-950 p-2.5 rounded-lg text-center font-black text-xs uppercase tracking-widest shadow-xs">
                {tFor(docLang, 'preview.draftWatermark')}
              </div>
            )}

            {/* Header Kop Surat Formal PT Angkasa Pura Indonesia */}
            <div className="border-b-2 border-slate-900 pb-4">
              <div className="flex items-center justify-between gap-3 mb-2">
                {/* Logo Kiri Soekarno-Hatta International Airport by InJourney Airports */}
                <div className="shrink-0">
                  {logoDataUrl ? (
                    <img 
                      src={logoDataUrl} 
                      alt="Soekarno-Hatta International Airport" 
                      className="h-13 w-auto object-contain"
                    />
                  ) : (
                    <div className="h-10 w-28 bg-slate-900 text-white font-bold text-xs flex items-center justify-center rounded">
                      SOEKARNO-HATTA
                    </div>
                  )}
                </div>

                {/* Teks Kop Surat Tengah */}
                <div className="text-center flex-1">
                  <h1 className="text-sm sm:text-base font-black tracking-wider text-slate-900 uppercase">
                    PT ANGKASA PURA INDONESIA
                  </h1>
                  <p className="text-[11px] sm:text-xs font-bold text-slate-800 uppercase tracking-wide">
                    {getRuntimeKopNamaDivisi()}
                  </p>
                  <p className="text-[10px] sm:text-[11px] font-bold text-sky-900 uppercase tracking-wider">
                    WILDLIFE HAZARD MANAGEMENT UNIT (WHU)
                  </p>
                  <p className="text-[8.5px] sm:text-[9px] text-slate-500 mt-0.5 tracking-tight font-medium">
                    {tFor(docLang, 'pdfDoc.opStdLine', { std: getRuntimeAcuanRegulasi() })}
                  </p>
                </div>

                {/* Crest Lambang Kanan */}
                <div className="shrink-0">
                  {sealDataUrl ? (
                    <img 
                      src={sealDataUrl} 
                      alt="Wildlife Hazard Unit Crest" 
                      className="h-13 w-13 object-contain"
                    />
                  ) : (
                    <div className="h-10 w-10 rounded-full border border-sky-600 flex items-center justify-center text-[8px] font-bold text-sky-800">
                      SAFETY
                    </div>
                  )}
                </div>
              </div>

              {/* Metadata Bar */}
              <div className="mt-2.5 pt-2 border-t border-slate-200 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-slate-600 font-mono">
                <span>{tFor(docLang, 'preview.docNumMeta')} <strong className="text-slate-900 font-mono font-bold">{activeDocNum}</strong></span>
                {reportData.createdAt && (
                  <>
                    <span>•</span>
                    <span>{tFor(docLang, 'preview.createdTimeMeta')} <strong className="text-slate-900 font-sans">{formatLocaleDateTime(reportData.createdAt, docLang)}</strong></span>
                  </>
                )}
                <span>•</span>
                <span>{tFor(docLang, 'preview.printDateMeta')} <strong className="text-slate-900 font-sans">{formatLocaleDate(new Date(), docLang, { day: 'numeric', month: 'long', year: 'numeric' })}</strong></span>
                {reportType === 'vehicle' && (
                  <>
                    <span>•</span>
                    <span>
                      {tFor(docLang, 'preview.statusMeta')}{' '}
                      <strong className="text-emerald-700 font-sans">
                        {getDomainLabel(
                          'vehicleServiceability',
                          (reportData as VehicleCheckReport).statusKelayakanCode || (reportData as VehicleCheckReport).statusKelayakan,
                          docLang
                        )}
                      </strong>
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Document Content by Type */}
            {reportType === 'patrol' && (() => {
              const p = reportData as PatrolReport;
              const displayDayDate = p.hariTanggal ? formatLocaleDate(p.hariTanggal, docLang) : '-';
              const displayPatrolTime = p.waktuPatroli ? formatLocaleTime(p.waktuPatroli, docLang, true) : '-';
              const displayPlatoon = p.pleton ? getDomainLabel('platoon', p.pletonCode || p.pleton, docLang) : '-';
              const displayShift = p.dinas ? getShiftDisplay(p.dinasCode || p.dinas, docLang) : '-';
              const displayWeather = p.cuaca ? getDomainLabel('weather', p.cuacaCode || p.cuaca, docLang) : '-';
              const displayDuration = p.durasi ? formatDurationText(p.durasi, docLang) : '-';
              const podClean = (p.pod || []).map((item) => item.trim()).filter(Boolean);
              const isWorValidated =
                p.reportStatusCode === 'VALIDATED' ||
                Boolean(p.validatedAt) ||
                Boolean(p.signatures?.supervisor?.signedAt);
              const worStatusLabel =
                p.isDraft || p.reportStatusCode === 'DRAFT'
                  ? tFor(docLang, 'common.draftShort')
                  : isWorValidated
                  ? tFor(docLang, 'pdfDoc.verifiedStatus')
                  : tFor(docLang, 'pdfDoc.submittedStatus');
              const ruteZoneLabels =
                p.ruteZonaIds && p.ruteZonaIds.length > 0
                  ? p.ruteZonaIds
                      .slice()
                      .sort((a, b) => a - b)
                      .map((id) => formatZoneDisplayName(`Zona ${id}`, docLang))
                      .join(', ')
                  : '-';
              const sumberMetarDisplay = [
                p.sumberCuaca?.trim(),
                p.jamMetar?.trim() ? `METAR ${p.jamMetar.trim()}` : ''
              ]
                .filter(Boolean)
                .join(' • ');

              return (
                <div className="space-y-5">
                  <div className="text-center">
                    <div className="mb-1.5 flex items-center justify-center gap-2 flex-wrap">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                          p.isDraft || p.reportStatusCode === 'DRAFT'
                            ? 'bg-amber-100 text-amber-900 border-amber-300'
                            : isWorValidated
                            ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                            : 'bg-sky-100 text-sky-900 border-sky-300'
                        }`}
                      >
                        {worStatusLabel}
                      </span>
                      {p.periodePatroli && (
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-300 text-[10px] font-semibold">
                          {tFor(docLang, 'pdfDoc.patrolPeriodShort')}: {p.periodePatroli}
                        </span>
                      )}
                    </div>
                    <h2 className="text-sm sm:text-base font-black text-center uppercase tracking-wide text-slate-900">
                      {tFor(docLang, 'preview.worTitle')}
                    </h2>
                    <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                      {tFor(docLang, 'preview.worSubtitle')}
                    </p>
                  </div>

                  {/* I. DATA KEGIATAN */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1.5">{tFor(docLang, 'preview.worSec1')}</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-slate-700 bg-slate-50 p-2.5 border border-slate-200 rounded">
                      <div><strong className="text-slate-900">{tFor(docLang, 'glossary.dayDate')}:</strong> {displayDayDate}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'glossary.patrolTime')}:</strong> {displayPatrolTime}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'glossary.platoon')}:</strong> {displayPlatoon}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'glossary.patrolDuration')}:</strong> {displayDuration}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'preview.vehShiftOps')}</strong> {displayShift}{p.periodePatroli ? ` (${p.periodePatroli})` : ''}</div>
                      <div>
                        <strong className="text-slate-900">{tFor(docLang, 'pdfDoc.vehicleLabel')}:</strong>{' '}
                        {p.kendaraanKode ? `${p.kendaraanKode}${p.kendaraanPlat ? ` (${p.kendaraanPlat})` : ''}` : '-'}
                      </div>
                      <div className="sm:col-span-2"><strong className="text-slate-900">{tFor(docLang, 'glossary.pod')}:</strong> {podClean.join(', ') || '-'}</div>
                      <div className="sm:col-span-2"><strong className="text-slate-900">{tFor(docLang, 'glossary.operationalSituation')}:</strong> {p.situasiOperasional?.trim() || '-'}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'glossary.weatherTemp')}:</strong> {displayWeather} / {p.suhu?.trim() || '-'}</div>
                      <div>
                        <strong className="text-slate-900">{tFor(docLang, 'pdfDoc.windDirLabel')}:</strong>{' '}
                        {p.arahAngin?.trim() || '-'}{p.variasiArahAngin?.trim() ? ` (Var: ${p.variasiArahAngin.trim()})` : ''}
                      </div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'pdfDoc.windSpeedVisLabel')}:</strong> {p.kecepatanAngin?.trim() || '-'} / {p.visibilitas?.trim() || '-'}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'pdfDoc.cloudPhenomLabel')}:</strong> {p.awan?.trim() || '-'} / {p.fenomenaCuaca?.trim() || '-'}</div>
                      <div className="sm:col-span-2"><strong className="text-slate-900">{tFor(docLang, 'pdfDoc.metarSourceLabel')}:</strong> {sumberMetarDisplay || '-'}</div>
                    </div>
                  </div>

                  {/* II. RUTE PATROLI */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.worSec2')}</h3>
                    <div className="space-y-1.5 text-xs text-slate-700 bg-slate-50 p-2.5 border border-slate-200 rounded">
                      <p><strong className="text-slate-900">{tFor(docLang, 'glossary.patrolRoute')}:</strong> {p.rutePatroli?.trim() || '-'}</p>
                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        <p><strong className="text-slate-900">{tFor(docLang, 'preview.gridSectorLabel')}</strong> <span className="font-mono font-bold text-sky-800">{p.gridLocation?.trim() || '-'}</span></p>
                        <p><strong className="text-slate-900">{tFor(docLang, 'pdfDoc.routeZonesLabel')}:</strong> {ruteZoneLabels}</p>
                      </div>
                      {p.coordinates && (
                        <div className="mt-1 pt-1.5 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                          <div>
                            <span className="text-slate-500">{tFor(docLang, 'preview.gpsCoordsLabel')} </span>
                            <strong>Lat {p.coordinates.latitude.toFixed(5)}, Long {p.coordinates.longitude.toFixed(5)}</strong>
                            <span className="text-slate-500 ml-1.5">
                              {tFor(docLang, 'preview.arpDistanceNote', { km: formatLocaleNumber(Number(p.coordinates.distanceFromArpKm.toFixed(2)), docLang) })}
                            </span>
                          </div>
                          {p.coordinates.isWithinOperationalRadius ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold font-sans text-[10px]">
                              {tFor(docLang, 'preview.withinRadiusBadge', { km: formatLocaleNumber(p.coordinates.maxRadiusAllowedKm, docLang) })}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold font-sans text-[10px]">
                              {tFor(docLang, 'preview.outsideRadiusBadge', { km: formatLocaleNumber(p.coordinates.maxRadiusAllowedKm, docLang) })}
                            </span>
                          )}
                          {p.coordinates.confirmedOutsideReason && (
                            <div className="w-full text-[10px] text-amber-900 bg-amber-50 p-1.5 rounded border border-amber-200 font-sans">
                              <strong>{tFor(docLang, 'preview.outsideJustificationLabel')}</strong> {p.coordinates.confirmedOutsideReason}
                            </div>
                          )}
                        </div>
                      )}
                      {p.patrolTrack && (p.patrolTrack.pointsCount > 0 || p.patrolTrack.distanceKm > 0) && (
                        <div className="mt-1.5 pt-2 border-t border-slate-200/80 space-y-1">
                          <div className="text-[11px] font-bold text-slate-900">
                            {tFor(docLang, 'preview.gpsTrackHeading')}
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
                            <div className="bg-white border border-slate-200 rounded px-2 py-1">
                              <span className="text-slate-500 block text-[10px] font-sans">{tFor(docLang, 'preview.gpsTrackDistance')}</span>
                              <strong className="text-[#C2410C]">{p.patrolTrack.distanceKm.toFixed(2)} km</strong>
                            </div>
                            <div className="bg-white border border-slate-200 rounded px-2 py-1">
                              <span className="text-slate-500 block text-[10px] font-sans">{tFor(docLang, 'preview.gpsTrackDuration')}</span>
                              <strong className="text-slate-900">{formatTrackDuration(p.patrolTrack.durationSeconds)}</strong>
                            </div>
                            <div className="bg-white border border-slate-200 rounded px-2 py-1">
                              <span className="text-slate-500 block text-[10px] font-sans">{tFor(docLang, 'preview.gpsTrackAvgSpeed')}</span>
                              <strong className="text-slate-900">{p.patrolTrack.avgSpeedKmh.toFixed(1)} km/h</strong>
                            </div>
                            <div className="bg-white border border-slate-200 rounded px-2 py-1">
                              <span className="text-slate-500 block text-[10px] font-sans">{tFor(docLang, 'preview.gpsTrackPoints')}</span>
                              <strong className="text-emerald-700">{p.patrolTrack.pointsCount}</strong>
                            </div>
                          </div>
                          {p.patrolTrack.zonesCrossed && p.patrolTrack.zonesCrossed.length > 0 && (
                            <p className="text-[10px] text-slate-600">
                              <strong className="text-slate-800">{tFor(docLang, 'preview.gpsTrackZones')}:</strong> {p.patrolTrack.zonesCrossed.join(' • ')}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* III. TEMUAN SATWA LIAR */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                      <h3 className="font-bold text-slate-900">{tFor(docLang, 'preview.worSec3')}</h3>
                      {isLegacyPatrolReport(p) ? (
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                          {tFor(docLang, 'history.legacyNoZone')}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-900 border border-sky-300 text-[11px] font-bold font-mono">
                          {tFor(docLang, 'preview.zoneConfigVersionBadge', { version: p.zoneConfigVersion || 1 })}
                        </span>
                      )}
                    </div>

                    {isLegacyPatrolReport(p) ? (
                      <>
                        <table className="w-full text-xs border border-slate-300">
                          <thead className="bg-slate-100 font-bold border-b border-slate-300">
                            <tr>
                              <th className="p-1.5 w-8 text-center">{tFor(docLang, 'preview.colNo')}</th>
                              <th className="p-1.5">{tFor(docLang, 'preview.colSpeciesWildlife')}</th>
                              <th className="p-1.5 w-24 text-center">{tFor(docLang, 'preview.colCount')}</th>
                              <th className="p-1.5">{tFor(docLang, 'preview.colNotes')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {p.temuanSatwa.map((s, idx) => (
                              <tr key={s.id}>
                                <td className="p-1.5 text-center font-mono">{idx + 1}</td>
                                <td className="p-1.5 font-medium">{resolveSpeciesLabel(s.spesies, undefined, docLang)}</td>
                                <td className="p-1.5 text-center font-bold">{tFor(docLang, 'common.countIndividuals', { count: s.jumlah })}</td>
                                <td className="p-1.5 text-slate-600">{s.keterangan || tFor(docLang, 'history.legacyNoZone')}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <p className="font-bold text-slate-900 mt-1.5 text-right">
                          {tFor(docLang, 'glossary.totalObservedPopulation')}: {tFor(docLang, 'common.countIndividuals', { count: p.totalPopulasiTeramati })}
                        </p>
                      </>
                    ) : (() => {
                      const zones = resolveZonesForReport(p, getLocalZoneConfig().zones);
                      const summaries = computeZoneSummaries(zones, p.zoneEntries || [], p.zoneFindings || []);
                      const findings = p.zoneFindings || [];
                      const speciesRecap = computeSpeciesCrossZoneRecap(zones, findings);
                      const totalPop = computeTotalPopulasiFromFindings(findings);
                      const distinctSpeciesCount = computeDistinctSpeciesCount(findings);
                      const mismatch = checkPelumpuhanLethalMismatch(
                        findings,
                        p.selectiveLethal?.items || [],
                        p.selectiveLethal?.totalLethal
                      );
                      const notObservedLabel = tFor(docLang, 'forms.zones.statusNotObservedBadge');

                      return (
                        <div className="space-y-3">
                          {/* Tabel Ringkasan Per Zona */}
                          <table className="w-full text-xs border border-slate-300">
                            <thead className="bg-slate-100 font-bold border-b border-slate-300">
                              <tr>
                                <th className="p-1.5">{tFor(docLang, 'preview.colZone')}</th>
                                <th className="p-1.5">{tFor(docLang, 'preview.colStatus')}</th>
                                <th className="p-1.5 text-center">{tFor(docLang, 'preview.colEffort')}</th>
                                <th className="p-1.5 text-center">{tFor(docLang, 'preview.colSpeciesCount')}</th>
                                <th className="p-1.5 text-right">{tFor(docLang, 'preview.colTotalCount')}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {summaries.map((s) => {
                                const isNotObs = s.status === 'tidak_diamati';
                                const isNotStarted = s.status === 'belum';
                                return (
                                  <tr key={s.zoneId}>
                                    <td className="p-1.5 font-semibold">
                                      Z{s.zoneId} — {formatZoneDisplayName(s.zoneName.replace(/^Zona \d+\s*[—-]\s*/i, ''), docLang)}
                                      {isNotObs && s.alasan && (
                                        <span className="block text-[10.5px] text-amber-800 font-normal">
                                          {tFor(docLang, 'preview.reasonPrefix', {
                                            reason: getDomainLabel('zoneNotObservedReason', s.alasan, docLang)
                                          })}
                                        </span>
                                      )}
                                    </td>
                                    <td className="p-1.5">{formatZoneStatusLabel(s.status, docLang)}</td>
                                    <td className="p-1.5 text-center">
                                      {isNotObs || isNotStarted
                                        ? '-'
                                        : tFor(docLang, 'preview.effortFormat', {
                                            minutes: formatLocaleNumber(s.durasiMenit, docLang),
                                            points: formatLocaleNumber(s.jumlahTitik, docLang)
                                          })}
                                    </td>
                                    <td className="p-1.5 text-center">
                                      {isNotObs ? (
                                        <span className="text-amber-800 font-medium">{notObservedLabel}</span>
                                      ) : isNotStarted ? (
                                        '-'
                                      ) : (
                                        formatLocaleNumber(s.speciesCount, docLang)
                                      )}
                                    </td>
                                    <td className="p-1.5 text-right font-bold">
                                      {isNotObs ? (
                                        <span className="text-amber-800">{notObservedLabel}</span>
                                      ) : isNotStarted ? (
                                        '-'
                                      ) : (
                                        tFor(docLang, 'common.countIndividuals', { count: s.totalEkor })
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>

                          {/* Rincian Temuan Per Zona, Sub-area & Sisi */}
                          {findings.length > 0 && (
                            <table className="w-full text-xs border border-slate-300">
                              <thead className="bg-sky-50 font-bold border-b border-slate-300">
                                <tr>
                                  <th className="p-1.5 w-8 text-center">{tFor(docLang, 'preview.colNo')}</th>
                                  <th className="p-1.5">{tFor(docLang, 'preview.colZoneSubArea')}</th>
                                  <th className="p-1.5 text-center">{tFor(docLang, 'pdfDoc.colSide')}</th>
                                  <th className="p-1.5">{tFor(docLang, 'preview.colSpecies')}</th>
                                  <th className="p-1.5 text-center">{tFor(docLang, 'preview.colCount')}</th>
                                  <th className="p-1.5">{tFor(docLang, 'preview.colBehaviorNotes')}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {findings.map((f, idx) => (
                                  <tr key={f.id}>
                                    <td className="p-1.5 text-center font-mono">{idx + 1}</td>
                                    <td className="p-1.5 font-medium">
                                      {formatZoneDisplayName(f.zoneId, docLang)}{f.subAreaNama ? ` (${f.subAreaNama})` : ''}
                                    </td>
                                    <td className="p-1.5 text-center text-slate-700">{f.sisi || '-'}</td>
                                    <td className="p-1.5 font-semibold">{resolveSpeciesLabel(f.speciesNama, f.speciesId, docLang)}</td>
                                    <td className="p-1.5 text-center font-bold">{tFor(docLang, 'common.countIndividuals', { count: f.count })}</td>
                                    <td className="p-1.5 text-slate-600">
                                      {[
                                        f.behavior ? getDomainLabel('observationBehavior', f.behaviorCode || f.behavior, docLang) : '',
                                        f.note
                                      ].filter(Boolean).join(' • ') || '-'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}

                          {/* Rekap Per Spesies Lintas Zona */}
                          {speciesRecap.length > 0 && (
                            <table className="w-full text-xs border border-slate-300">
                              <thead className="bg-slate-100 font-bold border-b border-slate-300">
                                <tr>
                                  <th className="p-1.5">{tFor(docLang, 'preview.colCrossZoneRecap')}</th>
                                  <th className="p-1.5 text-center">{tFor(docLang, 'preview.colTotal')}</th>
                                  <th className="p-1.5">{tFor(docLang, 'preview.colZoneSpread')}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {speciesRecap.map((sr) => (
                                  <tr key={sr.speciesId}>
                                    <td className="p-1.5 font-medium">{resolveSpeciesLabel(sr.speciesName, sr.speciesId, docLang)}</td>
                                    <td className="p-1.5 text-center font-bold">{tFor(docLang, 'common.countIndividuals', { count: sr.totalEkor })}</td>
                                    <td className="p-1.5 text-slate-700">{formatZoneDisplayName(sr.zoneSpreadText, docLang)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}

                          <p className="font-bold text-slate-900 mt-1.5 text-right">
                            {tFor(docLang, 'pdfDoc.modernTotalPopSpeciesLabel', {
                              count: formatLocaleNumber(totalPop, docLang),
                              speciesCount: formatLocaleNumber(distinctSpeciesCount, docLang),
                              version: p.zoneConfigVersion || 1
                            })}
                          </p>

                          {mismatch.hasMismatch && (
                            <div className="p-2 rounded border border-amber-300 bg-amber-50 text-amber-900 text-[11px] font-semibold">
                              {tFor(docLang, 'pdfDoc.pelumpuhanMismatchNote', {
                                species: mismatch.speciesNames.join(', '),
                                zones: mismatch.zonesAffected.join(', ')
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {/* IV. TINDAKAN PENGENDALIAN */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.worSec4')}</h3>
                    <p className="font-semibold text-slate-800">{tFor(docLang, 'preview.ctrlNonLethalTitle')}</p>
                    <div className="pl-3 text-slate-700 space-y-0.5 mb-2">
                      <p>- Mobile dispersal : {p.nonLethal.mobileDispersal?.trim() || '-'}</p>
                      <p>- Auditory deterrent : {p.nonLethal.auditoryDeterrent?.trim() || '-'}</p>
                      <p>- Visual deterrent : {p.nonLethal.visualDeterrent?.trim() || '-'}</p>
                      <p>- Monitoring flyway movement : {p.nonLethal.monitoringFlyway?.trim() || '-'}</p>
                    </div>
                    <p className="font-semibold text-slate-800">{tFor(docLang, 'preview.ctrlSelectiveLethalTitle')}</p>
                    <div className="pl-3 text-slate-700">
                      {p.selectiveLethal.items.length > 0 ? (
                        p.selectiveLethal.items.map((item, idx) => (
                          <p key={idx}>
                            - {resolveSpeciesLabel(item.spesies, undefined, docLang)} : {tFor(docLang, 'common.countIndividuals', { count: item.jumlah })}
                            {item.zoneId ? ` (${formatZoneDisplayName(item.zoneId, docLang)}${item.subAreaNama ? ` - ${item.subAreaNama}` : ''})` : ''}
                            {item.metode?.trim() ? ` • ${tFor(docLang, 'pdfDoc.methodPrefix')}: ${item.metode.trim()}` : ''}
                          </p>
                        ))
                      ) : (
                        <p>- {tFor(docLang, 'pdfDoc.lethalNone')}</p>
                      )}
                      <p className="font-bold">{tFor(docLang, 'preview.ctrlTotalSelectiveLethal')} {tFor(docLang, 'common.countIndividuals', { count: p.selectiveLethal.totalLethal })}</p>
                    </div>
                  </div>

                  {/* V. PENGAWASAN HABITAT MANAGEMENT */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.worSec5')}</h3>
                    <div className="space-y-1 text-slate-700">
                      <p>{tFor(docLang, 'preview.habVegetation')} {p.kondisiVegetasi?.trim() || '-'}</p>
                      <p>{tFor(docLang, 'preview.habDrainage')} {p.kondisiDrainase?.trim() || '-'}</p>
                      <p>{tFor(docLang, 'preview.habAttractant')} {p.potensiAttractant?.trim() || '-'}</p>
                      <p>{tFor(docLang, 'preview.habManagement')} {p.habitatManagement?.trim() || '-'}</p>
                      <p>{tFor(docLang, 'preview.habAttention')} {p.areaPerhatian?.trim() || '-'}</p>
                    </div>
                  </div>

                  {/* VI. KESIMPULAN */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.worSec6')}</h3>
                    {p.kesimpulan.map((k) => k.trim()).filter(Boolean).length > 0 ? (
                      p.kesimpulan
                        .map((k) => k.trim())
                        .filter(Boolean)
                        .map((k, idx) => (
                          <p key={idx} className="text-slate-700">{idx + 1}. {k}</p>
                        ))
                    ) : (
                      <p className="text-slate-500">-</p>
                    )}
                  </div>

                  {/* VII. MITIGASI */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.worSec7')}</h3>
                    {p.mitigasi.map((m) => m.trim()).filter(Boolean).length > 0 ? (
                      p.mitigasi
                        .map((m) => m.trim())
                        .filter(Boolean)
                        .map((m, idx) => (
                          <p key={idx} className="text-slate-700">{idx + 1}. {m}</p>
                        ))
                    ) : (
                      <p className="text-slate-500">-</p>
                    )}
                  </div>

                  {/* VII-B. RINGKASAN AI & RIWAYAT REVISI */}
                  {p.aiGeneratedReport?.narrativeSummary && (
                    <div className="border border-sky-200 rounded p-3 bg-sky-50/50 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-bold text-sky-900 text-xs">Ringkasan Naratif (WOR AI Generator)</h3>
                        <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-900 text-[10px] font-bold">
                          {p.aiGeneratedReport.statusData} · {p.aiGeneratedReport.modelUsed}
                        </span>
                      </div>
                      <p className="text-slate-700 whitespace-pre-line">{p.aiGeneratedReport.narrativeSummary}</p>
                    </div>
                  )}

                  {renderRevisionHistoryCard(p.revisionHistory)}

                  {/* VIII. DOKUMENTASI FOTO & BUKTI OPERASIONAL */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.worSec8')}</h3>
                    <PhotoPreviewGallery
                      title={tFor(docLang, 'preview.photoTitleWor')}
                      fotos={p.fotos}
                      keterangan={p.keteranganDokumentasi}
                      docLang={docLang}
                      onSelectPhoto={setSelectedPhoto}
                    />
                  </div>
                </div>
              );
            })()}

            {reportType === 'occurrence' && (() => {
              const o = reportData as OccurrenceReport;
              const condCode = resolveCanonicalCode('animalCondition', o.kondisiSatwaCode || o.kondisiSatwa).code;
              const occStatusText = getDomainLabel('occurrenceStatus', o.statusCode || o.status, docLang);
              return (
                <div className="space-y-5">
                  <div className="text-center">
                    <h2 className="text-sm sm:text-base font-black text-center uppercase tracking-wide text-amber-900">
                      {tFor(docLang, 'preview.whrTitle')}
                    </h2>
                    <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                      {tFor(docLang, 'preview.whrSubtitle')}
                    </p>
                  </div>

                  {/* I. DATA OCCURRENCE */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.whrSec1')}</h3>
                    <div className="grid grid-cols-2 gap-y-1.5 text-slate-700">
                      <div><strong className="text-slate-900">{tFor(docLang, 'glossary.dayDate')}:</strong> {formatLocaleDate(o.hariTanggal, docLang)}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'preview.whrTimeLabel')}</strong> {formatLocaleTime(o.waktuKejadian, docLang, true)}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'preview.whrPlatoonShiftLabel')}</strong> {getDomainLabel('platoon', o.pletonCode || o.pleton, docLang)} / {getShiftDisplay(o.dinasCode || o.dinas, docLang)}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'glossary.pod')}:</strong> {o.pod}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'preview.whrLocationLabel')}</strong> {o.lokasi} {o.gridLocation && <span className="font-mono font-bold text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded border border-sky-200">[{o.gridLocation}]</span>}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'preview.whrRunwayAreaLabel')}</strong> {o.runwayTaxiwayArea}</div>
                      <div className="col-span-2"><strong className="text-slate-900">{tFor(docLang, 'preview.whrOccurrenceTypeLabel')}</strong> {o.jenisOccurrence}</div>
                    </div>
                  </div>

                  {/* II. KRONOLOGI */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.whrSec2')}</h3>
                    <p className="text-slate-700 bg-slate-50 p-2 border border-slate-200 rounded">{o.kronologi}</p>
                  </div>

                  {/* III. IDENTIFIKASI SATWA */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.whrSec3')}</h3>
                    <p className="text-slate-700">{tFor(docLang, 'preview.whrSpeciesLabel')} {resolveSpeciesLabel(o.jenisSatwa, undefined, docLang)}</p>
                    <p className="text-slate-700">{tFor(docLang, 'preview.whrCountLabel')} {tFor(docLang, 'common.countIndividuals', { count: o.jumlahSatwa })}</p>
                    <p className="text-slate-700">
                      {tFor(docLang, 'preview.whrConditionLabel')}{' '}
                      [ {condCode === 'ALIVE' ? '■' : '□'} {tFor(docLang, 'glossary.alive')} ]  
                      [ {condCode === 'DEAD' ? '■' : '□'} {tFor(docLang, 'glossary.dead')} ]  
                      [ {condCode === 'INJURED' ? '■' : '□'} {tFor(docLang, 'glossary.injured')} ]  
                      [ {condCode === 'UNIDENTIFIED' ? '■' : '□'} {tFor(docLang, 'glossary.notIdentified')} ]
                    </p>
                    <p className="text-slate-700">{tFor(docLang, 'preview.whrMovementLabel')} {o.aktivitasPergerakan}</p>
                  </div>

                  {/* IV. KONDISI OPERASIONAL */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.whrSec4')}</h3>
                    <p className="text-slate-700">
                      {tFor(docLang, 'preview.whrWeatherLabel')} {getDomainLabel('weather', o.cuacaCode || o.cuaca, docLang)} &nbsp;&nbsp;
                      {tFor(docLang, 'preview.whrTempLabel')} {o.suhu} &nbsp;&nbsp;
                      {tFor(docLang, 'glossary.visibility')}: {o.visibility}
                    </p>
                    <p className="text-slate-700">{tFor(docLang, 'preview.whrRunwayCondLabel')} {o.kondisiRunwayTaxiway}</p>
                    <p className="text-slate-700">{tFor(docLang, 'preview.whrTrafficLabel')} {o.aktivitasPergerakanPesawat}</p>
                  </div>

                  {/* V. POTENSI HAZARD */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.whrSec5')}</h3>
                    <p className="text-slate-700">{tFor(docLang, 'preview.whrHazardTypeLabel')} {o.jenisPotensiHazard}</p>
                    <p className="text-slate-700">{tFor(docLang, 'preview.whrImpactLabel')} {o.potensiDampakOperasi}</p>
                  </div>

                  {/* VI. TINDAKAN */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.whrSec6')}</h3>
                    <p className="text-slate-700">{tFor(docLang, 'preview.whrAct1')} {o.tindakan.deteksiMonitoring}</p>
                    <p className="text-slate-700">{tFor(docLang, 'preview.whrAct2')} {o.tindakan.mobileDispersal}</p>
                    <p className="text-slate-700">{tFor(docLang, 'preview.whrAct3')} {o.tindakan.auditoryVisualDeterrent}</p>
                    <p className="text-slate-700">{tFor(docLang, 'preview.whrAct4')} {o.tindakan.koordinasi}</p>
                    <p className="text-slate-700">{tFor(docLang, 'preview.whrAct5')} {o.tindakan.tindakanLainnya}</p>
                  </div>

                  {/* VII. HASIL PENANGANAN */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.whrSec7')}</h3>
                    <p className="text-slate-700">{o.hasilPenanganan}</p>
                    <p className="font-bold text-slate-900 mt-1">{tFor(docLang, 'preview.wsrStatusInline')} ■ {occStatusText}</p>
                  </div>

                  {/* VIII. REKOMENDASI */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.whrSec8')}</h3>
                    {o.rekomendasiMitigasi.map((rm, idx) => (
                      <p key={idx} className="text-slate-700">{idx + 1}. {rm}</p>
                    ))}
                  </div>

                  {/* VIII-B. ANALISIS 9 FAKTOR, MATRIKS RISIKO WHMP, EKSPOSUR & RENCANA 3 HORIZON */}
                  {(o.linkedWorNumber || o.hazardFactors || o.riskAssessment || o.operationalExposure || (o.mitigationPlan && o.mitigationPlan.length > 0)) && (
                    <div className="space-y-4 border-t border-slate-200 pt-4">
                      {o.linkedWorNumber && (
                        <div className="bg-amber-50 border border-amber-200 rounded p-2 text-[11px] text-amber-950">
                          <strong>Referensi WOR Terkait:</strong> <span className="font-mono font-bold">{o.linkedWorNumber}</span> · <em>Observasi WOR tidak otomatis menjadi Hazard tanpa penilaian faktor bahaya.</em>
                        </div>
                      )}

                      {o.hazardFactors && (
                        <div>
                          <h3 className="font-bold text-slate-900 mb-1">Analisis 9 Faktor Bahaya</h3>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] bg-slate-50 p-2.5 border border-slate-200 rounded text-slate-700">
                            <div><strong>1. Konsentrasi:</strong> {o.hazardFactors.birdWildlifeConcentration || '-'}</div>
                            <div><strong>2. Jalur Terbang:</strong> {o.hazardFactors.flightPathInteraction || '-'}</div>
                            <div><strong>3. Eksposur Runway/TWY:</strong> {o.hazardFactors.runwayTaxiwayExposure || '-'}</div>
                            <div><strong>4. Habitat Attractant:</strong> {o.hazardFactors.habitatAttractants || '-'}</div>
                            <div><strong>5. Makan/Bertengger:</strong> {o.hazardFactors.feedingRoostingActivity || '-'}</div>
                            <div><strong>6. Bersarang:</strong> {o.hazardFactors.nestingActivity || '-'}</div>
                            <div><strong>7. Musim/Lingkungan:</strong> {o.hazardFactors.seasonalEnvironmentalInfluence || '-'}</div>
                            <div><strong>8. Drainase/Vegetasi:</strong> {o.hazardFactors.drainageWasteVegetation || '-'}</div>
                            <div className="sm:col-span-2"><strong>9. Kelemahan Pengendalian:</strong> {o.hazardFactors.controlFailureWeakness || '-'}</div>
                          </div>
                        </div>
                      )}

                      {o.riskAssessment && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                          <div className="border border-slate-200 rounded p-2.5 bg-slate-50">
                            <p className="font-bold text-slate-800">Inherent Risk (Matriks WHMP)</p>
                            <p className="font-bold text-amber-900 text-xs mt-0.5">
                              {o.riskAssessment.inherentLikelihood && o.riskAssessment.inherentSeverity
                                ? `${o.riskAssessment.inherentLikelihood}${o.riskAssessment.inherentSeverity} (Skor ${o.riskAssessment.inherentScore || 0} — ${o.riskAssessment.inherentTier})`
                                : 'INSUFFICIENT DATA'}
                            </p>
                          </div>
                          <div className="border border-amber-200 rounded p-2.5 bg-amber-50/70">
                            <p className="font-bold text-slate-800">Residual Risk (Matriks WHMP)</p>
                            <p className="font-bold text-amber-950 text-xs mt-0.5">
                              {o.riskAssessment.residualLikelihood && o.riskAssessment.residualSeverity
                                ? `${o.riskAssessment.residualLikelihood}${o.riskAssessment.residualSeverity} (Skor ${o.riskAssessment.residualScore || 0} — ${o.riskAssessment.residualTier})`
                                : 'INSUFFICIENT DATA'}
                            </p>
                            <p className="text-[10px] text-slate-600 mt-0.5">
                              Verifikasi Efektivitas: {o.riskAssessment.mitigationEffectivenessVerified ? `Terverifikasi (${o.riskAssessment.mitigationEffectivenessEvidence || '-'})` : 'Belum terverifikasi'}
                            </p>
                          </div>
                        </div>
                      )}

                      {o.operationalExposure && (
                        <div className="bg-slate-50 border border-slate-200 rounded p-2.5 text-[11px] text-slate-700">
                          <strong className="text-slate-900 block mb-1">Eksposur Operasional (8 Zona):</strong>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                            <span>Runway: <strong>{o.operationalExposure.runway || 'INSUFFICIENT DATA'}</strong></span>
                            <span>Strip: <strong>{o.operationalExposure.runwayStrip || 'INSUFFICIENT DATA'}</strong></span>
                            <span>Taxiway: <strong>{o.operationalExposure.taxiway || 'INSUFFICIENT DATA'}</strong></span>
                            <span>Apron: <strong>{o.operationalExposure.apron || 'INSUFFICIENT DATA'}</strong></span>
                            <span>App/Dep: <strong>{o.operationalExposure.approachDeparturePath || 'INSUFFICIENT DATA'}</strong></span>
                            <span>OLS: <strong>{o.operationalExposure.obstacleLimitationSurface || 'INSUFFICIENT DATA'}</strong></span>
                            <span>Migrasi: <strong>{o.operationalExposure.birdMigrationPath || 'INSUFFICIENT DATA'}</strong></span>
                            <span>Traffic: <strong>{o.operationalExposure.aviationActivity || 'INSUFFICIENT DATA'}</strong></span>
                          </div>
                        </div>
                      )}

                      {o.mitigationPlan && o.mitigationPlan.length > 0 && (
                        <div>
                          <h3 className="font-bold text-slate-900 mb-1">Rencana Pengendalian (3 Horizon)</h3>
                          <table className="w-full text-[11px] border border-slate-300">
                            <thead className="bg-amber-50 font-bold border-b border-slate-300">
                              <tr>
                                <th className="p-1.5">Horizon</th>
                                <th className="p-1.5">Tindakan</th>
                                <th className="p-1.5">PIC</th>
                                <th className="p-1.5">Target</th>
                                <th className="p-1.5">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {o.mitigationPlan.map((m) => (
                                <tr key={m.id}>
                                  <td className="p-1.5 font-semibold">{m.horizon}</td>
                                  <td className="p-1.5">{m.action} {m.location ? `(${m.location})` : ''}</td>
                                  <td className="p-1.5">{m.pic || '-'}</td>
                                  <td className="p-1.5">{m.targetDate || '-'}</td>
                                  <td className="p-1.5 font-semibold">{m.status}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {o.aiGeneratedReport?.sections && (
                        <div className="border border-amber-300 rounded p-3 bg-amber-50/40 space-y-1 text-[11px]">
                          <div className="flex items-center justify-between">
                            <strong className="text-amber-950">Naskah Analisis WHR AI Generator</strong>
                            <span className="px-2 py-0.5 rounded bg-amber-200 text-amber-950 text-[10px] font-bold">{o.aiGeneratedReport.statusData}</span>
                          </div>
                          <p className="text-slate-700"><strong>Ringkasan Eksekutif:</strong> {o.aiGeneratedReport.sections.ringkasanEksekutif}</p>
                          <p className="text-slate-700"><strong>Evaluasi Risiko:</strong> {o.aiGeneratedReport.sections.evaluasiRisiko}</p>
                          <p className="text-slate-700"><strong>Kesimpulan:</strong> {o.aiGeneratedReport.sections.kesimpulanRekomendasi}</p>
                        </div>
                      )}

                      {renderRevisionHistoryCard(o.revisionHistory)}
                    </div>
                  )}

                  {/* IX. DOKUMENTASI */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.whrSec9')}</h3>
                    <p className="text-slate-700">
                      {tFor(docLang, 'preview.whrPhysicalEvidenceLabel')}{' '}
                      [ {o.fotoVideoAda || (o.fotos && o.fotos.length > 0) ? tFor(docLang, 'preview.evidenceAttached') : tFor(docLang, 'preview.evidenceNotAttached')} ]
                    </p>
                    <PhotoPreviewGallery
                      title={tFor(docLang, 'preview.photoTitleWhr')}
                      fotos={o.fotos}
                      keterangan={o.keteranganDokumentasi}
                      docLang={docLang}
                      onSelectPhoto={setSelectedPhoto}
                    />
                  </div>

                  {renderDasarRujukanCard(o.dasarRujukan)}
                </div>
              );
            })()}

            {reportType === 'strike' && (() => {
              const s = reportData as WildlifeStrikeReport;
              return (
                <div className="space-y-5">
                  <div className="text-center">
                    <h2 className="text-sm sm:text-base font-black text-center text-red-700 uppercase tracking-wide">
                      {tFor(docLang, 'preview.wsrTitle')}
                    </h2>
                    <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                      {tFor(docLang, 'preview.wsrSubtitle')}
                    </p>
                  </div>

                  {/* I. DATA KEJADIAN */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.wsrSec1')}</h3>
                    <div className="grid grid-cols-2 gap-y-1.5 text-slate-700">
                      <div><strong className="text-slate-900">{tFor(docLang, 'glossary.dayDate')}:</strong> {formatLocaleDate(s.hariTanggal, docLang)}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'preview.whrTimeLabel')}</strong> {formatLocaleTime(s.waktuKejadian, docLang, true)}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'preview.whrPlatoonShiftLabel')}</strong> {getDomainLabel('platoon', s.pletonCode || s.pleton, docLang)} / {getShiftDisplay(s.dinasCode || s.dinas, docLang)}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'glossary.pod')}:</strong> {s.pod}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'preview.whrLocationLabel')}</strong> {s.lokasi} {s.gridLocation && <span className="font-mono font-bold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">[{s.gridLocation}]</span>}</div>
                      <div><strong className="text-slate-900">Runway / Taxiway:</strong> {s.runwayTaxiway}</div>
                      <div className="col-span-2"><strong className="text-slate-900">{tFor(docLang, 'preview.wsrInfoSourceLabel')}</strong> ■ {getDomainLabel('sourceInfo', s.sumberInformasiCode || s.sumberInformasi, docLang)}</div>
                    </div>
                  </div>

                  {/* II. DATA PESAWAT */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.wsrSec2')}</h3>
                    <div className="grid grid-cols-2 gap-y-1.5 text-slate-700">
                      <div><strong className="text-slate-900">{tFor(docLang, 'preview.wsrAirlineLabel')}</strong> {s.operatorAirline}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'preview.wsrFlightNoLabel')}</strong> {s.flightNumber}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'preview.wsrAircraftTypeLabel')}</strong> {s.aircraftType}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'preview.wsrRegLabel')}</strong> {s.registration}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'preview.wsrOrigDestLabel')}</strong> {s.origin} - {s.destination}</div>
                      <div><strong className="text-slate-900">{tFor(docLang, 'preview.wsrAircraftPosLabel')}</strong> {s.posisiPesawat}</div>
                    </div>
                  </div>

                  {/* III. DATA WILDLIFE */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.wsrSec3')}</h3>
                    <p className="text-slate-700">
                      {tFor(docLang, 'preview.whrSpeciesLabel')} {resolveSpeciesLabel(s.jenisWildlife, undefined, docLang)} &nbsp;&nbsp;
                      {tFor(docLang, 'preview.whrCountLabel')} {tFor(docLang, 'common.countIndividuals', { count: s.jumlahWildlife })}
                    </p>
                    <p className="text-slate-700">{tFor(docLang, 'preview.wsrIdentificationLabel')} ■ {getDomainLabel('identification', s.identifikasiCode || s.identifikasi, docLang)}</p>
                    <p className="text-slate-700">{tFor(docLang, 'preview.whrConditionLabel')} ■ {getDomainLabel('animalCondition', s.kondisiWildlifeCode || s.kondisiWildlife, docLang)}</p>
                  </div>

                  {/* IV. KRONOLOGI */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.wsrSec4')}</h3>
                    <p className="text-slate-700 bg-slate-50 p-2 border border-slate-200 rounded">{s.kronologiStrike}</p>
                    <p className="mt-2 font-semibold text-slate-900">{tFor(docLang, 'preview.wsrFlightPhaseUpper')} ■ {getDomainLabel('flightPhase', s.fasePenerbanganCode || s.fasePenerbangan, docLang)}</p>
                    <p className="font-semibold text-slate-900">{tFor(docLang, 'preview.wsrImpactedPartUpper')} {s.bagianPesawatTerdampak}</p>
                  </div>

                  {/* V. DAMPAK */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.wsrSec5')}</h3>
                    {(() => {
                      const damageCat = resolveStrikeDamageCategory(s);
                      return (
                        <div className="space-y-1 text-slate-700">
                          <p>
                            {tFor(docLang, 'glossary.damageIndication')} : ■{' '}
                            <strong className="text-slate-900">{damageCat}</strong>{' '}
                            <span className="text-slate-500">
                              ({getDomainLabel('damageIndication', s.indikasiKerusakanCode || s.indikasiKerusakan, docLang)})
                            </span>
                          </p>
                          {damageCat !== 'Damage Unknown' && (s.damageConfirmationSource || s.damageConfirmationDate || s.damageConfirmationNote) && (
                            <p className="text-xs bg-amber-50/70 border border-amber-200 rounded px-2 py-1 text-amber-950">
                              <strong>Konfirmasi Resmi:</strong> {s.damageConfirmationSource || '-'} | Tanggal: {s.damageConfirmationDate || '-'} | Ref: {s.damageConfirmationNote || '-'}
                            </p>
                          )}
                          <p>{tFor(docLang, 'preview.wsrDamagePartLabel')} {s.bagianKerusakan}</p>
                          <p>{tFor(docLang, 'preview.wsrFlightImpactLabel')} {s.dampakPenerbangan}</p>
                          <p>{tFor(docLang, 'preview.wsrNotesLabel')} {s.keteranganDampak}</p>
                          {s.damageAuditHistory && s.damageAuditHistory.length > 0 && (
                            <div className="mt-1.5 border border-slate-200 rounded bg-slate-50 p-2 text-[11px] space-y-1">
                              <div className="font-bold text-slate-800">Riwayat Audit Status Kerusakan ({s.damageAuditHistory.length}):</div>
                              {s.damageAuditHistory.map((aud) => (
                                <div key={aud.id} className="text-slate-700">
                                  • {formatLocaleDateTime(aud.changedAt, docLang)} — <strong>{aud.oldValue}</strong> → <strong>{aud.newValue}</strong> oleh {aud.changedByName} ({aud.changedByRole}): {aud.reason}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {/* VI. TINDAKAN WHU */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.wsrSec6')}</h3>
                    <div className="space-y-0.5 text-slate-700">
                      <p>{tFor(docLang, 'preview.wsrAct1')} {s.tindakanUnit.penerimaanInformasi}</p>
                      <p>{tFor(docLang, 'preview.wsrAct2')} {s.tindakanUnit.verifikasiLokasi}</p>
                      <p>{tFor(docLang, 'preview.wsrAct3')} {s.tindakanUnit.pengumpulanEvidence}</p>
                      <p>{tFor(docLang, 'preview.wsrAct4')} {s.tindakanUnit.pengamananPembersihan}</p>
                      <p>{tFor(docLang, 'preview.wsrAct5')} {s.tindakanUnit.dispersalPengendalian}</p>
                      <p>{tFor(docLang, 'preview.wsrAct6')} {s.tindakanUnit.koordinasi}</p>
                      <p>{tFor(docLang, 'preview.wsrAct7')} {s.tindakanUnit.dokumentasi}</p>
                    </div>
                  </div>

                  {/* VII. HASIL INVESTIGASI AWAL */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.wsrSec7')}</h3>
                    <div className="space-y-0.5 text-slate-700">
                      <p>{tFor(docLang, 'preview.colSpecies')} : {resolveSpeciesLabel(s.investigasiAwal.spesies, undefined, docLang)}</p>
                      <p>{tFor(docLang, 'preview.wsrHotspotLabel')} {s.investigasiAwal.lokasiHotspot}</p>
                      <p>{tFor(docLang, 'preview.wsrHabitatCondLabel')} {s.investigasiAwal.kondisiHabitat}</p>
                      <p>{tFor(docLang, 'preview.wsrAttractantLabel')} {s.investigasiAwal.potensiAttractant}</p>
                      <p>{tFor(docLang, 'preview.wsrFlywayLabel')} {s.investigasiAwal.polaFlyway}</p>
                      <p>{tFor(docLang, 'preview.wsrCauseLabel')} {s.investigasiAwal.indikasiPenyebab}</p>
                    </div>
                  </div>

                  {/* VIII. MITIGASI & TINDAK LANJUT */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.wsrSec8')}</h3>
                    {s.mitigasi.map((m, idx) => (
                      <p key={idx} className="text-slate-700">{idx + 1}. {m}</p>
                    ))}
                    <p className="text-slate-700 mt-1"><strong className="text-slate-900">{tFor(docLang, 'preview.wsrRecsLabel')}</strong> {s.rekomendasi}</p>
                  </div>

                  {/* IX. DOKUMENTASI / EVIDENCE */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.wsrSec9')}</h3>
                    <p className="text-slate-700">
                      {tFor(docLang, 'preview.wsrPhotoWildlifeLabel')} [ {s.evidence.fotoSatwaCarcass || (s.fotos && s.fotos.length > 0) ? tFor(docLang, 'preview.wsrEvidenceYes') : tFor(docLang, 'preview.wsrEvidenceNo')} ] &nbsp;
                      {tFor(docLang, 'preview.wsrPhotoLocationLabel')} [ {s.evidence.fotoLokasi ? tFor(docLang, 'preview.wsrEvidenceYes') : tFor(docLang, 'preview.wsrEvidenceNo')} ] &nbsp;
                      {tFor(docLang, 'preview.wsrPhotoDamageLabel')} [ {s.evidence.fotoKerusakan ? tFor(docLang, 'preview.wsrEvidenceYes') : tFor(docLang, 'preview.wsrEvidenceNo')} ]
                    </p>
                    <p className="text-slate-700">
                      {tFor(docLang, 'preview.wsrVideoLabel')} [ {s.evidence.video ? tFor(docLang, 'preview.wsrEvidenceYes') : tFor(docLang, 'preview.wsrEvidenceNo')} ] &nbsp;
                      {tFor(docLang, 'preview.wsrOtherEvidenceLabel')} {s.evidence.evidenceLain || '-'}
                    </p>
                    <PhotoPreviewGallery
                      title={tFor(docLang, 'preview.photoTitleWsr')}
                      fotos={s.fotos}
                      keterangan={s.keteranganDokumentasi}
                      docLang={docLang}
                      onSelectPhoto={setSelectedPhoto}
                    />
                  </div>

                  {/* X. STATUS LAPORAN & AUDIT INVESTIGASI */}
                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">{tFor(docLang, 'preview.wsrSec10')}</h3>
                    <p className="text-slate-700">
                      {tFor(docLang, 'preview.wsrStatusInline')} ■ {getDomainLabel('strikeStatus', s.statusLaporanCode || s.statusLaporan, docLang)} &nbsp;|&nbsp;{' '}
                      {tFor(docLang, 'preview.wsrFollowUpInline')} ■ {s.tindakLanjut ? tFor(docLang, 'common.yes') : tFor(docLang, 'common.no')}
                      {s.incidentClassification ? ` | Klasifikasi: ${s.incidentClassification}` : ''}
                    </p>
                    <p className="text-slate-700">{tFor(docLang, 'preview.wsrStatusNotesLabel')} {s.keteranganStatus}</p>
                  </div>

                  {(s.linkedWorNumber || s.linkedWhrNumber || s.wildlifeDetails || s.chronologyBySource || (s.evidenceRegister && s.evidenceRegister.length > 0) || (s.capaActions && s.capaActions.length > 0) || s.aiGeneratedReport) && (
                    <div className="space-y-4 border-t border-slate-200 pt-4 text-[11px]">
                      {(s.linkedWorNumber || s.linkedWhrNumber || s.waktuPenerimaanLaporan || s.waktuInvestigasi) && (
                        <div className="bg-rose-50/60 border border-rose-200 rounded p-2.5 text-slate-700 space-y-1">
                          <div><strong>Referensi Dokumen:</strong> WOR: {s.linkedWorNumber || '-'} | WHR: {s.linkedWhrNumber || '-'}</div>
                          <div><strong>Pemisahan Waktu:</strong> Terima Laporan: {s.waktuPenerimaanLaporan || '-'} | Investigasi: {s.waktuInvestigasi || '-'} | CCTV: {s.cctvInfo || '-'}</div>
                        </div>
                      )}

                      {s.wildlifeDetails && (
                        <div className="bg-slate-50 border border-slate-200 rounded p-2.5 text-slate-700">
                          <strong className="text-slate-900 block mb-1">Identifikasi Biologis & DNA:</strong>
                          <div>Certainty: <strong>{s.wildlifeDetails.certaintyStatus}</strong> | Nama Ilmiah: <em>{s.wildlifeDetails.scientificName || '-'}</em> | Metode: {s.wildlifeDetails.identificationMethod || '-'}</div>
                          <div>DNA: {s.wildlifeDetails.dnaAnalysisStatus || '-'} ({s.wildlifeDetails.laboratoryName || '-'}) | Sampel: {s.wildlifeDetails.sampleCondition || '-'}</div>
                        </div>
                      )}

                      {s.damagedComponents && (
                        <div className="bg-slate-50 border border-slate-200 rounded p-2.5 text-slate-700">
                          <strong className="text-slate-900 block mb-1">Rincian Komponen & Dampak Operasional:</strong>
                          <div>Status Ops: <strong>{s.operationalImpactStatus || 'Unknown'}</strong> | Ref Teknik: {s.engineeringInspectionRef || '-'} | Delay: {s.operationalDelayMinutes ?? 0} mnt | Cancelled: {s.operationalCancelled ? 'Ya' : 'Tidak'}</div>
                          <div>Engine: {s.damagedComponents.engineIngestion || '-'} | Windshield: {s.damagedComponents.windshield || '-'} | Radome: {s.damagedComponents.radome || '-'} | Wing/Fuselage: {s.damagedComponents.wingFuselage || '-'} | Gear: {s.damagedComponents.landingGear || '-'}</div>
                        </div>
                      )}

                      {s.evidenceRegister && s.evidenceRegister.length > 0 && (
                        <div>
                          <h3 className="font-bold text-slate-900 mb-1">Evidence Register & Chain of Custody</h3>
                          <table className="w-full text-[11px] border border-slate-300">
                            <thead className="bg-rose-50 font-bold border-b border-slate-300">
                              <tr>
                                <th className="p-1.5">Sample No</th>
                                <th className="p-1.5">Jenis</th>
                                <th className="p-1.5">Pengumpul / Waktu</th>
                                <th className="p-1.5">Handover / Lab</th>
                                <th className="p-1.5">Hasil</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {s.evidenceRegister.map((ev) => (
                                <tr key={ev.id}>
                                  <td className="p-1.5 font-mono font-bold">{ev.sampleNumber}</td>
                                  <td className="p-1.5">{ev.evidenceType}</td>
                                  <td className="p-1.5">{ev.collectorName || '-'} ({ev.collectionTime || '-'})</td>
                                  <td className="p-1.5">{ev.handoverInfo || '-'} → {ev.receivingLab || '-'}</td>
                                  <td className="p-1.5">{ev.examResult || '-'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {s.capaActions && s.capaActions.length > 0 && (
                        <div>
                          <h3 className="font-bold text-slate-900 mb-1">Corrective & Preventive Action (CAPA)</h3>
                          <table className="w-full text-[11px] border border-slate-300">
                            <thead className="bg-slate-100 font-bold border-b border-slate-300">
                              <tr>
                                <th className="p-1.5">Tipe</th>
                                <th className="p-1.5">Horizon</th>
                                <th className="p-1.5">Uraian</th>
                                <th className="p-1.5">PIC</th>
                                <th className="p-1.5">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {s.capaActions.map((c) => (
                                <tr key={c.id}>
                                  <td className="p-1.5 font-semibold">{c.actionType}</td>
                                  <td className="p-1.5">{c.horizon}</td>
                                  <td className="p-1.5">{c.description}</td>
                                  <td className="p-1.5">{c.pic || '-'}</td>
                                  <td className="p-1.5 font-semibold">{c.status}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {s.aiGeneratedReport?.sections && (
                        <div className="border border-rose-300 rounded p-3 bg-rose-50/40 space-y-1">
                          <div className="flex items-center justify-between">
                            <strong className="text-rose-950">Naskah Investigasi WSR AI Generator</strong>
                            <span className="px-2 py-0.5 rounded bg-rose-200 text-rose-950 text-[10px] font-bold">{s.aiGeneratedReport.statusData}</span>
                          </div>
                          <p className="text-slate-700"><strong>Ringkasan Insiden:</strong> {s.aiGeneratedReport.sections.ringkasanInsiden}</p>
                          <p className="text-slate-700"><strong>Evaluasi Kerusakan:</strong> {s.aiGeneratedReport.sections.evaluasiKerusakanDampak}</p>
                          <p className="text-slate-700"><strong>Kesimpulan & Rekomendasi:</strong> {s.aiGeneratedReport.sections.kesimpulanRekomendasi}</p>
                        </div>
                      )}

                      {renderRevisionHistoryCard(s.revisionHistory)}

                      {renderDasarRujukanCard(s.dasarRujukan)}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Document Content for Vehicle Check */}
            {reportType === 'vehicle' && (() => {
              const v = reportData as VehicleCheckReport;
              const ketMap = v.itemKeterangan || {};
              const evalResult = evaluateVehicleServiceability(v);
              const warnings = computeVehicleWarnings(v, []);
              const autoNotes = buildAutoVehicleNotes(v, warnings);

              const mechanicalItems = VEHICLE_KELAYAKAN_ITEMS.map((def) => ({
                key: def.key,
                name: def.label,
                isCritical: def.isCritical,
                status: v[def.key],
                ket: ketMap[def.key] || ''
              }));

              const toolItems = [
                ...VEHICLE_INVENTARIS_ITEMS.slice(0, 4).map((def) => ({
                  key: def.key,
                  name: def.label,
                  isCritical: def.isCritical,
                  status: String(v[def.key] || ''),
                  ket: ketMap[def.key] || ''
                })),
                {
                  key: 'amunisiFlareButir',
                  name: 'Sisa amunisi flare (butir)',
                  isCritical: false,
                  status:
                    v.amunisiFlareButir !== null && v.amunisiFlareButir !== undefined
                      ? `${formatLocaleNumber(v.amunisiFlareButir, docLang)} butir`
                      : '-',
                  ket: ketMap.amunisiFlareButir || ''
                },
                ...VEHICLE_INVENTARIS_ITEMS.slice(4).map((def) => ({
                  key: def.key,
                  name: def.label,
                  isCritical: def.isCritical,
                  status: String(v[def.key] || ''),
                  ket: ketMap[def.key] || ''
                }))
              ];

              const getBadgeStyle = (status: string) => {
                const s = (status || '').toLowerCase();
                if (s === 'baik' || s.includes('baik') || s.includes('normal') || s.includes('lengkap') || s === 'good' || s === 'serviceable') {
                  return 'bg-emerald-50 text-emerald-800 border-emerald-300';
                }
                if (s.includes('kurang') || s.includes('perhatian') || s.includes('catatan') || s === 'low_attention' || s === 'serviceable_with_limitation') {
                  return 'bg-amber-50 text-amber-800 border-amber-300';
                }
                if (s.includes('butir') || s === '-') {
                  return 'bg-slate-100 text-slate-800 border-slate-300';
                }
                return 'bg-rose-50 text-rose-800 border-rose-300';
              };

              const effectiveStatus = evalResult.status;
              const serviceabilityLabel = getDomainLabel('vehicleServiceability', effectiveStatus, docLang);

              return (
                <div className="space-y-6">
                  <div className="bg-slate-900 text-white py-1.5 px-3 rounded text-center flex items-center justify-center gap-2">
                    <h2 className="text-xs sm:text-sm font-black tracking-wide uppercase">
                      {tFor(docLang, 'preview.vehTitle')}
                    </h2>
                    {v.revisionNumber && v.revisionNumber > 0 ? (
                      <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-black">
                        Rev-{v.revisionNumber}
                      </span>
                    ) : null}
                  </div>

                  {/* I. IDENTITAS ARMADA & SHIFT DINAS */}
                  <div className="border border-slate-300 rounded overflow-hidden">
                    <div className="bg-slate-100 px-3 py-1.5 border-b border-slate-300 font-bold text-slate-800 text-[11px] uppercase tracking-wide">
                      {tFor(docLang, 'preview.vehSec1')}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 text-[11px] divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                      <div className="p-3 space-y-1.5">
                        <div className="flex justify-between"><span className="text-slate-500 font-medium">{tFor(docLang, 'preview.vehFleetNo')}</span> <strong className="text-sky-900 font-bold text-xs">{v.nomorLambung || '-'}</strong></div>
                        <div className="flex justify-between"><span className="text-slate-500 font-medium">{tFor(docLang, 'preview.vehPlateNo')}</span> <strong className="text-slate-900 font-mono">{v.platNomor || '-'}</strong></div>
                        <div className="flex justify-between"><span className="text-slate-500 font-medium">{tFor(docLang, 'preview.vehModel')}</span> <span className="text-slate-800">{(v.merkModel || '').trim() || '-'}</span></div>
                        <div className="flex justify-between"><span className="text-slate-500 font-medium">{tFor(docLang, 'preview.vehOdometer')}</span> <strong className="text-slate-900 font-mono">{v.odometerKM !== null && v.odometerKM !== undefined ? `${formatLocaleNumber(Number(v.odometerKM), docLang)} KM` : '-'}</strong></div>
                        <div className="flex justify-between"><span className="text-slate-500 font-medium">{tFor(docLang, 'preview.vehFuel')}</span> <strong className="text-slate-900">{formatFuelDisplay(v)}</strong></div>
                      </div>
                      <div className="p-3 space-y-1.5">
                        <div className="flex justify-between"><span className="text-slate-500 font-medium">{tFor(docLang, 'glossary.dayDate')}:</span> <span className="text-slate-800 font-medium">{formatLocaleDate(v.hariTanggal || v.tanggal || '', docLang)}</span></div>
                        <div className="flex justify-between"><span className="text-slate-500 font-medium">{tFor(docLang, 'preview.vehInspectTime')}</span> <span className="text-slate-800 font-medium">{formatVehicleTimeSingleWib(v.waktuPengecekan)}</span></div>
                        <div className="flex justify-between"><span className="text-slate-500 font-medium">{tFor(docLang, 'preview.vehShiftOps')}</span> <strong className="text-sky-900">{getShiftDisplay(v.dinasCode || v.dinas, docLang)}</strong></div>
                        <div className="flex justify-between"><span className="text-slate-500 font-medium">{tFor(docLang, 'preview.vehPlatoon')}</span> <strong className="text-slate-900">{getDomainLabel('platoon', v.pletonCode || v.pleton, docLang)}</strong></div>
                        <div className="flex justify-between items-center pt-0.5">
                          <span className="text-slate-500 font-medium">{tFor(docLang, 'preview.vehServiceability')}</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${effectiveStatus === 'TIDAK SIAP OPERASI (UNSERVICEABLE)' ? 'bg-rose-50 text-rose-800 border-rose-300' : evalResult.allFindings.length > 0 ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-emerald-50 text-emerald-800 border-emerald-300'}`}>
                            {serviceabilityLabel}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* II. HASIL CHECKLIST DUA KATEGORI */}
                  <div className="space-y-4">
                    {/* Sub-A: Kelayakan Kendaraan (10 Item) */}
                    <div className="border border-slate-300 rounded overflow-hidden">
                      <div className="bg-slate-100 px-3 py-1.5 border-b border-slate-300 font-bold text-slate-800 text-[11px] uppercase tracking-wide">
                        {tFor(docLang, 'preview.vehSec2A')}
                      </div>
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                          <tr>
                            <th className="p-2 w-10 text-center">{tFor(docLang, 'preview.colNo')}</th>
                            <th className="p-2">{tFor(docLang, 'preview.vehColComponent')}</th>
                            <th className="p-2 hidden sm:table-cell">Keterangan</th>
                            <th className="p-2 text-center w-32">{tFor(docLang, 'preview.vehColStatus')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {mechanicalItems.map((item, idx) => (
                            <tr key={item.key} className="hover:bg-slate-50/80 transition-colors">
                              <td className="p-2 text-center text-slate-400 font-mono text-[10px]">{idx + 1}</td>
                              <td className="p-2 font-medium text-slate-900">
                                {item.name}
                                {item.isCritical && <span className="ml-1 text-[10px] text-rose-600 font-bold">*</span>}
                                {item.ket && <p className="text-[10px] text-slate-500 sm:hidden mt-0.5">{item.ket}</p>}
                              </td>
                              <td className="p-2 text-slate-600 hidden sm:table-cell text-[10px]">{item.ket || '-'}</td>
                              <td className="p-2 text-center">
                                <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${getBadgeStyle(String(item.status || ''))}`}>
                                  {item.status ? getDomainLabel('checkItemStatus', item.status, docLang) : '-'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Sub-B: Inventaris & Perlengkapan (11 Item) */}
                    <div className="border border-slate-300 rounded overflow-hidden">
                      <div className="bg-slate-100 px-3 py-1.5 border-b border-slate-300 font-bold text-slate-800 text-[11px] uppercase tracking-wide">
                        {tFor(docLang, 'preview.vehSec2B')}
                      </div>
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                          <tr>
                            <th className="p-2 w-10 text-center">{tFor(docLang, 'preview.colNo')}</th>
                            <th className="p-2">{tFor(docLang, 'preview.vehColTool')}</th>
                            <th className="p-2 hidden sm:table-cell">Keterangan</th>
                            <th className="p-2 text-center w-32">{tFor(docLang, 'preview.vehColToolStatus')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {toolItems.map((item, idx) => (
                            <tr key={item.key} className="hover:bg-slate-50/80 transition-colors">
                              <td className="p-2 text-center text-slate-400 font-mono text-[10px]">{idx + 1}</td>
                              <td className="p-2 font-medium text-slate-900">
                                {item.name}
                                {item.isCritical && <span className="ml-1 text-[10px] text-rose-600 font-bold">*</span>}
                                {item.ket && <p className="text-[10px] text-slate-500 sm:hidden mt-0.5">{item.ket}</p>}
                              </td>
                              <td className="p-2 text-slate-600 hidden sm:table-cell text-[10px]">{item.ket || '-'}</td>
                              <td className="p-2 text-center">
                                <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${getBadgeStyle(item.status)}`}>
                                  {item.key === 'amunisiFlareButir'
                                    ? item.status
                                    : item.status
                                    ? getDomainLabel('checkItemStatus', item.status, docLang)
                                    : '-'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* III. CATATAN KENDALA & BERITA ACARA */}
                  <div className="border border-slate-300 rounded overflow-hidden">
                    <div className="bg-slate-100 px-3 py-1.5 border-b border-slate-300 font-bold text-slate-800 text-[11px] uppercase tracking-wide">
                      {tFor(docLang, 'preview.vehSec3')}
                    </div>
                    <div className="p-3 space-y-2 text-[11px] text-slate-700 bg-white">
                      <div>
                        <strong className="text-slate-900 block font-semibold mb-0.5">{tFor(docLang, 'preview.vehDamageNotes')}</strong>
                        <div className="bg-slate-50 p-2 rounded border border-slate-200 text-slate-800 whitespace-pre-wrap">
                          {(v.catatanKerusakanKendala || '').trim() || autoNotes.defaultDamageNote}
                        </div>
                      </div>
                      <div>
                        <strong className="text-slate-900 block font-semibold mb-0.5">{tFor(docLang, 'preview.vehHandoverNotes')}</strong>
                        <div className="bg-slate-50 p-2 rounded border border-slate-200 text-slate-800 whitespace-pre-wrap">
                          {(v.catatanSerahTerima || '').trim() || autoNotes.defaultHandoverNote}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* JEJAK REVISI FINAL (JIKA ADA) */}
                  {v.revisionHistory && v.revisionHistory.length > 0 && (
                    <div className="border border-amber-300 rounded overflow-hidden bg-amber-50/40">
                      <div className="bg-amber-100/80 px-3 py-1.5 border-b border-amber-300 font-bold text-amber-950 text-[11px] uppercase tracking-wide">
                        Riwayat Revisi Dokumen Final ({v.revisionHistory.length})
                      </div>
                      <div className="p-3 space-y-2 text-[11px]">
                        {v.revisionHistory.map((rev) => (
                          <div key={rev.revisionNumber} className="bg-white border border-amber-200 rounded p-2.5 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-slate-900">
                                Revisi #{rev.revisionNumber} · {rev.revisedBy}
                              </span>
                              <span className="text-[10px] font-mono text-slate-500">
                                {formatLocaleDateTime(rev.revisedAt, docLang)}
                              </span>
                            </div>
                            <p className="text-slate-700">Alasan: {rev.reason}</p>
                            {rev.changes.length > 0 && (
                              <ul className="text-[10px] text-slate-600 list-disc pl-4 space-y-0.5">
                                {rev.changes.map((c, idx) => (
                                  <li key={idx}>
                                    <strong>{c.label}:</strong> {c.before} → {c.after}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* IV. DOKUMENTASI FOTO ARMADA & INVENTARIS */}
                  <div className="border border-slate-300 rounded overflow-hidden">
                    <div className="bg-slate-100 px-3 py-1.5 border-b border-slate-300 font-bold text-slate-800 text-[11px] uppercase tracking-wide">
                      {tFor(docLang, 'preview.vehSec4')}
                    </div>
                    <div className="p-3 bg-white">
                      <PhotoPreviewGallery
                        title={tFor(docLang, 'preview.photoTitleVeh')}
                        fotos={v.fotos}
                        keterangan={v.keteranganDokumentasi}
                        docLang={docLang}
                        onSelectPhoto={setSelectedPhoto}
                      />
                    </div>
                  </div>

                  {/* V. PENGESAHAN 3 PIHAK BERITA ACARA RESMI */}
                  <div className="border border-slate-300 rounded overflow-hidden">
                    <div className="bg-slate-100 px-3 py-1.5 border-b border-slate-300 font-bold text-slate-800 text-[11px] uppercase tracking-wide text-center">
                      {tFor(docLang, 'preview.vehSec5')}
                    </div>
                    <div className="p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-center text-[11px]">
                      {/* Pihak 1: Menyerahkan */}
                      {(() => {
                        const off = reportData.signatures?.officer;
                        const name = off?.signerName || v.petugasMenyerahkan || '-';
                        const nipp = off?.signerNipp || (name !== '-' ? lookupPersonnelNip(name, 'officer') : '-');

                        return (
                          <div className="border border-slate-200 rounded p-2.5 bg-slate-50/50 flex flex-col justify-between min-h-[140px]">
                            <div>
                              <p className="text-[10px] font-bold text-slate-600 uppercase">{tFor(docLang, 'preview.vehHandingOverTitle')}</p>
                              <p className="text-[10px] text-slate-500">{tFor(docLang, 'preview.vehHandingOverSub')}</p>
                            </div>

                            <div className="my-2 h-14" />

                            <div>
                              <p className="font-bold text-slate-900 underline text-[11px]">( {name} )</p>
                              <p className="text-[9px] text-slate-500 font-mono mt-0.5">{tFor(docLang, 'glossary.nik')}: {nipp}</p>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Pihak 2: Menerima */}
                      {(() => {
                        const rec = reportData.signatures?.receiver;
                        const name = rec?.signerName || v.petugasMenerima || '-';
                        const nipp = rec?.signerNipp || (name !== '-' ? lookupPersonnelNip(name, 'receiver') : '-');

                        return (
                          <div className="border border-sky-300 rounded p-2.5 bg-sky-50/30 flex flex-col justify-between min-h-[140px]">
                            <div>
                              <p className="text-[10px] font-bold text-sky-800 uppercase">{tFor(docLang, 'preview.vehReceivingTitle')}</p>
                              <p className="text-[10px] text-slate-500">{tFor(docLang, 'preview.vehReceivingSub')}</p>
                            </div>

                            <div className="my-2 h-14" />

                            <div>
                              <p className="font-bold text-slate-900 underline text-[11px]">( {name} )</p>
                              <p className="text-[9px] text-slate-500 font-mono mt-0.5">{tFor(docLang, 'glossary.nik')}: {nipp}</p>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Pihak 3: Mengetahui / Supervisor */}
                      {(() => {
                        const sup = reportData.signatures?.supervisor;
                        const name = sup?.signerName || v.supervisorLead || '-';
                        const nipp = sup?.signerNipp || (name !== '-' ? lookupPersonnelNip(name, 'supervisor') : '-');

                        return (
                          <div className="border border-slate-200 rounded p-2.5 bg-slate-50/50 flex flex-col justify-between min-h-[140px]">
                            <div>
                              <p className="text-[10px] font-bold text-slate-700 uppercase">{tFor(docLang, 'preview.vehVerifierTitle')}</p>
                              <p className="text-[10px] text-slate-500">{tFor(docLang, 'preview.vehVerifierSub')}</p>
                            </div>

                            <div className="my-2 min-h-[56px] flex flex-col justify-center">
                              {sup?.signedAt ? (
                                <div className="text-[10px] text-emerald-700 font-bold bg-emerald-50 border border-emerald-200 rounded px-2 py-1 inline-block">
                                  {tFor(docLang, 'preview.signedDigitalInline', { time: formatLocaleDateTime(sup.signedAt, docLang) })}
                                </div>
                              ) : canApproveSupervisor && onSaveReportSignature && !reportData.isDraft ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSaveReportSignature(reportType, reportData.id, 'supervisor', {
                                      signerName: user?.fullName || 'Supervisor WHU',
                                      signerNipp: user?.nip || '-',
                                      signerRole: user?.jabatan || 'Supervisor / Pleton Commander',
                                      signedAt: new Date().toISOString(),
                                      verificationHash: `AP-WHU-SUP-${Date.now().toString(36).toUpperCase()}`
                                    })
                                  }
                                  className="no-print px-2.5 py-1.5 rounded bg-sky-700 hover:bg-sky-600 text-white text-[11px] font-bold cursor-pointer transition"
                                >
                                  {t('preview.signApproveSupervisorBtn')}
                                </button>
                              ) : null}
                            </div>

                            <div>
                              <p className="font-bold text-slate-900 underline text-[11px]">( {name} )</p>
                              <p className="text-[9px] text-slate-500 font-mono mt-0.5">{tFor(docLang, 'glossary.nik')}: {nipp}</p>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Standard Sign-Off block for other reports (strike, occurrence, patrol) */}
            {reportType !== 'vehicle' && (() => {
              const sup = reportData.signatures?.supervisor;
              const off = reportData.signatures?.officer;

              if (reportType === 'patrol') {
                const patrolRep = reportData as PatrolReport;
                const masterDeptHead = masterConfig?.personel?.find(
                  (mp) => mp.aktif && /(department\s*head|dept\.?\s*head|kepala\s*departemen)/i.test(mp.jabatan || '')
                );
                const supName =
                  patrolRep.validatedBy?.trim() ||
                  sup?.signerName?.trim() ||
                  masterDeptHead?.nama?.trim() ||
                  '-';
                const supNipp =
                  patrolRep.validatedByNip?.trim() ||
                  sup?.signerNipp?.trim() ||
                  (supName !== '-' && masterDeptHead?.nama?.trim().toLowerCase() === supName.toLowerCase()
                    ? masterDeptHead.nik?.trim()
                    : '') ||
                  (supName !== '-' ? findExactPersonnelNip(supName) : '') ||
                  '-';

                const podEntries = (patrolRep.pod || []).map((item) => parseNameAndNip(item)).filter((item) => item.name);
                const offName = off?.signerName?.trim() || podEntries.map((item) => item.name).join(', ') || '-';
                const offNipp =
                  off?.signerNipp?.trim() ||
                  podEntries
                    .map((item) => {
                      if (item.nip) return item.nip;
                      const match = masterConfig?.personel?.find(
                        (mp) => mp.nama.trim().toLowerCase() === item.name.toLowerCase()
                      );
                      return match?.nik?.trim() || '';
                    })
                    .filter(Boolean)
                    .join(' / ') ||
                  '-';

                const isValidated =
                  patrolRep.reportStatusCode === 'VALIDATED' ||
                  Boolean(patrolRep.validatedAt) ||
                  Boolean(sup?.signedAt);

                return (
                  <div className="pt-6 border-t-2 border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs text-slate-800">
                    {/* Supervisor Left — Department Head validation required for "Tervalidasi" */}
                    <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/60 flex flex-col justify-between">
                      <div>
                        <p className="text-[10px] font-bold text-slate-500 uppercase">{tFor(docLang, 'preview.signAuthHeading')}</p>
                        <p className="font-bold text-slate-900 mt-0.5">{tFor(docLang, 'glossary.deptHeadTitle')}</p>
                        <p className="text-[10px] text-slate-500">PT Angkasa Pura Indonesia</p>
                      </div>

                      <div className="my-2.5 min-h-[64px] flex flex-col justify-center items-start gap-1.5">
                        {isValidated ? (
                          <div className="text-[10px] text-emerald-700 font-bold bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1">
                            ✓ {tFor(docLang, 'preview.signedDigitalInline', {
                              time: formatLocaleDateTime(patrolRep.validatedAt || sup?.signedAt || '', docLang)
                            })}
                          </div>
                        ) : isDeptHeadUser && onSaveReportSignature && !patrolRep.isDraft ? (
                          <button
                            type="button"
                            onClick={() =>
                              onSaveReportSignature(reportType, patrolRep.id, 'supervisor', {
                                signerName: user?.fullName || user?.email || 'Department Head WHU',
                                signerNipp: user?.nip || findExactPersonnelNip(user?.fullName) || '-',
                                signerRole: user?.jabatan || 'Wildlife Hazard Department Head',
                                signedAt: new Date().toISOString(),
                                verificationHash: `AP-WHU-DH-${Date.now().toString(36).toUpperCase()}`
                              })
                            }
                            className="no-print px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer transition shadow-xs min-h-[40px]"
                          >
                            {t('preview.validateDeptHeadBtn')}
                          </button>
                        ) : (
                          <span className="text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                            {patrolRep.isDraft || patrolRep.reportStatusCode === 'DRAFT'
                              ? tFor(docLang, 'pdfDoc.draftPendingSubmitNote')
                              : tFor(docLang, 'pdfDoc.awaitingDeptHeadNote')}
                          </span>
                        )}
                      </div>

                      <div className="pt-2 border-t border-slate-200">
                        <p className="font-bold text-slate-900 text-sm">( {supName} )</p>
                        <p className="text-[10px] text-slate-500 font-mono mt-0.5">{tFor(docLang, 'glossary.nik')}: {supNipp}</p>
                      </div>
                    </div>

                    {/* Officer Right (POD) */}
                    <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/60 flex flex-col justify-between">
                      <div>
                        <p className="text-[10px] font-bold text-slate-500 uppercase">{tFor(docLang, 'preview.signReporterHeading')}</p>
                        <p className="font-bold text-slate-900 mt-0.5">{tFor(docLang, 'preview.signPodRole')}</p>
                        <p className="text-[10px] text-slate-500">{tFor(docLang, 'preview.signAirsideSafety')}</p>
                      </div>

                      <div className="my-2.5 h-16" />

                      <div className="pt-2 border-t border-slate-200">
                        <p className="font-bold text-slate-900 text-sm">( {offName} )</p>
                        <p className="text-[10px] text-slate-500 font-mono mt-0.5">{tFor(docLang, 'glossary.nik')}: {offNipp}</p>
                      </div>
                    </div>
                  </div>
                );
              }

              const supName = sup?.signerName || 'RACHMADITYA';
              const supNipp = sup?.signerNipp || lookupPersonnelNip(supName, 'supervisor');

              const offRawName = Array.isArray((reportData as any).pod)
                ? ((reportData as any).pod.filter(Boolean).join(', ') || 'Petugas WHU')
                : ((reportData as any).pod || 'Petugas WHU');
              const offName = off?.signerName || offRawName;
              const offNipp = off?.signerNipp || lookupPersonnelNip(offName, 'officer');

              return (
                <div className="pt-6 border-t-2 border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs text-slate-800">
                  {/* Supervisor Left — Keep Wildlife Hazard Department Head untranslated */}
                  <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/60 flex flex-col justify-between">
                    <div>
                      <p className="text-[10px] font-bold text-slate-500 uppercase">{tFor(docLang, 'preview.signAuthHeading')}</p>
                      <p className="font-bold text-slate-900 mt-0.5">Wildlife Hazard Department Head / Supervisor</p>
                      <p className="text-[10px] text-slate-500">PT Angkasa Pura Indonesia</p>
                    </div>

                    <div className="my-2.5 min-h-[64px] flex flex-col justify-center items-start">
                      {sup?.signedAt ? (
                        <div className="text-[10px] text-emerald-700 font-bold bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1">
                          ✓ {tFor(docLang, 'preview.signedDigitalInline', { time: formatLocaleDateTime(sup.signedAt, docLang) })}
                        </div>
                      ) : canApproveSupervisor && onSaveReportSignature && !reportData.isDraft ? (
                        <button
                          type="button"
                          onClick={() =>
                            onSaveReportSignature(reportType, reportData.id, 'supervisor', {
                              signerName: user?.fullName || 'Supervisor WHU',
                              signerNipp: user?.nip || '-',
                              signerRole: user?.jabatan || 'Supervisor / Pleton Commander',
                              signedAt: new Date().toISOString(),
                              verificationHash: `AP-WHU-SUP-${Date.now().toString(36).toUpperCase()}`
                            })
                          }
                          className="no-print px-3 py-2 rounded-lg bg-sky-700 hover:bg-sky-600 text-white text-xs font-bold cursor-pointer transition shadow-xs"
                        >
                          {t('preview.signApproveSupervisorBtn')}
                        </button>
                      ) : null}
                    </div>

                    <div className="pt-2 border-t border-slate-200">
                      <p className="font-bold text-slate-900 text-sm">( {supName} )</p>
                      <p className="text-[10px] text-slate-500 font-mono mt-0.5">{tFor(docLang, 'glossary.nik')}: {supNipp}</p>
                    </div>
                  </div>

                  {/* Officer Right */}
                  <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/60 flex flex-col justify-between">
                    <div>
                      <p className="text-[10px] font-bold text-slate-500 uppercase">{tFor(docLang, 'preview.signReporterHeading')}</p>
                      <p className="font-bold text-slate-900 mt-0.5">
                        {reportType === 'strike' ? tFor(docLang, 'preview.signLeadInvestigator') : tFor(docLang, 'preview.signPodRole')}
                      </p>
                      <p className="text-[10px] text-slate-500">{tFor(docLang, 'preview.signAirsideSafety')}</p>
                    </div>

                    <div className="my-2.5 h-16" />

                    <div className="pt-2 border-t border-slate-200">
                      <p className="font-bold text-slate-900 text-sm">( {offName} )</p>
                      <p className="text-[10px] text-slate-500 font-mono mt-0.5">{tFor(docLang, 'glossary.nik')}: {offNipp}</p>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Official Footer & Free-Text Note */}
            <div className="pt-4 border-t border-slate-200 text-center space-y-1 text-[10px] text-slate-500">
              <p className="font-semibold text-slate-700">{formatOfficialFooter(docLang)}</p>
              {docLang === 'en' && (
                <p className="italic text-slate-600">{tFor('en', 'common.freeTextOfficialNote')}</p>
              )}
              {docLang === 'en' && LEGAL_DOC_LANGUAGE_CONFIG.officialLanguageVerified && (
                <p className="text-slate-600">
                  English version prepared for reference. The Indonesian version is the official document.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Lightbox Modal for Fullsize Photo Preview */}
      {selectedPhoto && (
        <div 
          className="fixed inset-0 z-60 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedPhoto(null)}
        >
          <div 
            className="relative max-w-4xl w-full bg-slate-900 rounded-2xl overflow-hidden shadow-2xl border border-slate-700"
            onClick={e => e.stopPropagation()}
          >
            <div className="p-3.5 bg-slate-800 text-white flex items-center justify-between border-b border-slate-700">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Camera className="w-4 h-4 text-sky-400" />
                <span>{t('preview.lightboxTitle')}</span>
              </div>
              <button
                onClick={() => setSelectedPhoto(null)}
                className="p-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-white transition cursor-pointer"
                title={t('preview.lightboxClose')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex items-center justify-center bg-black/70 min-h-[300px] max-h-[75vh]">
              <img
                src={selectedPhoto}
                alt={t('preview.lightboxTitle')}
                className="max-h-[70vh] w-auto max-w-full object-contain rounded-lg shadow-md"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="p-2.5 bg-slate-800 text-center text-xs text-slate-300 border-t border-slate-700">
              {t('preview.lightboxFooter')}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
