/**
 * reportNumberGenerator.ts
 * Utilitas penomoran dokumen resmi WHMS (Wildlife Hazard Management System)
 * PT Angkasa Pura Indonesia.
 *
 * Mengurutkan dan menetapkan nomor dokumen secara kronologis (sequential)
 * berdasarkan waktu pembuatan laporan (createdAt).
 * Format standar: WHU/{TYPE}/{TAHUN}/{BULAN}/{NOMOR_URUT_4_DIGIT}
 * Contoh:
 *   - Patroli Harian: WHU/PATROL/2026/09/0001, WHU/PATROL/2026/09/0002
 *   - Wildlife Occurrence: WHU/OCC/2026/09/0001, WHU/OCC/2026/09/0002
 *   - Wildlife Strike: WHU/STRIKE/2026/09/0001, WHU/STRIKE/2026/09/0002
 *   - Cek & Serah Kendaraan: WHU/VEH/2026/09/0001, WHU/VEH/2026/09/0002
 */

export type ReportTypeKey = 'WOR' | 'PATROL' | 'WHR' | 'OCC' | 'WSR' | 'STRIKE' | 'VEH';

export type ReportTypeInput =
  | ReportTypeKey
  | 'wor'
  | 'patrol'
  | 'whr'
  | 'occurrence'
  | 'wsr'
  | 'strike'
  | 'vehicle';

export interface ReportWithMeta {
  id?: string;
  reportNumber: string;
  createdAt?: string;
  hariTanggal?: string;
}

/**
 * Normalisasi tipe laporan menjadi kode prefix dokumen standar
 */
export function getReportPrefix(type: ReportTypeInput): ReportTypeKey {
  const t = String(type).toUpperCase();
  if (t.includes('WOR')) return 'WOR';
  if (t.includes('PATROL')) return 'PATROL';
  if (t.includes('WHR')) return 'WHR';
  if (t.includes('OCC')) return 'OCC';
  if (t.includes('WSR')) return 'WSR';
  if (t.includes('STRIKE')) return 'STRIKE';
  if (t.includes('VEH')) return 'VEH';
  return 'WOR';
}

function getEquivalentPrefixes(prefixKey: ReportTypeKey): string[] {
  if (prefixKey === 'WOR' || prefixKey === 'PATROL') return ['WHU/WOR/', 'WHU/PATROL/'];
  if (prefixKey === 'WHR' || prefixKey === 'OCC') return ['WHU/WHR/', 'WHU/OCC/'];
  if (prefixKey === 'WSR' || prefixKey === 'STRIKE') return ['WHU/WSR/', 'WHU/STRIKE/'];
  return [`WHU/${prefixKey}/`];
}

/**
 * Parse tanggal pembuatan menjadi objek { year, monthStr, dateObj }
 */
export function parseReportDate(dateOrIso?: string | Date): { year: number; monthStr: string; dateObj: Date } {
  let d: Date;
  if (!dateOrIso) {
    d = new Date();
  } else if (dateOrIso instanceof Date) {
    d = isNaN(dateOrIso.getTime()) ? new Date() : dateOrIso;
  } else {
    d = new Date(dateOrIso);
    if (isNaN(d.getTime())) {
      d = new Date();
    }
  }

  const year = d.getFullYear();
  const monthStr = String(d.getMonth() + 1).padStart(2, '0');
  return { year, monthStr, dateObj: d };
}

/**
 * Ekstrak komponen dari nomor laporan yang ada:
 * misal: "WHU/WOR/2026/09/0004" -> { prefix: 'WHU/WOR', year: 2026, month: '09', seq: 4 }
 */
export function parseExistingDocNumber(docNum?: string): {
  isValid: boolean;
  prefix?: string;
  year?: number;
  month?: string;
  seq?: number;
} {
  if (!docNum || typeof docNum !== 'string') return { isValid: false };
  const clean = docNum.trim();
  const match = clean.match(/^WHU\/([A-Z]+)\/(\d{4})\/(\d{2})\/(\d{1,6})$/i);
  if (!match) return { isValid: false };

  return {
    isValid: true,
    prefix: `WHU/${match[1].toUpperCase()}`,
    year: parseInt(match[2], 10),
    month: match[3],
    seq: parseInt(match[4], 10)
  };
}

/**
 * Generate nomor dokumen kronologis berikutnya untuk pembuatan laporan baru.
 * Nomor diurutkan berdasarkan laporan yang dibuat pada bulan dan tahun tersebut.
 */
export function generateSequentialReportNumber(
  type: ReportTypeInput,
  existingReports: ReportWithMeta[] = [],
  createdAtOrDate?: string | Date
): string {
  const prefixKey = getReportPrefix(type);
  const { year, monthStr } = parseReportDate(createdAtOrDate);

  // Target prefix bulan dan tahun: misal "WHU/WOR/2026/09/"
  const periodPrefix = `WHU/${prefixKey}/${year}/${monthStr}/`;
  const equivPeriodPrefixes = getEquivalentPrefixes(prefixKey).map((p) => `${p}${year}/${monthStr}/`);

  // Filter laporan yang dibuat pada tahun dan bulan yang sama
  const sameMonthReports = (existingReports || []).filter(r => {
    const rDate = parseReportDate(r.createdAt);
    if (rDate.year === year && rDate.monthStr === monthStr) return true;
    const upperNum = r.reportNumber ? r.reportNumber.toUpperCase() : '';
    if (equivPeriodPrefixes.some((p) => upperNum.startsWith(p))) {
      return true;
    }
    return false;
  });

  // Urutkan laporan yang sama periodenya secara kronologis berdasarkan waktu dibuat (createdAt)
  sameMonthReports.sort((a, b) => {
    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return timeA - timeB;
  });

  // Cari nomor urut terbesar yang terdaftar di periode ini yang merupakan sequential number (< 1000)
  let maxSeq = 0;
  const usedNumbers = new Set<string>();

  sameMonthReports.forEach(r => {
    if (!r.reportNumber) return;
    const upperNum = r.reportNumber.toUpperCase().trim();
    usedNumbers.add(upperNum);
    getEquivalentPrefixes(prefixKey).forEach((eqPrefix) => {
      if (upperNum.startsWith(eqPrefix)) {
        usedNumbers.add(upperNum.replace(eqPrefix, `WHU/${prefixKey}/`));
      }
    });
    const parsed = parseExistingDocNumber(r.reportNumber);
    if (parsed.isValid && parsed.year === year && parsed.month === monthStr && parsed.seq !== undefined) {
      if (parsed.seq < 1000 && parsed.seq > maxSeq) {
        maxSeq = parsed.seq;
      }
    }
  });

  let nextSeq = Math.max(sameMonthReports.length + 1, maxSeq + 1);

  let candidate = `${periodPrefix}${String(nextSeq).padStart(4, '0')}`;
  while (usedNumbers.has(candidate.toUpperCase())) {
    nextSeq++;
    candidate = `${periodPrefix}${String(nextSeq).padStart(4, '0')}`;
  }

  return candidate;
}

/**
 * Dapatkan nomor dokumen berurutan sesuai kapan laporan dibuat (chronological index).
 */
export function getChronologicalDocNumber(
  currentReport: ReportWithMeta,
  allReportsOfType: ReportWithMeta[] = [],
  fallbackType: ReportTypeKey = 'WOR'
): string {
  if (!currentReport) return '';

  const { year, monthStr } = parseReportDate(currentReport.createdAt);
  const parsedCurrent = parseExistingDocNumber(currentReport.reportNumber);

  // Tentukan prefix kode laporan (normalkan legacy PATROL->WOR, OCC->WHR, STRIKE->WSR sesuai fallbackType)
  let prefixKey: ReportTypeKey = fallbackType;
  if (parsedCurrent.isValid && parsedCurrent.prefix) {
    const rawType = parsedCurrent.prefix.replace('WHU/', '');
    const parsedPrefix = getReportPrefix(rawType as any);
    if (fallbackType === 'WOR' && parsedPrefix === 'PATROL') {
      prefixKey = 'WOR';
    } else if (fallbackType === 'WHR' && parsedPrefix === 'OCC') {
      prefixKey = 'WHR';
    } else if (fallbackType === 'WSR' && parsedPrefix === 'STRIKE') {
      prefixKey = 'WSR';
    } else {
      prefixKey = parsedPrefix;
    }
  }

  const periodPrefix = `WHU/${prefixKey}/${year}/${monthStr}/`;

  if (
    parsedCurrent.isValid &&
    parsedCurrent.year === year &&
    parsedCurrent.month === monthStr &&
    parsedCurrent.seq !== undefined &&
    parsedCurrent.seq < 1000
  ) {
    return `${periodPrefix}${String(parsedCurrent.seq).padStart(4, '0')}`;
  }

  // Jika nomor bernilai acak (> 1000 atau format lama), hitung urutan kronologis berdasarkan createdAt
  const samePeriodReports = (allReportsOfType || []).filter(r => {
    const rDate = parseReportDate(r.createdAt);
    return rDate.year === year && rDate.monthStr === monthStr;
  });

  // Urutkan dari yang paling awal dibuat
  samePeriodReports.sort((a, b) => {
    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return timeA - timeB;
  });

  // Cari posisi index currentReport dalam urutan kronologis
  const index = samePeriodReports.findIndex(r => r.id === currentReport.id || r.reportNumber === currentReport.reportNumber);
  const seqNumber = index >= 0 ? index + 1 : samePeriodReports.length + 1;

  return `${periodPrefix}${String(seqNumber).padStart(4, '0')}`;
}

/**
 * Format tanggal dan waktu pembuatan laporan secara resmi sesuai locale dokumen/antarmuka
 */
export function formatReportCreationTime(createdAt?: string | Date, lang: 'id' | 'en' = 'id'): string {
  if (!createdAt) return '-';
  const d = typeof createdAt === 'string' ? new Date(createdAt) : createdAt;
  if (isNaN(d.getTime())) return '-';

  const locale = lang === 'en' ? 'en-US' : 'id-ID';
  const dateStr = d.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta'
  });

  const timeStr = d.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta'
  });

  return `${dateStr}, ${timeStr} ${lang === 'en' ? 'WIB (UTC+7)' : 'WIB'}`;
}
