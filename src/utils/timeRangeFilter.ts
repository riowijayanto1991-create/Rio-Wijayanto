export type TimeRangePreset =
  | 'all'
  | 'today'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'custom';

export interface TimeRangeBounds {
  startDate: string;
  endDate: string;
}

export function getLocalIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTimeRangeForPreset(
  preset: Exclude<TimeRangePreset, 'custom'>,
  referenceDate: Date = new Date()
): TimeRangeBounds {
  if (preset === 'all') {
    return { startDate: '', endDate: '' };
  }

  const end = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  if (preset === 'today') {
    const iso = getLocalIsoDate(end);
    return { startDate: iso, endDate: iso };
  }

  if (preset === 'last_7_days') {
    const start = new Date(end);
    start.setDate(end.getDate() - 6);
    return { startDate: getLocalIsoDate(start), endDate: getLocalIsoDate(end) };
  }

  if (preset === 'last_30_days') {
    const start = new Date(end);
    start.setDate(end.getDate() - 29);
    return { startDate: getLocalIsoDate(start), endDate: getLocalIsoDate(end) };
  }

  if (preset === 'this_month') {
    const y = end.getFullYear();
    const m = end.getMonth();
    const firstDay = new Date(y, m, 1);
    const lastDay = new Date(y, m + 1, 0);
    return { startDate: getLocalIsoDate(firstDay), endDate: getLocalIsoDate(lastDay) };
  }

  // last_month
  const y = end.getMonth() === 0 ? end.getFullYear() - 1 : end.getFullYear();
  const m = end.getMonth() === 0 ? 11 : end.getMonth() - 1;
  const firstDay = new Date(y, m, 1);
  const lastDay = new Date(y, m + 1, 0);
  return { startDate: getLocalIsoDate(firstDay), endDate: getLocalIsoDate(lastDay) };
}

export function detectTimeRangePreset(
  startDate: string,
  endDate: string,
  referenceDate: Date = new Date()
): TimeRangePreset {
  if (!startDate && !endDate) {
    return 'all';
  }

  const presets: Exclude<TimeRangePreset, 'all' | 'custom'>[] = [
    'today',
    'last_7_days',
    'last_30_days',
    'this_month',
    'last_month'
  ];

  for (const preset of presets) {
    const bounds = getTimeRangeForPreset(preset, referenceDate);
    if (bounds.startDate === startDate && bounds.endDate === endDate) {
      return preset;
    }
  }

  return 'custom';
}

export function normalizeDateBounds(startDate: string, endDate: string): TimeRangeBounds {
  if (startDate && endDate && startDate > endDate) {
    return { startDate: endDate, endDate: startDate };
  }
  return { startDate, endDate };
}

export function matchesDateRange(
  itemIsoDate: string,
  fallbackDisplayDate: string,
  startDate: string,
  endDate: string
): boolean {
  if (!startDate && !endDate) return true;
  const { startDate: minDate, endDate: maxDate } = normalizeDateBounds(startDate, endDate);

  if (itemIsoDate) {
    if (minDate && itemIsoDate < minDate) return false;
    if (maxDate && itemIsoDate > maxDate) return false;
    return true;
  }

  if (minDate && fallbackDisplayDate < minDate) return false;
  return true;
}

export function formatIsoDateShort(isoStr: string): string {
  if (!isoStr) return '';
  const parts = isoStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return isoStr;
}
