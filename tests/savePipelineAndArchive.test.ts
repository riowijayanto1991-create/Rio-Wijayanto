import assert from 'node:assert/strict';
import {
  extractFirestoreErrorText,
  isLikelyOfflineOrNetworkError,
  enqueueOfflineReport,
  mergeWithOfflineQueue,
  removeOfflineQueuedReport
} from '../src/utils/offlineSyncQueue';
import {
  stripAndSanitizeReportForFirestore,
  estimateUtf8Bytes,
  prepareReportPayloadForFirestore
} from '../src/services/firestoreService';
import { sortUnifiedArchiveItems, ArchiveSortableItem } from '../src/utils/archiveSortUtils';

// Polyfill minimal browser storage globals for Node test environment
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
    value: { onLine: online, userAgent: 'WHU-SavePipeline-Test' },
    configurable: true
  });
}

async function main() {
  console.log('\n======================================================');
  console.log(' SAVE PIPELINE, PAYLOAD SANITIZER & ARCHIVE SORT TESTS ');
  console.log('======================================================\n');

  // 1. JSON-wrapped Firestore error classification
  setOnlineFlag(true);
  const wrappedPermErr = new Error(
    JSON.stringify({
      error: '7 PERMISSION_DENIED: Missing or insufficient permissions.',
      operationType: 'write',
      path: 'patrol_reports/patrol-123'
    })
  );
  assert.ok(
    extractFirestoreErrorText(wrappedPermErr).includes('PERMISSION_DENIED'),
    'extractFirestoreErrorText unwraps inner error from handleFirestoreError JSON payload'
  );
  assert.equal(
    isLikelyOfflineOrNetworkError(wrappedPermErr),
    false,
    'PERMISSION_DENIED must never be misclassified as offline error'
  );

  assert.equal(
    isLikelyOfflineOrNetworkError(new Error('PAYLOAD_TOO_LARGE: Document exceeds limit')),
    false,
    'PAYLOAD_TOO_LARGE must never be misclassified as offline error'
  );
  assert.equal(
    isLikelyOfflineOrNetworkError({ code: 'invalid-argument', message: 'document exceeds maximum size' }),
    false,
    'invalid-argument / document exceeds must return false'
  );
  assert.equal(
    isLikelyOfflineOrNetworkError({ code: 'unavailable', message: 'The service is currently unavailable.' }),
    true,
    'Firestore unavailable error is detected as network/offline'
  );
  assert.equal(
    isLikelyOfflineOrNetworkError(new Error('Failed to get document because the client is offline.')),
    true,
    'Client offline error string is detected as network/offline'
  );
  console.log('  ✓ Error classification separates permission/validation errors from offline network failures');

  // 2. Strip syncStatus & sanitize undefined before Firestore write
  const rawPatrol = {
    id: 'patrol-test-001',
    reportNumber: 'WHU/WOR/2026/12/0001',
    createdAt: '2026-12-18T10:00:00.000Z',
    hariTanggal: '2026-12-18',
    pleton: 'Pleton Alpha',
    dinas: 'Pagi',
    syncStatus: 'pending_offline',
    optionalUndefined: undefined,
    nested: {
      keep: 'value',
      dropMe: undefined,
      arr: ['ok', undefined, { a: 1, b: undefined }]
    }
  };
  const sanitized = stripAndSanitizeReportForFirestore(rawPatrol);
  assert.equal('syncStatus' in sanitized, false, 'syncStatus is stripped before Firestore persistence');
  assert.equal('optionalUndefined' in sanitized, false, 'Top-level undefined keys are removed');
  assert.equal('dropMe' in sanitized.nested, false, 'Nested undefined keys are removed');
  assert.equal(sanitized.nested.arr.length, 2, 'Undefined array elements are stripped');
  assert.equal('b' in sanitized.nested.arr[1], false, 'Undefined fields inside array objects are stripped');
  assert.equal(rawPatrol.syncStatus, 'pending_offline', 'Original object is not mutated');

  // Large payload rejection over 980 KB when non-image strings bloat document
  const oversizedReport = {
    id: 'patrol-huge-001',
    reportNumber: 'WHU/WOR/2026/12/0002',
    createdAt: '2026-12-18T10:00:00.000Z',
    hugeText: 'x'.repeat(1_050_000)
  };
  assert.ok(estimateUtf8Bytes(oversizedReport) > 980_000);
  await assert.rejects(
    () => prepareReportPayloadForFirestore(oversizedReport),
    /PAYLOAD_TOO_LARGE/,
    'prepareReportPayloadForFirestore throws clear PAYLOAD_TOO_LARGE when > 980 KB'
  );
  console.log('  ✓ Payload sanitizer strips syncStatus/undefined and blocks >980KB payloads clearly');

  // 3. Offline queue snapshot merge preserves pending items until server catches up
  const uid = 'uid-archive-merge-01';
  memoryStorage.clear();
  enqueueOfflineReport(uid, 'patrol', {
    id: 'patrol-local-only',
    reportNumber: 'WHU/WOR/2026/12/0099',
    createdAt: '2026-12-18T12:00:00.000Z'
  });
  const serverSnapshot = [
    {
      id: 'patrol-cloud-001',
      reportNumber: 'WHU/WOR/2026/12/0001',
      createdAt: '2026-12-18T09:00:00.000Z'
    }
  ];
  const mergedBeforeSync = mergeWithOfflineQueue(serverSnapshot, uid, 'patrol');
  assert.equal(mergedBeforeSync.length, 2, 'Snapshot merge retains offline-queued report');
  assert.equal(mergedBeforeSync[0].id, 'patrol-local-only', 'Newer pending offline item sorts first');
  assert.equal((mergedBeforeSync[0] as any).syncStatus, 'pending_offline');

  removeOfflineQueuedReport(uid, 'patrol', 'patrol-local-only');
  const mergedAfterClear = mergeWithOfflineQueue(serverSnapshot, uid, 'patrol');
  assert.equal(mergedAfterClear.length, 1);
  console.log('  ✓ Snapshot merge preserves pending_offline items across server updates');

  // 4. Cross-type chronological archive sorting puts newest WOR/Vehicle above older Strike/Occurrence
  const unsortedArchive: ArchiveSortableItem[] = [
    {
      type: 'strike',
      id: 'strike-old',
      number: 'WHU/WSR/2026/12/0001',
      dateIso: '2026-12-10',
      raw: { createdAt: '2026-12-10T08:00:00.000Z' }
    },
    {
      type: 'occurrence',
      id: 'occ-mid',
      number: 'WHU/WHR/2026/12/0001',
      dateIso: '2026-12-15',
      raw: { createdAt: '2026-12-15T09:00:00.000Z' }
    },
    {
      type: 'patrol',
      id: 'patrol-newest',
      number: 'WHU/WOR/2026/12/0005',
      dateIso: '2026-12-18',
      raw: { createdAt: '2026-12-18T14:30:00.000Z' }
    },
    {
      type: 'vehicle',
      id: 'veh-updated',
      number: 'WHU/VEH/2026/12/0003',
      dateIso: '2026-12-17',
      updatedAt: '2026-12-18T16:00:00.000Z',
      raw: { createdAt: '2026-12-17T07:00:00.000Z', updatedAt: '2026-12-18T16:00:00.000Z' }
    }
  ];

  const sorted = sortUnifiedArchiveItems(unsortedArchive);
  assert.deepEqual(
    sorted.map((item) => item.id),
    ['veh-updated', 'patrol-newest', 'occ-mid', 'strike-old'],
    'Arsip sorts newest saved/updated items first across all 4 report categories'
  );
  console.log('  ✓ Cross-type Arsip Laporan sorting orders newest reports first regardless of type');

  console.log('\nALL SAVE PIPELINE & ARCHIVE SORT TESTS PASSED!\n');
}

main().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
