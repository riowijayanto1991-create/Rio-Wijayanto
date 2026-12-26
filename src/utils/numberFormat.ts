import type { AppLanguage } from '../i18n/types';

const ID_INT_FORMATTER = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0
});

const EN_INT_FORMATTER = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0
});

/**
 * Format an integer quantity using locale thousands separator (id-ID uses dot: 1.336).
 * NEVER pass years, NIPs, document numbers, or page numbers into fmtInt.
 */
export function fmtInt(value: number | string | null | undefined, lang: AppLanguage = 'id'): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  const rounded = Math.round(num);
  return (lang === 'en' ? EN_INT_FORMATTER : ID_INT_FORMATTER).format(rounded);
}

/**
 * Format a decimal quantity with fixed fraction digits using Intl.NumberFormat('id-ID').
 */
export function fmtDec(
  value: number | string | null | undefined,
  digits: number = 2,
  lang: AppLanguage = 'id'
): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return (0).toFixed(digits).replace('.', lang === 'en' ? '.' : ',');
  return new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'id-ID', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(num);
}

/**
 * Format a percentage value with locale decimal separator and '%' suffix.
 * When `signed` is true, prefixes '+' for positive values and '-' for negative values.
 */
export function fmtPct(
  value: number | string | null | undefined,
  digits: number = 1,
  signed: boolean = false,
  lang: AppLanguage = 'id'
): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return lang === 'en' ? '0%' : '0%';
  const absFormatted = fmtDec(Math.abs(num), digits, lang);
  if (signed) {
    if (num > 0) return `+${absFormatted}%`;
    if (num < 0) return `-${absFormatted}%`;
  } else if (num < 0) {
    return `-${absFormatted}%`;
  }
  return `${absFormatted}%`;
}

/**
 * Format a calendar year (e.g. 2026) WITHOUT any thousands separator (never "2.026").
 */
export function fmtYear(year: number | string | null | undefined): string {
  const raw = String(year ?? '').trim();
  const match = raw.match(/\d{4}/);
  if (match) return match[0];
  const num = Number(year);
  if (Number.isFinite(num) && num > 0) return String(Math.trunc(num));
  return raw || '2026';
}

/**
 * Format an identifier (document number, NIP, page number) strictly without thousands separators.
 */
export function fmtIdCode(value: number | string | null | undefined): string {
  if (value === null || value === undefined) return '-';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(Math.trunc(value)) : '-';
  }
  return String(value).trim() || '-';
}
