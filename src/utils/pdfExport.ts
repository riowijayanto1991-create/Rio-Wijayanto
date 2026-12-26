import { jsPDF } from 'jspdf';
import autoTable, { CellDef, RowInput } from 'jspdf-autotable';
import { PatrolReport, OccurrenceReport, WildlifeStrikeReport, VehicleCheckReport, ReportSignatures } from '../types';
import type { SelectedRegulationRef } from '../types/regulations';
import type { DailyMasterConfig } from '../types/dailyReport';
import {
  getSoekarnoHattaLogoDataUrl,
  getAirsideSafetySealDataUrl
} from './airportAssets';
import { findExactPersonnelNip, lookupPersonnelNip, parseNameAndNip } from './personnelHelper';
import {
  checkPelumpuhanLethalMismatch,
  computeDistinctSpeciesCount,
  computeZoneSummaries,
  computeSpeciesCrossZoneRecap,
  computeTotalPopulasiFromFindings,
  formatZoneStatusLabel,
  isLegacyPatrolReport,
  resolveZonesForReport
} from './patrolZoneCalculator';
import { parseExistingDocNumber } from './reportNumberGenerator';
import { getLocalZoneConfig } from '../services/firestoreService';
import type { AppLanguage } from '../i18n/types';
import { getRuntimeSpeciesOverrides, translateStatic } from '../i18n/translator';
import {
  formatOfficialFooter,
  getRuntimeAcuanRegulasi,
  getRuntimeKopNamaDivisi,
  sanitizeCorporateText
} from './corporateTextRules';
import { fmtDec } from './numberFormat';
import {
  VEHICLE_KELAYAKAN_ITEMS,
  VEHICLE_INVENTARIS_ITEMS,
  buildAutoVehicleNotes,
  computeVehicleWarnings,
  evaluateVehicleServiceability,
  formatFuelDisplay,
  formatVehicleTimeSingleWib
} from './vehicleCheckEngine';
import {
  formatOtherOptionLabel,
  formatZoneDisplayName,
  getDomainLabel,
  getShiftDisplay,
  resolveCanonicalCode
} from '../i18n/domainCodes';
import {
  formatDurationText,
  formatLocaleDate,
  formatLocaleDateTime,
  formatLocaleNumber,
  formatLocaleShortDate,
  formatLocaleTime
} from './i18nFormat';
import { toAsciiPdfSafe } from './corporatePdfReport';
import { resolveStrikeDamageCategory } from './strikeRateEngine';

// Theme color definitions for reports
interface ReportTheme {
  primary: [number, number, number];
  secondary: [number, number, number];
  tint: [number, number, number];
  border: [number, number, number];
  badgeBg: [number, number, number];
  badgeText: [number, number, number];
}

const THEMES: Record<'strike' | 'occurrence' | 'patrol' | 'vehicle', ReportTheme> = {
  strike: {
    primary: [185, 28, 28],      // Red 700
    secondary: [153, 27, 27],    // Red 800
    tint: [254, 242, 242],       // Red 50
    border: [252, 165, 165],     // Red 300
    badgeBg: [254, 226, 226],    // Red 100
    badgeText: [153, 27, 27]     // Red 800
  },
  occurrence: {
    primary: [180, 83, 9],       // Amber 700
    secondary: [146, 64, 14],    // Amber 800
    tint: [255, 251, 235],       // Amber 50
    border: [252, 211, 77],      // Amber 300
    badgeBg: [254, 243, 199],    // Amber 100
    badgeText: [146, 64, 14]     // Amber 800
  },
  patrol: {
    primary: [2, 132, 199],      // Sky 600
    secondary: [3, 105, 161],    // Sky 700
    tint: [240, 249, 255],       // Sky 50
    border: [186, 230, 253],     // Sky 200
    badgeBg: [224, 242, 254],    // Sky 100
    badgeText: [3, 105, 161]     // Sky 700
  },
  vehicle: {
    primary: [15, 118, 110],     // Teal 700
    secondary: [19, 78, 74],     // Teal 900
    tint: [240, 253, 250],       // Teal 50
    border: [153, 246, 228],     // Teal 200
    badgeBg: [204, 251, 241],    // Teal 100
    badgeText: [17, 94, 89]      // Teal 800
  }
};

function formatPdfSpeciesName(rawSpecies: string | undefined, lang: AppLanguage): string {
  const clean = (rawSpecies || '').trim();
  if (!clean) return '-';
  if (clean.toLowerCase().startsWith('lainnya (belum terdaftar)')) {
    return formatOtherOptionLabel(lang);
  }
  if (lang === 'en') {
    const overrides = getRuntimeSpeciesOverrides();
    if (overrides[clean] && overrides[clean].trim()) {
      return overrides[clean].trim();
    }
  }
  return clean;
}

/**
 * Format string options safely without unicode symbols that cause corrupted glyphs in standard jsPDF fonts
 */
const formatSafeCheck = (checked: boolean, label: string): string => {
  return `${checked ? '[X]' : '[  ]'} ${toAsciiPdfSafe(label)}`;
};

/**
 * Clean helpers for autoTable cells with strict TypeScript styling
 */
const labelCell = (content: string, colSpan = 1, width?: number): CellDef => ({
  content: toAsciiPdfSafe(sanitizeCorporateText(content || '')).replace(/:$/, ''),
  colSpan,
  styles: {
    fontStyle: 'bold',
    fillColor: [248, 250, 252],
    textColor: [51, 65, 85],
    ...(width ? { cellWidth: width } : {})
  }
});

const valueCell = (
  content: string,
  colSpan = 1,
  isBold = false,
  textColor?: [number, number, number]
): CellDef => ({
  content: content && content.trim().length > 0 ? toAsciiPdfSafe(sanitizeCorporateText(content)) : '-',
  colSpan,
  styles: {
    fontStyle: isBold ? 'bold' : 'normal',
    textColor: textColor || [15, 23, 42]
  }
});

/**
 * Helper to ensure vertical room before printing a block, adding a new page if necessary
 */
const ensureSpace = (doc: jsPDF, currentY: number, neededHeight: number, topMargin = 22): number => {
  if (currentY + neededHeight > 272) {
    doc.addPage();
    return topMargin;
  }
  return currentY;
};

/**
 * Draw official letterhead / Kop Surat PT Angkasa Pura Indonesia
 */
const drawOfficialHeader = (
  doc: jsPDF,
  title: string,
  docNumber: string,
  status: string,
  theme: ReportTheme,
  createdAt?: string,
  standardRef?: string,
  lang: AppLanguage = 'id'
): number => {
  const effectiveStdRef = (standardRef && standardRef.trim()) || getRuntimeAcuanRegulasi();
  const effectiveDivName = getRuntimeKopNamaDivisi();
  const pageWidth = doc.internal.pageSize.getWidth();
  const t = (key: string, params?: Record<string, string | number>) => translateStatic(lang, key, params);

  doc.setFillColor(0, 43, 102);
  doc.rect(0, 0, pageWidth, 2.0, 'F');
  doc.setFillColor(217, 119, 6);
  doc.rect(0, 2.0, pageWidth, 0.7, 'F');

  let y = 9.5;

  // 1. Draw Official Soekarno-Hatta International Airport Logo (Left)
  try {
    const logoUrl = getSoekarnoHattaLogoDataUrl();
    if (logoUrl) {
      doc.addImage(logoUrl, 'PNG', 14, y - 0.5, 44, 12.5);
    }
  } catch (e) {
    console.warn('Failed to draw Soekarno-Hatta logo:', e);
  }

  // 2. Draw Official WHU Crest Seal (Right)
  try {
    const sealUrl = getAirsideSafetySealDataUrl();
    if (sealUrl) {
      doc.addImage(sealUrl, 'PNG', pageWidth - 14 - 15, y - 1, 15, 15);
    }
  } catch (e) {
    console.warn('Failed to draw WHU seal:', e);
  }

  // 3. Central Formal Airport Institution Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(0, 43, 102); // PT Angkasa Pura Navy #002B66
  doc.text('PT ANGKASA PURA INDONESIA', pageWidth / 2, y + 2.5, { align: 'center' });

  y += 5.5;
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(51, 65, 85); // slate-700
  doc.text(effectiveDivName.toUpperCase(), pageWidth / 2, y, { align: 'center' });

  y += 4.5;
  doc.setFontSize(7.8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(theme.primary[0], theme.primary[1], theme.primary[2]);
  doc.text('WILDLIFE HAZARD MANAGEMENT UNIT (WHU)', pageWidth / 2, y, { align: 'center' });

  y += 3.8;
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(toAsciiPdfSafe(t('pdfDoc.opStdLine', { std: effectiveStdRef })), pageWidth / 2, y, { align: 'center' });

  y += 4.5;
  // 4. Document Title Banner Box
  doc.setFillColor(theme.tint[0], theme.tint[1], theme.tint[2]);
  doc.setDrawColor(theme.border[0], theme.border[1], theme.border[2]);
  doc.setLineWidth(0.4);
  const bannerWidth = 146;
  const bannerHeight = 7.5;
  doc.roundedRect((pageWidth - bannerWidth) / 2, y, bannerWidth, bannerHeight, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(theme.primary[0], theme.primary[1], theme.primary[2]);
  doc.text(toAsciiPdfSafe(title), pageWidth / 2, y + 5.2, { align: 'center' });

  y += bannerHeight + 3.2;

  // 5. Document Info Bar with Chronological Metadata
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);

  const createdStr = createdAt ? formatLocaleDateTime(createdAt, lang) : '';
  const printDateStr = formatLocaleShortDate(new Date(), lang);
  const metaSegments: string[] = [
    `${t('pdf.docNumberLabel')}: ${docNumber || '-'}`,
    createdStr && createdStr !== '-' ? `${t('pdf.reportTimeLabel')}: ${createdStr}` : '',
    `${t('pdf.printDateLabel')}: ${printDateStr}`,
    `${t('pdf.statusLabel')}: ${status || t('pdfDoc.recordedValid')}`
  ].filter(Boolean);

  const infoText = toAsciiPdfSafe(metaSegments.join('   |   '));
  doc.text(infoText, pageWidth / 2, y, { align: 'center' });

  y += 3.2;
  // 6. Decorative Dual Line
  doc.setDrawColor(theme.primary[0], theme.primary[1], theme.primary[2]);
  doc.setLineWidth(0.9);
  doc.line(14, y, pageWidth - 14, y);

  doc.setDrawColor(203, 213, 225); // slate-300
  doc.setLineWidth(0.25);
  doc.line(14, y + 1.2, pageWidth - 14, y + 1.2);

  return y + 5;
};

/**
 * Draw a clean section heading banner with an accent left strip
 */
const drawSectionBanner = (
  doc: jsPDF,
  currentY: number,
  title: string,
  theme: ReportTheme,
  minFollowHeight = 26
): number => {
  const y = ensureSpace(doc, currentY, minFollowHeight);
  const pageWidth = doc.internal.pageSize.getWidth();
  const bannerWidth = pageWidth - 28;
  const bannerHeight = 5.6;

  // Banner background
  doc.setFillColor(248, 250, 252); // slate-50
  doc.setDrawColor(226, 232, 240); // slate-200
  doc.setLineWidth(0.25);
  doc.rect(14, y, bannerWidth, bannerHeight, 'FD');

  // Left accent strip
  doc.setFillColor(theme.primary[0], theme.primary[1], theme.primary[2]);
  doc.rect(14, y, 2.5, bannerHeight, 'F');

  // Title text
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42); // slate-900
  doc.text(toAsciiPdfSafe(title), 19, y + 4);

  return y + bannerHeight + 2.5;
};

/**
 * Draw multi-line narrative card (for Kronologi, Catatan, Ringkasan)
 */
const drawNarrativeCard = (
  doc: jsPDF,
  startY: number,
  text: string,
  lang: AppLanguage = 'id'
): number => {
  const emptyPlaceholder = translateStatic(lang, 'pdfDoc.noNarrative');
  const content = text && text.trim().length > 0 ? toAsciiPdfSafe(sanitizeCorporateText(text.trim())) : emptyPlaceholder;

  autoTable(doc, {
    startY,
    theme: 'grid',
    body: [[content]],
    styles: {
      fontSize: 8.2,
      cellPadding: 3,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      overflow: 'linebreak'
    },
    columnStyles: {
      0: { fillColor: [255, 255, 255] }
    },
    margin: { top: 20, right: 14, bottom: lang === 'en' ? 21 : 18, left: 14 }
  });

  // @ts-expect-error autoTable attaches lastAutoTable
  return doc.lastAutoTable.finalY + 3.5;
};

/**
 * Draw "DAFTAR PUSTAKA" block containing ONLY the regulations selected on this report (dasarRujukan).
 * Uses raw ASCII-safe text (without sanitizeCorporateText) so official regulation numbers are preserved verbatim.
 */
const drawSelectedReferencesSection = (
  doc: jsPDF,
  startY: number,
  references: SelectedRegulationRef[] | undefined,
  theme: ReportTheme,
  tableMargin: { top: number; right: number; bottom: number; left: number },
  lang: AppLanguage = 'id'
): number => {
  if (!references || references.length === 0) return startY;
  const heading = lang === 'en' ? 'BIBLIOGRAPHY / REGULATORY REFERENCES' : 'DAFTAR PUSTAKA';
  let y = drawSectionBanner(doc, startY, heading, theme, 32);

  const headRow =
    lang === 'en'
      ? [['No', 'Official Title', 'Number / Edition / Year', 'Status & Source Link']]
      : [['No', 'Judul Resmi Regulasi', 'Nomor / Edisi / Tahun', 'Status & Tautan Sumber']];

  const bodyRows = references.map((ref, idx) => {
    const editionLine = [
      ref.nomor || '-',
      ref.edisiAmandemen ? `Edisi: ${ref.edisiAmandemen}` : '',
      ref.tahun ? `Tahun ${ref.tahun}` : ''
    ]
      .filter(Boolean)
      .join(' | ');
    const statusLine = [
      `Status: ${ref.status || 'Perlu dicek'}`,
      ref.tanggalVerifikasi ? `Diverifikasi: ${ref.tanggalVerifikasi.slice(0, 10)}` : 'Belum diverifikasi',
      ref.tautanSumberResmi ? ref.tautanSumberResmi : ''
    ]
      .filter(Boolean)
      .join('\n');

    return [
      toAsciiPdfSafe(String(idx + 1)),
      toAsciiPdfSafe(`${ref.judulResmi || '-'} (${ref.jenis || '-'})`),
      toAsciiPdfSafe(editionLine),
      toAsciiPdfSafe(statusLine)
    ];
  });

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    head: headRow,
    body: bodyRows,
    headStyles: {
      fillColor: theme.primary,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5
    },
    styles: {
      fontSize: 7.4,
      cellPadding: 2,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      overflow: 'linebreak'
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 64 },
      2: { cellWidth: 56 },
      3: { cellWidth: 52 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable attaches lastAutoTable
  return doc.lastAutoTable.finalY + 4;
};

/**
 * Draw formal 2-column sign-off / verification box (manual wet-ink signature space, without digital signature/QR)
 */
const drawSignatureBlock = async (
  doc: jsPDF,
  currentY: number,
  verifiedByTitle: string,
  verifiedByName: string,
  createdByTitle: string,
  createdByName: string,
  theme: ReportTheme,
  _docNumber: string,
  signatures?: ReportSignatures,
  lang: AppLanguage = 'id',
  options?: {
    sectionTitle?: string;
    emptyFallback?: string;
    verifiedByNip?: string;
    createdByNip?: string;
    supervisorStatusNote?: string;
  }
) => {
  const needed = options?.sectionTitle ? 54 : 46;
  let y = ensureSpace(doc, currentY, needed);
  if (options?.sectionTitle) {
    y = drawSectionBanner(doc, y, options.sectionTitle, theme, 48);
  }
  const t = (key: string) => translateStatic(lang, key);
  const allowBlankMode = options?.emptyFallback !== undefined;
  const blankText = options?.emptyFallback ?? '-';

  const pageWidth = doc.internal.pageSize.getWidth();
  const boxWidth = (pageWidth - 28 - 6) / 2;
  const boxHeight = 38;

  // ==========================================
  // Box 1: Verifikasi / Supervisor
  // ==========================================
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, y, boxWidth, boxHeight, 1.2, 1.2, 'FD');

  // Header Box 1
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, y, boxWidth, 6.5, 1.2, 1.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text(toAsciiPdfSafe(t('pdfDoc.verifiedByUpper')), 18, y + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 41, 59);
  doc.text(toAsciiPdfSafe(verifiedByTitle), 18, y + 10.5);

  if (options?.supervisorStatusNote) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(toAsciiPdfSafe(options.supervisorStatusNote), 18, y + 15.5, { maxWidth: boxWidth - 8 });
  }

  const supervisorSig = signatures?.supervisor;
  const supName = allowBlankMode
    ? ((supervisorSig?.signerName || verifiedByName || '').trim() || blankText)
    : (supervisorSig?.signerName || verifiedByName || 'RACHMADITYA');
  const supNipp = allowBlankMode
    ? ((supervisorSig?.signerNipp || options?.verifiedByNip || (supName !== blankText ? findExactPersonnelNip(supName) : '') || '').trim() || '-')
    : (supervisorSig?.signerNipp || lookupPersonnelNip(supName, 'supervisor'));

  // Supervisor Name & NIP (clean space for manual signature)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`( ${toAsciiPdfSafe(supName)} )`, 18, y + 29);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`NIP: ${toAsciiPdfSafe(supNipp)}`, 18, y + 33.5);

  // ==========================================
  // Box 2: Pelapor / Lead Investigator (POD)
  // ==========================================
  const box2X = 14 + boxWidth + 6;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(box2X, y, boxWidth, boxHeight, 1.2, 1.2, 'FD');

  // Header Box 2
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(box2X, y, boxWidth, 6.5, 1.2, 1.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(theme.primary[0], theme.primary[1], theme.primary[2]);
  doc.text(toAsciiPdfSafe(t('pdfDoc.reporterUpper')), box2X + 4, y + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 41, 59);
  doc.text(toAsciiPdfSafe(createdByTitle), box2X + 4, y + 10.5);

  const officerSig = signatures?.officer;
  const offName = allowBlankMode
    ? ((officerSig?.signerName || createdByName || '').trim() || blankText)
    : (officerSig?.signerName || createdByName || 'RIO WIJAYANTO');
  const offNipp = allowBlankMode
    ? ((officerSig?.signerNipp || options?.createdByNip || (offName !== blankText ? findExactPersonnelNip(offName) : '') || '').trim() || '-')
    : (officerSig?.signerNipp || lookupPersonnelNip(offName, 'officer'));

  // Officer Name & NIP (clean space for manual signature)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`( ${toAsciiPdfSafe(offName)} )`, box2X + 4, y + 29);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`NIP: ${toAsciiPdfSafe(offNipp)}`, box2X + 4, y + 33.5);
};

/**
 * Add running headers (on subsequent pages) and standardized footers to all pages
 */
const finalizeDocumentPages = (
  doc: jsPDF,
  docTitle: string,
  docNumber: string,
  lang: AppLanguage = 'id'
) => {
  // @ts-expect-error internal pages array
  const totalPages = doc.internal.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const t = (key: string, params?: Record<string, string | number>) => translateStatic(lang, key, params);

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    // Running Header on pages > 1
    if (i > 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(toAsciiPdfSafe(`PT ANGKASA PURA INDONESIA  |  ${docTitle}`), 14, 11);
      doc.text(
        toAsciiPdfSafe(`No. ${docNumber || '-'} (${t('common.pageShort', { page: i })})`),
        pageWidth - 14,
        11,
        { align: 'right' }
      );
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.line(14, 13, pageWidth - 14, 13);
    }

    // Official Running Footer on all pages
    const footerY = pageHeight - 11;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(14, footerY - 2, pageWidth - 14, footerY - 2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(toAsciiPdfSafe(formatOfficialFooter(lang)), 14, footerY + 2);
    if (lang === 'en') {
      doc.setFontSize(6.2);
      doc.text(toAsciiPdfSafe(t('common.freeTextOfficialNote')), 14, footerY + 5.2);
      doc.setFontSize(7.2);
    }
    doc.setFont('helvetica', 'bold');
    doc.text(
      toAsciiPdfSafe(t('common.pageXofY', { page: i, total: totalPages })),
      pageWidth - 14,
      footerY + 2,
      { align: 'right' }
    );
  }
};

/**
 * Draw up to 5 documentation photos and accompanying description
 */
const drawPhotoDocumentation = (
  doc: jsPDF,
  currentY: number,
  photos: string[] | undefined,
  keterangan: string | undefined,
  sectionTitle: string,
  theme: ReportTheme,
  lang: AppLanguage = 'id'
): number => {
  const validPhotos = (photos || []).filter((p) => typeof p === 'string' && p.trim().length > 0).slice(0, 5);
  const hasPhotos = validPhotos.length > 0;
  const hasKeterangan = !!(keterangan && keterangan.trim().length > 0);
  const t = (key: string, params?: Record<string, string | number>) => translateStatic(lang, key, params);

  if (!hasPhotos && !hasKeterangan) {
    return currentY;
  }

  // Draw Section Banner
  let y = drawSectionBanner(doc, currentY, sectionTitle, theme);

  // If keterangan is provided, render description card
  if (hasKeterangan) {
    autoTable(doc, {
      startY: y,
      theme: 'grid',
      body: [
        [
          labelCell(t('preview.photoCaptionLabel'), 1, 44),
          valueCell(keterangan.trim())
        ]
      ],
      styles: { fontSize: 8, cellPadding: 2.2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
      columnStyles: {
        0: { cellWidth: 44, fontStyle: 'bold', fillColor: [248, 250, 252] },
        1: { cellWidth: 138 }
      },
      margin: { top: 20, right: 14, bottom: lang === 'en' ? 21 : 18, left: 14 }
    });
    // @ts-expect-error autoTable adds lastAutoTable
    y = doc.lastAutoTable.finalY + 3.5;
  }

  // If photos exist, render the photo gallery cards
  if (hasPhotos) {
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 14;
    const availableWidth = pageWidth - (margin * 2); // 182mm
    const gap = 6;
    const colWidth = (availableWidth - gap) / 2; // 88mm
    const cardHeight = 56;
    const imgHeight = 47;

    for (let i = 0; i < validPhotos.length; i += 2) {
      y = ensureSpace(doc, y, cardHeight + 6);

      const p1 = validPhotos[i];
      const p2 = i + 1 < validPhotos.length ? validPhotos[i + 1] : null;

      // Draw Photo 1 Card
      const p1X = margin;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.roundedRect(p1X, y, colWidth, cardHeight, 1.5, 1.5, 'FD');

      try {
        doc.addImage(p1, 'JPEG', p1X + 1.5, y + 1.5, colWidth - 3, imgHeight, undefined, 'FAST');
      } catch {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.5);
        doc.setTextColor(148, 163, 184);
        doc.text(toAsciiPdfSafe(t('pdfDoc.photoPlaceholder')), p1X + (colWidth / 2), y + (imgHeight / 2), { align: 'center' });
      }

      // Caption bar 1
      doc.setFillColor(theme.tint[0], theme.tint[1], theme.tint[2]);
      doc.roundedRect(p1X + 1.5, y + imgHeight + 2, colWidth - 3, 4.5, 0.5, 0.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(theme.primary[0], theme.primary[1], theme.primary[2]);
      doc.text(toAsciiPdfSafe(t('pdfDoc.photoProofCaption', { index: i + 1 })), p1X + 3, y + imgHeight + 5.2);

      // Draw Photo 2 Card (if exists)
      if (p2) {
        const p2X = margin + colWidth + gap;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.3);
        doc.roundedRect(p2X, y, colWidth, cardHeight, 1.5, 1.5, 'FD');

        try {
          doc.addImage(p2, 'JPEG', p2X + 1.5, y + 1.5, colWidth - 3, imgHeight, undefined, 'FAST');
        } catch {
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(7.5);
          doc.setTextColor(148, 163, 184);
          doc.text(toAsciiPdfSafe(t('pdfDoc.photoPlaceholder')), p2X + (colWidth / 2), y + (imgHeight / 2), { align: 'center' });
        }

        // Caption bar 2
        doc.setFillColor(theme.tint[0], theme.tint[1], theme.tint[2]);
        doc.roundedRect(p2X + 1.5, y + imgHeight + 2, colWidth - 3, 4.5, 0.5, 0.5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(theme.primary[0], theme.primary[1], theme.primary[2]);
        doc.text(toAsciiPdfSafe(t('pdfDoc.photoProofCaption', { index: i + 2 })), p2X + 3, y + imgHeight + 5.2);
      }

      y += cardHeight + 3.5;
    }
  }

  return y + 2;
};

// ==========================================
// 1. EXPORT LAPORAN PATROLI / INSPEKSI (WOR)
// ==========================================
export const buildPatrolPDFDocument = async (
  report: PatrolReport,
  sequentialDocNumber?: string,
  createdAtOverride?: string,
  lang: AppLanguage = 'id',
  masterConfig?: DailyMasterConfig
): Promise<{ doc: jsPDF; docNumber: string }> => {
  const t = (key: string, params?: Record<string, string | number>) => translateStatic(lang, key, params);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const theme = THEMES.patrol;

  // Guard against stray language codes passed as 2nd arg & normalize WHU/PATROL -> WHU/WOR
  const rawSeq =
    sequentialDocNumber && !['id', 'en'].includes(sequentialDocNumber.trim().toLowerCase())
      ? sequentialDocNumber.trim()
      : (report.reportNumber || '').trim();
  const parsedDoc = parseExistingDocNumber(rawSeq);
  const docNumber =
    parsedDoc.isValid && parsedDoc.prefix === 'WHU/PATROL' && parsedDoc.year && parsedDoc.month && parsedDoc.seq !== undefined
      ? `WHU/WOR/${parsedDoc.year}/${parsedDoc.month}/${String(parsedDoc.seq).padStart(4, '0')}`
      : rawSeq || '-';

  const creationTime = createdAtOverride || report.createdAt;
  const tableMargin = { top: 20, right: 14, bottom: lang === 'en' ? 21 : 18, left: 14 };
  const indUnit = t('glossary.individualsUnit');

  const isValidated =
    report.reportStatusCode === 'VALIDATED' ||
    Boolean(report.validatedAt) ||
    Boolean(report.signatures?.supervisor?.signedAt);
  const headerStatusText =
    report.isDraft || report.reportStatusCode === 'DRAFT'
      ? getDomainLabel('reportStatus', 'DRAFT', lang)
      : isValidated
      ? t('pdfDoc.verifiedStatus')
      : t('pdfDoc.submittedStatus');

  // Header
  let y = drawOfficialHeader(
    doc,
    t('pdfDoc.worBannerTitle'),
    docNumber,
    headerStatusText,
    theme,
    creationTime,
    getRuntimeAcuanRegulasi(),
    lang
  );

  // I. DATA KEGIATAN
  y = drawSectionBanner(doc, y, t('preview.worSec1'), theme, 42);
  const podList = Array.isArray(report.pod) ? report.pod.map((p) => p.trim()).filter(Boolean) : [];
  const vehicleDisplay = report.kendaraanKode
    ? `${report.kendaraanKode}${report.kendaraanPlat ? ` (${report.kendaraanPlat})` : ''}`
    : '-';
  const shiftPeriodDisplay = [
    report.dinas ? getShiftDisplay(report.dinas, lang) : '-',
    report.periodePatroli ? `${t('pdfDoc.patrolPeriodShort')}: ${report.periodePatroli}` : ''
  ]
    .filter(Boolean)
    .join(' | ');
  const sumberMetarText = [
    report.sumberCuaca?.trim(),
    report.jamMetar?.trim() ? `METAR ${report.jamMetar.trim()}` : ''
  ]
    .filter(Boolean)
    .join(' * ');
  const windDirText = [
    report.arahAngin?.trim() || '-',
    report.variasiArahAngin?.trim() ? `(Var: ${report.variasiArahAngin.trim()})` : ''
  ]
    .filter(Boolean)
    .join(' ');

  const kegiatanData: RowInput[] = [
    [
      labelCell(t('excel.colDayDate')),
      valueCell(report.hariTanggal ? formatLocaleDate(report.hariTanggal, lang) : '-'),
      labelCell(t('excel.colPatrolTime')),
      valueCell(report.waktuPatroli ? formatLocaleTime(report.waktuPatroli, lang, true) : '-')
    ],
    [
      labelCell(t('excel.colPlatoon')),
      valueCell(report.pleton ? getDomainLabel('platoon', report.pleton, lang) : '-'),
      labelCell(t('glossary.patrolDuration')),
      valueCell(report.durasi ? formatDurationText(report.durasi, lang) : '-')
    ],
    [
      labelCell(t('excel.colShift')),
      valueCell(shiftPeriodDisplay),
      labelCell(t('pdfDoc.vehicleLabel')),
      valueCell(vehicleDisplay)
    ],
    [
      labelCell(t('glossary.pod')),
      valueCell(podList.length > 0 ? podList.join(', ') : '-', 3)
    ],
    [
      labelCell(t('excel.colOpsSituation')),
      valueCell(report.situasiOperasional?.trim() || '-', 3)
    ],
    [
      labelCell(t('glossary.weatherTemp')),
      valueCell(`${report.cuaca ? getDomainLabel('weather', report.cuaca, lang) : '-'} / ${report.suhu?.trim() || '-'}`),
      labelCell(t('pdfDoc.windDirLabel')),
      valueCell(windDirText)
    ],
    [
      labelCell(t('pdfDoc.windSpeedVisLabel')),
      valueCell(`${report.kecepatanAngin?.trim() || '-'} / ${report.visibilitas?.trim() || '-'}`),
      labelCell(t('pdfDoc.cloudPhenomLabel')),
      valueCell(`${report.awan?.trim() || '-'} / ${report.fenomenaCuaca?.trim() || '-'}`)
    ],
    [
      labelCell(t('pdfDoc.metarSourceLabel')),
      valueCell(sumberMetarText || '-', 3)
    ]
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    rowPageBreak: 'avoid',
    body: kegiatanData,
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 36 },
      1: { cellWidth: 55 },
      2: { cellWidth: 36 },
      3: { cellWidth: 55 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // II. RUTE PATROLI & GEOSPASIAL
  y = drawSectionBanner(doc, y, t('preview.worSec2'), theme, 28);
  const ruteZoneSummary =
    report.ruteZonaIds && report.ruteZonaIds.length > 0
      ? report.ruteZonaIds
          .slice()
          .sort((a, b) => a - b)
          .map((id) => formatZoneDisplayName(`Zona ${id}`, lang))
          .join(', ')
      : '-';

  const routeRows: RowInput[] = [
    [
      labelCell(t('excel.colRoute'), 1, 36),
      valueCell(report.rutePatroli, 3)
    ],
    [
      labelCell(t('pdfDoc.focusGrid')),
      valueCell(report.gridLocation || '-'),
      labelCell(t('pdfDoc.routeZonesLabel')),
      valueCell(ruteZoneSummary)
    ]
  ];

  if (report.coordinates) {
    const coords = report.coordinates;
    const isOk = coords.isWithinOperationalRadius;
    const statusText = isOk
      ? t('pdfDoc.radiusOkText', { km: coords.maxRadiusAllowedKm })
      : t('pdfDoc.radiusWarnText', {
          km: coords.maxRadiusAllowedKm,
          reason: coords.confirmedOutsideReason || t('pdfDoc.officerConfirmFallback')
        });

    routeRows.push([
      labelCell(t('pdfDoc.coordsLabel')),
      valueCell(`Lat: ${fmtDec(coords.latitude, 5, lang)}   |   Long: ${fmtDec(coords.longitude, 5, lang)}`),
      labelCell(t('pdfDoc.arpDistLabel')),
      valueCell(`${fmtDec(coords.distanceFromArpKm, 2, lang)} km (${coords.cardinalDirection || t('pdfDoc.airportSector')})`)
    ]);
    routeRows.push([
      labelCell(t('pdfDoc.radiusStatusLabel')),
      valueCell(statusText, 3, true, isOk ? [3, 105, 161] : [185, 28, 28])
    ]);
  }

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    rowPageBreak: 'avoid',
    body: routeRows,
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 36 },
      1: { cellWidth: 55 },
      2: { cellWidth: 36 },
      3: { cellWidth: 55 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // III. TEMUAN SATWA LIAR
  y = drawSectionBanner(doc, y, t('preview.worSec3'), theme, 32);
  const isLegacy = isLegacyPatrolReport(report);

  if (isLegacy) {
    const legacyTag = t('pdfDoc.legacyNoZoneTag');
    const satwaRows = (report.temuanSatwa || []).map((item, idx) => [
      `${idx + 1}`,
      toAsciiPdfSafe(formatPdfSpeciesName(item.spesies, lang)),
      `${item.jumlah} ${indUnit}`,
      toAsciiPdfSafe(`${legacyTag}${item.keterangan ? ` * ${item.keterangan}` : ''}`)
    ]);

    if (satwaRows.length === 0) {
      satwaRows.push(['-', toAsciiPdfSafe(t('pdfDoc.legacyNoneFound')), `0 ${indUnit}`, toAsciiPdfSafe(legacyTag)]);
    }

    autoTable(doc, {
      startY: y,
      theme: 'grid',
      rowPageBreak: 'avoid',
      head: [[
        toAsciiPdfSafe(t('preview.colNo')),
        toAsciiPdfSafe(t('glossary.species')),
        toAsciiPdfSafe(t('glossary.count')),
        toAsciiPdfSafe(t('pdfDoc.legacyHeadNotes'))
      ]],
      body: satwaRows,
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
        cellPadding: 2.2
      },
      bodyStyles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 70 },
        2: { cellWidth: 24, halign: 'center', fontStyle: 'bold' },
        3: { cellWidth: 78 }
      },
      margin: tableMargin
    });

    // @ts-expect-error autoTable adds lastAutoTable
    y = doc.lastAutoTable.finalY + 2;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(3, 105, 161);
    doc.text(
      toAsciiPdfSafe(
        t('pdfDoc.legacyTotalLabel', { count: formatLocaleNumber(report.totalPopulasiTeramati || 0, lang) })
      ),
      15,
      y + 2.5
    );
    y += 5.5;
  } else {
    const activeZones = resolveZonesForReport(report, getLocalZoneConfig().zones);
    const summaries = computeZoneSummaries(activeZones, report.zoneEntries || [], report.zoneFindings || []);
    const findings = report.zoneFindings || [];
    const speciesRecap = computeSpeciesCrossZoneRecap(activeZones, findings);
    const totalPop = computeTotalPopulasiFromFindings(findings);
    const distinctSpeciesCount = computeDistinctSpeciesCount(findings);
    const mismatch = checkPelumpuhanLethalMismatch(
      findings,
      report.selectiveLethal?.items || [],
      report.selectiveLethal?.totalLethal
    );

    const notObservedText = toAsciiPdfSafe(t('forms.zones.statusNotObservedBadge'));

    // 3.1-3.6 Tabel Ringkasan per Zona (Tidak diamati never shows 0)
    const zoneTableRows = summaries.map((s) => {
      const displayZoneArea = formatZoneDisplayName(s.zoneName, lang).replace(/^(Zona|Zone)\s+\d+\s*[—-]\s*/i, '');
      const statusText =
        s.status === 'tidak_diamati' && s.alasan
          ? `${formatZoneStatusLabel(s.status, lang)} (${getDomainLabel('zoneNotObservedReason', s.alasan, lang)})`
          : formatZoneStatusLabel(s.status, lang);
      const isNotObs = s.status === 'tidak_diamati';
      const isNotStarted = s.status === 'belum';
      return [
        `Z${s.zoneId}`,
        toAsciiPdfSafe(displayZoneArea),
        toAsciiPdfSafe(statusText),
        isNotObs || isNotStarted
          ? '-'
          : toAsciiPdfSafe(t('pdfDoc.zoneEffortValue', { minutes: s.durasiMenit, points: s.jumlahTitik })),
        isNotObs ? notObservedText : isNotStarted ? '-' : `${s.speciesCount}`,
        isNotObs ? notObservedText : isNotStarted ? '-' : `${s.totalEkor} ${indUnit}`
      ];
    });

    autoTable(doc, {
      startY: y,
      theme: 'grid',
      rowPageBreak: 'avoid',
      head: [[
        toAsciiPdfSafe(t('preview.colZone')),
        toAsciiPdfSafe(t('pdfDoc.zoneAreaCol')),
        toAsciiPdfSafe(t('glossary.observationStatus')),
        toAsciiPdfSafe(t('pdfDoc.obsEffortCol')),
        toAsciiPdfSafe(t('preview.colSpeciesCount')),
        toAsciiPdfSafe(t('pdfDoc.zoneTotalCol'))
      ]],
      body: zoneTableRows,
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
        cellPadding: 2
      },
      bodyStyles: { fontSize: 7.5, cellPadding: 1.8, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
      columnStyles: {
        0: { cellWidth: 12, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 46 },
        2: { cellWidth: 42 },
        3: { cellWidth: 30, halign: 'center' },
        4: { cellWidth: 24, halign: 'center' },
        5: { cellWidth: 28, halign: 'right', fontStyle: 'bold' }
      },
      margin: tableMargin
    });

    // @ts-expect-error autoTable adds lastAutoTable
    y = doc.lastAutoTable.finalY + 3;

    // Rincian Temuan per Zona, Sub-Area & Sisi
    if (findings.length > 0) {
      const detailRows = findings.map((f, idx) => [
        `${idx + 1}`,
        formatZoneDisplayName(`Zona ${f.zoneId}`, lang),
        toAsciiPdfSafe(f.subAreaNama || '-'),
        toAsciiPdfSafe(f.sisi || '-'),
        toAsciiPdfSafe(formatPdfSpeciesName(f.speciesNama, lang)),
        `${f.count} ${indUnit}`,
        toAsciiPdfSafe(
          [
            f.behavior ? getDomainLabel('observationBehavior', f.behavior, lang) : '',
            f.note
          ]
            .filter(Boolean)
            .join(' * ') || '-'
        )
      ]);

      autoTable(doc, {
        startY: y,
        theme: 'grid',
        rowPageBreak: 'avoid',
        head: [[
          toAsciiPdfSafe(t('preview.colNo')),
          toAsciiPdfSafe(t('preview.colZone')),
          toAsciiPdfSafe(t('excel.colSubArea')),
          toAsciiPdfSafe(t('pdfDoc.colSide')),
          toAsciiPdfSafe(t('preview.colSpecies')),
          toAsciiPdfSafe(t('glossary.count')),
          toAsciiPdfSafe(t('preview.colBehaviorNotes'))
        ]],
        body: detailRows,
        headStyles: {
          fillColor: [3, 105, 161],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 7.5,
          cellPadding: 1.8
        },
        bodyStyles: { fontSize: 7.5, cellPadding: 1.8, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
        columnStyles: {
          0: { cellWidth: 8, halign: 'center' },
          1: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
          2: { cellWidth: 26 },
          3: { cellWidth: 18, halign: 'center' },
          4: { cellWidth: 42 },
          5: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
          6: { cellWidth: 52 }
        },
        margin: tableMargin
      });

      // @ts-expect-error autoTable adds lastAutoTable
      y = doc.lastAutoTable.finalY + 3;
    }

    // 3.7 Rekap per Spesies Lintas Zona (descending by totalEkor)
    const recapRows =
      speciesRecap.length > 0
        ? speciesRecap.map((sp, idx) => [
            `${idx + 1}`,
            toAsciiPdfSafe(formatPdfSpeciesName(sp.speciesName, lang)),
            `${sp.totalEkor} ${indUnit}`,
            toAsciiPdfSafe(sp.zoneSpreadText)
          ])
        : [['-', toAsciiPdfSafe(t('pdfDoc.noneAllZones')), `0 ${indUnit}`, '-']];

    autoTable(doc, {
      startY: y,
      theme: 'grid',
      rowPageBreak: 'avoid',
      head: [[
        toAsciiPdfSafe(t('preview.colNo')),
        toAsciiPdfSafe(t('preview.colCrossZoneRecap')),
        toAsciiPdfSafe(t('preview.colTotal')),
        toAsciiPdfSafe(t('preview.colZoneSpread'))
      ]],
      body: recapRows,
      headStyles: {
        fillColor: [51, 65, 85],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
        cellPadding: 1.8
      },
      bodyStyles: { fontSize: 7.5, cellPadding: 1.8, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 72 },
        2: { cellWidth: 26, halign: 'center', fontStyle: 'bold' },
        3: { cellWidth: 74 }
      },
      margin: tableMargin
    });

    // @ts-expect-error autoTable adds lastAutoTable
    y = doc.lastAutoTable.finalY + 2;

    y = ensureSpace(doc, y, mismatch.hasMismatch ? 12 : 7);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(3, 105, 161);
    doc.text(
      toAsciiPdfSafe(
        t('pdfDoc.modernTotalPopSpeciesLabel', {
          count: formatLocaleNumber(totalPop, lang),
          speciesCount: formatLocaleNumber(distinctSpeciesCount, lang),
          version: report.zoneConfigVersion || 1
        })
      ),
      15,
      y + 2.5
    );
    y += 5.5;

    if (mismatch.hasMismatch) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(180, 83, 9);
      doc.text(
        toAsciiPdfSafe(
          t('pdfDoc.pelumpuhanMismatchNote', {
            species: mismatch.speciesNames.join(', '),
            zones: mismatch.zonesAffected.join(', ')
          })
        ),
        15,
        y + 1.5,
        { maxWidth: 180 }
      );
      y += 6;
    }
  }

  // IV. TINDAKAN PENGENDALIAN (reordered before Habitat Management)
  y = drawSectionBanner(doc, y, t('preview.worSec4'), theme, 32);
  const lethalText =
    report.selectiveLethal?.items && report.selectiveLethal.items.length > 0
      ? report.selectiveLethal.items
          .map((it) => {
            const zLoc = it.zoneId
              ? ` [${formatZoneDisplayName(`Zona ${it.zoneId}`, lang)}${it.subAreaNama ? ` - ${it.subAreaNama}` : ''}]`
              : '';
            const methodTxt = it.metode?.trim() ? ` | ${t('pdfDoc.methodPrefix')}: ${it.metode.trim()}` : '';
            return `* ${formatPdfSpeciesName(it.spesies, lang)}: ${it.jumlah} ${indUnit}${zLoc}${methodTxt}`;
          })
          .join('\n') +
        `\n${t('pdfDoc.lethalTotalParen', { count: report.selectiveLethal.totalLethal || 0 })}`
      : t('pdfDoc.lethalNone');

  const pengendalianRows: RowInput[] = [
    [
      labelCell(t('preview.ctrlNonLethalTitle'), 1, 44),
      valueCell(
        t('pdfDoc.nonLethalLines', {
          mobile: report.nonLethal?.mobileDispersal || '-',
          auditory: report.nonLethal?.auditoryDeterrent || '-',
          visual: report.nonLethal?.visualDeterrent || '-',
          flyway: report.nonLethal?.monitoringFlyway || '-'
        })
      )
    ],
    [
      labelCell(t('preview.ctrlSelectiveLethalTitle')),
      valueCell(lethalText)
    ]
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    rowPageBreak: 'avoid',
    body: pengendalianRows,
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 44 },
      1: { cellWidth: 138 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // V. PENGAWASAN HABITAT MANAGEMENT
  y = drawSectionBanner(doc, y, t('preview.worSec5'), theme, 32);
  const habitatRows: RowInput[] = [
    [labelCell(t('pdfDoc.habVegetation'), 1, 44), valueCell(report.kondisiVegetasi)],
    [labelCell(t('pdfDoc.habDrainage')), valueCell(report.kondisiDrainase)],
    [labelCell(t('pdfDoc.habAttractant')), valueCell(report.potensiAttractant)],
    [labelCell(t('pdfDoc.habManagement')), valueCell(report.habitatManagement)],
    [labelCell(t('pdfDoc.habAttention')), valueCell(report.areaPerhatian)]
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    rowPageBreak: 'avoid',
    body: habitatRows,
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 44 },
      1: { cellWidth: 138 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // VI. KESIMPULAN & VII. MITIGASI
  y = drawSectionBanner(doc, y, t('pdfDoc.conclusionAndMitigationTitle'), theme, 30);
  const kesimpulanText =
    report.kesimpulan && report.kesimpulan.map((k) => k.trim()).filter(Boolean).length > 0
      ? report.kesimpulan.map((k) => k.trim()).filter(Boolean).map((k, i) => `${i + 1}. ${k}`).join('\n')
      : '-';
  const mitigasiText =
    report.mitigasi && report.mitigasi.map((m) => m.trim()).filter(Boolean).length > 0
      ? report.mitigasi.map((m) => m.trim()).filter(Boolean).map((m, i) => `${i + 1}. ${m}`).join('\n')
      : '-';

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    rowPageBreak: 'avoid',
    body: [
      [labelCell(t('pdfDoc.shiftConclusion'), 1, 44), valueCell(kesimpulanText)],
      [labelCell(t('pdfDoc.mitigationPlan')), valueCell(mitigasiText)]
    ],
    styles: { fontSize: 8, cellPadding: 2.5, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 44 },
      1: { cellWidth: 138 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 5;

  if (report.aiGeneratedReport?.narrativeSummary) {
    y = drawSectionBanner(doc, y, 'VII-B. RINGKASAN NARATIF (WOR AI GENERATOR)', theme, 26);
    y = drawNarrativeCard(
      doc,
      y,
      `Status Kelengkapan: ${report.aiGeneratedReport.statusData} (${report.aiGeneratedReport.modelUsed})\n\n${report.aiGeneratedReport.narrativeSummary}`,
      lang
    );
  }

  if (report.revisionHistory && report.revisionHistory.length > 0) {
    y = drawSectionBanner(doc, y, `RIWAYAT REVISI RESMI (${report.revisionHistory.length})`, theme, 26);
    autoTable(doc, {
      startY: y,
      theme: 'grid',
      body: report.revisionHistory.map((rev) => [
        valueCell(`Rev-${rev.revisionNumber}`, 1, true),
        valueCell(formatLocaleDateTime(rev.revisedAt, lang)),
        valueCell(`${rev.revisedBy || '-'}${rev.revisedByRole ? ` (${rev.revisedByRole})` : ''}`),
        valueCell(rev.reason || '-')
      ]),
      styles: { fontSize: 7.5, cellPadding: 1.8, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
      margin: tableMargin
    });
    // @ts-expect-error autoTable adds lastAutoTable
    y = doc.lastAutoTable.finalY + 4;
  }

  // VIII. DOKUMENTASI FOTO & KETERANGAN
  y = drawPhotoDocumentation(
    doc,
    y,
    report.fotos,
    report.keteranganDokumentasi,
    t('pdfDoc.photoDocsTitleWor'),
    theme,
    lang
  );

  // IX. PENGESAHAN (Zero fake defaults; Dept Head from validation/masterConfig)
  const masterDeptHead = masterConfig?.personel?.find(
    (p) => p.aktif && /(department\s*head|dept\.?\s*head|kepala\s*departemen)/i.test(p.jabatan || '')
  );
  const resolvedDeptHeadName =
    report.validatedBy?.trim() ||
    report.signatures?.supervisor?.signerName?.trim() ||
    masterDeptHead?.nama?.trim() ||
    '';
  const resolvedDeptHeadNip =
    report.validatedByNip?.trim() ||
    report.signatures?.supervisor?.signerNipp?.trim() ||
    (resolvedDeptHeadName && masterDeptHead?.nama?.trim().toLowerCase() === resolvedDeptHeadName.toLowerCase()
      ? masterDeptHead.nik?.trim()
      : '') ||
    findExactPersonnelNip(resolvedDeptHeadName) ||
    '';

  const parsedPods = podList.map((entry) => parseNameAndNip(entry));
  const podNamesOnly = parsedPods.map((p) => p.name).filter(Boolean).join(' & ');
  const podNipsJoined = parsedPods
    .map((p) => {
      if (p.nip) return p.nip;
      const masterMatch = masterConfig?.personel?.find(
        (mp) => mp.nama.trim().toLowerCase() === p.name.trim().toLowerCase()
      );
      return masterMatch?.nik?.trim() || '';
    })
    .filter(Boolean)
    .join(' / ');

  const supervisorStatusNote = isValidated
    ? t('pdfDoc.validatedAtNote', {
        time: formatLocaleDateTime(report.validatedAt || report.signatures?.supervisor?.signedAt || '', lang)
      })
    : report.isDraft || report.reportStatusCode === 'DRAFT'
    ? t('pdfDoc.draftPendingSubmitNote')
    : t('pdfDoc.awaitingDeptHeadNote');

  await drawSignatureBlock(
    doc,
    y,
    t('glossary.deptHeadTitle'),
    resolvedDeptHeadName,
    t('preview.signPodRole'),
    podNamesOnly,
    theme,
    docNumber,
    report.signatures,
    lang,
    {
      sectionTitle: t('pdfDoc.worSignTitle'),
      emptyFallback: '-',
      verifiedByNip: resolvedDeptHeadNip,
      createdByNip: podNipsJoined,
      supervisorStatusNote
    }
  );

  finalizeDocumentPages(doc, t('pdfDoc.worBannerTitle'), docNumber, lang);
  return { doc, docNumber };
};

export const buildPatrolPdfFile = async (
  report: PatrolReport,
  sequentialDocNumber?: string,
  createdAtOverride?: string,
  lang: AppLanguage = 'id',
  masterConfig?: DailyMasterConfig
): Promise<File> => {
  const { doc, docNumber } = await buildPatrolPDFDocument(
    report,
    sequentialDocNumber,
    createdAtOverride,
    lang,
    masterConfig
  );
  const blob = doc.output('blob');
  const fileName = `${(docNumber || 'WHU_WOR').replace(/\//g, '_')}_WOR.pdf`;
  return new File([blob], fileName, { type: 'application/pdf' });
};

export const exportPatrolPDF = async (
  report: PatrolReport,
  sequentialDocNumber?: string,
  createdAtOverride?: string,
  lang: AppLanguage = 'id',
  masterConfig?: DailyMasterConfig
) => {
  const { doc, docNumber } = await buildPatrolPDFDocument(
    report,
    sequentialDocNumber,
    createdAtOverride,
    lang,
    masterConfig
  );
  doc.save(`${(docNumber || 'WHU_WOR').replace(/\//g, '_')}_WOR.pdf`);
};

// ==========================================
// 2. EXPORT LAPORAN WILDLIFE OCCURRENCE (WHR)
// ==========================================
export const buildOccurrencePdfDocument = async (
  report: OccurrenceReport,
  sequentialDocNumber?: string,
  createdAtOverride?: string,
  lang: AppLanguage = 'id'
) => {
  const t = (key: string, params?: Record<string, string | number>) => translateStatic(lang, key, params);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const theme = THEMES.occurrence;
  const docNumber = sequentialDocNumber || report.reportNumber;
  const creationTime = createdAtOverride || report.createdAt;
  const tableMargin = { top: 20, right: 14, bottom: lang === 'en' ? 21 : 18, left: 14 };
  const indUnit = t('glossary.individualsUnit');

  // Header
  let y = drawOfficialHeader(
    doc,
    t('pdfDoc.whrBannerTitle'),
    docNumber,
    getDomainLabel('occurrenceStatus', report.status, lang) || t('pdfDoc.recordedValid'),
    theme,
    creationTime,
    getRuntimeAcuanRegulasi(),
    lang
  );

  // I. DATA OCCURRENCE
  y = drawSectionBanner(doc, y, t('preview.whrSec1'), theme);
  const dataOcc: RowInput[] = [
    [
      labelCell(t('excel.colDayDate')),
      valueCell(formatLocaleDate(report.hariTanggal, lang)),
      labelCell(t('excel.colIncidentTime')),
      valueCell(formatLocaleTime(report.waktuKejadian, lang, true))
    ],
    [
      labelCell(t('excel.itemPlatoonShift')),
      valueCell(`${getDomainLabel('platoon', report.pleton, lang) || '-'} / ${getShiftDisplay(report.dinas, lang)}`),
      labelCell(t('glossary.pod')),
      valueCell(report.pod)
    ],
    [
      labelCell(t('excel.colLocation')),
      valueCell(`${report.lokasi || '-'}${report.gridLocation ? ` (${report.gridLocation})` : ''}`),
      labelCell(t('excel.colRwyArea')),
      valueCell(report.runwayTaxiwayArea)
    ],
    [
      labelCell(t('excel.colOccType')),
      valueCell(report.jenisOccurrence),
      labelCell('Referensi WOR'),
      valueCell(report.linkedWorNumber ? `${report.linkedWorNumber} (Obs != Hazard)` : '-')
    ]
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: dataOcc,
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 36 },
      1: { cellWidth: 55 },
      2: { cellWidth: 36 },
      3: { cellWidth: 55 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // II. KRONOLOGI KEJADIAN
  y = drawSectionBanner(doc, y, t('pdfDoc.whrSec2Title'), theme);
  y = drawNarrativeCard(doc, y, report.kronologi, lang);

  // III. IDENTIFIKASI SATWA & IV. KONDISI OPERASIONAL
  y = drawSectionBanner(doc, y, t('pdfDoc.whrSec3Title'), theme);
  const ksCode = resolveCanonicalCode('animalCondition', report.kondisiSatwa).code;
  const kondisiSatwaText = [
    formatSafeCheck(ksCode === 'ALIVE', t('glossary.alive')),
    formatSafeCheck(ksCode === 'DEAD', t('glossary.dead')),
    formatSafeCheck(ksCode === 'INJURED', t('glossary.injured')),
    formatSafeCheck(ksCode === 'UNIDENTIFIED', t('glossary.notIdentified'))
  ].join('    ');

  const satwaOperasional: RowInput[] = [
    [
      labelCell(t('glossary.species')),
      valueCell(formatPdfSpeciesName(report.jenisSatwa, lang)),
      labelCell(t('glossary.count')),
      valueCell(`${report.jumlahSatwa || 0} ${indUnit}`)
    ],
    [
      labelCell(t('glossary.animalCondition')),
      valueCell(kondisiSatwaText, 3)
    ],
    [
      labelCell(t('excel.colMovement')),
      valueCell(report.aktivitasPergerakan, 3)
    ],
    [
      labelCell(t('glossary.weatherTemp')),
      valueCell(`${getDomainLabel('weather', report.cuaca, lang) || '-'} / ${report.suhu || '-'}`),
      labelCell(t('glossary.visibility')),
      valueCell(report.visibility)
    ],
    [
      labelCell(t('excel.colRwyCond')),
      valueCell(report.kondisiRunwayTaxiway),
      labelCell(t('excel.colTraffic')),
      valueCell(report.aktivitasPergerakanPesawat)
    ]
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: satwaOperasional,
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 36 },
      1: { cellWidth: 55 },
      2: { cellWidth: 36 },
      3: { cellWidth: 55 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // V. POTENSI HAZARD & VI. TINDAKAN
  y = drawSectionBanner(doc, y, t('pdfDoc.whrSec4Title'), theme);
  const hazardTindakan: RowInput[] = [
    [
      labelCell(t('excel.colHazard'), 1, 42),
      valueCell(report.jenisPotensiHazard)
    ],
    [
      labelCell(t('excel.colImpactOps')),
      valueCell(report.potensiDampakOperasi)
    ],
    [
      labelCell(t('pdfDoc.whrDispersalLabel')),
      valueCell(
        t('pdfDoc.whrDispersalLines', {
          monitoring: report.tindakan?.deteksiMonitoring || '-',
          mobile: report.tindakan?.mobileDispersal || '-',
          deterrent: report.tindakan?.auditoryVisualDeterrent || '-',
          coord: report.tindakan?.koordinasi || '-'
        })
      )
    ]
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: hazardTindakan,
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 42 },
      1: { cellWidth: 140 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // VII. HASIL PENANGANAN & STATUS
  y = drawSectionBanner(doc, y, t('pdfDoc.whrSec5Title'), theme);
  const stCode = resolveCanonicalCode('occurrenceStatus', report.status).code;
  const statusCheck = [
    formatSafeCheck(stCode === 'COMPLETED', t('glossary.completed')),
    formatSafeCheck(stCode === 'UNDER_MONITORING', t('glossary.underMonitoring')),
    formatSafeCheck(stCode === 'FOLLOW_UP_REQUIRED', t('glossary.followUpRequired'))
  ].join('     ');

  const recoText =
    report.rekomendasiMitigasi && report.rekomendasiMitigasi.length > 0
      ? report.rekomendasiMitigasi.map((r, i) => `${i + 1}. ${r}`).join('\n')
      : '-';

  const hasilRows: RowInput[] = [
    [
      labelCell(t('pdfDoc.whrOutcomeLabel'), 1, 42),
      valueCell(report.hasilPenanganan)
    ],
    [
      labelCell(t('glossary.reportStatus')),
      valueCell(statusCheck, 1, true, theme.primary)
    ],
    [
      labelCell(t('excel.colRecMitigation')),
      valueCell(recoText)
    ],
    [
      labelCell(t('excel.colDocs')),
      valueCell(
        t('pdfDoc.whrPhotoVideoLine', {
          attached: report.fotoVideoAda
            ? `[X] ${t('forms.shared.yesAda')}`
            : `[  ] ${t('forms.shared.noTidak')}`,
          notes: report.keteranganDokumentasi || '-'
        })
      )
    ]
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: hasilRows,
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 42 },
      1: { cellWidth: 140 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 5;

  // VII-B. ANALISIS 9 FAKTOR BAHAYA & MATRIKS RISIKO WHMP
  const hf = report.hazardFactors;
  if (hf || report.riskAssessment || report.operationalExposure) {
    y = drawSectionBanner(doc, y, 'III-B. ANALISIS 9 FAKTOR BAHAYA & MATRIKS RISIKO WHMP', theme, 32);
    const factorRows: RowInput[] = [
      [labelCell('1. Konsentrasi Satwa', 1, 46), valueCell(hf?.birdWildlifeConcentration || '-')],
      [labelCell('2. Interaksi Jalur Terbang'), valueCell(hf?.flightPathInteraction || '-')],
      [labelCell('3. Eksposur Runway & Taxiway'), valueCell(hf?.runwayTaxiwayExposure || '-')],
      [labelCell('4. Habitat Attractants'), valueCell(hf?.habitatAttractants || '-')],
      [labelCell('5. Aktivitas Makan/Bertengger'), valueCell(hf?.feedingRoostingActivity || '-')],
      [labelCell('6. Aktivitas Bersarang'), valueCell(hf?.nestingActivity || '-')],
      [labelCell('7. Pengaruh Musim/Lingkungan'), valueCell(hf?.seasonalEnvironmentalInfluence || '-')],
      [labelCell('8. Drainase, Sampah, Vegetasi'), valueCell(hf?.drainageWasteVegetation || '-')],
      [labelCell('9. Kelemahan Pengendalian'), valueCell(hf?.controlFailureWeakness || '-')],
      [
        labelCell('Inherent Risk (WHMP)'),
        valueCell(
          report.riskAssessment?.inherentLikelihood && report.riskAssessment?.inherentSeverity
            ? `${report.riskAssessment.inherentLikelihood}${report.riskAssessment.inherentSeverity} (Skor ${report.riskAssessment.inherentScore || 0} - ${report.riskAssessment.inherentTier || '-'})`
            : 'INSUFFICIENT DATA',
          1,
          true
        )
      ],
      [
        labelCell('Residual Risk (WHMP)'),
        valueCell(
          report.riskAssessment?.residualLikelihood && report.riskAssessment?.residualSeverity
            ? `${report.riskAssessment.residualLikelihood}${report.riskAssessment.residualSeverity} (Skor ${report.riskAssessment.residualScore || 0} - ${report.riskAssessment.residualTier || '-'})`
            : 'INSUFFICIENT DATA',
          1,
          true,
          theme.primary
        )
      ],
      [
        labelCell('Verifikasi Efektivitas'),
        valueCell(
          report.riskAssessment?.mitigationEffectivenessVerified
            ? `Terverifikasi: ${report.riskAssessment.mitigationEffectivenessEvidence || '-'}`
            : `Belum terverifikasi${report.riskAssessment?.downgradeBlockedReason ? ` (${report.riskAssessment.downgradeBlockedReason})` : ''}`
        )
      ],
      [
        labelCell('Eksposur 8 Zona'),
        valueCell(
          `RWY: ${report.operationalExposure?.runway || 'INSUFFICIENT DATA'} | Strip: ${report.operationalExposure?.runwayStrip || 'INSUFFICIENT DATA'} | TWY: ${report.operationalExposure?.taxiway || 'INSUFFICIENT DATA'} | Apron: ${report.operationalExposure?.apron || 'INSUFFICIENT DATA'} | App/Dep: ${report.operationalExposure?.approachDeparturePath || 'INSUFFICIENT DATA'} | OLS: ${report.operationalExposure?.obstacleLimitationSurface || 'INSUFFICIENT DATA'}`
        )
      ]
    ];
    autoTable(doc, {
      startY: y,
      theme: 'grid',
      body: factorRows,
      styles: { fontSize: 7.7, cellPadding: 1.9, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
      columnStyles: { 0: { cellWidth: 46 }, 1: { cellWidth: 136 } },
      margin: tableMargin
    });
    // @ts-expect-error autoTable adds lastAutoTable
    y = doc.lastAutoTable.finalY + 3.5;
  }

  if (report.mitigationPlan && report.mitigationPlan.length > 0) {
    y = drawSectionBanner(doc, y, 'VIII. RENCANA PENGENDALIAN 3 HORIZON & EVALUASI MONITORING', theme, 28);
    autoTable(doc, {
      startY: y,
      theme: 'grid',
      head: [['Horizon', 'Tindakan Pengendalian', 'Lokasi', 'PIC', 'Target', 'Status']],
      body: report.mitigationPlan.map((m) => [
        toAsciiPdfSafe(sanitizeCorporateText(m.horizon)),
        toAsciiPdfSafe(sanitizeCorporateText(m.action)),
        toAsciiPdfSafe(sanitizeCorporateText(m.location || '-')),
        toAsciiPdfSafe(sanitizeCorporateText(m.pic || '-')),
        toAsciiPdfSafe(sanitizeCorporateText(m.targetDate || '-')),
        toAsciiPdfSafe(sanitizeCorporateText(m.status))
      ]),
      headStyles: { fillColor: theme.primary, textColor: [255, 255, 255], fontSize: 7.5 },
      styles: { fontSize: 7.5, cellPadding: 1.8, textColor: [15, 23, 42] },
      margin: tableMargin
    });
    // @ts-expect-error autoTable adds lastAutoTable
    y = doc.lastAutoTable.finalY + 3.5;
  }

  if (report.monitoringPlan || report.conclusionAndRecommendations) {
    autoTable(doc, {
      startY: y,
      theme: 'grid',
      body: [
        [labelCell('Rencana Monitoring', 1, 46), valueCell(report.monitoringPlan || '-')],
        [labelCell('Kesimpulan & Rekomendasi', 1, 46), valueCell(report.conclusionAndRecommendations || '-')]
      ],
      styles: { fontSize: 7.8, cellPadding: 2, textColor: [15, 23, 42] },
      columnStyles: { 0: { cellWidth: 46 }, 1: { cellWidth: 136 } },
      margin: tableMargin
    });
    // @ts-expect-error autoTable adds lastAutoTable
    y = doc.lastAutoTable.finalY + 3.5;
  }

  if (report.aiGeneratedReport?.sections) {
    y = drawSectionBanner(doc, y, 'NASKAH ANALISIS RESMI (WHR AI GENERATOR)', theme, 26);
    y = drawNarrativeCard(
      doc,
      y,
      [
        `Status Data: ${report.aiGeneratedReport.statusData} (${report.aiGeneratedReport.modelUsed})`,
        `Ringkasan Eksekutif: ${report.aiGeneratedReport.sections.ringkasanEksekutif || '-'}`,
        `Evaluasi Risiko: ${report.aiGeneratedReport.sections.evaluasiRisiko || '-'}`,
        `Kesimpulan & Rekomendasi: ${report.aiGeneratedReport.sections.kesimpulanRekomendasi || '-'}`
      ].join('\n\n'),
      lang
    );
  }

  if (report.revisionHistory && report.revisionHistory.length > 0) {
    y = drawSectionBanner(doc, y, `RIWAYAT REVISI RESMI (${report.revisionHistory.length})`, theme, 26);
    autoTable(doc, {
      startY: y,
      theme: 'grid',
      body: report.revisionHistory.map((rev) => [
        valueCell(`Rev-${rev.revisionNumber}`, 1, true),
        valueCell(formatLocaleDateTime(rev.revisedAt, lang)),
        valueCell(rev.revisedBy || '-'),
        valueCell(rev.reason || '-')
      ]),
      styles: { fontSize: 7.5, cellPadding: 1.8, textColor: [15, 23, 42] },
      margin: tableMargin
    });
    // @ts-expect-error autoTable adds lastAutoTable
    y = doc.lastAutoTable.finalY + 4;
  }

  // IX. DOKUMENTASI FOTO BUKTI OCCURRENCE
  y = drawPhotoDocumentation(
    doc,
    y,
    report.fotos,
    report.keteranganDokumentasi,
    t('pdfDoc.photoDocsTitleWhr'),
    theme,
    lang
  );

  // DAFTAR PUSTAKA (hanya rujukan yang dipilih pada laporan WHR ini)
  y = drawSelectedReferencesSection(doc, y, report.dasarRujukan, theme, tableMargin, lang);

  // Signatures
  await drawSignatureBlock(
    doc,
    y,
    t('glossary.deptHeadTitle'),
    'RACHMADITYA',
    t('preview.signPodRole'),
    report.pod || t('history.unitDefaultOfficer'),
    theme,
    docNumber,
    report.signatures,
    lang
  );

  finalizeDocumentPages(doc, t('pdfDoc.whrBannerTitle'), docNumber, lang);
  return { doc, docNumber };
};

export const buildOccurrencePdfFile = async (
  report: OccurrenceReport,
  sequentialDocNumber?: string,
  createdAtOverride?: string,
  lang: AppLanguage = 'id'
): Promise<File> => {
  const { doc, docNumber } = await buildOccurrencePdfDocument(
    report,
    sequentialDocNumber,
    createdAtOverride,
    lang
  );
  const blob = doc.output('blob');
  const fileName = `${(docNumber || 'WHU_WHR').replace(/\//g, '_')}_WHR.pdf`;
  return new File([blob], fileName, { type: 'application/pdf' });
};

export const exportOccurrencePDF = async (
  report: OccurrenceReport,
  sequentialDocNumber?: string,
  createdAtOverride?: string,
  lang: AppLanguage = 'id'
) => {
  const { doc, docNumber } = await buildOccurrencePdfDocument(
    report,
    sequentialDocNumber,
    createdAtOverride,
    lang
  );
  doc.save(`${(docNumber || 'WHU_WHR').replace(/\//g, '_')}_WHR.pdf`);
};

// ==========================================
// 3. EXPORT LAPORAN WILDLIFE STRIKE (WSR)
// ==========================================
export const buildStrikePdfDocument = async (
  report: WildlifeStrikeReport,
  sequentialDocNumber?: string,
  createdAtOverride?: string,
  lang: AppLanguage = 'id'
) => {
  const t = (key: string, params?: Record<string, string | number>) => translateStatic(lang, key, params);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const theme = THEMES.strike;
  const docNumber = sequentialDocNumber || report.reportNumber;
  const creationTime = createdAtOverride || report.createdAt;
  const tableMargin = { top: 20, right: 14, bottom: lang === 'en' ? 21 : 18, left: 14 };
  const indUnit = t('glossary.individualsUnit');

  // Official Letterhead
  let y = drawOfficialHeader(
    doc,
    t('pdfDoc.wsrBannerTitle'),
    docNumber,
    getDomainLabel('strikeStatus', report.statusLaporan, lang) || 'Final Report',
    theme,
    creationTime,
    getRuntimeAcuanRegulasi(),
    lang
  );

  // I. DATA KEJADIAN
  y = drawSectionBanner(doc, y, t('pdfDoc.wsrSec1Title'), theme);
  const dataKejadian: RowInput[] = [
    [
      labelCell(t('excel.colDayDate')),
      valueCell(formatLocaleDate(report.hariTanggal, lang)),
      labelCell(t('excel.colIncidentTime')),
      valueCell(formatLocaleTime(report.waktuKejadian, lang, true))
    ],
    [
      labelCell(t('excel.itemPlatoonShift')),
      valueCell(`${getDomainLabel('platoon', report.pleton, lang) || '-'} / ${getShiftDisplay(report.dinas, lang)}`),
      labelCell(t('glossary.pod')),
      valueCell(report.pod)
    ],
    [
      labelCell(t('excel.colLocation')),
      valueCell(`${report.lokasi || '-'}${report.gridLocation ? ` (${report.gridLocation})` : ''}`),
      labelCell(t('excel.colRwyTwy')),
      valueCell(report.runwayTaxiway)
    ],
    [
      labelCell(t('excel.colInfoSource')),
      valueCell(
        `[ ${getDomainLabel('sourceInfo', report.sumberInformasi || 'ATC', lang)} ]${
          report.sumberInformasiLainnya ? ` - ${report.sumberInformasiLainnya}` : ''
        }`
      ),
      labelCell('Klasifikasi & Tautan'),
      valueCell(
        `${report.incidentClassification || 'Reported Wildlife Strike'} | WOR: ${report.linkedWorNumber || '-'} | WHR: ${report.linkedWhrNumber || '-'}`
      )
    ],
    [
      labelCell('Terima / Investigasi'),
      valueCell(`${report.waktuPenerimaanLaporan || '-'} / ${report.waktuInvestigasi || '-'}`),
      labelCell('CCTV & Cuaca'),
      valueCell(`${report.cctvInfo || '-'} | ${report.weatherCondition || '-'}`)
    ]
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: dataKejadian,
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 36 },
      1: { cellWidth: 55 },
      2: { cellWidth: 36 },
      3: { cellWidth: 55 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // II. DATA PESAWAT
  y = drawSectionBanner(doc, y, t('pdfDoc.wsrSec2Title'), theme);
  const dataPesawat: RowInput[] = [
    [
      labelCell(t('preview.wsrAirlineLabel')),
      valueCell(report.operatorAirline),
      labelCell(t('preview.wsrFlightNoLabel')),
      valueCell(report.flightNumber)
    ],
    [
      labelCell(t('preview.wsrAircraftTypeLabel')),
      valueCell(report.aircraftType),
      labelCell(t('preview.wsrRegLabel')),
      valueCell(report.registration)
    ],
    [
      labelCell(t('preview.wsrOrigDestLabel')),
      valueCell(`${report.origin || '-'} / ${report.destination || '-'}`),
      labelCell(t('preview.wsrAircraftPosLabel')),
      valueCell(report.posisiPesawat)
    ]
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: dataPesawat,
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 36 },
      1: { cellWidth: 55 },
      2: { cellWidth: 36 },
      3: { cellWidth: 55 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // III. DATA WILDLIFE
  y = drawSectionBanner(doc, y, t('pdfDoc.wsrSec3Title'), theme);
  const idCode = resolveCanonicalCode('identification', report.identifikasi).code;
  const identifikasiBadges = [
    formatSafeCheck(idCode === 'IDENTIFIED', t('glossary.identified')),
    formatSafeCheck(idCode === 'NOT_IDENTIFIED', t('glossary.notIdentified'))
  ].join('         ');

  const kwCode = resolveCanonicalCode('animalCondition', report.kondisiWildlife).code;
  const kondisiBadges = [
    formatSafeCheck(kwCode === 'ALIVE', t('glossary.alive')),
    formatSafeCheck(kwCode === 'DEAD', t('glossary.dead')),
    formatSafeCheck(kwCode === 'INJURED', t('glossary.injured')),
    formatSafeCheck(kwCode === 'CARCASS', t('glossary.carcassRemains')),
    formatSafeCheck(kwCode === 'NOT_FOUND', t('glossary.notFound'))
  ].join('   ');

  const dataWildlife: RowInput[] = [
    [
      labelCell(t('glossary.species')),
      valueCell(formatPdfSpeciesName(report.jenisWildlife, lang)),
      labelCell(t('pdfDoc.wsrCountHitLabel')),
      valueCell(`${report.jumlahWildlife || 1} ${indUnit}`)
    ],
    [
      labelCell(t('pdfDoc.wsrIdentStatusLabel')),
      valueCell(identifikasiBadges, 3)
    ],
    [
      labelCell(t('glossary.animalCondition')),
      valueCell(kondisiBadges, 3)
    ]
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: dataWildlife,
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 36 },
      1: { cellWidth: 55 },
      2: { cellWidth: 36 },
      3: { cellWidth: 55 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // IV. KRONOLOGI WILDLIFE STRIKE
  y = drawSectionBanner(doc, y, t('pdfDoc.wsrSec4Title'), theme);
  y = drawNarrativeCard(doc, y, report.kronologiStrike, lang);

  // Flight Phase & Impacted Area Table
  const fpCode = resolveCanonicalCode('flightPhase', report.fasePenerbangan).code;
  const flightPhaseText = [
    formatSafeCheck(fpCode === 'TAKE_OFF_ROLL', 'Take-off roll'),
    formatSafeCheck(fpCode === 'INITIAL_CLIMB', 'Initial climb'),
    formatSafeCheck(fpCode === 'APPROACH', 'Approach'),
    formatSafeCheck(fpCode === 'LANDING_ROLL', 'Landing roll'),
    formatSafeCheck(fpCode === 'TAXI', 'Taxi'),
    formatSafeCheck(fpCode === 'OTHER', getDomainLabel('flightPhase', 'OTHER', lang))
  ].join('    ');

  const strikeDetails: RowInput[] = [
    [
      labelCell(t('pdfDoc.wsrFlightPhaseLabel'), 1, 44),
      valueCell(flightPhaseText)
    ],
    [
      labelCell(t('pdfDoc.wsrImpactedPartLabel')),
      valueCell(report.bagianPesawatTerdampak || '-', 1, true, theme.primary)
    ]
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: strikeDetails,
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 44 },
      1: { cellWidth: 138 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // V. DAMPAK TERHADAP PESAWAT
  y = drawSectionBanner(doc, y, t('pdfDoc.wsrSec5Title'), theme);
  const resolvedDamageCategory = resolveStrikeDamageCategory(report);
  const ikCode = resolveCanonicalCode('damageIndication', report.indikasiKerusakan).code;
  const indikasiBadges = [
    formatSafeCheck(ikCode === 'NONE', t('glossary.noDamage')),
    formatSafeCheck(ikCode === 'DAMAGE', t('glossary.damage')),
    formatSafeCheck(ikCode === 'UNKNOWN', t('glossary.unknown'))
  ].join('         ');

  const confirmationSummary =
    resolvedDamageCategory !== 'Damage Unknown'
      ? [
          report.damageConfirmationSource || '-',
          report.damageConfirmationDate ? `Tgl: ${report.damageConfirmationDate}` : '',
          report.damageConfirmationNote ? `Ref: ${report.damageConfirmationNote}` : ''
        ]
          .filter(Boolean)
          .join(' | ')
      : 'Belum terkonfirmasi (Damage Unknown)';

  const dampakRows: RowInput[] = [
    [
      labelCell('Kategori Kerusakan', 1, 44),
      valueCell(`${resolvedDamageCategory}   (${indikasiBadges})`, 1, true)
    ],
    [
      labelCell('Konfirmasi Kerusakan'),
      valueCell(confirmationSummary)
    ],
    [
      labelCell(t('preview.wsrDamagePartLabel')),
      valueCell(report.bagianKerusakan)
    ],
    [
      labelCell(t('preview.wsrFlightImpactLabel')),
      valueCell(report.dampakPenerbangan)
    ],
    [
      labelCell(t('pdfDoc.wsrTechNotesLabel')),
      valueCell(report.keteranganDampak)
    ]
  ];

  if (report.damageAuditHistory && report.damageAuditHistory.length > 0) {
    const auditLines = report.damageAuditHistory
      .slice(0, 5)
      .map((a) => `${formatLocaleDateTime(a.changedAt, lang)} | ${a.oldValue} -> ${a.newValue} | ${a.changedByName} (${a.changedByRole}): ${a.reason}`)
      .join('\n');
    dampakRows.push([
      labelCell('Riwayat Audit Status'),
      valueCell(auditLines)
    ]);
  }

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: dampakRows,
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 44 },
      1: { cellWidth: 138 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // VI. TINDAKAN UNIT WHU
  y = drawSectionBanner(doc, y, t('pdfDoc.wsrSec6Title'), theme);
  const act = report.tindakanUnit;
  const tindakanItems: RowInput[] = [
    [labelCell(t('preview.wsrAct1'), 1, 44), valueCell(act?.penerimaanInformasi)],
    [labelCell(t('preview.wsrAct2')), valueCell(act?.verifikasiLokasi)],
    [labelCell(t('preview.wsrAct3')), valueCell(act?.pengumpulanEvidence)],
    [labelCell(t('preview.wsrAct4')), valueCell(act?.pengamananPembersihan)],
    [labelCell(t('preview.wsrAct5')), valueCell(act?.dispersalPengendalian)],
    [labelCell(t('preview.wsrAct6')), valueCell(act?.koordinasi)],
    [labelCell(t('preview.wsrAct7')), valueCell(act?.dokumentasi)]
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: tindakanItems,
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 44 },
      1: { cellWidth: 138 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // VII. HASIL INVESTIGASI AWAL
  y = drawSectionBanner(doc, y, t('pdfDoc.wsrSec7Title'), theme);
  const inv = report.investigasiAwal;
  const invRows: RowInput[] = [
    [labelCell(t('glossary.species'), 1, 44), valueCell(inv?.spesies)],
    [labelCell(t('preview.wsrHotspotLabel')), valueCell(inv?.lokasiHotspot)],
    [labelCell(t('preview.wsrHabitatCondLabel')), valueCell(inv?.kondisiHabitat)],
    [labelCell(t('preview.wsrAttractantLabel')), valueCell(inv?.potensiAttractant)],
    [labelCell(t('preview.wsrFlywayLabel')), valueCell(inv?.polaFlyway)],
    [labelCell(t('preview.wsrCauseLabel')), valueCell(inv?.indikasiPenyebab)]
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: invRows,
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 44 },
      1: { cellWidth: 138 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // VIII. MITIGASI & TINDAK LANJUT
  y = drawSectionBanner(doc, y, t('pdfDoc.wsrSec8Title'), theme);
  const mitigasiText =
    report.mitigasi && report.mitigasi.length > 0
      ? report.mitigasi.map((m, i) => `${i + 1}. ${m}`).join('\n')
      : '-';

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: [
      [labelCell(t('pdfDoc.wsrMitigationPointsLabel'), 1, 44), valueCell(mitigasiText)],
      [labelCell(t('pdfDoc.wsrExtraRecLabel')), valueCell(report.rekomendasi)]
    ],
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 44 },
      1: { cellWidth: 138 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // IX. DOKUMENTASI / EVIDENCE & X. STATUS LAPORAN
  y = drawSectionBanner(doc, y, t('pdfDoc.wsrSec9Title'), theme);
  const ev = report.evidence;
  const evidenceChecks = [
    formatSafeCheck(!!ev?.fotoSatwaCarcass, t('pdfDoc.wsrEvPhotoCarcass')),
    formatSafeCheck(!!ev?.fotoLokasi, t('pdfDoc.wsrEvPhotoLocation')),
    formatSafeCheck(!!ev?.fotoKerusakan, t('pdfDoc.wsrEvPhotoDamage')),
    formatSafeCheck(!!ev?.video, t('pdfDoc.wsrEvVideo'))
  ].join('     ');

  const slCode = resolveCanonicalCode('strikeStatus', report.statusLaporan).code;
  const statusReportCheck = [
    formatSafeCheck(slCode === 'INITIAL', 'Initial Report'),
    formatSafeCheck(slCode === 'PRELIMINARY', 'Preliminary Report'),
    formatSafeCheck(slCode === 'FINAL', 'Final Report')
  ].join('         ');

  const evidenceStatusRows: RowInput[] = [
    [
      labelCell(t('pdfDoc.wsrPhysicalDocsLabel'), 1, 44),
      valueCell(evidenceChecks)
    ],
    [
      labelCell(t('pdfDoc.wsrEvidenceNotesLabel')),
      valueCell(ev?.evidenceLain)
    ],
    [
      labelCell(t('glossary.reportStatus')),
      valueCell(statusReportCheck, 1, true, theme.primary)
    ],
    [
      labelCell(t('glossary.followUp')),
      valueCell(
        t('pdfDoc.wsrFollowUpLine', {
          flag: report.tindakLanjut ? t('pdfDoc.wsrFollowUpNeededCheck') : t('pdfDoc.wsrFollowUpDoneCheck'),
          notes: report.keteranganStatus || '-'
        })
      )
    ]
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: evidenceStatusRows,
    styles: { fontSize: 8, cellPadding: 2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 44 },
      1: { cellWidth: 138 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 5;

  // VIII-B. IDENTIFIKASI BIOLOGIS, KERUSAKAN KOMPONEN, CHAIN OF CUSTODY & CAPA
  if (
    report.wildlifeDetails ||
    report.chronologyBySource ||
    report.damagedComponents ||
    (report.evidenceRegister && report.evidenceRegister.length > 0) ||
    (report.capaActions && report.capaActions.length > 0)
  ) {
    y = drawSectionBanner(doc, y, 'VIII-B. BIOLOGIS, KOMPONEN, CHAIN OF CUSTODY & CAPA', theme, 30);
    const bioAndCompRows: RowInput[] = [
      [
        labelCell('Certainty & Nama Ilmiah', 1, 46),
        valueCell(
          `${report.wildlifeDetails?.certaintyStatus || 'Unidentified'} | ${report.wildlifeDetails?.scientificName || '-'} | Metode: ${report.wildlifeDetails?.identificationMethod || '-'}`
        )
      ],
      [
        labelCell('DNA & Sampel Lab'),
        valueCell(
          `DNA: ${report.wildlifeDetails?.dnaAnalysisStatus || '-'} (${report.wildlifeDetails?.laboratoryName || '-'}) | Kondisi Sampel: ${report.wildlifeDetails?.sampleCondition || '-'}`
        )
      ],
      [
        labelCell('Status Dampak Ops & Ref'),
        valueCell(
          `${report.operationalImpactStatus || 'Unknown'} | Inspection Ref: ${report.engineeringInspectionRef || '-'} | Delay: ${report.operationalDelayMinutes ?? 0} mnt | Cancelled: ${report.operationalCancelled ? 'Ya' : 'Tidak'}`
        )
      ],
      [
        labelCell('Komponen Pesawat'),
        valueCell(
          `Engine: ${report.damagedComponents?.engineIngestion || '-'} | Windshield: ${report.damagedComponents?.windshield || '-'} | Radome: ${report.damagedComponents?.radome || '-'} | Wing/Fuselage: ${report.damagedComponents?.wingFuselage || '-'} | Gear: ${report.damagedComponents?.landingGear || '-'}`
        )
      ],
      [
        labelCell('Kronologi Per Sumber'),
        valueCell(
          `Pilot: ${report.chronologyBySource?.pilot || '-'} | ATC: ${report.chronologyBySource?.atc || '-'} | GH: ${report.chronologyBySource?.groundHandling || '-'} | Eng: ${report.chronologyBySource?.engineering || '-'}`
        )
      ],
      [
        labelCell('Root Cause & Kontrol'),
        valueCell(
          `${report.investigationAnalysis?.rootCause || report.investigasiAwal?.indikasiPenyebab || '-'} | Kontrol: ${report.investigationAnalysis?.controlEffectiveness || '-'}`
        )
      ]
    ];

    autoTable(doc, {
      startY: y,
      theme: 'grid',
      body: bioAndCompRows,
      styles: { fontSize: 7.7, cellPadding: 1.9, textColor: [15, 23, 42] },
      columnStyles: { 0: { cellWidth: 46 }, 1: { cellWidth: 136 } },
      margin: tableMargin
    });
    // @ts-expect-error autoTable adds lastAutoTable
    y = doc.lastAutoTable.finalY + 3.5;

    if (report.evidenceRegister && report.evidenceRegister.length > 0) {
      autoTable(doc, {
        startY: y,
        theme: 'grid',
        head: [['Sample No', 'Jenis Evidence', 'Waktu/Lokasi', 'Pengumpul', 'Lab / Handover', 'Hasil']],
        body: report.evidenceRegister.map((ev) => [
          toAsciiPdfSafe(sanitizeCorporateText(ev.sampleNumber)),
          toAsciiPdfSafe(sanitizeCorporateText(ev.evidenceType)),
          toAsciiPdfSafe(sanitizeCorporateText(`${ev.collectionTime || '-'} @ ${ev.collectionLocation || '-'}`)),
          toAsciiPdfSafe(sanitizeCorporateText(ev.collectorName || '-')),
          toAsciiPdfSafe(sanitizeCorporateText(`${ev.handoverInfo || '-'} -> ${ev.receivingLab || '-'}`)),
          toAsciiPdfSafe(sanitizeCorporateText(ev.examResult || '-'))
        ]),
        headStyles: { fillColor: theme.primary, textColor: [255, 255, 255], fontSize: 7.4 },
        styles: { fontSize: 7.4, cellPadding: 1.7, textColor: [15, 23, 42] },
        margin: tableMargin
      });
      // @ts-expect-error autoTable adds lastAutoTable
      y = doc.lastAutoTable.finalY + 3.5;
    }

    if (report.capaActions && report.capaActions.length > 0) {
      autoTable(doc, {
        startY: y,
        theme: 'grid',
        head: [['Tipe CAPA', 'Horizon', 'Uraian Tindakan', 'PIC', 'Target', 'Status']],
        body: report.capaActions.map((c) => [
          toAsciiPdfSafe(c.actionType),
          toAsciiPdfSafe(c.horizon),
          toAsciiPdfSafe(sanitizeCorporateText(c.description)),
          toAsciiPdfSafe(sanitizeCorporateText(c.pic || '-')),
          toAsciiPdfSafe(sanitizeCorporateText(c.targetDate || '-')),
          toAsciiPdfSafe(sanitizeCorporateText(c.status))
        ]),
        headStyles: { fillColor: theme.secondary, textColor: [255, 255, 255], fontSize: 7.4 },
        styles: { fontSize: 7.4, cellPadding: 1.7, textColor: [15, 23, 42] },
        margin: tableMargin
      });
      // @ts-expect-error autoTable adds lastAutoTable
      y = doc.lastAutoTable.finalY + 3.5;
    }
  }

  if (report.aiGeneratedReport?.sections) {
    y = drawSectionBanner(doc, y, 'NASKAH INVESTIGASI RESMI (WSR AI GENERATOR)', theme, 26);
    y = drawNarrativeCard(
      doc,
      y,
      [
        `Status Data: ${report.aiGeneratedReport.statusData} (${report.aiGeneratedReport.modelUsed})`,
        `Ringkasan Insiden: ${report.aiGeneratedReport.sections.ringkasanInsiden || '-'}`,
        `Evaluasi Kerusakan & Dampak: ${report.aiGeneratedReport.sections.evaluasiKerusakanDampak || '-'}`,
        `Kesimpulan & Rekomendasi: ${report.aiGeneratedReport.sections.kesimpulanRekomendasi || '-'}`
      ].join('\n\n'),
      lang
    );
  }

  if (report.revisionHistory && report.revisionHistory.length > 0) {
    y = drawSectionBanner(doc, y, `RIWAYAT REVISI RESMI (${report.revisionHistory.length})`, theme, 26);
    autoTable(doc, {
      startY: y,
      theme: 'grid',
      body: report.revisionHistory.map((rev) => [
        valueCell(`Rev-${rev.revisionNumber}`, 1, true),
        valueCell(formatLocaleDateTime(rev.revisedAt, lang)),
        valueCell(rev.revisedBy || '-'),
        valueCell(rev.reason || '-')
      ]),
      styles: { fontSize: 7.5, cellPadding: 1.8, textColor: [15, 23, 42] },
      margin: tableMargin
    });
    // @ts-expect-error autoTable adds lastAutoTable
    y = doc.lastAutoTable.finalY + 4;
  }

  // IX.B BUKTI FOTO INVESTIGASI STRIKE
  y = drawPhotoDocumentation(
    doc,
    y,
    report.fotos,
    report.keteranganDokumentasi,
    t('pdfDoc.photoDocsTitleWsr'),
    theme,
    lang
  );

  // DAFTAR PUSTAKA (hanya rujukan yang dipilih pada laporan WSR ini)
  y = drawSelectedReferencesSection(doc, y, report.dasarRujukan, theme, tableMargin, lang);

  // Signatures
  await drawSignatureBlock(
    doc,
    y,
    t('glossary.deptHeadTitle'),
    'RACHMADITYA',
    t('preview.signLeadInvestigator'),
    report.pod || t('history.unitDefaultOfficer'),
    theme,
    docNumber,
    report.signatures,
    lang
  );

  finalizeDocumentPages(doc, t('pdfDoc.wsrBannerTitle'), docNumber, lang);
  return { doc, docNumber };
};

export const buildStrikePdfFile = async (
  report: WildlifeStrikeReport,
  sequentialDocNumber?: string,
  createdAtOverride?: string,
  lang: AppLanguage = 'id'
): Promise<File> => {
  const { doc, docNumber } = await buildStrikePdfDocument(
    report,
    sequentialDocNumber,
    createdAtOverride,
    lang
  );
  const blob = doc.output('blob');
  const fileName = `${(docNumber || 'WHU_WSR').replace(/\//g, '_')}_WSR.pdf`;
  return new File([blob], fileName, { type: 'application/pdf' });
};

export const exportStrikePDF = async (
  report: WildlifeStrikeReport,
  sequentialDocNumber?: string,
  createdAtOverride?: string,
  lang: AppLanguage = 'id'
) => {
  const { doc, docNumber } = await buildStrikePdfDocument(
    report,
    sequentialDocNumber,
    createdAtOverride,
    lang
  );
  doc.save(`${(docNumber || 'WHU_WSR').replace(/\//g, '_')}_WSR.pdf`);
};

/**
 * Format status cell for vehicle inspection tables with crisp badge colors
 */
const statusBadgeCell = (status: string, lang: AppLanguage = 'id'): CellDef => {
  const translated = getDomainLabel('checkItemStatus', status, lang);
  const s = (translated || status || '').trim();
  const code = resolveCanonicalCode('checkItemStatus', status).code;
  const lower = s.toLowerCase();

  let textColor: [number, number, number] = [15, 23, 42];
  let fillColor: [number, number, number] = [248, 250, 252];

  if (
    code === 'DAMAGED_MISSING' ||
    lower.includes('rusak') ||
    lower.includes('bocor') ||
    lower.includes('tidak') ||
    lower.includes('habis') ||
    lower.includes('mati') ||
    lower.includes('damaged') ||
    lower.includes('inoperable') ||
    lower.includes('missing')
  ) {
    textColor = [185, 28, 28];   // Red 700
    fillColor = [254, 242, 242]; // Red 50
  } else if (
    code === 'LOW_ATTENTION' ||
    lower.includes('kurang') ||
    lower.includes('perhatian') ||
    lower.includes('kotor') ||
    lower.includes('catatan') ||
    lower.includes('tipis') ||
    lower.includes('low') ||
    lower.includes('attention')
  ) {
    textColor = [180, 83, 9];   // Amber 700
    fillColor = [255, 251, 235]; // Amber 50
  } else if (
    code === 'GOOD' ||
    lower.includes('baik') ||
    lower.includes('normal') ||
    lower.includes('lengkap') ||
    lower.includes('siap') ||
    lower.includes('good')
  ) {
    textColor = [4, 120, 87];   // Emerald 700
    fillColor = [236, 253, 245]; // Emerald 50
  }

  return {
    content: toAsciiPdfSafe(s) || '-',
    styles: {
      fontStyle: 'bold',
      textColor,
      fillColor,
      halign: 'center'
    }
  };
};

/**
 * Internal builder for Vehicle Check & Shift Handover PDF (PT Angkasa Pura Indonesia Official Format)
 */
export const buildVehiclePdfDocument = (
  report: VehicleCheckReport,
  sequentialDocNumber?: string,
  createdAtOverride?: string,
  lang: AppLanguage = 'id'
): { doc: jsPDF; fileName: string } => {
  const t = (key: string, params?: Record<string, string | number>) => translateStatic(lang, key, params);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const theme = THEMES.vehicle;
  const docNumber = sequentialDocNumber || report.reportNumber || 'WHU/VEH/DRAFT';
  const creationTime = createdAtOverride || report.createdAt;
  const tableMargin = { top: 20, right: 14, bottom: lang === 'en' ? 21 : 18, left: 14 };
  const evalResult = evaluateVehicleServiceability(report);
  const effectiveServiceability = evalResult.status;
  const localizedServiceability = getDomainLabel('vehicleServiceability', effectiveServiceability, lang);
  const revSuffix = report.revisionNumber && report.revisionNumber > 0 ? ` (Rev-${report.revisionNumber})` : '';

  // Header & Title
  let y = drawOfficialHeader(
    doc,
    `${t('preview.vehTitle')}${revSuffix}`,
    docNumber,
    localizedServiceability,
    theme,
    creationTime,
    getRuntimeAcuanRegulasi(),
    lang
  );

  // Meta bar (Hari/Tanggal, Jam Pengecekan [single WIB], Dinas, Pleton)
  y = drawSectionBanner(doc, y, t('pdfDoc.vehMetaBannerTitle'), theme);
  const singleWibTime = formatVehicleTimeSingleWib(report.waktuPengecekan);
  const metaRows: RowInput[] = [
    [
      labelCell(t('excel.colDayDate')),
      valueCell(formatLocaleDate(report.hariTanggal || report.tanggal || '', lang)),
      labelCell(t('excel.colCheckTime')),
      valueCell(singleWibTime)
    ],
    [
      labelCell(t('preview.vehShiftOps')),
      valueCell(getShiftDisplay(report.dinas, lang), 1, true, theme.primary),
      labelCell(t('preview.vehPlatoon')),
      valueCell(getDomainLabel('platoon', report.pleton, lang), 1, true)
    ]
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: metaRows,
    styles: {
      fontSize: 8,
      cellPadding: 1.8,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2
    },
    columnStyles: {
      0: { cellWidth: 42, fontStyle: 'bold', fillColor: [248, 250, 252] },
      1: { cellWidth: 50 },
      2: { cellWidth: 42, fontStyle: 'bold', fillColor: [248, 250, 252] },
      3: { cellWidth: 48 }
    },
    margin: tableMargin
  });

  // @ts-expect-error autoTable attaches lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // Section 1: Identitas Armada Kendaraan
  y = drawSectionBanner(doc, y, t('pdfDoc.vehSec1Title'), theme);
  const srvCode = resolveCanonicalCode('vehicleServiceability', effectiveServiceability).code;
  const isOk = srvCode === 'SERVICEABLE' && evalResult.allFindings.length === 0;
  const isWarn = srvCode === 'SERVICEABLE' && evalResult.allFindings.length > 0;
  const odoFormatted =
    report.odometerKM !== null && report.odometerKM !== undefined && Number.isFinite(Number(report.odometerKM))
      ? `${formatLocaleNumber(Number(report.odometerKM), lang)} KM`
      : '-';

  const fleetRows: RowInput[] = [
    [
      labelCell(t('preview.vehFleetNo')),
      valueCell(report.nomorLambung || '-', 1, true, theme.primary),
      labelCell(t('preview.vehPlateNo')),
      valueCell(report.platNomor || '-', 1, true)
    ],
    [
      labelCell(t('preview.vehModel')),
      valueCell((report.merkModel || '').trim() || '-'),
      labelCell(t('preview.vehOdometer')),
      valueCell(odoFormatted, 1, true)
    ],
    [
      labelCell(t('preview.vehFuel')),
      valueCell(formatFuelDisplay(report), 1, true),
      labelCell(t('preview.vehServiceability')),
      {
        content: toAsciiPdfSafe(localizedServiceability),
        styles: {
          fontStyle: 'bold',
          halign: 'center',
          textColor: isOk ? [4, 120, 87] : isWarn ? [180, 83, 9] : [185, 28, 28],
          fillColor: isOk ? [209, 250, 229] : isWarn ? [254, 243, 199] : [254, 226, 226]
        }
      }
    ]
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: fleetRows,
    styles: { fontSize: 8, cellPadding: 1.8, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 42, fontStyle: 'bold', fillColor: [248, 250, 252] },
      1: { cellWidth: 50 },
      2: { cellWidth: 42, fontStyle: 'bold', fillColor: [248, 250, 252] },
      3: { cellWidth: 48 }
    },
    margin: tableMargin
  });
  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // Section 2: Kelayakan Kendaraan (10 item dengan status & keterangan)
  y = drawSectionBanner(doc, y, t('pdfDoc.vehSec2Title'), theme);
  const ketMap = report.itemKeterangan || {};
  const kelayakanRows: RowInput[] = VEHICLE_KELAYAKAN_ITEMS.map((def, idx) => [
    { content: String(idx + 1), styles: { halign: 'center' as const, textColor: [100, 116, 139] } },
    labelCell(def.label + (def.isCritical ? ' *' : '')),
    statusBadgeCell(String(report[def.key] || ''), lang),
    valueCell(String(ketMap[def.key] || '').trim() || '-')
  ]);

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    head: [[
      { content: 'No', styles: { halign: 'center' } },
      'Item Pemeriksaan Kelayakan (* Kritis)',
      { content: 'Status', styles: { halign: 'center' } },
      'Keterangan'
    ]],
    body: kelayakanRows,
    headStyles: { fillColor: [241, 245, 249], textColor: [30, 41, 59], fontStyle: 'bold', fontSize: 7.6 },
    styles: { fontSize: 7.6, cellPadding: 1.6, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 10 },
      1: { cellWidth: 68, fontStyle: 'bold' },
      2: { cellWidth: 32 },
      3: { cellWidth: 72 }
    },
    margin: tableMargin
  });
  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // Section 3: Inventaris & Perlengkapan Airside (11 item termasuk sisa amunisi flare)
  y = drawSectionBanner(doc, y, t('pdfDoc.vehSec3Title'), theme);
  const ammoText =
    report.amunisiFlareButir !== null && report.amunisiFlareButir !== undefined
      ? `${formatLocaleNumber(Number(report.amunisiFlareButir), lang)} butir`
      : '-';
  const mutedColor: [number, number, number] = [100, 116, 139];
  const subtleBg: [number, number, number] = [248, 250, 252];
  const inventarisRows: RowInput[] = [
    ...VEHICLE_INVENTARIS_ITEMS.slice(0, 4).map((def, idx) => [
      { content: String(idx + 1), styles: { halign: 'center' as const, textColor: mutedColor } },
      labelCell(def.label + (def.isCritical ? ' *' : '')),
      statusBadgeCell(String(report[def.key] || ''), lang),
      valueCell(String(ketMap[def.key] || '').trim() || '-')
    ]),
    [
      { content: '5', styles: { halign: 'center' as const, textColor: mutedColor } },
      labelCell('Sisa amunisi flare (butir)'),
      { content: toAsciiPdfSafe(ammoText), styles: { halign: 'center' as const, fontStyle: 'bold' as const, fillColor: subtleBg } },
      valueCell(String(ketMap.amunisiFlareButir || '').trim() || '-')
    ],
    ...VEHICLE_INVENTARIS_ITEMS.slice(4).map((def, idx) => [
      { content: String(idx + 6), styles: { halign: 'center' as const, textColor: mutedColor } },
      labelCell(def.label + (def.isCritical ? ' *' : '')),
      statusBadgeCell(String(report[def.key] || ''), lang),
      valueCell(String(ketMap[def.key] || '').trim() || '-')
    ])
  ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    head: [[
      { content: 'No', styles: { halign: 'center' } },
      'Item Inventaris & Peralatan (* Kritis)',
      { content: 'Status / Jumlah', styles: { halign: 'center' } },
      'Keterangan'
    ]],
    body: inventarisRows,
    headStyles: { fillColor: [241, 245, 249], textColor: [30, 41, 59], fontStyle: 'bold', fontSize: 7.6 },
    styles: { fontSize: 7.6, cellPadding: 1.6, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 10 },
      1: { cellWidth: 68, fontStyle: 'bold' },
      2: { cellWidth: 32 },
      3: { cellWidth: 72 }
    },
    margin: tableMargin
  });
  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 3.5;

  // Section 4: Catatan Kerusakan & Serah Terima (tanpa frasa "lengkap dan prima" bila ada temuan)
  const warnings = computeVehicleWarnings(report, []);
  const autoNotes = buildAutoVehicleNotes(report, warnings);

  y = drawSectionBanner(doc, y, t('pdfDoc.vehSec4Title'), theme);
  const remarksRows: RowInput[] = [
    [
      labelCell(t('pdfDoc.vehDamageNotesLabel')),
      valueCell((report.catatanKerusakanKendala || '').trim() || autoNotes.defaultDamageNote)
    ],
    [
      labelCell(t('pdfDoc.vehHandoverNotesLabel')),
      valueCell((report.catatanSerahTerima || '').trim() || autoNotes.defaultHandoverNote)
    ]
  ];

  if (report.revisionHistory && report.revisionHistory.length > 0) {
    const revSummary = report.revisionHistory
      .map((rev) => `Rev-${rev.revisionNumber} (${rev.revisedBy}): ${rev.reason}`)
      .join('\n');
    remarksRows.push([labelCell('Riwayat Revisi Final'), valueCell(revSummary)]);
  }

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: remarksRows,
    styles: { fontSize: 7.8, cellPadding: 2, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: 'bold', fillColor: [248, 250, 252] },
      1: { cellWidth: 136 }
    },
    margin: tableMargin
  });
  // @ts-expect-error autoTable adds lastAutoTable
  y = doc.lastAutoTable.finalY + 4;

  // Section 5: Dokumentasi Foto Armada & Peralatan
  y = drawPhotoDocumentation(
    doc,
    y,
    report.fotos,
    report.keteranganDokumentasi,
    t('pdfDoc.vehSec5Title'),
    theme,
    lang
  );

  // Ensure sufficient vertical space for signatures
  y = ensureSpace(doc, y, 44);

  // Section 6: 3-Column Handover Sign-Off
  const pageWidth = doc.internal.pageSize.getWidth();
  const boxWidth = (pageWidth - 28 - 8) / 3;
  const boxHeight = 38;

  // Box 1: Menyerahkan
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, y, boxWidth, boxHeight, 1.2, 1.2, 'FD');
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, y, boxWidth, 6, 1.2, 1.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  doc.text(toAsciiPdfSafe(t('pdfDoc.vehHandingOverUpper')), 16, y + 4.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text(toAsciiPdfSafe(t('preview.vehHandingOverSub')), 16, y + 9.5);

  const offSig = report.signatures?.officer;
  const offName = offSig?.signerName || report.petugasMenyerahkan || '-';
  const offNipp = offSig?.signerNipp || (offName !== '-' ? lookupPersonnelNip(offName, 'officer') : '-');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`( ${toAsciiPdfSafe(offName)} )`, 16, y + 27.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text(`NIP: ${toAsciiPdfSafe(offNipp)}`, 16, y + 32);

  // Box 2: Menerima
  const box2X = 14 + boxWidth + 4;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(box2X, y, boxWidth, boxHeight, 1.2, 1.2, 'FD');
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(box2X, y, boxWidth, 6, 1.2, 1.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(theme.primary[0], theme.primary[1], theme.primary[2]);
  doc.text(toAsciiPdfSafe(t('pdfDoc.vehReceivingUpper')), box2X + 2, y + 4.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text(toAsciiPdfSafe(t('preview.vehReceivingSub')), box2X + 2, y + 9.5);

  const recSig = report.signatures?.receiver;
  const recName = recSig?.signerName || report.petugasMenerima || '-';
  const recNipp = recSig?.signerNipp || (recName !== '-' ? lookupPersonnelNip(recName, 'receiver') : '-');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`( ${toAsciiPdfSafe(recName)} )`, box2X + 2, y + 27.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text(`NIP: ${toAsciiPdfSafe(recNipp)}`, box2X + 2, y + 32);

  // Box 3: Mengetahui / Supervisor / Duty Lead
  const box3X = box2X + boxWidth + 4;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(box3X, y, boxWidth, boxHeight, 1.2, 1.2, 'FD');
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(box3X, y, boxWidth, 6, 1.2, 1.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  doc.text(toAsciiPdfSafe(t('pdfDoc.vehVerifyingUpper')), box3X + 2, y + 4.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text(toAsciiPdfSafe(t('preview.vehVerifierSub')), box3X + 2, y + 9.5);

  const supSig = report.signatures?.supervisor;
  const supName = supSig?.signerName || report.supervisorLead || '-';
  const supNipp = supSig?.signerNipp || (supName !== '-' ? lookupPersonnelNip(supName, 'supervisor') : '-');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`( ${toAsciiPdfSafe(supName)} )`, box3X + 2, y + 27.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text(`NIP: ${toAsciiPdfSafe(supNipp)}`, box3X + 2, y + 32);

  finalizeDocumentPages(doc, t('pdfDoc.vehRunningTitle'), docNumber, lang);
  const fileName = `${docNumber.replace(/\//g, '_')}_${t('pdfDoc.vehFileSuffix')}.pdf`;
  return { doc, fileName };
};

export const buildVehiclePdfFile = (
  report: VehicleCheckReport,
  sequentialDocNumber?: string,
  createdAtOverride?: string,
  lang: AppLanguage = 'id'
): File => {
  const { doc, fileName } = buildVehiclePdfDocument(report, sequentialDocNumber, createdAtOverride, lang);
  const blob = doc.output('blob');
  return new File([blob], fileName, { type: 'application/pdf' });
};

/**
 * PDF Exporter for Vehicle Check & Shift Handover Report (PT Angkasa Pura Indonesia Official Format)
 */
export const exportVehiclePDF = async (
  report: VehicleCheckReport,
  sequentialDocNumber?: string,
  createdAtOverride?: string,
  lang: AppLanguage = 'id'
) => {
  const { doc, fileName } = buildVehiclePdfDocument(report, sequentialDocNumber, createdAtOverride, lang);
  doc.save(fileName);
};
