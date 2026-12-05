/**
 * Utility to print a specific report/chart container reliably in Chrome Desktop & Android (Skia/PDF).
 * - Waits for static inline SVG charts (`data-chart-ready="true"` / SVG primitives) to finish rendering.
 * - Converts any fallback <canvas> elements to crisp <img> snapshots before window.print() and restores on afterprint.
 * - Awaits two consecutive requestAnimationFrame ticks before invoking window.print().
 */

function nextAnimationFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 16);
    }
  });
}

export async function waitForPrintChartsReady(target: HTMLElement | null): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  // Wait briefly for web fonts to settle (non-blocking cap 250ms)
  if (document.fonts && document.fonts.ready) {
    await Promise.race([
      document.fonts.ready.catch(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, 250))
    ]);
  }

  // Ensure at least one static inline SVG chart (if present in container) has painted DOM nodes
  if (target) {
    const start = Date.now();
    while (Date.now() - start < 400) {
      const staticSvgs = target.querySelectorAll('svg.print-static-chart-svg');
      if (staticSvgs.length === 0) break;
      const allReady = Array.from(staticSvgs).every(
        (svg) => svg.querySelectorAll('rect, line, text').length > 0
      );
      if (allReady) break;
      await nextAnimationFrame();
    }
  }

  // Wait two full animation frames before calling window.print()
  await nextAnimationFrame();
  await nextAnimationFrame();
}

interface CanvasSnapshot {
  canvas: HTMLCanvasElement;
  img: HTMLImageElement;
  parent: Node;
}

function snapshotCanvasesForPrint(target: HTMLElement | null): () => void {
  if (!target || typeof document === 'undefined') return () => undefined;
  const snapshots: CanvasSnapshot[] = [];

  const canvases = Array.from(target.querySelectorAll('canvas'));
  canvases.forEach((canvas) => {
    if (!canvas.parentNode) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const img = document.createElement('img');
      img.src = dataUrl;
      img.alt = canvas.getAttribute('aria-label') || 'Grafik Cetak';
      img.className = `${canvas.className} print-canvas-snapshot`;
      img.style.width = canvas.style.width || '100%';
      img.style.height = canvas.style.height || 'auto';
      canvas.parentNode.replaceChild(img, canvas);
      snapshots.push({ canvas, img, parent: img.parentNode! });
    } catch {
      // Ignore tainted or unmounted canvases safely
    }
  });

  return () => {
    snapshots.forEach(({ canvas, img, parent }) => {
      try {
        if (img.parentNode === parent) {
          parent.replaceChild(canvas, img);
        }
      } catch {
        // Safe cleanup
      }
    });
  };
}

export async function printChartSection(elementId: string): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const target = document.getElementById(elementId);
  if (!target) {
    await waitForPrintChartsReady(null);
    window.print();
    return;
  }

  target.setAttribute('data-print-target', 'true');
  document.body.classList.add('has-print-target');

  const restoreCanvases = snapshotCanvasesForPrint(target);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    restoreCanvases();
    target.removeAttribute('data-print-target');
    document.body.classList.remove('has-print-target');
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup);

  // Notify responsive charts if any are still mounted, then await chart ready promise + 2 RAF frames
  window.dispatchEvent(new Event('resize'));
  await waitForPrintChartsReady(target);

  try {
    window.print();
  } finally {
    // Fallback cleanup in case Chrome Android/iFrame delays or omits afterprint
    window.setTimeout(cleanup, 1800);
  }
}
