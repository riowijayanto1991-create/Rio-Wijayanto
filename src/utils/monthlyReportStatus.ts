import { BASELINE_2025_START_MONTH_INDEX } from '../data/wildlifePopulationAnalyticsData';
import type { AppLanguage } from '../i18n/types';

export type MonthRowDataState = 'populated' | 'current_month' | 'no_data';

export interface MonthMetricSnapshot {
  monthIndex: number;
  totalStrike: number;
  strikeWithDamage: number;
  totalOccurrence: number;
  totalPatroli: number;
  totalSatwa: number;
  notes?: string;
}

export interface MonthRowDisplayMeta {
  state: MonthRowDataState;
  hasData: boolean;
  isCurrentMonth: boolean;
  isPreBaseline2025: boolean;
  emptyPlaceholder: string; // 'Bulan berjalan' | 'Belum ada data' | ''
  noteFallback: string;
}

/**
 * Klasifikasi apakah satu bulan memiliki data operasional, sedang berjalan tanpa data,
 * atau belum memiliki data sama sekali — dipakai seragam oleh tabel cetak, grafik SVG cetak,
 * dan PDF korporat agar angka dan status selalu identik.
 */
export function classifyMonthRowData(
  row: MonthMetricSnapshot,
  yearNum: number,
  referenceDate: Date = new Date(),
  lang: AppLanguage = 'id'
): MonthRowDisplayMeta {
  const strike = Number(row.totalStrike) || 0;
  const dmg = Number(row.strikeWithDamage) || 0;
  const occ = Number(row.totalOccurrence) || 0;
  const patrol = Number(row.totalPatroli) || 0;
  const satwa = Number(row.totalSatwa) || 0;

  const isPreBaseline2025 = yearNum === 2025 && row.monthIndex < BASELINE_2025_START_MONTH_INDEX;
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth();
  const isCurrentMonth = yearNum === refYear && row.monthIndex === refMonth;

  const hasNumericData = strike > 0 || dmg > 0 || occ > 0 || patrol > 0 || satwa > 0;

  if (hasNumericData) {
    return {
      state: 'populated',
      hasData: true,
      isCurrentMonth,
      isPreBaseline2025,
      emptyPlaceholder: '',
      noteFallback: isCurrentMonth
        ? lang === 'en'
          ? 'Current month (active data)'
          : 'Bulan berjalan (data aktif)'
        : '-'
    };
  }

  if (isCurrentMonth) {
    return {
      state: 'current_month',
      hasData: false,
      isCurrentMonth: true,
      isPreBaseline2025,
      emptyPlaceholder: lang === 'en' ? 'Current month' : 'Bulan berjalan',
      noteFallback: lang === 'en' ? 'Current month (recording in progress)' : 'Bulan berjalan (pencatatan berlangsung)'
    };
  }

  return {
    state: 'no_data',
    hasData: false,
    isCurrentMonth: false,
    isPreBaseline2025,
    emptyPlaceholder: lang === 'en' ? 'No data yet' : 'Belum ada data',
    noteFallback: isPreBaseline2025
      ? lang === 'en'
        ? 'No data yet (Pre-baseline, begins Jul 2025)'
        : 'Belum ada data (Pra-baseline, mulai Jul 2025)'
      : lang === 'en'
      ? 'No data yet'
      : 'Belum ada data'
  };
}

/**
 * Memformat sel angka tabel laporan cetak: jika bulan tidak memiliki data
 * (atau bulan berjalan tanpa data), tampilkan teks label ("Belum ada data" / "Bulan berjalan")
 * alih-alih angka 0.
 */
export function formatMonthlyCellForReport(
  value: number,
  meta: MonthRowDisplayMeta,
  options?: { compactEmptyText?: string; suffix?: string; lang?: AppLanguage }
): string {
  if (!meta.hasData) {
    return options?.compactEmptyText || meta.emptyPlaceholder;
  }
  const locale = options?.lang === 'en' ? 'en-US' : 'id-ID';
  const formatted = Math.max(0, Math.round(Number(value) || 0)).toLocaleString(locale);
  return options?.suffix ? `${formatted}${options.suffix}` : formatted;
}
