import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, Plugin} from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// LINT.IfChange(aistudio_media_plugin)
function aistudioMediaPlugin(): Plugin {
  return {
    name: 'vite-plugin-aistudio-media',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url && req.url.startsWith('/assets/aistudio/')) {
          const rawPath = req.url.split('?')[0].split('#')[0];
          try {
            const decodedPath = decodeURIComponent(rawPath);
            const relativePath = decodedPath.replace(/^\//, '');
            const aistudioDir = path.resolve(
              __dirname,
              'public',
              'assets',
              'aistudio',
            );
            const filePath = path.resolve(__dirname, 'public', relativePath);
            if (
              filePath.startsWith(aistudioDir + path.sep) &&
              fs.existsSync(filePath) &&
              fs.statSync(filePath).isFile()
            ) {
              const ext = path.extname(filePath).toLowerCase();
              const mimeMap: Record<string, string> = {
                '.jpg': 'image/jpeg',
                '.jpeg': 'image/jpeg',
                '.png': 'image/png',
                '.gif': 'image/gif',
                '.webp': 'image/webp',
                '.svg': 'image/svg+xml',
                '.bmp': 'image/bmp',
                '.ico': 'image/x-icon',
                '.mp4': 'video/mp4',
                '.webm': 'video/webm',
                '.ogv': 'video/ogg',
                '.mp3': 'audio/mpeg',
                '.wav': 'audio/wav',
                '.ogg': 'audio/ogg',
                '.pdf': 'application/pdf',
              };
              res.setHeader(
                'Content-Type',
                mimeMap[ext] || 'application/octet-stream',
              );
              res.setHeader('Cache-Control', 'no-cache');
              fs.createReadStream(filePath).pipe(res);
              return;
            }
          } catch {
            // Fall through if URI decoding or file access fails
          }
        }
        next();
      });
    },
  };
}
// LINT.ThenChange(//depot/google3/java/com/google/alkali/boq/makersuite/applet_dev_service/templates/initializers/react_theme/vite.config.ts:aistudio_media_plugin)

function createLucideDirectImportPlugin(): Plugin {
  const exportToFile = new Map<string, string>();
  let loaded = false;

  const ensureMapLoaded = () => {
    if (loaded) return;
    loaded = true;
    try {
      const lucideEntry = path.resolve(
        __dirname,
        'node_modules/lucide-react/dist/esm/lucide-react.js',
      );
      if (!fs.existsSync(lucideEntry)) return;
      const content = fs.readFileSync(lucideEntry, 'utf8');
      const reExportRegex = /export\s*\{([^}]+)\}\s*from\s*['"](\.[^'"]+)['"]/g;
      let match: RegExpExecArray | null;
      while ((match = reExportRegex.exec(content)) !== null) {
        const specifiers = match[1].split(',');
        const relTarget = match[2].replace(/^\.\//, '');
        const resolvedPath = `lucide-react/dist/esm/${relTarget}`;
        for (const spec of specifiers) {
          const asMatch = spec.trim().match(/^default\s+as\s+([A-Za-z0-9_$]+)$/);
          if (asMatch) {
            exportToFile.set(asMatch[1], resolvedPath);
          }
        }
      }
    } catch {
      // Fallback to barrel import cleanly if anything fails
      exportToFile.clear();
    }
  };

  return {
    name: 'vite-plugin-lucide-direct-imports',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes(`${path.sep}src${path.sep}`) && !id.includes('/src/')) return null;
      if (!code.includes('lucide-react')) return null;

      ensureMapLoaded();
      if (exportToFile.size === 0) return null;

      let changed = false;
      const updated = code.replace(
        /^import\s*\{([^}]*)\}\s*from\s*['"]lucide-react['"]\s*;?/gm,
        (fullMatch, body) => {
          const items = body
            .split(',')
            .map((s: string) => s.trim())
            .filter(Boolean);
          if (items.length === 0) return fullMatch;

          const lines: string[] = [];
          for (const item of items) {
            if (item.startsWith('type ')) return fullMatch;
            const parts = item.split(/\s+as\s+/);
            const importedName = parts[0].trim();
            const localName = (parts[1] || parts[0]).trim();
            const targetPath = exportToFile.get(importedName);
            if (!targetPath) {
              return fullMatch;
            }
            lines.push(`import ${localName} from '${targetPath}';`);
          }
          changed = true;
          return lines.join('\n');
        },
      );

      return changed ? { code: updated, map: null } : null;
    },
  };
}

export default defineConfig(({ command }) => {
  const isBuild = command === 'build';
  return {
    esbuild: {
      jsx: 'automatic',
      jsxDev: !isBuild,
      legalComments: 'none',
    },
    ...(isBuild
      ? {
          define: {
            'process.env.NODE_ENV': JSON.stringify('production'),
          },
        }
      : {}),
    plugins: [
      createLucideDirectImportPlugin(),
      ...(command === 'serve' ? [react()] : []),
      tailwindcss(),
      aistudioMediaPlugin(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'icon.svg', 'soekarno-hatta-logo.svg'],
        manifest: {
          id: '/',
          name: 'WHU Operational System – PT Angkasa Pura Indonesia',
          short_name: 'WHU CGK',
          description: 'WHU Operational System • Wildlife Hazard Management • PT Angkasa Pura Indonesia • Soekarno-Hatta International Airport (CGK Airside)',
          theme_color: '#0f172a',
          background_color: '#0f172a',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
          categories: ['productivity', 'utilities', 'business'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          navigateFallback: null,
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024, // Allow caching up to 10MB for offline PDF and Excel capabilities
          globPatterns: ['**/*.{js,css,ico,png,svg,woff,woff2}'],
          runtimeCaching: [
            {
              urlPattern: ({ request }) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'html-navigation-cache',
                networkTimeoutSeconds: 3,
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: /\/api\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    resolve: {
      dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'recharts',
        'lucide-react',
        'leaflet',
        'jspdf',
        'jspdf-autotable',
        'xlsx',
        'qrcode',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'pdfjs-dist/legacy/build/pdf.mjs',
      ],
    },
    build: {
      target: 'es2020',
      sourcemap: false,
      reportCompressedSize: false,
      chunkSizeWarningLimit: 2000,
      rollupOptions: {
        onwarn(warning, warn) {
          if (warning.code === 'CIRCULAR_DEPENDENCY' || warning.code === 'EVAL') {
            return;
          }
          warn(warning);
        },
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
              return 'vendor-react';
            }
            if (id.includes('/firebase/') || id.includes('/@firebase/')) {
              return 'vendor-firebase';
            }
            if (id.includes('/recharts/') || id.includes('/d3-') || id.includes('/victory-vendor/')) {
              return 'vendor-charts';
            }
            if (id.includes('/pdfjs-dist/')) {
              return 'vendor-pdfjs';
            }
            if (
              id.includes('/jspdf') ||
              id.includes('/html2canvas') ||
              id.includes('/dompurify') ||
              id.includes('/canvg')
            ) {
              return 'vendor-pdf';
            }
            if (id.includes('/xlsx/')) {
              return 'vendor-excel';
            }
            if (id.includes('/leaflet/')) {
              return 'vendor-maps';
            }
            if (id.includes('/lucide-react/')) {
              return 'vendor-icons';
            }
            if (id.includes('/motion/') || id.includes('/framer-motion/')) {
              return 'vendor-motion';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
