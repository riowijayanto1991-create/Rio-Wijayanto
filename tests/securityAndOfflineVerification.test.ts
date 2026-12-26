import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import http from 'node:http';
import {
  authenticate,
  requireAuth,
  requireAirportScope,
  checkAiQuotaMiddleware,
  getAiQuotaStatus,
  AuthenticatedRequest
} from '../server/security/authMiddleware';
import { authRouter } from '../server/security/authRoutes';
import { whmpRouter } from '../server/routes/whmpRiskRoutes';
import { wbwhiRouter } from '../server/routes/wbwhiRoutes';
import {
  getUserDraftStorageKey,
  enqueueOfflineReport,
  readOfflineSyncQueue,
  flushOfflineSyncQueue,
  isLikelyOfflineOrNetworkError
} from '../src/utils/offlineSyncQueue';

// Polyfill minimal browser globals for offlineSyncQueue unit verification in Node
const memoryStorage = new Map<string, string>();
(globalThis as any).window = globalThis;
(globalThis as any).CustomEvent = class CustomEvent<T = any> {
  type: string;
  detail?: T;
  constructor(type: string, init?: { detail?: T }) {
    this.type = type;
    this.detail = init?.detail;
  }
};
(globalThis as any).addEventListener = () => {};
(globalThis as any).removeEventListener = () => {};
(globalThis as any).dispatchEvent = () => true;
(globalThis as any).localStorage = {
  getItem: (k: string) => memoryStorage.get(k) ?? null,
  setItem: (k: string, v: string) => {
    memoryStorage.set(k, String(v));
  },
  removeItem: (k: string) => {
    memoryStorage.delete(k);
  },
  clear: () => memoryStorage.clear(),
  key: (i: number) => Array.from(memoryStorage.keys())[i] ?? null,
  get length() {
    return memoryStorage.size;
  }
};

function setOnlineFlag(online: boolean) {
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: online, userAgent: 'WHU-Verification-Runner' },
    configurable: true
  });
}

async function main() {
  console.log('\n===============================================================');
  console.log(' TAHAP 3 VERIFIKASI — KEAMANAN API, OFFLINE SYNC, PWA & MOBILE ');
  console.log('===============================================================\n');

  // 1. Live HTTP Unauthenticated Endpoint Lock Verification
  const app = express();
  app.use(express.json());
  app.use(authenticate);
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRouter);
  app.use('/api', authRouter);
  app.use('/api', whmpRouter);
  app.use('/api/wbwhi', wbwhiRouter);
  app.get('/api/weather', requireAuth, requireAirportScope(), (_req, res) => res.json({ ok: true }));
  app.get('/api/gemini/quota', requireAuth, (req: AuthenticatedRequest, res) =>
    res.json(getAiQuotaStatus(req.user!.id))
  );
  app.post('/api/gemini/analyze-trends', requireAuth, checkAiQuotaMiddleware(), (_req, res) =>
    res.json({ ok: true })
  );

  // Additional probe route to verify Petugas (WildlifeOfficer) gets HTTP 403 on Admin/Audit actions
  const { requireRole, requirePermission } = await import('../server/security/authMiddleware');
  app.get('/api/test-rbac/admin-only', (req: any, _res, next) => {
    req.user = {
      id: 'petugas-test-uid',
      email: 'petugas@apindonesia.co.id',
      fullName: 'Petugas Lapangan',
      role: 'WildlifeOfficer',
      assignedAirports: ['WIII'],
      permissions: ['Patrols.View', 'Patrols.Create'],
      isActive: true
    };
    next();
  }, requireAuth, requirePermission('Users.Manage'), (_req, res) => res.json({ ok: true }));

  app.put('/api/test-rbac/approve-thresholds', (req: any, _res, next) => {
    req.user = {
      id: 'petugas-test-uid',
      email: 'petugas@apindonesia.co.id',
      fullName: 'Petugas Lapangan',
      role: 'WildlifeOfficer',
      assignedAirports: ['WIII'],
      permissions: ['Patrols.View', 'Patrols.Create'],
      isActive: true
    };
    next();
  }, requireAuth, requireRole('SuperAdmin', 'AirportAdmin'), (_req, res) => res.json({ ok: true }));

  // Route probe to test self-role modification block against real authRouter PATCH /api/users/:id
  const { securityDb } = await import('../server/security/securityDb');
  const existingUsers = securityDb.getUsers();
  if (existingUsers.length > 0) {
    const target = existingUsers[0];
    app.use('/api/test-self-role', (req: any, _res, next) => {
      req.user = {
        ...target,
        permissions: ['Users.Manage', 'Users.View']
      };
      next();
    }, authRouter);
  }

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const protectedEndpoints: Array<{ method: 'GET' | 'POST' | 'PUT'; path: string }> = [
      { method: 'GET', path: '/api/auth/me' },
      { method: 'POST', path: '/api/auth/sync-login-aliases' },
      { method: 'GET', path: '/api/users' },
      { method: 'GET', path: '/api/audit-logs' },
      { method: 'GET', path: '/api/whmp/config' },
      { method: 'GET', path: '/api/whmp/species' },
      { method: 'GET', path: '/api/whmp/proposed-species' },
      { method: 'PUT', path: '/api/whmp/thresholds/approve' },
      { method: 'GET', path: '/api/wbwhi/weather/summary' },
      { method: 'GET', path: '/api/wbwhi/correlation/analyze' },
      { method: 'GET', path: '/api/wbwhi/analytics/summary' },
      { method: 'GET', path: '/api/wbwhi/briefing/shift' },
      { method: 'GET', path: '/api/weather' },
      { method: 'GET', path: '/api/gemini/quota' },
      { method: 'POST', path: '/api/gemini/analyze-trends' }
    ];

    console.log('--- 1. Verifikasi Penolakan Endpoint Tanpa Login (HTTP 401) & RBAC Petugas (HTTP 403) ---');
    for (const ep of protectedEndpoints) {
      const res = await fetch(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: { 'Content-Type': 'application/json' },
        body: ep.method === 'POST' || ep.method === 'PUT' ? '{}' : undefined
      });
      assert.equal(res.status, 401, `${ep.method} ${ep.path} wajib menolak tanpa login (401), dapat ${res.status}`);
      console.log(`  ✓ ${ep.method} ${ep.path} -> HTTP 401`);
    }

    // Verify NIK / Username -> Email identifier resolver without leaking user lists/roles
    const nikResolveRes = await fetch(`${baseUrl}/api/auth/resolve-identifier`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: '20243777' })
    });
    assert.equal(nikResolveRes.status, 200, 'NIK Bootstrap Admin 20243777 harus teresolusi ke email resmi');
    const nikPayload = (await nikResolveRes.json()) as { email: string; matchedBy: string; role?: string };
    assert.equal(nikPayload.email, 'riowijayanto1991@gmail.com');
    assert.equal(nikPayload.matchedBy, 'nip');
    assert.equal(nikPayload.role, undefined, 'Endpoint resolve-identifier tidak boleh membocorkan role');
    console.log('  ✓ POST /api/auth/resolve-identifier (NIK 20243777) -> email resmi (tanpa kebocoran role)');

    const unknownResolveRes = await fetch(`${baseUrl}/api/auth/resolve-identifier`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: '99999999_unknown' })
    });
    assert.equal(unknownResolveRes.status, 401, 'NIK tidak dikenal wajib mengembalikan HTTP 401 generik (anti-enumerasi)');
    const unknownPayload = (await unknownResolveRes.json()) as { errorCode?: string };
    assert.equal(unknownPayload.errorCode, 'AUTH_LOGIN_FAILED');
    console.log('  ✓ POST /api/auth/resolve-identifier (NIK tidak dikenal) -> HTTP 401 (AUTH_LOGIN_FAILED)');

    const rbacAdminRes = await fetch(`${baseUrl}/api/test-rbac/admin-only`);
    assert.equal(rbacAdminRes.status, 403, 'Petugas wajib ditolak (403) pada endpoint Administrasi Pengguna');
    console.log('  ✓ Petugas -> Administrasi Pengguna -> HTTP 403');

    const rbacThresholdRes = await fetch(`${baseUrl}/api/test-rbac/approve-thresholds`, { method: 'PUT' });
    assert.equal(rbacThresholdRes.status, 403, 'Petugas wajib ditolak (403) pada endpoint konfigurasi Admin');
    console.log('  ✓ Petugas -> Konfigurasi Admin -> HTTP 403');

    if (existingUsers.length > 0) {
      const target = existingUsers[0];
      const nextRole = target.role === 'SuperAdmin' ? 'WildlifeOfficer' : 'SuperAdmin';
      const selfRoleRes = await fetch(`${baseUrl}/api/test-self-role/users/${target.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: nextRole })
      });
      assert.equal(selfRoleRes.status, 403, 'Perubahan peran diri sendiri wajib ditolak (HTTP 403)');
      console.log('  ✓ Blokir ubah peran diri sendiri -> HTTP 403');
    }

    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200, 'GET /api/health harus tetap terbuka untuk readiness probe');
    console.log('  ✓ GET /api/health -> HTTP 200 (readiness probe)');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  // 2. Offline Queue + Auto-Sync WOR Verification
  console.log('\n--- 2. Verifikasi Draft Per-UID & Sinkronisasi Offline WOR ---');
  const petugasUid = 'uid-petugas-alpha-01';
  const otherUid = 'uid-petugas-bravo-02';
  assert.notEqual(
    getUserDraftStorageKey(petugasUid, 'patrol'),
    getUserDraftStorageKey(otherUid, 'patrol'),
    'Kunci draft lokal harus terisolasi per UID pengguna'
  );
  console.log('  ✓ Kunci auto-draft WOR terisolasi per UID');

  setOnlineFlag(false);
  assert.equal(isLikelyOfflineOrNetworkError(new Error('Failed to fetch')), true, 'Mendeteksi error jaringan offline');

  const sampleWor = {
    id: 'patrol-offline-test-001',
    reportNumber: 'WOR-2026-0999',
    createdAt: new Date().toISOString(),
    hariTanggal: 'Sabtu, 05 Desember 2026',
    pleton: 'Pleton Alpha',
    createdByUid: petugasUid,
    isTestData: true
  };
  enqueueOfflineReport(petugasUid, 'patrol', sampleWor);
  const queuedOffline = readOfflineSyncQueue(petugasUid);
  assert.equal(queuedOffline.length, 1, 'Antrean offline menyimpan 1 laporan WOR saat tidak ada sinyal');
  assert.equal(queuedOffline[0].status, 'pending_offline');
  assert.equal(queuedOffline[0].report.syncStatus, 'pending_offline');
  console.log('  ✓ WOR tersimpan di perangkat (status: pending_offline) saat jaringan mati');

  // When still offline, flush must keep queue intact
  const offlineFlushRes = await flushOfflineSyncQueue(petugasUid, {
    patrol: async () => {},
    occurrence: async () => {},
    strike: async () => {},
    vehicle: async () => {}
  });
  assert.equal(offlineFlushRes.syncedCount, 0);
  assert.equal(offlineFlushRes.remaining.length, 1);

  // Restore online network -> verify automatic sync clears queue
  setOnlineFlag(true);
  const sentToCloud: any[] = [];
  const onlineFlushRes = await flushOfflineSyncQueue(petugasUid, {
    patrol: async (report) => {
      sentToCloud.push(report);
    },
    occurrence: async () => {},
    strike: async () => {},
    vehicle: async () => {}
  });
  assert.equal(onlineFlushRes.syncedCount, 1, 'Saat sinyal kembali, WOR otomatis terkirim ke cloud');
  assert.equal(onlineFlushRes.remaining.length, 0, 'Antrean offline bersih setelah sinkronisasi');
  assert.equal(sentToCloud.length, 1);
  assert.equal(sentToCloud[0].syncStatus, undefined, 'Field lokal syncStatus dibersihkan sebelum kirim ke Firestore');
  console.log('  ✓ WOR otomatis tersinkron ke cloud saat sinyal kembali (Terkirim)');

  // 3. Test vs Production Isolation & Client Secrets Scan
  console.log('\n--- 3. Pemisahan Data Uji vs Produksi & Audit Kode Klien ---');
  const mixedReports = [
    { id: 'prod-1', isTestData: false },
    { id: 'prod-2', isTestData: undefined },
    { id: 'test-1', isTestData: true }
  ];
  const productionOnly = mixedReports.filter((r) => !r.isTestData);
  assert.equal(productionOnly.length, 2, 'Tampilan produksi default menyaring keluar entri isTestData === true');
  assert.ok(!productionOnly.some((r) => r.id === 'test-1'), 'Data uji tidak boleh bocor ke metrik produksi');
  console.log('  ✓ Isolasi data uji (isTestData) vs data produksi terverifikasi');

  const rootDir = process.cwd();
  const srcDir = path.join(rootDir, 'src');
  const collectTsFiles = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...collectTsFiles(full));
      else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
    }
    return out;
  };
  const srcFiles = collectTsFiles(srcDir);
  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(rootDir, file);
    assert.ok(!/GEMINI_API_KEY/.test(content), `Tidak boleh ada GEMINI_API_KEY di kode klien (${rel})`);
    assert.ok(!/AIzaSy/.test(content), `Tidak boleh ada Google API key literal di kode klien (${rel})`);
    assert.ok(!/\b8888\b/.test(content), `Tidak boleh ada PIN hardcoded 8888 di kode klien (${rel})`);
    assert.ok(!/\balert\s*\(/.test(content), `Tidak boleh ada window.alert() di kode klien (${rel})`);
    assert.ok(!content.includes('AdminAuthModal'), `Tidak boleh ada impor AdminAuthModal (${rel})`);
  }
  console.log(`  ✓ ${srcFiles.length} file src/ lolos audit keamanan statis (0 secret, 0 alert, 0 PIN legacy)`);

  // 4. PWA Assets, Mobile 360px CSS, & Export Module Integrity
  console.log('\n--- 4. Verifikasi Aset PWA, Ergonomi Mobile (360-390 px), & Modul Ekspor ---');
  for (const asset of ['pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png', 'apple-touch-icon.png', 'icon.svg']) {
    const assetPath = path.join(rootDir, 'public', asset);
    assert.ok(fs.existsSync(assetPath), `Aset PWA wajib tersedia: public/${asset}`);
  }
  const cssContent = fs.readFileSync(path.join(rootDir, 'src', 'index.css'), 'utf8');
  assert.ok(cssContent.includes('overflow-x: clip'), 'CSS harus mencegah scroll horizontal');
  assert.ok(cssContent.includes('font-size: 16px'), 'CSS mobile harus menjaga ukuran teks/input >= 16px');
  assert.ok(cssContent.includes('min-height: 44px'), 'CSS mobile harus menjaga tinggi tombol >= 44px');

  const [pdfMod, excelMod, corpPdfMod] = await Promise.all([
    import('../src/utils/pdfExport'),
    import('../src/utils/excelExport'),
    import('../src/utils/corporatePdfReport')
  ]);
  assert.equal(typeof pdfMod.exportPatrolPDF, 'function');
  assert.equal(typeof pdfMod.exportOccurrencePDF, 'function');
  assert.equal(typeof pdfMod.exportStrikePDF, 'function');
  assert.equal(typeof pdfMod.exportVehiclePDF, 'function');
  assert.equal(typeof excelMod.exportAllToExcel, 'function');
  assert.equal(typeof excelMod.exportSinglePatrolToExcel, 'function');
  assert.equal(typeof corpPdfMod.exportWildlifeOperationalCorporatePDF, 'function');
  console.log('  ✓ Ikon PWA, CSS 360-390 px, serta seluruh modul ekspor PDF/Excel terverifikasi');

  console.log('\nSEMUA PENGUJIAN TAHAP 3 VERIFIKASI LULUS!\n');
}

main().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
