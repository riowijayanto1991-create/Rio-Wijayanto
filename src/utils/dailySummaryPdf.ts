import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  OccurrenceReport,
  PatrolReport,
  VehicleCheckReport,
  WildlifeStrikeReport
} from '../types';
import { getAirsideSafetySealDataUrl, getSoekarnoHattaLogoDataUrl } from './airportAssets';
import {
  computeTotalPopulasiFromFindings,
  computeZoneSummaries,
  resolveZonesForReport
} from './patrolZoneCalculator';
import { getLocalZoneConfig } from '../services/firestoreService';
import type { AppLanguage } from '../i18n/types';
import { getRuntimeSpeciesOverrides, translateStatic } from '../i18n/translator';
import { formatOtherOptionLabel, formatZoneDisplayName, resolveCanonicalCode } from '../i18n/domainCodes';
import { formatLocaleDateTime, formatLocaleNumber } from './i18nFormat';
import { toAsciiPdfSafe } from './corporatePdfReport';
import { formatOfficialFooter, getRuntimeKopNamaDivisi } from './corporateTextRules';

export type DailyReportType = 'patrol' | 'occurrence' | 'strike' | 'vehicle';

export interface DailySummaryReportItem {
  type: DailyReportType;
  id: string;
  number: string;
  date: string;
  dateIso: string;
  pleton: string;
  dinas: string;
  pod: string;
  summary: string;
  highlight: string;
  raw: PatrolReport | OccurrenceReport | WildlifeStrikeReport | VehicleCheckReport;
}

export interface DailySummaryInput {
  items: DailySummaryReportItem[];
  periodLabel: string;
  filterLabel?: string;
  generatedBy?: string;
  lang?: AppLanguage;
}

export interface DailySummaryZoneRow {
  zoneId: number;
  zoneName: string;
  patrolTouchCount: number;
  findingCount: number;
  totalEkor: number;
}

export interface DailySummarySpeciesRow {
  species: string;
  totalEkor: number;
}

export interface DailySummaryTableRow {
  no: number;
  docNumber: string;
  typeCode: string;
  dateTime: string;
  pletonShift: string;
  pod: string;
  summary: string;
  status: string;
}

export interface DailySummaryData {
  lang: AppLanguage;
  periodLabel: string;
  filterLabel: string;
  generatedBy: string;
  totalReports: number;
  officialCount: number;
  draftCount: number;
  countsByType: {
    patrol: number;
    occurrence: number;
    strike: number;
    vehicle: number;
  };
  totalWildlifeObserved: number;
  totalSelectiveLethal: number;
  strikeDamageCount: number;
  vehicleServiceableCount: number;
  vehicleLimitationCount: number;
  vehicleUnserviceableCount: number;
  zoneBreakdown: DailySummaryZoneRow[];
  topSpecies: DailySummarySpeciesRow[];
  rows: DailySummaryTableRow[];
}

const addSpeciesCount = (map: Map<string, number>, rawName: string | undefined, count: number) => {
  const clean = (rawName || '').trim();
  if (!clean || clean === '-' || count <= 0) return;
  map.set(clean, (map.get(clean) || 0) + count);
};

function formatSummarySpeciesName(rawSpecies: string, lang: AppLanguage): string {
  const clean = (rawSpecies || '').trim();
  if (!clean) return '-';
  if (clean.toLowerCase().startsWith('lainnya (belum terdaftar)')) {
    return formatOtherOptionLabel(lang);
  }
  if (lang === 'en') {
    const overrides = getRuntimeSpeciesOverrides();
    const matched = overrides[clean];
    if (matched && matched.trim()) {
      return matched.trim();
    }
  }
  return clean;
}

export function buildDailySummaryData(input: DailySummaryInput): DailySummaryData {
  const lang: AppLanguage = input.lang === 'en' ? 'en' : 'id';
  const {
    items,
    periodLabel,
    filterLabel = '',
    generatedBy = translateStatic(lang, 'dailySummary.defaultOfficer')
  } = input;

  const typeLabelMap: Record<DailyReportType, string> = {
    patrol: 'WOR',
    occurrence: 'WHR',
    strike: 'WSR',
    vehicle: translateStatic(lang, 'dailySummary.typeVehicle')
  };

  const countsByType = {
    patrol: 0,
    occurrence: 0,
    strike: 0,
    vehicle: 0
  };

  let officialCount = 0;
  let draftCount = 0;
  let totalWildlifeObserved = 0;
  let totalSelectiveLethal = 0;
  let strikeDamageCount = 0;
  let vehicleServiceableCount = 0;
  let vehicleLimitationCount = 0;
  let vehicleUnserviceableCount = 0;

  const speciesMap = new Map<string, number>();
  const zoneAccumulator = new Map<number, DailySummaryZoneRow>();
  const fallbackZones = getLocalZoneConfig().zones;

  const sortedItems = [...items].sort((a, b) => {
    const dateCmp = (a.dateIso || a.date || '').localeCompare(b.dateIso || b.date || '');
    if (dateCmp !== 0) return dateCmp;
    return a.number.localeCompare(b.number);
  });

  const rows: DailySummaryTableRow[] = sortedItems.map((item, idx) => {
    countsByType[item.type] += 1;
    if (item.raw.isDraft) {
      draftCount += 1;
    } else {
      officialCount += 1;
    }

    if (item.type === 'patrol') {
      const patrol = item.raw as PatrolReport;
      const findings = Array.isArray(patrol.zoneFindings) ? patrol.zoneFindings : [];
      const observedCount =
        findings.length > 0
          ? computeTotalPopulasiFromFindings(findings)
          : Math.max(0, Number(patrol.totalPopulasiTeramati) || 0);
      totalWildlifeObserved += observedCount;
      totalSelectiveLethal += Math.max(0, Number(patrol.selectiveLethal?.totalLethal) || 0);

      if (findings.length > 0) {
        for (const f of findings) {
          addSpeciesCount(speciesMap, f.speciesNama, Math.max(0, Number(f.count) || 0));
        }
      } else if (Array.isArray(patrol.temuanSatwa)) {
        for (const s of patrol.temuanSatwa) {
          addSpeciesCount(speciesMap, s.spesies, Math.max(0, Number(s.jumlah) || 0));
        }
      }

      const zonesForPatrol = resolveZonesForReport(patrol, fallbackZones);
      const summaries = computeZoneSummaries(zonesForPatrol, patrol.zoneEntries || [], findings);
      for (const z of summaries) {
        if (z.status === 'belum' && z.totalEkor === 0) continue;
        const zoneFindingsCount = findings.filter((f) => f.zoneId === z.zoneId).length;
        const prev = zoneAccumulator.get(z.zoneId) || {
          zoneId: z.zoneId,
          zoneName: formatZoneDisplayName(z.zoneName, lang),
          patrolTouchCount: 0,
          findingCount: 0,
          totalEkor: 0
        };
        prev.patrolTouchCount += 1;
        if (z.status === 'ada_temuan' || z.totalEkor > 0) {
          prev.findingCount += zoneFindingsCount;
          prev.totalEkor += z.totalEkor;
        }
        zoneAccumulator.set(z.zoneId, prev);
      }
    } else if (item.type === 'occurrence') {
      const occ = item.raw as OccurrenceReport;
      const count = Math.max(0, Number(occ.jumlahSatwa) || 0);
      totalWildlifeObserved += count;
      addSpeciesCount(speciesMap, occ.jenisSatwa, count);
    } else if (item.type === 'strike') {
      const strike = item.raw as WildlifeStrikeReport;
      const count = Math.max(0, Number(strike.jumlahWildlife) || 0);
      totalWildlifeObserved += count;
      addSpeciesCount(speciesMap, strike.jenisWildlife, count);
      if (resolveCanonicalCode('damageIndication', strike.indikasiKerusakan).code === 'DAMAGE') {
        strikeDamageCount += 1;
      }
    } else if (item.type === 'vehicle') {
      const veh = item.raw as VehicleCheckReport;
      const statusUpper = String(veh.statusKelayakan || '').toUpperCase();
      if (statusUpper === 'SERVICEABLE' || (statusUpper.includes('SERVICEABLE') && !statusUpper.includes('UNSERVICEABLE') && !statusUpper.includes('LIMITATION'))) {
        vehicleServiceableCount += 1;
      } else if (statusUpper === 'UNSERVICEABLE' || statusUpper.includes('UNSERVICEABLE')) {
        vehicleUnserviceableCount += 1;
      } else {
        vehicleLimitationCount += 1;
      }
    }

    const lowerDinas = (item.dinas || '').toLowerCase();
    const isNight = lowerDinas.includes('malam') || lowerDinas.includes('apmg') || lowerDinas.includes('night');
    const shortDinas = isNight
      ? translateStatic(lang, 'dailySummary.shiftNight')
      : translateStatic(lang, 'dailySummary.shiftDay');
    const shortPleton = item.pleton.replace(/^(Pleton|Platoon)\s+/i, '');

    return {
      no: idx + 1,
      docNumber: item.number || '-',
      typeCode: typeLabelMap[item.type],
      dateTime: item.date || item.dateIso || '-',
      pletonShift: `${shortPleton} / ${shortDinas}`,
      pod: item.pod || '-',
      summary: `${item.summary}${item.highlight ? ` (${item.highlight})` : ''}`,
      status: item.raw.isDraft
        ? translateStatic(lang, 'dailySummary.statusDraft')
        : translateStatic(lang, 'dailySummary.statusOfficial')
    };
  });

  const zoneBreakdown = Array.from(zoneAccumulator.values()).sort((a, b) => a.zoneId - b.zoneId);
  const topSpecies = Array.from(speciesMap.entries())
    .map(([species, totalEkor]) => ({ species: formatSummarySpeciesName(species, lang), totalEkor }))
    .sort((a, b) => b.totalEkor - a.totalEkor || a.species.localeCompare(b.species))
    .slice(0, 6);

  return {
    lang,
    periodLabel: periodLabel || translateStatic(lang, 'dailySummary.defaultPeriod'),
    filterLabel,
    generatedBy,
    totalReports: items.length,
    officialCount,
    draftCount,
    countsByType,
    totalWildlifeObserved,
    totalSelectiveLethal,
    strikeDamageCount,
    vehicleServiceableCount,
    vehicleLimitationCount,
    vehicleUnserviceableCount,
    zoneBreakdown,
    topSpecies,
    rows
  };
}

export function buildDailySummaryPdfDocument(input: DailySummaryInput): { doc: jsPDF; data: DailySummaryData } {
  const lang: AppLanguage = input.lang === 'en' ? 'en' : 'id';
  const data = buildDailySummaryData({ ...input, lang });
  const t = (key: string, params?: Record<string, string | number>) => translateStatic(lang, key, params);

  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Top accent strip
  doc.setFillColor(0, 43, 102);
  doc.rect(0, 0, pageWidth, 2.0, 'F');
  doc.setFillColor(217, 119, 6);
  doc.rect(0, 2.0, pageWidth, 0.7, 'F');

  let y = 8.5;

  // Logos
  try {
    const logoUrl = getSoekarnoHattaLogoDataUrl();
    if (logoUrl) {
      doc.addImage(logoUrl, 'PNG', 14, y, 42, 12);
    }
  } catch {
    // ignore logo load error
  }

  try {
    const sealUrl = getAirsideSafetySealDataUrl();
    if (sealUrl) {
      doc.addImage(sealUrl, 'PNG', pageWidth - 14 - 14, y - 0.5, 14, 14);
    }
  } catch {
    // ignore seal load error
  }

  // Corporate header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(0, 43, 102);
  doc.text('PT ANGKASA PURA INDONESIA', pageWidth / 2, y + 2.5, { align: 'center' });

  y += 5.2;
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(toAsciiPdfSafe(getRuntimeKopNamaDivisi().toUpperCase()), pageWidth / 2, y, { align: 'center' });

  y += 4.2;
  doc.setFontSize(7.6);
  doc.setTextColor(2, 132, 199);
  doc.text(toAsciiPdfSafe(t('dailySummary.unitLine')), pageWidth / 2, y, {
    align: 'center'
  });

  y += 4.8;
  // Compact Title Banner
  const bannerWidth = 152;
  const bannerHeight = 7;
  doc.setFillColor(240, 249, 255);
  doc.setDrawColor(186, 230, 253);
  doc.setLineWidth(0.35);
  doc.roundedRect((pageWidth - bannerWidth) / 2, y, bannerWidth, bannerHeight, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(3, 105, 161);
  doc.text(toAsciiPdfSafe(t('dailySummary.bannerTitle')), pageWidth / 2, y + 4.8, {
    align: 'center'
  });

  y += bannerHeight + 3;

  // Compact Metadata Bar
  const printedAt = formatLocaleDateTime(new Date(), lang);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  const metaParts = [
    t('dailySummary.metaPeriod', { period: data.periodLabel }),
    t('dailySummary.metaPrinted', { time: printedAt }),
    t('dailySummary.metaBy', { name: data.generatedBy })
  ];
  doc.text(toAsciiPdfSafe(metaParts.join('   |   ')), pageWidth / 2, y, { align: 'center' });

  if (data.filterLabel) {
    y += 3.6;
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(toAsciiPdfSafe(t('dailySummary.metaFilter', { filter: data.filterLabel })), pageWidth / 2, y, {
      align: 'center'
    });
  }

  y += 2.8;
  doc.setDrawColor(2, 132, 199);
  doc.setLineWidth(0.75);
  doc.line(14, y, pageWidth - 14, y);
  y += 4;

  // 1. Compact Executive Summary Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(toAsciiPdfSafe(t('dailySummary.sec1Title')), 14, y);
  y += 2;

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: [
      [
        { content: toAsciiPdfSafe(t('dailySummary.kpiTotalDocs')), styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
        toAsciiPdfSafe(
          t('dailySummary.kpiTotalDocsVal', {
            total: formatLocaleNumber(data.totalReports, lang),
            official: formatLocaleNumber(data.officialCount, lang),
            draft: formatLocaleNumber(data.draftCount, lang)
          })
        ),
        { content: toAsciiPdfSafe(t('dailySummary.kpiWildlife')), styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
        toAsciiPdfSafe(
          t('dailySummary.kpiWildlifeVal', {
            count: formatLocaleNumber(data.totalWildlifeObserved, lang),
            lethal: formatLocaleNumber(data.totalSelectiveLethal, lang)
          })
        )
      ],
      [
        { content: toAsciiPdfSafe(t('dailySummary.kpiWor')), styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
        toAsciiPdfSafe(t('dailySummary.kpiReportsCount', { count: formatLocaleNumber(data.countsByType.patrol, lang) })),
        { content: toAsciiPdfSafe(t('dailySummary.kpiWhr')), styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
        toAsciiPdfSafe(t('dailySummary.kpiReportsCount', { count: formatLocaleNumber(data.countsByType.occurrence, lang) }))
      ],
      [
        { content: toAsciiPdfSafe(t('dailySummary.kpiWsr')), styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
        toAsciiPdfSafe(
          t('dailySummary.kpiWsrVal', {
            count: formatLocaleNumber(data.countsByType.strike, lang),
            damage: formatLocaleNumber(data.strikeDamageCount, lang)
          })
        ),
        { content: toAsciiPdfSafe(t('dailySummary.kpiVeh')), styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
        toAsciiPdfSafe(
          t('dailySummary.kpiVehVal', {
            total: formatLocaleNumber(data.countsByType.vehicle, lang),
            ok: formatLocaleNumber(data.vehicleServiceableCount, lang),
            warn: formatLocaleNumber(data.vehicleLimitationCount, lang),
            bad: formatLocaleNumber(data.vehicleUnserviceableCount, lang)
          })
        )
      ]
    ],
    styles: {
      fontSize: 7.4,
      cellPadding: 2.1,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2
    },
    columnStyles: {
      0: { cellWidth: 38 },
      1: { cellWidth: 53 },
      2: { cellWidth: 38 },
      3: { cellWidth: 53 }
    },
    margin: { left: 14, right: 14 }
  });

  // @ts-expect-error autoTable attaches lastAutoTable
  y = doc.lastAutoTable.finalY + 4.5;

  // 2. Compact Zone & Dominant Species Recap (if available)
  if (data.zoneBreakdown.length > 0 || data.topSpecies.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(toAsciiPdfSafe(t('dailySummary.sec2Title')), 14, y);
    y += 2;

    if (data.zoneBreakdown.length > 0) {
      autoTable(doc, {
        startY: y,
        theme: 'grid',
        head: [[
          toAsciiPdfSafe(t('dailySummary.colZone')),
          toAsciiPdfSafe(t('dailySummary.colPatrolCount')),
          toAsciiPdfSafe(t('dailySummary.colFindingPoints')),
          toAsciiPdfSafe(t('dailySummary.colTotalWildlife'))
        ]],
        body: data.zoneBreakdown.map((z) => [
          toAsciiPdfSafe(z.zoneName),
          `${z.patrolTouchCount}x`,
          toAsciiPdfSafe(t('dailySummary.findingUnit', { count: formatLocaleNumber(z.findingCount, lang) })),
          toAsciiPdfSafe(t('dailySummary.ekorUnit', { count: formatLocaleNumber(z.totalEkor, lang) }))
        ]),
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [30, 41, 59],
          fontStyle: 'bold',
          fontSize: 7.2
        },
        styles: {
          fontSize: 7.2,
          cellPadding: 1.8,
          lineColor: [226, 232, 240],
          lineWidth: 0.2
        },
        columnStyles: {
          1: { halign: 'center', cellWidth: 26 },
          2: { halign: 'center', cellWidth: 26 },
          3: { halign: 'right', cellWidth: 26 }
        },
        margin: { left: 14, right: 14 }
      });
      // @ts-expect-error autoTable attaches lastAutoTable
      y = doc.lastAutoTable.finalY + 2.5;
    }

    if (data.topSpecies.length > 0) {
      const speciesLine = data.topSpecies
        .map((s) => `${s.species} (${t('dailySummary.ekorUnit', { count: formatLocaleNumber(s.totalEkor, lang) })})`)
        .join('  *  ');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(51, 65, 85);
      const wrapped = doc.splitTextToSize(
        toAsciiPdfSafe(t('dailySummary.dominantSpeciesPrefix', { line: speciesLine })),
        pageWidth - 28
      );
      doc.text(wrapped, 14, y + 2);
      y += wrapped.length * 3.4 + 3;
    }
  }

  // 3. Compact List of Daily Reports
  if (y > pageHeight - 40) {
    doc.addPage();
    y = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  const listSectionNum = data.zoneBreakdown.length > 0 || data.topSpecies.length > 0 ? 'III' : 'II';
  doc.text(
    toAsciiPdfSafe(t('dailySummary.secListTitle', { num: listSectionNum, count: data.rows.length })),
    14,
    y
  );
  y += 2;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    head: [[
      toAsciiPdfSafe(t('dailySummary.colNo')),
      toAsciiPdfSafe(t('dailySummary.colTypeDoc')),
      toAsciiPdfSafe(t('dailySummary.colDateShift')),
      toAsciiPdfSafe(t('dailySummary.colPod')),
      toAsciiPdfSafe(t('dailySummary.colSummary')),
      toAsciiPdfSafe(t('dailySummary.colStatus'))
    ]],
    body: data.rows.map((r) => [
      String(r.no),
      `${r.typeCode}\n${r.docNumber}`,
      `${r.dateTime}\n${r.pletonShift}`,
      toAsciiPdfSafe(r.pod),
      toAsciiPdfSafe(r.summary),
      toAsciiPdfSafe(r.status)
    ]),
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.2
    },
    styles: {
      fontSize: 6.9,
      cellPadding: 2,
      textColor: [15, 23, 42],
      overflow: 'linebreak',
      valign: 'top'
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 32, fontStyle: 'bold' },
      2: { cellWidth: 34 },
      3: { cellWidth: 26 },
      4: { cellWidth: 68 },
      5: { cellWidth: 14, halign: 'center', fontStyle: 'bold' }
    },
    margin: { top: 18, left: 14, right: 14, bottom: lang === 'en' ? 19 : 16 }
  });

  // Running header & footer across all pages
  // @ts-expect-error jsPDF internal getNumberOfPages
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    if (i > 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(toAsciiPdfSafe(t('dailySummary.runningTitle')), 14, 10.5);
      doc.text(
        toAsciiPdfSafe(`${data.periodLabel} (${t('common.pageShort', { page: i })})`),
        pageWidth - 14,
        10.5,
        { align: 'right' }
      );
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.line(14, 12.5, pageWidth - 14, 12.5);
    }

    const footerY = pageHeight - 10;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(14, footerY - 2, pageWidth - 14, footerY - 2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(toAsciiPdfSafe(formatOfficialFooter(lang)), 14, footerY + 2);
    if (lang === 'en') {
      doc.setFontSize(6.2);
      doc.text(toAsciiPdfSafe(t('common.freeTextOfficialNote')), 14, footerY + 5.2);
      doc.setFontSize(7);
    }
    doc.setFont('helvetica', 'bold');
    doc.text(
      toAsciiPdfSafe(t('common.pageXofY', { page: i, total: totalPages })),
      pageWidth - 14,
      footerY + 2,
      { align: 'right' }
    );
  }

  return { doc, data };
}

export function exportDailySummaryPDF(input: DailySummaryInput): void {
  const lang: AppLanguage = input.lang === 'en' ? 'en' : 'id';
  const t = (key: string, params?: Record<string, string | number>) => translateStatic(lang, key, params);
  const { doc, data } = buildDailySummaryPdfDocument(input);
  const slug = data.periodLabel
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  doc.save(`${t('dailySummary.filePrefix')}${slug || 'Report'}.pdf`);
}
