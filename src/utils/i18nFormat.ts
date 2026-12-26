import { AppLanguage } from '../i18n/types';
import { EN_MONTHS, ID_MONTHS, getNormalizedMonthIndex } from './dateUtils';

const JAKARTA_TZ = 'Asia/Jakarta';

const ID_WEEKDAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const ID_MONTHS_CAP = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

/**
 * Parses ISO timestamps, YYYY-MM-DD, DD/MM/YYYY, or verbal Indonesian dates ("Senin, 07 Desember 2026")
 * into a safe Date anchored at Asia/Jakarta noon when date-only so timezone conversions never shift the calendar day.
 */
export function parseFlexibleDate(input: string | Date | null | undefined): Date | null {
  if (!input) return null;
  if (input instanceof Date) {
    return isNaN(input.getTime()) ? null : input;
  }

  const raw = String(input).trim();
  if (!raw) return null;

  // YYYY-MM-DD
  const ymd = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    return new Date(`${ymd[1]}-${ymd[2]}-${ymd[3]}T12:00:00+07:00`);
  }

  // Verbal Indonesian or English date: e.g. "Senin, 07 Desember 2026" or "07 Desember 2026"
  const stripped = raw.replace(/^[a-zA-Z]+,\s*/, '').trim();
  const verbalMatch = stripped.match(/^(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})/);
  if (verbalMatch) {
    const day = Number(verbalMatch[1]);
    const monthIdx = getNormalizedMonthIndex(verbalMatch[2]);
    const year = Number(verbalMatch[3]);
    if (monthIdx >= 0 && monthIdx <= 11 && day >= 1 && day <= 31) {
      const mm = String(monthIdx + 1).padStart(2, '0');
      const dd = String(day).padStart(2, '0');
      return new Date(`${year}-${mm}-${dd}T12:00:00+07:00`);
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yyyy = dmy[3];
    return new Date(`${yyyy}-${mm}-${dd}T12:00:00+07:00`);
  }

  const ts = Date.parse(raw);
  if (!isNaN(ts)) {
    return new Date(ts);
  }
  return null;
}

export function getTimezoneSuffix(lang: AppLanguage): string {
  return lang === 'en' ? 'WIB (UTC+7)' : 'WIB';
}

export function formatLocaleDate(
  dateInput: string | Date | null | undefined,
  lang: AppLanguage,
  options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
): string {
  if (!dateInput) return '-';
  const parsed = parseFlexibleDate(dateInput);
  if (!parsed) return String(dateInput);

  const locale = lang === 'en' ? 'en-US' : 'id-ID';
  return parsed.toLocaleDateString(locale, {
    ...options,
    timeZone: JAKARTA_TZ
  });
}

export function formatLocaleShortDate(
  dateInput: string | Date | null | undefined,
  lang: AppLanguage
): string {
  return formatLocaleDate(dateInput, lang, {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

export function formatLocaleTime(
  dateInput: string | Date | null | undefined,
  lang: AppLanguage,
  includeTz = true
): string {
  if (!dateInput) return '-';

  // Check plain HH:MM or HH:MM - HH:MM string
  if (typeof dateInput === 'string' && /^\d{1,2}:\d{2}(\s*[-–]\s*\d{1,2}:\d{2})?$/.test(dateInput.trim())) {
    const clean = dateInput.trim();
    return includeTz ? `${clean} ${getTimezoneSuffix(lang)}` : clean;
  }

  const parsed = parseFlexibleDate(dateInput);
  if (!parsed) return String(dateInput);

  const locale = lang === 'en' ? 'en-US' : 'id-ID';
  const formatted = parsed.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: JAKARTA_TZ
  });
  return includeTz ? `${formatted} ${getTimezoneSuffix(lang)}` : formatted;
}

export function formatLocaleDateTime(
  dateInput: string | Date | null | undefined,
  lang: AppLanguage
): string {
  if (!dateInput) return '-';
  const parsed = parseFlexibleDate(dateInput);
  if (!parsed) return String(dateInput);

  const datePart = formatLocaleShortDate(parsed, lang);
  const timePart = formatLocaleTime(parsed, lang, true);
  return `${datePart}, ${timePart}`;
}

export function formatLocaleNumber(
  value: number | null | undefined,
  lang: AppLanguage,
  options?: Intl.NumberFormatOptions
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '0';
  const locale = lang === 'en' ? 'en-US' : 'id-ID';
  return value.toLocaleString(locale, options);
}

export function formatMonthName(
  monthInput: number | string,
  lang: AppLanguage,
  short = false
): string {
  const idx = getNormalizedMonthIndex(monthInput);
  if (idx < 0 || idx > 11) return String(monthInput || '');
  const list = lang === 'en' ? EN_MONTHS : ID_MONTHS;
  const word = list[idx];
  const cap = word.charAt(0).toUpperCase() + word.slice(1);
  return short ? cap.slice(0, 3) : cap;
}

export function formatDurationText(rawDuration: string | null | undefined, lang: AppLanguage): string {
  const raw = String(rawDuration || '').trim();
  if (!raw) return '-';
  if (lang === 'en') {
    return raw
      .replace(/\bmenit\b/gi, 'minutes')
      .replace(/\bjam\b/gi, 'hours')
      .replace(/\bdetik\b/gi, 'seconds');
  }
  return raw
    .replace(/\bminutes?\b/gi, 'menit')
    .replace(/\bhours?\b/gi, 'jam')
    .replace(/\bseconds?\b/gi, 'detik');
}

/**
 * Formats an Indonesian weekday/month reference cleanly when generating a YYYY-MM-DD fallback display.
 */
export function formatIndonesiaAnchorDate(isoDate: string): string {
  const d = parseFlexibleDate(isoDate);
  if (!d) return isoDate;
  const wDay = ID_WEEKDAYS[d.getDay()];
  const day = String(d.getDate()).padStart(2, '0');
  const month = ID_MONTHS_CAP[d.getMonth()];
  const year = d.getFullYear();
  return `${wDay}, ${day} ${month} ${year}`;
}
