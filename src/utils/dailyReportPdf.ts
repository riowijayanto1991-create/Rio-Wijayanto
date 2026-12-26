import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DailyActivityReport, DailyMasterConfig } from '../types/dailyReport';
import {
  calculatePeakCount,
  calculateSessionSummary,
  formatDailyIndonesianDate,
  sortTimelineItems
} from './dailyReportCalculator';
import { getAirsideSafetySealDataUrl, getSoekarnoHattaLogoDataUrl } from './airportAssets';
import { toAsciiPdfSafe } from './corporatePdfReport';
import { formatOfficialFooter, getRuntimeKopNamaDivisi } from './corporateTextRules';
import { fmtInt } from './numberFormat';

const MARGIN_X = 14;

function drawDailyReportHeader(doc: jsPDF, report: DailyActivityReport) {
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(12, 35, 64);
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setFillColor(14, 165, 233);
  doc.rect(0, 28, pageWidth, 1.8, 'F');

  try {
    const logo = getSoekarnoHattaLogoDataUrl();
    if (logo) doc.addImage(logo, 'PNG', MARGIN_X, 5.5, 16, 16);
  } catch {
    // ignore missing asset
  }

  try {
    const seal = getAirsideSafetySealDataUrl();
    if (seal) doc.addImage(seal, 'PNG', pageWidth - MARGIN_X - 16, 5.5, 16, 16);
  } catch {
    // ignore missing asset
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('PT ANGKASA PURA INDONESIA', pageWidth / 2, 10, { align: 'center' });

  doc.setFontSize(9.2);
  doc.text(toAsciiPdfSafe(`${getRuntimeKopNamaDivisi().toUpperCase()} - WILDLIFE HAZARD UNIT`), pageWidth / 2, 15.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.text('BANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (CGK/WIII)', pageWidth / 2, 21, {
    align: 'center'
  });

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('LAPORAN KEGIATAN HARIAN UNIT WILDLIFE HAZARD', MARGIN_X, 37);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    toAsciiPdfSafe(
      `No. Dokumen: ${report.reportNumber}  |  Status: ${report.isDraft ? 'DRAF' : 'RESMI'}  |  Dinas: ${report.dinas || '-'}`
    ),
    MARGIN_X,
    42
  );
}

export function buildDailyActivityPdfDocument(
  report: DailyActivityReport,
  masterConfig: DailyMasterConfig
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - MARGIN_X * 2;

  drawDailyReportHeader(doc, report);

  let y = 48;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 16) {
      doc.addPage();
      y = 16;
    }
  };

  // A. Data Dinas
  const hariTanggal = report.tanggal ? formatDailyIndonesianDate(report.tanggal) : '-';
  const absentText =
    report.tidakHadir && report.tidakHadir.length > 0
      ? report.tidakHadir.map((a) => `${a.nama} (${a.alasan || '-'})`).join(', ')
      : null;

  const dinasRows: string[][] = [
    ['Hari / Tanggal', toAsciiPdfSafe(hariTanggal)],
    ['Pleton / Dinas', toAsciiPdfSafe(`${report.peleton || '-'} | ${report.dinas || '-'}`)],
    ['Personel Bertugas', toAsciiPdfSafe(report.personel.join(', ') || '-')]
  ];
  if (absentText) {
    dinasRows.push(['Tidak Hadir', toAsciiPdfSafe(absentText)]);
  }
  dinasRows.push([
    'Kejadian Wildlife Hazard Occurrence',
    toAsciiPdfSafe(
      report.kejadianOccurrence
        ? `${report.kejadianOccurrence}${report.catatanOccurrence.trim() ? ` - ${report.catatanOccurrence.trim()}` : ''}`
        : 'Belum dipilih'
    )
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN_X, right: MARGIN_X },
    head: [['DATA KEGIATAN & DINAS', 'KETERANGAN']],
    body: dinasRows,
    theme: 'grid',
    headStyles: { fillColor: [12, 74, 110], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    columnStyles: { 0: { cellWidth: 56, fontStyle: 'bold' } }
  });

  y = (doc as any).lastAutoTable.finalY + 6;

  // B. Timeline Kegiatan (if any)
  const timeline = sortTimelineItems(report.timeline || [], report.dinas).filter(
    (t) => t.jamMulai || t.namaKegiatan.trim()
  );
  if (timeline.length > 0) {
    ensureSpace(24);
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X },
      head: [['JAM', 'KEGIATAN', 'URAIAN']],
      body: timeline.map((t) => [
        toAsciiPdfSafe(t.jamSelesai ? `${t.jamMulai || '-'} - ${t.jamSelesai}` : t.jamMulai || '-'),
        toAsciiPdfSafe(t.namaKegiatan || '-'),
        toAsciiPdfSafe(t.uraian || '-')
      ]),
      theme: 'grid',
      headStyles: { fillColor: [12, 74, 110], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
      bodyStyles: { fontSize: 8.2, textColor: [15, 23, 42] },
      columnStyles: { 0: { cellWidth: 32 }, 1: { cellWidth: 52, fontStyle: 'bold' } }
    });
    y = (doc as any).lastAutoTable.finalY + 6;
  }

  // C. Patroli & Peak Count
  const sessions = report.patroli || [];
  if (sessions.length > 0) {
    ensureSpace(30);
    const peak = calculatePeakCount(sessions, masterConfig);

    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X },
      head: [['SESI PATROLI', 'JAM', 'TOTAL EKOR', 'JML JENIS', 'TEMUAN / CATATAN']],
      body: sessions.map((s) => {
        const ss = calculateSessionSummary(s, masterConfig);
        const notes: string[] = [];
        if (s.lokasiPemotonganRumput.trim()) {
          notes.push(`Potong rumput: ${s.lokasiPemotonganRumput.trim()}`);
        }
        if (s.selectiveLethalStatus === 'Ada' && s.selectiveLethalItems.length > 0) {
          notes.push(
            `Selective lethal: ${s.selectiveLethalItems
              .map((i) => `${i.jenisSatwa} (${i.jumlah})`)
              .join(', ')}`
          );
        }
        if (s.temuanPenting.trim()) notes.push(s.temuanPenting.trim());
        return [
          `Sesi ${ss.sesiKe}`,
          toAsciiPdfSafe(ss.jamLabel),
          fmtInt(ss.totalEkor, 'id'),
          fmtInt(ss.jumlahJenis, 'id'),
          toAsciiPdfSafe(notes.join(' | ') || '-')
        ];
      }),
      theme: 'grid',
      headStyles: { fillColor: [12, 74, 110], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
      bodyStyles: { fontSize: 8.2, textColor: [15, 23, 42] },
      columnStyles: { 0: { cellWidth: 26, fontStyle: 'bold' }, 1: { cellWidth: 28 }, 2: { cellWidth: 22 }, 3: { cellWidth: 22 } }
    });
    y = (doc as any).lastAutoTable.finalY + 6;

    ensureSpace(30);
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X },
      head: [['PEAK COUNT PER ZONA', 'STATUS', 'JUMLAH PEAK', 'ALASAN TIDAK DIAMATI']],
      body: peak.totalPerZona.map((z) => [
        toAsciiPdfSafe(z.zonaNama),
        z.status === 'tidak_diamati' ? 'tidak diamati' : 'Diamati',
        z.status === 'tidak_diamati' ? 'tidak diamati' : `${fmtInt(z.total, 'id')} ekor`,
        toAsciiPdfSafe(z.alasanTidakDiamati.join(', ') || '-')
      ]),
      theme: 'grid',
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
      bodyStyles: { fontSize: 8.2, textColor: [15, 23, 42] }
    });
    y = (doc as any).lastAutoTable.finalY + 6;

    if (peak.totalPerJenis.length > 0) {
      ensureSpace(24);
      autoTable(doc, {
        startY: y,
        margin: { left: MARGIN_X, right: MARGIN_X },
        head: [['PEAK COUNT PER JENIS SATWA', 'KATEGORI', 'PEAK TOTAL']],
        body: [
          ...peak.totalPerJenis.map((sp) => [
            toAsciiPdfSafe(sp.jenisSatwa),
            sp.isPredator ? 'Predator' : 'Non-Predator',
            `${fmtInt(sp.total, 'id')} ekor`
          ]),
          ['TOTAL PEAK COUNT KESELURUHAN', '', `${fmtInt(peak.grandTotal, 'id')} ekor`]
        ],
        theme: 'grid',
        headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
        bodyStyles: { fontSize: 8.2, textColor: [15, 23, 42] }
      });
      y = (doc as any).lastAutoTable.finalY + 6;
    }
  }

  // D. Status Kendaraan
  if (report.statusKendaraan && report.statusKendaraan.length > 0) {
    ensureSpace(24);
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X },
      head: [['KENDARAAN', 'PLAT NOMOR', 'PEMAKAIAN', 'KONDISI', 'BBM %']],
      body: report.statusKendaraan.map((v) => [
        toAsciiPdfSafe(v.kode),
        toAsciiPdfSafe(v.platNomor || '-'),
        toAsciiPdfSafe(v.pemakaian || '-'),
        toAsciiPdfSafe(v.kondisi || '-'),
        v.bbmPersen !== null && v.bbmPersen !== undefined ? `${v.bbmPersen}%` : '-'
      ]),
      theme: 'grid',
      headStyles: { fillColor: [12, 74, 110], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
      bodyStyles: { fontSize: 8.2, textColor: [15, 23, 42] }
    });
    y = (doc as any).lastAutoTable.finalY + 6;
  }

  // E. Pemeriksaan Kendaraan (opsional)
  if (report.pemeriksaanKendaraan?.enabled) {
    ensureSpace(26);
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN_X, right: MARGIN_X },
      head: [['PEMERIKSAAN KENDARAAN (OPSIONAL)', 'STATUS', 'KETERANGAN']],
      body: [
        [
          'Metadata Pemeriksaan',
          toAsciiPdfSafe(report.pemeriksaanKendaraan.jam || '-'),
          toAsciiPdfSafe(
            `Pemeriksa: ${report.pemeriksaanKendaraan.pemeriksa || '-'} | Perusahaan: ${
              report.pemeriksaanKendaraan.perusahaan || '-'
            } | Penerima: ${report.pemeriksaanKendaraan.penerima || '-'}`
          )
        ],
        ...report.pemeriksaanKendaraan.items.map((it) => [
          toAsciiPdfSafe(it.nama),
          toAsciiPdfSafe(it.status || '-'),
          toAsciiPdfSafe(it.keterangan || '-')
        ])
      ],
      theme: 'grid',
      headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
      bodyStyles: { fontSize: 8, textColor: [15, 23, 42] }
    });
    y = (doc as any).lastAutoTable.finalY + 6;
  }

  // F. Ringkasan & Tindak Lanjut
  if (report.ringkasan.trim() || report.tindakLanjut.trim()) {
    ensureSpace(28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(12, 74, 110);
    doc.text('RINGKASAN & TINDAK LANJUT', MARGIN_X, y);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);
    if (report.ringkasan.trim()) {
      const wrapped = doc.splitTextToSize(toAsciiPdfSafe(`Ringkasan: ${report.ringkasan.trim()}`), contentWidth);
      doc.text(wrapped, MARGIN_X, y);
      y += wrapped.length * 4.5 + 3;
    }
    if (report.tindakLanjut.trim()) {
      ensureSpace(16);
      const wrapped = doc.splitTextToSize(
        toAsciiPdfSafe(`Tindak Lanjut: ${report.tindakLanjut.trim()}`),
        contentWidth
      );
      doc.text(wrapped, MARGIN_X, y);
      y += wrapped.length * 4.5 + 4;
    }
  }

  // Footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, pageHeight - 12, pageWidth - MARGIN_X, pageHeight - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.0);
    doc.setTextColor(100, 116, 139);
    doc.text(toAsciiPdfSafe(formatOfficialFooter('id')), MARGIN_X, pageHeight - 8);
    doc.setFont('helvetica', 'bold');
    doc.text(
      `Halaman ${p} dari ${totalPages}`,
      pageWidth - MARGIN_X,
      pageHeight - 8,
      { align: 'right' }
    );
  }

  return doc;
}

export function exportDailyActivityPDF(
  report: DailyActivityReport,
  masterConfig: DailyMasterConfig
): void {
  const doc = buildDailyActivityPdfDocument(report, masterConfig);
  const fileStamp = report.tanggal || new Date().toISOString().slice(0, 10);
  const shiftTag = report.dinas.includes('Malam') ? 'Malam' : report.dinas.includes('Pagi') ? 'Pagi' : 'Dinas';
  doc.save(`Laporan_Harian_WHU_${fileStamp}_${shiftTag}.pdf`);
}
