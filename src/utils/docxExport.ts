import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType
} from 'docx';
import type { OccurrenceReport, PatrolReport, ReportRevisionEntry, WildlifeStrikeReport } from '../types';
import type { AppLanguage } from '../i18n/types';
import { getDomainLabel, getShiftDisplay } from '../i18n/domainCodes';
import { formatLocaleDate, formatLocaleDateTime, formatLocaleTime } from './i18nFormat';
import {
  formatOfficialFooter,
  getRuntimeAcuanRegulasi,
  getRuntimeKopNamaDivisi,
  sanitizeCorporateText
} from './corporateTextRules';
import { resolveStrikeDamageCategory } from './strikeRateEngine';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function cleanText(value: unknown, fallback = '-'): string {
  if (value === null || value === undefined) return fallback;
  const raw = String(value).trim();
  if (!raw) return fallback;
  return sanitizeCorporateText(raw);
}

function makeHeading(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 240, after: 100 },
    children: [
      new TextRun({
        text: cleanText(text),
        bold: true,
        color: '002B66',
        size: 22
      })
    ]
  });
}

function makeParagraph(text: string, options?: { bold?: boolean; italic?: boolean; size?: number; color?: string }): Paragraph {
  return new Paragraph({
    spacing: { after: 100 },
    children: [
      new TextRun({
        text: cleanText(text),
        bold: options?.bold,
        italics: options?.italic,
        size: options?.size || 20,
        color: options?.color || '1E293B'
      })
    ]
  });
}

function makeKeyValueTable(rows: Array<[string, string]>): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map(
      ([label, value]) =>
        new TableRow({
          children: [
            new TableCell({
              width: { size: 34, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.SOLID, color: 'F1F5F9', fill: 'F1F5F9' },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                bottom: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                left: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                right: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' }
              },
              children: [
                new Paragraph({
                  spacing: { before: 60, after: 60 },
                  children: [new TextRun({ text: cleanText(label), bold: true, size: 19, color: '334155' })]
                })
              ]
            }),
            new TableCell({
              width: { size: 66, type: WidthType.PERCENTAGE },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                bottom: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                left: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                right: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' }
              },
              children: [
                new Paragraph({
                  spacing: { before: 60, after: 60 },
                  children: [new TextRun({ text: cleanText(value), size: 19, color: '0F172A' })]
                })
              ]
            })
          ]
        })
    )
  });
}

function makeDataTable(headers: string[], rows: string[][]): Table {
  const safeRows = rows.length > 0 ? rows : [headers.map(() => '-')];
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map(
          (h) =>
            new TableCell({
              shading: { type: ShadingType.SOLID, color: '002B66', fill: '002B66' },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 1, color: '002B66' },
                bottom: { style: BorderStyle.SINGLE, size: 1, color: '002B66' },
                left: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                right: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' }
              },
              children: [
                new Paragraph({
                  spacing: { before: 60, after: 60 },
                  children: [new TextRun({ text: cleanText(h), bold: true, size: 18, color: 'FFFFFF' })]
                })
              ]
            })
        )
      }),
      ...safeRows.map(
        (r) =>
          new TableRow({
            children: r.map(
              (cell) =>
                new TableCell({
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                    bottom: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                    left: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                    right: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' }
                  },
                  children: [
                    new Paragraph({
                      spacing: { before: 50, after: 50 },
                      children: [new TextRun({ text: cleanText(cell), size: 18, color: '0F172A' })]
                    })
                  ]
                })
            )
          })
      )
    ]
  });
}

function buildLetterheadParagraphs(docTitle: string, docNumber: string, statusLabel: string, lang: AppLanguage): Paragraph[] {
  const divName = cleanText(getRuntimeKopNamaDivisi().toUpperCase());
  const regRef = cleanText(getRuntimeAcuanRegulasi());
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [new TextRun({ text: 'PT ANGKASA PURA INDONESIA', bold: true, size: 26, color: '002B66' })]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [new TextRun({ text: divName, bold: true, size: 20, color: '334155' })]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: 'UNIT WILDLIFE HAZARD — BANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (CGK/WIII)',
          bold: true,
          size: 19,
          color: '0369A1'
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 140 },
      children: [new TextRun({ text: `Acuan Operasional: ${regRef}`, italics: true, size: 17, color: '64748B' })]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 80, after: 60 },
      children: [new TextRun({ text: cleanText(docTitle), bold: true, size: 26, color: '0F172A' })]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: cleanText(
            `Nomor Dokumen: ${docNumber || '-'}   |   Status: ${statusLabel}   |   Tanggal Cetak: ${formatLocaleDateTime(new Date(), lang)}`
          ),
          size: 18,
          color: '475569'
        })
      ]
    })
  ];
}

function buildRevisionSection(history: ReportRevisionEntry[] | undefined, lang: AppLanguage): Array<Paragraph | Table> {
  if (!history || history.length === 0) return [];
  return [
    makeHeading(`RIWAYAT REVISI RESMI (${history.length})`),
    makeDataTable(
      ['Rev #', 'Waktu Revisi', 'Editor & Role', 'Alasan Revisi', 'Ringkasan Perubahan'],
      history.map((rev) => [
        `Rev-${rev.revisionNumber}`,
        formatLocaleDateTime(rev.revisedAt, lang),
        `${rev.revisedBy || '-'}${rev.revisedByRole ? ` (${rev.revisedByRole})` : ''}`,
        rev.reason || '-',
        (rev.changes || []).map((c) => `${c.label}: ${c.before} -> ${c.after}`).join('; ') || '-'
      ])
    )
  ];
}

function buildSignatureFooterParagraphs(
  leftTitle: string,
  leftName: string,
  rightTitle: string,
  rightName: string,
  lang: AppLanguage
): Array<Paragraph | Table> {
  return [
    makeHeading('PENGESAHAN DOKUMEN'),
    makeDataTable(
      [cleanText(leftTitle), cleanText(rightTitle)],
      [[cleanText(leftName || '-'), cleanText(rightName || '-')]]
    ),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 200 },
      children: [new TextRun({ text: cleanText(formatOfficialFooter(lang)), size: 17, color: '64748B', italics: true })]
    })
  ];
}

function triggerDocxDownload(bytes: Uint8Array, fileName: string): void {
  const safeBytes = new Uint8Array(bytes);
  const blob = new Blob([safeBytes.buffer], { type: DOCX_MIME });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ==========================================
// 1. WOR (WILDLIFE OBSERVATION REPORT) DOCX
// ==========================================
export function buildPatrolDocxDocument(report: PatrolReport, lang: AppLanguage = 'id'): Document {
  const isValidated =
    report.reportStatusCode === 'VALIDATED' ||
    Boolean(report.validatedAt) ||
    Boolean(report.signatures?.supervisor?.signedAt);
  const statusLabel = report.isDraft ? 'Draft' : isValidated ? 'Tervalidasi' : 'Menunggu Verifikasi Dept Head';
  const findings = report.zoneFindings || [];

  const children: Array<Paragraph | Table> = [
    ...buildLetterheadParagraphs('WOR — WILDLIFE OBSERVATION REPORT', report.reportNumber, statusLabel, lang),
    makeHeading('I. DATA KEGIATAN PATROLI & OBSERVASI'),
    makeKeyValueTable([
      ['Nomor Dokumen', report.reportNumber],
      ['Hari / Tanggal', formatLocaleDate(report.hariTanggal, lang)],
      ['Waktu & Durasi Patroli', `${formatLocaleTime(report.waktuPatroli, lang, true)} (${report.durasi || '-'})`],
      ['Pleton / Dinas', `${getDomainLabel('platoon', report.pleton, lang) || '-'} / ${getShiftDisplay(report.dinas, lang)}`],
      ['Personel On Duty (POD)', (report.pod || []).join(', ') || '-'],
      ['Kendaraan Patroli', report.kendaraanKode ? `${report.kendaraanKode} (${report.kendaraanPlat || '-'})` : '-'],
      ['Cuaca / Suhu / Visibilitas', `${getDomainLabel('weather', report.cuaca, lang) || '-'} / ${report.suhu || '-'} / ${report.visibilitas || '-'}`],
      ['Situasi Operasional', report.situasiOperasional || '-']
    ]),
    makeHeading('II. RUTE, GRID & KOORDINAT'),
    makeKeyValueTable([
      ['Rute Patroli', report.rutePatroli || '-'],
      ['Sektor Grid', report.gridLocation || '-'],
      ['Koordinat GPS', report.coordinates ? `${report.coordinates.latitude}, ${report.coordinates.longitude} (${report.coordinates.distanceFromArpKm} km dari ARP)` : '-']
    ]),
    makeHeading('III. TEMUAN SATWA LIAR PER ZONA'),
    makeKeyValueTable([
      ['Total Populasi Teramati', `${report.totalPopulasiTeramati || 0} ekor`],
      ['Total Selective Lethal', `${report.selectiveLethal?.totalLethal || 0} ekor`]
    ]),
    makeDataTable(
      ['No', 'Zona', 'Sub-Area', 'Spesies', 'Jumlah (ekor)', 'Perilaku / Catatan'],
      findings.length > 0
        ? findings.map((f, idx) => [
            String(idx + 1),
            `Zona ${f.zoneId}`,
            f.subAreaNama || '-',
            f.speciesNama || '-',
            String(f.count || 0),
            [f.behavior, f.note].filter(Boolean).join(' • ') || '-'
          ])
        : (report.temuanSatwa || []).map((t, idx) => [
            String(idx + 1),
            '-',
            '-',
            t.spesies || '-',
            String(t.jumlah || 0),
            t.keterangan || '-'
          ])
    ),
    makeHeading('IV. PENGENDALIAN & V. PENGAWASAN HABITAT'),
    makeKeyValueTable([
      ['Mobile Dispersal', report.nonLethal?.mobileDispersal || '-'],
      ['Auditory / Visual Deterrent', `${report.nonLethal?.auditoryDeterrent || '-'} | ${report.nonLethal?.visualDeterrent || '-'}`],
      ['Monitoring Flyway', report.nonLethal?.monitoringFlyway || '-'],
      ['Kondisi Vegetasi', report.kondisiVegetasi || '-'],
      ['Kondisi Drainase', report.kondisiDrainase || '-'],
      ['Potensi Attractant', report.potensiAttractant || '-'],
      ['Habitat Management', report.habitatManagement || '-'],
      ['Area Perhatian Khusus', report.areaPerhatian || '-']
    ]),
    makeHeading('VI. KESIMPULAN & VII. MITIGASI'),
    makeKeyValueTable([
      ['Kesimpulan Patroli', (report.kesimpulan || []).filter(Boolean).map((k, i) => `${i + 1}. ${k}`).join('\n') || '-'],
      ['Rencana Mitigasi', (report.mitigasi || []).filter(Boolean).map((m, i) => `${i + 1}. ${m}`).join('\n') || '-']
    ])
  ];

  if (report.aiGeneratedReport?.narrativeSummary) {
    children.push(
      makeHeading('RINGKASAN NARATIF RESMI (WOR AI GENERATOR)'),
      makeKeyValueTable([
        ['Status Kelengkapan', report.aiGeneratedReport.statusData],
        ['Model / Waktu Generate', `${report.aiGeneratedReport.modelUsed} • ${formatLocaleDateTime(report.aiGeneratedReport.generatedAt, lang)}`],
        ['Ringkasan Naratif', report.aiGeneratedReport.narrativeSummary]
      ])
    );
  }

  children.push(
    ...buildRevisionSection(report.revisionHistory, lang),
    ...buildSignatureFooterParagraphs(
      'Department Head WHU (Verifikator)',
      report.validatedBy || report.signatures?.supervisor?.signerName || '-',
      'Personel On Duty (POD)',
      (report.pod || []).join(', ') || '-',
      lang
    )
  );

  return new Document({ sections: [{ children }] });
}

export async function buildPatrolDocxBytes(report: PatrolReport, lang: AppLanguage = 'id'): Promise<Uint8Array> {
  const buf = await Packer.toArrayBuffer(buildPatrolDocxDocument(report, lang));
  return new Uint8Array(buf);
}

export async function exportPatrolDocx(report: PatrolReport, lang: AppLanguage = 'id'): Promise<void> {
  const bytes = await buildPatrolDocxBytes(report, lang);
  const fileName = `${(report.reportNumber || 'WHU_WOR').replace(/\//g, '_')}_WOR.docx`;
  triggerDocxDownload(bytes, fileName);
}

// ==========================================
// 2. WHR (WILDLIFE HAZARD REPORT) DOCX
// ==========================================
export function buildOccurrenceDocxDocument(report: OccurrenceReport, lang: AppLanguage = 'id'): Document {
  const isValidated =
    report.reportStatusCode === 'VALIDATED' ||
    Boolean(report.validatedAt) ||
    Boolean(report.signatures?.supervisor?.signedAt);
  const statusLabel = report.isDraft
    ? 'Draft'
    : `${getDomainLabel('occurrenceStatus', report.status, lang) || report.status}${isValidated ? ' (Tervalidasi)' : ''}`;

  const children: Array<Paragraph | Table> = [
    ...buildLetterheadParagraphs('WHR — WILDLIFE HAZARD REPORT', report.reportNumber, statusLabel, lang),
    makeHeading('I. DATA KEGIATAN & REFERENSI WOR'),
    makeKeyValueTable([
      ['Nomor WHR', report.reportNumber],
      ['Hari / Tanggal & Waktu', `${formatLocaleDate(report.hariTanggal, lang)} (${formatLocaleTime(report.waktuKejadian, lang, true)})`],
      ['Pleton / Dinas / POD', `${getDomainLabel('platoon', report.pleton, lang) || '-'} / ${getShiftDisplay(report.dinas, lang)} / ${report.pod || '-'}`],
      ['Lokasi / Sektor Grid / Runway', `${report.lokasi || '-'} (${report.gridLocation || '-'}) — ${report.runwayTaxiwayArea || '-'}`],
      ['Sumber Informasi', report.sumberInformasi || '-'],
      ['Referensi WOR Terkait', report.linkedWorNumber ? `${report.linkedWorNumber} (Catatan: Observasi WOR ≠ Hazard otomatis)` : 'Tidak ditautkan']
    ]),
    makeHeading('II. IDENTIFIKASI HAZARD & PERILAKU SATWA'),
    makeKeyValueTable([
      ['Jenis Occurrence / Hazard', `${report.jenisOccurrence || '-'} — ${report.jenisPotensiHazard || '-'}`],
      ['Spesies & Jumlah', `${report.jenisSatwa || '-'} (${report.jumlahSatwa || 0} ekor)`],
      ['Kondisi Satwa', getDomainLabel('animalCondition', report.kondisiSatwa, lang) || report.kondisiSatwa],
      ['Pola Pergerakan & Perilaku', `${report.aktivitasPergerakan || '-'} | ${report.perilakuSatwa || '-'}`],
      ['Frekuensi & Durasi Keberadaan', `${report.frekuensiKemunculan || '-'} | ${report.durasiKeberadaan || '-'}`],
      ['Kondisi Cuaca / Runway / Traffic', `${getDomainLabel('weather', report.cuaca, lang) || '-'} (${report.suhu || '-'}) | ${report.kondisiRunwayTaxiway || '-'} | ${report.aktivitasPergerakanPesawat || '-'}`],
      ['Kronologi Kejadian', report.kronologi || '-']
    ]),
    makeHeading('III. ANALISIS 9 FAKTOR BAHAYA'),
    makeKeyValueTable([
      ['1. Bird/Wildlife Concentration', report.hazardFactors?.birdWildlifeConcentration || '-'],
      ['2. Flight Path Interaction', report.hazardFactors?.flightPathInteraction || '-'],
      ['3. Runway & Taxiway Exposure', report.hazardFactors?.runwayTaxiwayExposure || '-'],
      ['4. Habitat Attractants', report.hazardFactors?.habitatAttractants || '-'],
      ['5. Feeding & Roosting Activity', report.hazardFactors?.feedingRoostingActivity || '-'],
      ['6. Nesting Activity', report.hazardFactors?.nestingActivity || '-'],
      ['7. Seasonal & Environmental Influence', report.hazardFactors?.seasonalEnvironmentalInfluence || '-'],
      ['8. Drainage, Waste & Vegetation', report.hazardFactors?.drainageWasteVegetation || '-'],
      ['9. Control Failure or Weakness', report.hazardFactors?.controlFailureWeakness || '-']
    ]),
    makeHeading('IV. PENILAIAN RISIKO (MATRIKS WHMP: INHERENT VS RESIDUAL)'),
    makeKeyValueTable([
      [
        'Inherent Risk',
        report.riskAssessment?.inherentLikelihood && report.riskAssessment?.inherentSeverity
          ? `${report.riskAssessment.inherentLikelihood}${report.riskAssessment.inherentSeverity} (Skor ${report.riskAssessment.inherentScore || 0} — ${report.riskAssessment.inherentTier || 'INSUFFICIENT DATA'})`
          : 'INSUFFICIENT DATA'
      ],
      ['Pengendalian Eksisting', report.riskAssessment?.existingControls || '-'],
      [
        'Verifikasi Efektivitas Mitigasi',
        report.riskAssessment?.mitigationEffectivenessVerified
          ? `Terverifikasi: ${report.riskAssessment.mitigationEffectivenessEvidence || '-'}`
          : 'Belum terverifikasi (penurunan risiko tidak diperbolehkan tanpa verifikasi)'
      ],
      [
        'Residual Risk',
        report.riskAssessment?.residualLikelihood && report.riskAssessment?.residualSeverity
          ? `${report.riskAssessment.residualLikelihood}${report.riskAssessment.residualSeverity} (Skor ${report.riskAssessment.residualScore || 0} — ${report.riskAssessment.residualTier || 'INSUFFICIENT DATA'})`
          : 'INSUFFICIENT DATA'
      ],
      ...(report.riskAssessment?.downgradeBlockedReason
        ? [['Catatan Pengendalian Matriks', report.riskAssessment.downgradeBlockedReason] as [string, string]]
        : [])
    ]),
    makeHeading('V. EKSPOSUR OPERASIONAL (8 ZONA)'),
    makeKeyValueTable([
      ['Runway / Runway Strip', `${report.operationalExposure?.runway || 'INSUFFICIENT DATA'} / ${report.operationalExposure?.runwayStrip || 'INSUFFICIENT DATA'}`],
      ['Taxiway / Apron', `${report.operationalExposure?.taxiway || 'INSUFFICIENT DATA'} / ${report.operationalExposure?.apron || 'INSUFFICIENT DATA'}`],
      ['Approach & Departure Path', report.operationalExposure?.approachDeparturePath || 'INSUFFICIENT DATA'],
      ['Obstacle Limitation Surface (OLS)', report.operationalExposure?.obstacleLimitationSurface || 'INSUFFICIENT DATA'],
      ['Bird Migration Path', report.operationalExposure?.birdMigrationPath || 'INSUFFICIENT DATA'],
      ['Aviation Activity / Catatan', `${report.operationalExposure?.aviationActivity || 'INSUFFICIENT DATA'} | ${report.operationalExposure?.notes || '-'}`]
    ]),
    makeHeading('VI. TINDAKAN & VII. RENCANA PENGENDALIAN (3 HORIZON)'),
    makeKeyValueTable([
      ['Deteksi & Mobile Dispersal', `${report.tindakan?.deteksiMonitoring || '-'} | ${report.tindakan?.mobileDispersal || '-'}`],
      ['Deterrent & Koordinasi', `${report.tindakan?.auditoryVisualDeterrent || '-'} | ${report.tindakan?.koordinasi || '-'}`],
      ['Hasil Penanganan', report.hasilPenanganan || '-'],
      ['Rekomendasi Mitigasi', (report.rekomendasiMitigasi || []).map((r, i) => `${i + 1}. ${r}`).join('\n') || '-']
    ]),
    makeDataTable(
      ['Horizon', 'Tindakan Pengendalian', 'Lokasi', 'PIC', 'Target Tanggal', 'KPI', 'Status'],
      (report.mitigationPlan || []).map((item) => [
        item.horizon,
        item.action,
        item.location || '-',
        item.pic || '-',
        item.targetDate || '-',
        item.kpi || '-',
        item.status
      ])
    ),
    makeHeading('VIII. EVALUASI MONITORING & KESIMPULAN'),
    makeKeyValueTable([
      ['Rencana Monitoring', report.monitoringPlan || '-'],
      ['Kesimpulan & Rekomendasi Final', report.conclusionAndRecommendations || '-']
    ])
  ];

  if (report.aiGeneratedReport) {
    children.push(
      makeHeading('NASKAH ANALISIS RESMI (WHR AI GENERATOR)'),
      makeKeyValueTable([
        ['Status Data AI', report.aiGeneratedReport.statusData],
        ['Model / Waktu Generate', `${report.aiGeneratedReport.modelUsed} • ${formatLocaleDateTime(report.aiGeneratedReport.generatedAt, lang)}`],
        ['Ringkasan Eksekutif', report.aiGeneratedReport.sections.ringkasanEksekutif || '-'],
        ['Evaluasi Risiko', report.aiGeneratedReport.sections.evaluasiRisiko || '-'],
        ['Rencana Pengendalian', report.aiGeneratedReport.sections.rencanaPengendalian || '-'],
        ['Kesimpulan & Rekomendasi', report.aiGeneratedReport.sections.kesimpulanRekomendasi || '-']
      ])
    );
  }

  children.push(
    ...buildRevisionSection(report.revisionHistory, lang),
    ...buildSignatureFooterParagraphs(
      'Wildlife Hazard Department Head / Supervisor',
      report.validatedBy || report.signatures?.supervisor?.signerName || 'RACHMADITYA',
      'Personel On Duty (POD)',
      report.pod || '-',
      lang
    )
  );

  return new Document({ sections: [{ children }] });
}

export async function buildOccurrenceDocxBytes(report: OccurrenceReport, lang: AppLanguage = 'id'): Promise<Uint8Array> {
  const buf = await Packer.toArrayBuffer(buildOccurrenceDocxDocument(report, lang));
  return new Uint8Array(buf);
}

export async function exportOccurrenceDocx(report: OccurrenceReport, lang: AppLanguage = 'id'): Promise<void> {
  const bytes = await buildOccurrenceDocxBytes(report, lang);
  const fileName = `${(report.reportNumber || 'WHU_WHR').replace(/\//g, '_')}_WHR.docx`;
  triggerDocxDownload(bytes, fileName);
}

// ==========================================
// 3. WSR (WILDLIFE STRIKE REPORT) DOCX
// ==========================================
export function buildStrikeDocxDocument(report: WildlifeStrikeReport, lang: AppLanguage = 'id'): Document {
  const damageCategory = resolveStrikeDamageCategory(report);
  const isValidated =
    report.reportStatusCode === 'VALIDATED' ||
    Boolean(report.validatedAt) ||
    Boolean(report.signatures?.supervisor?.signedAt);
  const statusLabel = report.isDraft
    ? 'Draft'
    : `${report.incidentClassification || 'Reported Wildlife Strike'}${isValidated ? ' (Tervalidasi)' : ''}`;

  const children: Array<Paragraph | Table> = [
    ...buildLetterheadParagraphs('WSR — WILDLIFE STRIKE REPORT', report.reportNumber, statusLabel, lang),
    makeHeading('I. DATA INSIDEN & KETERKAITAN DOKUMEN'),
    makeKeyValueTable([
      ['Nomor WSR', report.reportNumber],
      ['Waktu Kejadian (Event)', `${formatLocaleDate(report.hariTanggal, lang)} ${formatLocaleTime(report.waktuKejadian, lang, true)}`],
      ['Waktu Penerimaan Laporan', report.waktuPenerimaanLaporan || '-'],
      ['Waktu Investigasi', report.waktuInvestigasi || '-'],
      ['Pleton / Dinas / Investigator', `${getDomainLabel('platoon', report.pleton, lang) || '-'} / ${getShiftDisplay(report.dinas, lang)} / ${report.pod || '-'}`],
      ['Lokasi / Sektor Grid / Runway', `${report.lokasi || '-'} (${report.gridLocation || '-'}) — ${report.runwayTaxiway || '-'}`],
      ['Sumber Laporan / CCTV / Cuaca', `${getDomainLabel('sourceInfo', report.sumberInformasi, lang)} | CCTV: ${report.cctvInfo || '-'} | Cuaca: ${report.weatherCondition || '-'}`],
      ['Pesawat & Penerbangan', `${report.operatorAirline || '-'} (${report.flightNumber || '-'}) — ${report.aircraftType || '-'} / ${report.registration || '-'}`],
      ['Rute / Fase / Bagian Terdampak', `${report.origin || '-'} -> ${report.destination || '-'} | ${getDomainLabel('flightPhase', report.fasePenerbangan, lang)} | ${report.bagianPesawatTerdampak || '-'}`],
      ['Referensi WOR / WHR (Non-Kausal)', `WOR: ${report.linkedWorNumber || '-'} | WHR: ${report.linkedWhrNumber || '-'}`]
    ]),
    makeHeading('II. KRONOLOGI KEJADIAN BERDASARKAN SUMBER'),
    makeKeyValueTable([
      ['Ringkasan Kronologi Utama', report.kronologiStrike || '-'],
      ['Laporan Awal', report.chronologyBySource?.initialReport || '-'],
      ['Informasi Pilot', report.chronologyBySource?.pilot || '-'],
      ['Informasi ATC', report.chronologyBySource?.atc || '-'],
      ['Informasi Ground Handling', report.chronologyBySource?.groundHandling || '-'],
      ['Informasi Teknisi / Engineering', report.chronologyBySource?.engineering || '-'],
      ['Hasil Pemeriksaan Pesawat', report.chronologyBySource?.aircraftInspection || '-'],
      ['Tindakan Pasca Kejadian', report.chronologyBySource?.postEventAction || '-']
    ]),
    makeHeading('III. IDENTIFIKASI BIOLOGIS & SAMPEL'),
    makeKeyValueTable([
      ['Spesies & Jumlah', `${report.jenisWildlife || '-'} (${report.jumlahWildlife || 0} ekor)`],
      ['Nama Ilmiah', report.wildlifeDetails?.scientificName || '-'],
      ['Certainty Status', report.wildlifeDetails?.certaintyStatus || 'Unidentified'],
      ['Kondisi Satwa & Metode Identifikasi', `${report.kondisiWildlife || '-'} | ${report.wildlifeDetails?.identificationMethod || '-'}`],
      ['Status Analisis DNA & Lab', `${report.wildlifeDetails?.dnaAnalysisStatus || '-'} (${report.wildlifeDetails?.laboratoryName || '-'})`],
      ['Kondisi Sampel', report.wildlifeDetails?.sampleCondition || '-']
    ]),
    makeHeading('IV. EVALUASI KERUSAKAN KOMPONEN & DAMPAK OPERASIONAL'),
    makeKeyValueTable([
      ['Kategori Kerusakan Resmi', damageCategory],
      ['Status Dampak Operasional', report.operationalImpactStatus || 'Unknown'],
      ['Engine Ingestion / Windshield / Radome', `${report.damagedComponents?.engineIngestion || '-'} | ${report.damagedComponents?.windshield || '-'} | ${report.damagedComponents?.radome || '-'}`],
      ['Wing/Fuselage / Landing Gear / Lainnya', `${report.damagedComponents?.wingFuselage || '-'} | ${report.damagedComponents?.landingGear || '-'} | ${report.damagedComponents?.other || '-'}`],
      ['Referensi Inspeksi Teknik', report.engineeringInspectionRef || '-'],
      ['Delay / Pembatalan Penerbangan', `${report.operationalDelayMinutes ?? 0} menit | Cancelled: ${report.operationalCancelled ? 'Ya' : 'Tidak'}`],
      ['Dampak Penerbangan & Catatan', `${report.dampakPenerbangan || '-'} — ${report.keteranganDampak || '-'}`]
    ]),
    makeHeading('V. REGISTER EVIDENCE & CHAIN OF CUSTODY'),
    makeDataTable(
      ['Sample No.', 'Jenis Evidence', 'Waktu & Lokasi Ambil', 'Pengumpul', 'Penyimpanan', 'Serah Terima / Lab', 'Hasil Uji'],
      (report.evidenceRegister || []).map((ev) => [
        ev.sampleNumber,
        ev.evidenceType,
        `${ev.collectionTime || '-'} @ ${ev.collectionLocation || '-'}`,
        ev.collectorName || '-',
        ev.storageCondition || '-',
        `${ev.handoverInfo || '-'} -> ${ev.receivingLab || '-'}`,
        ev.examResult || '-'
      ])
    ),
    makeHeading('VI. ANALISIS INVESTIGASI & VII. KLASIFIKASI INSIDEN'),
    makeKeyValueTable([
      ['Klasifikasi Insiden', report.incidentClassification || 'Reported Wildlife Strike'],
      ['Analisis Spesies', report.investigationAnalysis?.speciesAnalysis || report.investigasiAwal?.spesies || '-'],
      ['Attractant Habitat', report.investigationAnalysis?.habitatAttractants || report.investigasiAwal?.potensiAttractant || '-'],
      ['Faktor Lingkungan & Cuaca', report.investigationAnalysis?.environmentalFactors || report.weatherCondition || '-'],
      ['Faktor Operasional', report.investigationAnalysis?.operationalFactors || '-'],
      ['Hubungan dengan WHR (Tanpa Asumsi Kausal)', report.investigationAnalysis?.hazardRelationshipNote || '-'],
      ['Efektivitas Pengendalian', report.investigationAnalysis?.controlEffectiveness || '-'],
      ['Root Cause / Indikasi Penyebab', report.investigationAnalysis?.rootCause || report.investigasiAwal?.indikasiPenyebab || '-']
    ]),
    makeHeading('VIII. RENCANA CAPA (CORRECTIVE & PREVENTIVE ACTION) & KESIMPULAN'),
    makeDataTable(
      ['Tipe CAPA', 'Horizon', 'Uraian Tindakan', 'PIC', 'Target Tanggal', 'Status'],
      (report.capaActions || []).map((c) => [c.actionType, c.horizon, c.description, c.pic || '-', c.targetDate || '-', c.status])
    ),
    makeKeyValueTable([
      ['Poin Mitigasi Lapangan', (report.mitigasi || []).map((m, i) => `${i + 1}. ${m}`).join('\n') || '-'],
      ['Kesimpulan & Rekomendasi Final', report.conclusionAndRecommendations || report.rekomendasi || '-']
    ])
  ];

  if (report.aiGeneratedReport) {
    children.push(
      makeHeading('NASKAH INVESTIGASI RESMI (WSR AI GENERATOR)'),
      makeKeyValueTable([
        ['Status Data AI', report.aiGeneratedReport.statusData],
        ['Model / Waktu Generate', `${report.aiGeneratedReport.modelUsed} • ${formatLocaleDateTime(report.aiGeneratedReport.generatedAt, lang)}`],
        ['Ringkasan Insiden', report.aiGeneratedReport.sections.ringkasanInsiden || '-'],
        ['Kronologi Terverifikasi', report.aiGeneratedReport.sections.kronologiTerverifikasi || '-'],
        ['Identifikasi Biologis', report.aiGeneratedReport.sections.identifikasiBiologis || '-'],
        ['Evaluasi Kerusakan & Dampak', report.aiGeneratedReport.sections.evaluasiKerusakanDampak || '-'],
        ['Analisis Investigasi', report.aiGeneratedReport.sections.analisisInvestigasi || '-'],
        ['Kesimpulan & Rekomendasi', report.aiGeneratedReport.sections.kesimpulanRekomendasi || '-']
      ])
    );
  }

  children.push(
    ...buildRevisionSection(report.revisionHistory, lang),
    ...buildSignatureFooterParagraphs(
      'Wildlife Hazard Department Head / Supervisor',
      report.validatedBy || report.signatures?.supervisor?.signerName || 'RACHMADITYA',
      'Lead Investigator WHU (POD)',
      report.pod || '-',
      lang
    )
  );

  return new Document({ sections: [{ children }] });
}

export async function buildStrikeDocxBytes(report: WildlifeStrikeReport, lang: AppLanguage = 'id'): Promise<Uint8Array> {
  const buf = await Packer.toArrayBuffer(buildStrikeDocxDocument(report, lang));
  return new Uint8Array(buf);
}

export async function exportStrikeDocx(report: WildlifeStrikeReport, lang: AppLanguage = 'id'): Promise<void> {
  const bytes = await buildStrikeDocxBytes(report, lang);
  const fileName = `${(report.reportNumber || 'WHU_WSR').replace(/\//g, '_')}_WSR.docx`;
  triggerDocxDownload(bytes, fileName);
}
