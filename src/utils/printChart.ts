/**
 * Utility to print a specific chart/report container cleanly in A4 Landscape
 * without hiding or altering any user data.
 */
export function printChartSection(elementId: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const target = document.getElementById(elementId);
  if (!target) {
    window.print();
    return;
  }

  target.setAttribute('data-print-target', 'true');
  document.body.classList.add('has-print-target');

  const cleanup = () => {
    target.removeAttribute('data-print-target');
    document.body.classList.remove('has-print-target');
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup);

  // Trigger a resize event so Recharts ResponsiveContainer measures clean print dimensions
  window.dispatchEvent(new Event('resize'));

  window.setTimeout(() => {
    try {
      window.print();
    } finally {
      // Fallback cleanup in case browser does not fire afterprint (e.g., certain mobile/iframe environments)
      window.setTimeout(cleanup, 1500);
    }
  }, 120);
}
