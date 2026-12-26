export interface ArchiveSortableItem {
  type: 'patrol' | 'occurrence' | 'strike' | 'vehicle';
  id: string;
  number: string;
  dateIso: string;
  updatedAt?: string;
  raw: {
    createdAt?: string;
    updatedAt?: string;
    draftSavedAt?: string;
  };
}

function parseTimestampMs(value?: string): number {
  if (!value || typeof value !== 'string') return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function getArchiveSortTimestamp(item: ArchiveSortableItem): number {
  return Math.max(
    parseTimestampMs(item.raw?.updatedAt || item.updatedAt),
    parseTimestampMs(item.raw?.draftSavedAt),
    parseTimestampMs(item.raw?.createdAt)
  );
}

/**
 * Sorts unified archive entries newest-first across all report categories
 * (Patrol/WOR, Occurrence/WHR, Strike/WSR, Vehicle Check), so newly created
 * or updated reports always appear at the top of Arsip Laporan.
 */
export function sortUnifiedArchiveItems<T extends ArchiveSortableItem>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const timeDiff = getArchiveSortTimestamp(b) - getArchiveSortTimestamp(a);
    if (timeDiff !== 0) return timeDiff;

    const dateCmp = (b.dateIso || '').localeCompare(a.dateIso || '');
    if (dateCmp !== 0) return dateCmp;

    const numCmp = (b.number || '').localeCompare(a.number || '');
    if (numCmp !== 0) return numCmp;

    return (b.id || '').localeCompare(a.id || '');
  });
}
