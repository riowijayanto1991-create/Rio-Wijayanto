import type { OccurrenceReport, PatrolReport, WildlifeStrikeReport } from '../types';
import type { AppLanguage } from '../i18n/types';
import { getDomainLabel, getShiftDisplay } from '../i18n/domainCodes';
import { formatLocaleDate, formatLocaleTime } from './i18nFormat';
import {
  formatOfficialFooter,
  getRuntimeKopNamaDivisi,
  sanitizeCorporateText
} from './corporateTextRules';
import { resolveStrikeDamageCategory } from './strikeRateEngine';

export interface PngSummaryRow {
  label: string;
  value: string;
}

export interface PngSummaryDescriptor {
  reportType: 'patrol' | 'occurrence' | 'strike';
  bannerTitle: string;
  institution: string;
  division: string;
  unitLine: string;
  docNumber: string;
  statusBadge: string;
  accentHex: string;
  accentTintHex: string;
  rows: PngSummaryRow[];
  highlightText: string;
  footerText: string;
}

function clean(val: unknown, fallback = '-'): string {
  if (val === null || val === undefined) return fallback;
  const s = String(val).trim();
  return s ? sanitizeCorporateText(s) : fallback;
}

export function buildPngSummaryDescriptor(
  reportType: 'patrol' | 'occurrence' | 'strike',
  report: PatrolReport | OccurrenceReport | WildlifeStrikeReport,
  lang: AppLanguage = 'id'
): PngSummaryDescriptor {
  const institution = 'PT ANGKASA PURA INDONESIA';
  const division = clean(getRuntimeKopNamaDivisi().toUpperCase());
  const unitLine = 'UNIT WILDLIFE HAZARD — BANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (CGK/WIII)';
  const footerText = clean(formatOfficialFooter(lang));

  if (reportType === 'patrol') {
    const p = report as PatrolReport;
    const isVal =
      p.reportStatusCode === 'VALIDATED' ||
      Boolean(p.validatedAt) ||
      Boolean(p.signatures?.supervisor?.signedAt);
    const statusBadge = p.isDraft
      ? 'DRAFT'
      : isVal
      ? 'TERVALIDASI'
      : 'MENUNGGU VERIFIKASI';
    const topSpecies = (p.zoneFindings || []).slice(0, 3).map((f) => `${f.speciesNama} (${f.count})`).join(', ') ||
      (p.temuanSatwa || []).slice(0, 3).map((t) => `${t.spesies} (${t.jumlah})`).join(', ') ||
      'Nihil temuan';
    return {
      reportType,
      bannerTitle: 'RINGKASAN WOR — WILDLIFE OBSERVATION REPORT',
      institution,
      division,
      unitLine,
      docNumber: clean(p.reportNumber),
      statusBadge,
      accentHex: '#0284C7',
      accentTintHex: '#E0F2FE',
      rows: [
        { label: 'Tanggal & Waktu', value: `${formatLocaleDate(p.hariTanggal, lang)} (${formatLocaleTime(p.waktuPatroli, lang, true)})` },
        { label: 'Pleton / Dinas', value: `${getDomainLabel('platoon', p.pleton, lang) || '-'} / ${getShiftDisplay(p.dinas, lang)}` },
        { label: 'Personel On Duty', value: clean((p.pod || []).join(', ')) },
        { label: 'Rute / Grid', value: clean(`${p.rutePatroli || '-'} [${p.gridLocation || '-'}]`) },
        { label: 'Total Populasi', value: `${p.totalPopulasiTeramati || 0} ekor` },
        { label: 'Temuan Utama', value: clean(topSpecies) },
        { label: 'Cuaca Operasional', value: `${getDomainLabel('weather', p.cuaca, lang) || '-'} (${p.suhu || '-'})` }
      ],
      highlightText: clean((p.kesimpulan || []).filter(Boolean)[0] || p.situasiOperasional || 'Observasi lapangan selesai terdokumentasi.'),
      footerText
    };
  }

  if (reportType === 'occurrence') {
    const o = report as OccurrenceReport;
    const riskTier = o.riskAssessment?.residualTier || o.riskAssessment?.inherentTier || 'INSUFFICIENT DATA';
    const riskCode =
      o.riskAssessment?.residualLikelihood && o.riskAssessment?.residualSeverity
        ? `${o.riskAssessment.residualLikelihood}${o.riskAssessment.residualSeverity} (${riskTier})`
        : riskTier;
    return {
      reportType,
      bannerTitle: 'RINGKASAN WHR — WILDLIFE HAZARD REPORT',
      institution,
      division,
      unitLine,
      docNumber: clean(o.reportNumber),
      statusBadge: clean(getDomainLabel('occurrenceStatus', o.status, lang) || o.status),
      accentHex: '#B45309',
      accentTintHex: '#FEF3C7',
      rows: [
        { label: 'Tanggal & Waktu', value: `${formatLocaleDate(o.hariTanggal, lang)} (${formatLocaleTime(o.waktuKejadian, lang, true)})` },
        { label: 'Pleton / POD', value: `${getDomainLabel('platoon', o.pleton, lang) || '-'} / ${clean(o.pod)}` },
        { label: 'Lokasi & Runway', value: clean(`${o.lokasi || '-'} [${o.gridLocation || '-'}] — ${o.runwayTaxiwayArea || '-'}`) },
        { label: 'Spesies & Jumlah', value: clean(`${o.jenisSatwa || '-'} (${o.jumlahSatwa || 0} ekor)`) },
        { label: 'Potensi Hazard', value: clean(o.jenisPotensiHazard) },
        { label: 'Evaluasi Risiko', value: clean(riskCode) },
        { label: 'Referensi WOR', value: clean(o.linkedWorNumber, 'Tidak ditautkan') }
      ],
      highlightText: clean(o.conclusionAndRecommendations || o.hasilPenanganan || o.kronologi),
      footerText
    };
  }

  const s = report as WildlifeStrikeReport;
  const dmgCat = resolveStrikeDamageCategory(s);
  return {
    reportType,
    bannerTitle: 'RINGKASAN WSR — WILDLIFE STRIKE REPORT',
    institution,
    division,
    unitLine,
    docNumber: clean(s.reportNumber),
    statusBadge: clean(s.incidentClassification || 'Reported Wildlife Strike'),
    accentHex: '#B91C1C',
    accentTintHex: '#FEE2E2',
    rows: [
      { label: 'Waktu Kejadian', value: `${formatLocaleDate(s.hariTanggal, lang)} (${formatLocaleTime(s.waktuKejadian, lang, true)})` },
      { label: 'Maskapai / Flight', value: clean(`${s.operatorAirline || '-'} (${s.flightNumber || '-'}) — ${s.aircraftType || '-'} / ${s.registration || '-'}`) },
      { label: 'Lokasi / Fase', value: clean(`${s.lokasi || '-'} (${s.runwayTaxiway || '-'}) — ${getDomainLabel('flightPhase', s.fasePenerbangan, lang)}`) },
      { label: 'Spesies & Certainty', value: clean(`${s.jenisWildlife || '-'} (${s.jumlahWildlife || 0} ekor) · ${s.wildlifeDetails?.certaintyStatus || 'Unidentified'}`) },
      { label: 'Kategori Kerusakan', value: clean(dmgCat) },
      { label: 'Bagian Terdampak', value: clean(s.bagianPesawatTerdampak) },
      { label: 'Evidence Custody', value: `${(s.evidenceRegister || []).length} item sampel tercatat` }
    ],
    highlightText: clean(s.conclusionAndRecommendations || s.rekomendasi || s.kronologiStrike),
    footerText
  };
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = clean(text).split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['-'];
}

export async function exportReportSummaryPng(
  reportType: 'patrol' | 'occurrence' | 'strike',
  report: PatrolReport | OccurrenceReport | WildlifeStrikeReport,
  lang: AppLanguage = 'id'
): Promise<void> {
  const desc = buildPngSummaryDescriptor(reportType, report, lang);
  const width = 1200;
  const padding = 56;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.font = '20px sans-serif';
  const highlightLines = wrapLines(ctx, desc.highlightText, width - padding * 2 - 48);
  const rowHeight = 52;
  const totalHeight = 310 + desc.rows.length * rowHeight + 90 + highlightLines.length * 28 + 90;

  canvas.width = width;
  canvas.height = Math.max(820, totalHeight);

  // Background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Top color bars
  ctx.fillStyle = '#002B66';
  ctx.fillRect(0, 0, width, 12);
  ctx.fillStyle = desc.accentHex;
  ctx.fillRect(0, 12, width, 6);

  // Institution letterhead
  ctx.fillStyle = '#002B66';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(desc.institution, width / 2, 62);

  ctx.fillStyle = '#334155';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(desc.division, width / 2, 90);

  ctx.fillStyle = desc.accentHex;
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText(desc.unitLine, width / 2, 116);

  // Banner box
  ctx.fillStyle = desc.accentTintHex;
  ctx.fillRect(padding, 142, width - padding * 2, 74);
  ctx.strokeStyle = desc.accentHex;
  ctx.lineWidth = 2;
  ctx.strokeRect(padding, 142, width - padding * 2, 74);

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 23px sans-serif';
  ctx.fillText(desc.bannerTitle, width / 2, 175);
  ctx.font = 'bold 17px monospace';
  ctx.fillStyle = desc.accentHex;
  ctx.fillText(`No: ${desc.docNumber}   |   Status: ${desc.statusBadge}`, width / 2, 202);

  // Key-value rows
  let y = 248;
  ctx.textAlign = 'left';
  desc.rows.forEach((row, idx) => {
    ctx.fillStyle = idx % 2 === 0 ? '#F8FAFC' : '#FFFFFF';
    ctx.fillRect(padding, y, width - padding * 2, rowHeight);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.strokeRect(padding, y, width - padding * 2, rowHeight);

    ctx.fillStyle = '#475569';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(row.label, padding + 16, y + 32);

    ctx.fillStyle = '#0F172A';
    ctx.font = '18px sans-serif';
    const valClipped = row.value.length > 74 ? `${row.value.slice(0, 71)}...` : row.value;
    ctx.fillText(valClipped, padding + 280, y + 32);
    y += rowHeight;
  });

  // Highlight section
  y += 24;
  const highlightBoxH = 66 + highlightLines.length * 28;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(padding, y, width - padding * 2, highlightBoxH);
  ctx.strokeStyle = '#CBD5E1';
  ctx.strokeRect(padding, y, width - padding * 2, highlightBoxH);

  ctx.fillStyle = '#002B66';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText('RINGKASAN & REKOMENDASI UTAMA', padding + 18, y + 32);

  ctx.fillStyle = '#1E293B';
  ctx.font = '19px sans-serif';
  highlightLines.forEach((line, idx) => {
    ctx.fillText(line, padding + 18, y + 64 + idx * 28);
  });

  // Footer
  ctx.fillStyle = '#64748B';
  ctx.font = '15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(desc.footerText, width / 2, canvas.height - 28);

  const suffix = reportType === 'patrol' ? 'WOR' : reportType === 'occurrence' ? 'WHR' : 'WSR';
  const fileName = `${(desc.docNumber || `WHU_${suffix}`).replace(/\//g, '_')}_Ringkasan.png`;
  const dataUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
