import { 
  collection, 
  doc, 
  setDoc, 
  deleteDoc,
  onSnapshot, 
  getDocs,
  getDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  runTransaction
} from 'firebase/firestore';
import { db, handleFirestoreError, isFirestoreQuotaError, OperationType, testConnection } from '../lib/firebase';
import type { AllowlistUserEntry, AuditLogEntry } from '../types/security';
import type {
  AppLanguage,
  SpeciesOverrideDoc,
  TranslationAuditLogDoc,
  TranslationOverrideDoc
} from '../i18n/types';
import { toSafeFirestoreKeyId } from '../i18n/glossaryRegistry';
import { RosterPersonnel, OFFICIAL_ROSTER_PERSONNEL } from '../utils/dutyRosterService';
import { setRuntimeAcuanRegulasi, setRuntimeKopNamaDivisi } from '../utils/corporateTextRules';
import { 
  PatrolReport, 
  OccurrenceReport, 
  WildlifeStrikeReport, 
  ManagementRecipient, 
  NotificationLog,
  VehicleCheckReport,
  MonthlyReportDocument,
  DutyRosterDocument,
  ManualMonthlyWSREntry,
  ManualMonthlyWSRDoc,
  ExecutiveReportConfig,
  StrikeDamageCategory,
  DamageConfirmationSource,
  StrikeCostBreakdown,
  StrikeDamageAuditEntry,
  StrikeRateProposal,
  ReportRevisionEntry,
  ReportRevisionChange
} from '../types';
import {
  generateSequentialReportNumber,
  parseExistingDocNumber,
  parseReportDate
} from '../utils/reportNumberGenerator';
import { recordAuditEvent } from './auditService';
import {
  mapDamageCategoryToLegacyIndication,
  resolveStrikeDamageCategory
} from '../utils/strikeRateEngine';
import {
  createDefaultExecutiveReportConfig,
  normalizeExecutiveReportConfig
} from '../utils/executiveReportEngine';
import {
  ZoneConfigDocument
} from '../types/zoneConfig';
import { cloneDefaultZoneConfig, upsertOfficialZones1To3 } from '../config/defaultZoneConfig';
import {
  DailyActivityReport,
  DailyMasterConfig
} from '../types/dailyReport';
import {
  cloneDefaultDailyMasterConfig,
  normalizeDailyMasterConfig
} from '../config/defaultDailyMasterConfig';
import { 
  initialManagementRecipients
} from '../data/mockData';

const PATROL_COLLECTION = 'patrol_reports';
const OCCURRENCE_COLLECTION = 'occurrence_reports';
const STRIKE_COLLECTION = 'strike_reports';
const VEHICLE_COLLECTION = 'vehicle_reports';
const RECIPIENTS_COLLECTION = 'management_recipients';
const NOTIFICATION_LOGS_COLLECTION = 'notification_logs';
const MONTHLY_DOCS_COLLECTION = 'monthly_report_documents';
const DUTY_ROSTER_COLLECTION = 'duty_roster_documents';
const ROSTER_CONFIG_COLLECTION = 'roster_config';
const MANUAL_WSR_COLLECTION = 'monthly_wsr_manual';
const WHMS_SETTINGS_COLLECTION = 'whms_settings';
const ZONE_CONFIG_COLLECTION = 'zone_config';
const ZONE_CONFIG_DOC_ID = 'active';
const ALLOWLIST_COLLECTION = 'user_allowlist';
const AUDIT_LOGS_COLLECTION = 'audit_logs';
const I18N_OVERRIDES_COLLECTION = 'i18n_overrides';
const TRANSLATION_AUDIT_LOGS_COLLECTION = 'translation_audit_logs';
const SPECIES_OVERRIDES_COLLECTION = 'species_catalog_overrides';
const MIGRATION_SNAPSHOTS_COLLECTION = 'migration_snapshots';
const DAILY_REPORTS_COLLECTION = 'daily_reports';
const DAILY_MASTER_CONFIG_COLLECTION = 'daily_master_config';
const DAILY_MASTER_CONFIG_DOC_ID = 'active';
const STRIKE_RATE_PROPOSALS_COLLECTION = 'strike_rate_proposals';
const REPORT_COUNTERS_COLLECTION = 'report_counters';

/**
 * Remove legacy sample reports from Firestore if they exist
 */
export async function cleanSampleReportsFromFirestore() {
  const samplePatrolIds = ['patrol-001', 'patrol-002', 'patrol-003'];
  const sampleOccIds = ['occ-001', 'occ-002', 'occ-003'];
  const sampleStrikeIds = ['strike-001', 'strike-002'];
  const sampleNotifIds = ['notif-001', 'notif-002'];

  for (const id of samplePatrolIds) {
    try {
      await deleteDoc(doc(db, PATROL_COLLECTION, id));
    } catch {
      // ignore
    }
  }

  for (const id of sampleOccIds) {
    try {
      await deleteDoc(doc(db, OCCURRENCE_COLLECTION, id));
    } catch {
      // ignore
    }
  }

  for (const id of sampleStrikeIds) {
    try {
      await deleteDoc(doc(db, STRIKE_COLLECTION, id));
    } catch {
      // ignore
    }
  }

  for (const id of sampleNotifIds) {
    try {
      await deleteDoc(doc(db, NOTIFICATION_LOGS_COLLECTION, id));
    } catch {
      // ignore
    }
  }
}

const FIRESTORE_INIT_CACHE_KEY = 'whms_firestore_initialized_v1';

function buildCacheKey(key: string, scopeUid?: string): string {
  return scopeUid ? `whms_cache_${scopeUid}_${key}` : `whms_cache_${key}`;
}

function readCollectionCache<T>(key: string, scopeUid?: string): T | null {
  try {
    const raw = localStorage.getItem(buildCacheKey(key, scopeUid));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeCollectionCache<T>(key: string, data: T, scopeUid?: string): void {
  try {
    localStorage.setItem(buildCacheKey(key, scopeUid), JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Wipe all operational caches and legacy admin tokens on logout or account switch
 * while preserving user-scoped offline draft/sync queues.
 */
export function clearOperationalLocalCache(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (
        k.startsWith('whms_cache_') ||
        k.startsWith('whms_manual_wsr_') ||
        k === 'whms_auth_token' ||
        k === 'whu_admin_mode' ||
        k === 'whu_admin_pin' ||
        k === FIRESTORE_INIT_CACHE_KEY
      ) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}

function handleListenerError(
  error: any,
  collectionPath: string,
  onError?: (error: Error) => void
) {
  if (isFirestoreQuotaError(error)) {
    console.warn(`Firestore quota exceeded on "${collectionPath}". Using local cache.`);
  } else {
    try {
      handleFirestoreError(error, OperationType.GET, collectionPath);
    } catch {
      // Prevent unhandled async exception in Firestore onSnapshot callback
    }
  }
  if (onError) {
    onError(error instanceof Error ? error : new Error(String(error)));
  }
}

/**
 * Initialize Firestore baseline settings/cleanup (strictly restricted to active Administrators).
 */
export async function initializeFirestoreDatabase(isAdmin = false): Promise<boolean> {
  if (!isAdmin) {
    return testConnection();
  }

  try {
    const alreadySeeded = localStorage.getItem(FIRESTORE_INIT_CACHE_KEY) === 'true';
    if (alreadySeeded) {
      return true;
    }
  } catch {
    // ignore
  }

  const connected = await testConnection();
  if (!connected) {
    return false;
  }

  try {
    await cleanSampleReportsFromFirestore();

    for (const r of initialManagementRecipients) {
      await setDoc(doc(db, RECIPIENTS_COLLECTION, r.id), r, { merge: true });
    }

    try {
      const persDocRef = doc(db, ROSTER_CONFIG_COLLECTION, 'active_roster_personnel');
      const persSnap = await getDoc(persDocRef);
      if (!persSnap.exists()) {
        await setDoc(persDocRef, {
          ...OFFICIAL_ROSTER_PERSONNEL,
          updatedAt: new Date().toISOString()
        });
      } else {
        const data = persSnap.data();
        const alphaHasNurjaya = data?.ALPHA?.some((p: any) => p.nama === 'NURJAYA');
        if (!alphaHasNurjaya) {
          await setDoc(persDocRef, {
            ...OFFICIAL_ROSTER_PERSONNEL,
            updatedAt: new Date().toISOString()
          }, { merge: true });
        }
      }
    } catch (e) {
      if (isFirestoreQuotaError(e)) return false;
      console.warn('Notice seeding active roster personnel to Firestore:', e);
    }

    try {
      localStorage.setItem(FIRESTORE_INIT_CACHE_KEY, 'true');
    } catch {
      // ignore
    }
    return true;
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      return false;
    }
    console.warn('Initial Firestore initialization notice:', error);
    return true;
  }
}

/**
 * Real-time listener for Patrol Reports (UID-scoped for Petugas / WildlifeOfficer)
 */
export function subscribeToPatrolReports(
  onUpdate: (reports: PatrolReport[]) => void,
  onError?: (error: Error) => void,
  scopeUid?: string
) {
  const cached = readCollectionCache<PatrolReport[]>(PATROL_COLLECTION, scopeUid);
  if (cached && cached.length > 0) {
    onUpdate(cached);
  }

  const colRef = collection(db, PATROL_COLLECTION);
  const qRef = scopeUid ? query(colRef, where('createdByUid', '==', scopeUid)) : colRef;
  return onSnapshot(
    qRef,
    (snapshot) => {
      const reports: PatrolReport[] = [];
      snapshot.forEach((docSnap) => {
        reports.push(docSnap.data() as PatrolReport);
      });
      reports.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      writeCollectionCache(PATROL_COLLECTION, reports, scopeUid);
      onUpdate(reports);
    },
    (error) => handleListenerError(error, PATROL_COLLECTION, onError)
  );
}

/**
 * Real-time listener for Occurrence Reports (UID-scoped for Petugas / WildlifeOfficer)
 */
export function subscribeToOccurrenceReports(
  onUpdate: (reports: OccurrenceReport[]) => void,
  onError?: (error: Error) => void,
  scopeUid?: string
) {
  const cached = readCollectionCache<OccurrenceReport[]>(OCCURRENCE_COLLECTION, scopeUid);
  if (cached && cached.length > 0) {
    onUpdate(cached);
  }

  const colRef = collection(db, OCCURRENCE_COLLECTION);
  const qRef = scopeUid ? query(colRef, where('createdByUid', '==', scopeUid)) : colRef;
  return onSnapshot(
    qRef,
    (snapshot) => {
      const reports: OccurrenceReport[] = [];
      snapshot.forEach((docSnap) => {
        reports.push(docSnap.data() as OccurrenceReport);
      });
      reports.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      writeCollectionCache(OCCURRENCE_COLLECTION, reports, scopeUid);
      onUpdate(reports);
    },
    (error) => handleListenerError(error, OCCURRENCE_COLLECTION, onError)
  );
}

/**
 * Real-time listener for Strike Reports (UID-scoped for Petugas / WildlifeOfficer)
 */
export function subscribeToStrikeReports(
  onUpdate: (reports: WildlifeStrikeReport[]) => void,
  onError?: (error: Error) => void,
  scopeUid?: string
) {
  const cached = readCollectionCache<WildlifeStrikeReport[]>(STRIKE_COLLECTION, scopeUid);
  if (cached && cached.length > 0) {
    onUpdate(cached);
  }

  const colRef = collection(db, STRIKE_COLLECTION);
  const qRef = scopeUid ? query(colRef, where('createdByUid', '==', scopeUid)) : colRef;
  return onSnapshot(
    qRef,
    (snapshot) => {
      const reports: WildlifeStrikeReport[] = [];
      snapshot.forEach((docSnap) => {
        reports.push(docSnap.data() as WildlifeStrikeReport);
      });
      reports.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      writeCollectionCache(STRIKE_COLLECTION, reports, scopeUid);
      onUpdate(reports);
    },
    (error) => handleListenerError(error, STRIKE_COLLECTION, onError)
  );
}

/**
 * Real-time listener for Vehicle Inspection Reports (UID-scoped for Petugas / WildlifeOfficer)
 */
export function subscribeToVehicleReports(
  onUpdate: (reports: VehicleCheckReport[]) => void,
  onError?: (error: Error) => void,
  scopeUid?: string
) {
  const cached = readCollectionCache<VehicleCheckReport[]>(VEHICLE_COLLECTION, scopeUid);
  if (cached && cached.length > 0) {
    onUpdate(cached);
  }

  const colRef = collection(db, VEHICLE_COLLECTION);
  const qRef = scopeUid ? query(colRef, where('createdByUid', '==', scopeUid)) : colRef;
  return onSnapshot(
    qRef,
    (snapshot) => {
      const reports: VehicleCheckReport[] = [];
      snapshot.forEach((docSnap) => {
        reports.push(docSnap.data() as VehicleCheckReport);
      });
      reports.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      writeCollectionCache(VEHICLE_COLLECTION, reports, scopeUid);
      onUpdate(reports);
    },
    (error) => handleListenerError(error, VEHICLE_COLLECTION, onError)
  );
}

/**
 * Real-time listener for Management Recipients
 */
export function subscribeToManagementRecipients(
  onUpdate: (recipients: ManagementRecipient[]) => void,
  onError?: (error: Error) => void
) {
  const cached = readCollectionCache<ManagementRecipient[]>(RECIPIENTS_COLLECTION);
  if (cached && cached.length > 0) {
    onUpdate(cached);
  }

  const colRef = collection(db, RECIPIENTS_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const recipients: ManagementRecipient[] = [];
      snapshot.forEach((docSnap) => {
        const item = docSnap.data() as ManagementRecipient;
        recipients.push({
          ...item,
          name: item.role || item.name
        });
      });
      if (recipients.length > 0) {
        writeCollectionCache(RECIPIENTS_COLLECTION, recipients);
        onUpdate(recipients);
      }
    },
    (error) => handleListenerError(error, RECIPIENTS_COLLECTION, onError)
  );
}

/**
 * Real-time listener for Notification Logs (UID-scoped for Petugas / WildlifeOfficer)
 */
export function subscribeToNotificationLogs(
  onUpdate: (logs: NotificationLog[]) => void,
  onError?: (error: Error) => void,
  scopeUid?: string
) {
  const cached = readCollectionCache<NotificationLog[]>(NOTIFICATION_LOGS_COLLECTION, scopeUid);
  if (cached && cached.length > 0) {
    onUpdate(cached);
  }

  const colRef = collection(db, NOTIFICATION_LOGS_COLLECTION);
  const qRef = scopeUid ? query(colRef, where('createdByUid', '==', scopeUid)) : colRef;
  return onSnapshot(
    qRef,
    (snapshot) => {
      const logs: NotificationLog[] = [];
      snapshot.forEach((docSnap) => {
        logs.push(docSnap.data() as NotificationLog);
      });
      logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      writeCollectionCache(NOTIFICATION_LOGS_COLLECTION, logs, scopeUid);
      onUpdate(logs);
    },
    (error) => handleListenerError(error, NOTIFICATION_LOGS_COLLECTION, onError)
  );
}

/**
 * Deeply clean object so that no `undefined` values are sent to Firestore
 */
function sanitizeForFirestore(obj: any): any {
  if (obj === undefined) return null;
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    return obj.filter((item) => item !== undefined).map(sanitizeForFirestore);
  }
  const sanitized: any = {};
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (val !== undefined) {
      sanitized[key] = sanitizeForFirestore(val);
    }
  }
  return sanitized;
}

export function stripAndSanitizeReportForFirestore<T extends Record<string, any>>(
  report: T
): Record<string, any> {
  const { syncStatus: _ignoredSyncStatus, ...persistable } = report as T & { syncStatus?: unknown };
  return sanitizeForFirestore(persistable);
}

export function estimateUtf8Bytes(value: unknown): number {
  const json = JSON.stringify(value);
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length;
  }
  return json.length * 2;
}

async function downscaleImageDataUrl(
  dataUrl: string,
  maxDimension: number,
  quality: number
): Promise<string> {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof dataUrl !== 'string' ||
    !dataUrl.startsWith('data:image/')
  ) {
    return dataUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(dataUrl);
    img.onload = () => {
      try {
        let width = img.width || maxDimension;
        let height = img.height || maxDimension;
        if (width > height) {
          if (width > maxDimension) {
            height = Math.max(1, Math.round((height * maxDimension) / width));
            width = maxDimension;
          }
        } else if (height > maxDimension) {
          width = Math.max(1, Math.round((width * maxDimension) / height));
          height = maxDimension;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const nextUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(nextUrl.length < dataUrl.length ? nextUrl : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.src = dataUrl;
  });
}

const FIRESTORE_SAFE_PAYLOAD_BYTES = 850_000;
const FIRESTORE_HARD_LIMIT_BYTES = 980_000;

export async function prepareReportPayloadForFirestore<T extends Record<string, any>>(
  report: T
): Promise<Record<string, any>> {
  let cleaned = stripAndSanitizeReportForFirestore(report);
  if (estimateUtf8Bytes(cleaned) <= FIRESTORE_SAFE_PAYLOAD_BYTES) {
    return cleaned;
  }

  if (Array.isArray(cleaned.fotos) && cleaned.fotos.length > 0) {
    const steps: Array<{ maxDim: number; quality: number }> = [
      { maxDim: 960, quality: 0.65 },
      { maxDim: 720, quality: 0.55 },
      { maxDim: 560, quality: 0.45 },
      { maxDim: 420, quality: 0.38 }
    ];
    for (const step of steps) {
      cleaned = {
        ...cleaned,
        fotos: await Promise.all(
          cleaned.fotos.map((item: unknown) =>
            typeof item === 'string'
              ? downscaleImageDataUrl(item, step.maxDim, step.quality)
              : Promise.resolve(item)
          )
        )
      };
      if (estimateUtf8Bytes(cleaned) <= FIRESTORE_SAFE_PAYLOAD_BYTES) {
        return cleaned;
      }
    }
  }

  if (estimateUtf8Bytes(cleaned) > FIRESTORE_HARD_LIMIT_BYTES) {
    throw new Error(
      'PAYLOAD_TOO_LARGE: Ukuran total dokumen/foto melebihi batas 1 MB penyimpanan cloud. Kurangi jumlah foto lalu coba lagi.'
    );
  }
  return cleaned;
}

/**
 * Save Patrol Report to Firestore
 */
export async function savePatrolReportToFirestore(report: PatrolReport) {
  try {
    const cleaned = await prepareReportPayloadForFirestore(report);
    await setDoc(doc(db, PATROL_COLLECTION, report.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${PATROL_COLLECTION}/${report.id}`);
  }
}

/**
 * Save Occurrence Report to Firestore
 */
export async function saveOccurrenceReportToFirestore(report: OccurrenceReport) {
  try {
    const cleaned = await prepareReportPayloadForFirestore(report);
    await setDoc(doc(db, OCCURRENCE_COLLECTION, report.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${OCCURRENCE_COLLECTION}/${report.id}`);
  }
}

/**
 * Save Wildlife Strike Report to Firestore
 */
export async function saveStrikeReportToFirestore(report: WildlifeStrikeReport) {
  try {
    const cleaned = await prepareReportPayloadForFirestore(report);
    await setDoc(doc(db, STRIKE_COLLECTION, report.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${STRIKE_COLLECTION}/${report.id}`);
  }
}

/**
 * Save Notification Log to Firestore
 */
export async function saveNotificationLogToFirestore(log: NotificationLog) {
  try {
    const cleaned = sanitizeForFirestore(log);
    await setDoc(doc(db, NOTIFICATION_LOGS_COLLECTION, log.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${NOTIFICATION_LOGS_COLLECTION}/${log.id}`);
  }
}

/**
 * Update Recipients in Firestore
 */
export async function saveRecipientsToFirestore(recipients: ManagementRecipient[]) {
  try {
    for (const r of recipients) {
      const cleaned = sanitizeForFirestore(r);
      await setDoc(doc(db, RECIPIENTS_COLLECTION, r.id), cleaned);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, RECIPIENTS_COLLECTION);
  }
}

export async function deleteRecipientFromFirestore(id: string) {
  try {
    await deleteDoc(doc(db, RECIPIENTS_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${RECIPIENTS_COLLECTION}/${id}`);
  }
}

/**
 * Delete Patrol Report from Firestore
 */
export async function deletePatrolReportFromFirestore(id: string) {
  try {
    await deleteDoc(doc(db, PATROL_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${PATROL_COLLECTION}/${id}`);
  }
}

/**
 * Delete Occurrence Report from Firestore
 */
export async function deleteOccurrenceReportFromFirestore(id: string) {
  try {
    await deleteDoc(doc(db, OCCURRENCE_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${OCCURRENCE_COLLECTION}/${id}`);
  }
}

/**
 * Delete Wildlife Strike Report from Firestore
 */
export async function deleteStrikeReportFromFirestore(id: string) {
  try {
    await deleteDoc(doc(db, STRIKE_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${STRIKE_COLLECTION}/${id}`);
  }
}

/**
 * Save Vehicle Check Report to Firestore
 */
export async function saveVehicleReportToFirestore(report: VehicleCheckReport) {
  try {
    const cleaned = await prepareReportPayloadForFirestore(report);
    await setDoc(doc(db, VEHICLE_COLLECTION, report.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${VEHICLE_COLLECTION}/${report.id}`);
  }
}

/**
 * Delete Vehicle Check Report from Firestore
 */
export async function deleteVehicleReportFromFirestore(id: string) {
  try {
    await deleteDoc(doc(db, VEHICLE_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${VEHICLE_COLLECTION}/${id}`);
  }
}

/**
 * Real-time listener for Monthly Report Documents (PDF & Word archives)
 */
export function subscribeToMonthlyDocuments(
  onUpdate: (documents: MonthlyReportDocument[]) => void,
  onError?: (error: Error) => void
) {
  const cached = readCollectionCache<MonthlyReportDocument[]>(MONTHLY_DOCS_COLLECTION);
  if (cached && cached.length > 0) {
    onUpdate(cached);
  }

  const colRef = collection(db, MONTHLY_DOCS_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const documents: MonthlyReportDocument[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as MonthlyReportDocument;
        if (data && data.id) {
          documents.push(data);
        }
      });
      // Sort newest upload first, then by year and month
      documents.sort((a, b) => {
        const timeA = a.uploadedAt ? new Date(a.uploadedAt).getTime() : 0;
        const timeB = b.uploadedAt ? new Date(b.uploadedAt).getTime() : 0;
        return timeB - timeA;
      });
      writeCollectionCache(MONTHLY_DOCS_COLLECTION, documents);
      onUpdate(documents);
    },
    (error) => handleListenerError(error, MONTHLY_DOCS_COLLECTION, onError)
  );
}

/**
 * Save Monthly Report Document (PDF or Word) to Firestore
 * NOTE: Firestore documents have a strict 1MB size limit. For large attachments (>600KB),
 * the document metadata and operational metrics are saved to Firestore, while the file binary
 * is preserved in client IndexedDB storage.
 */
export async function saveMonthlyDocumentToFirestore(document: MonthlyReportDocument) {
  try {
    const cleaned = sanitizeForFirestore(document);
    // If base64 fileData exceeds 600KB, omit fileData from Firestore payload
    if (cleaned.fileData && typeof cleaned.fileData === 'string' && cleaned.fileData.length > 600000) {
      delete cleaned.fileData;
    }
    await setDoc(doc(db, MONTHLY_DOCS_COLLECTION, document.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${MONTHLY_DOCS_COLLECTION}/${document.id}`);
  }
}

/**
 * Delete Monthly Report Document from Firestore
 */
export async function deleteMonthlyDocumentFromFirestore(id: string) {
  try {
    await deleteDoc(doc(db, MONTHLY_DOCS_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${MONTHLY_DOCS_COLLECTION}/${id}`);
  }
}

/**
 * Real-time listener for Duty Roster Documents (Excel & PDF)
 */
export function subscribeToDutyRosterDocuments(
  onUpdate: (documents: DutyRosterDocument[]) => void,
  onError?: (error: Error) => void
) {
  const cached = readCollectionCache<DutyRosterDocument[]>(DUTY_ROSTER_COLLECTION);
  if (cached && cached.length > 0) {
    onUpdate(cached);
  }

  const colRef = collection(db, DUTY_ROSTER_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const documents: DutyRosterDocument[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as DutyRosterDocument;
        if (data && data.id) {
          documents.push(data);
        }
      });
      // Sort newest upload first
      documents.sort((a, b) => {
        const timeA = a.uploadedAt ? new Date(a.uploadedAt).getTime() : 0;
        const timeB = b.uploadedAt ? new Date(b.uploadedAt).getTime() : 0;
        return timeB - timeA;
      });
      writeCollectionCache(DUTY_ROSTER_COLLECTION, documents);
      onUpdate(documents);
    },
    (error) => handleListenerError(error, DUTY_ROSTER_COLLECTION, onError)
  );
}

/**
 * Save Duty Roster Document (Excel or PDF) to Firestore
 */
export async function saveDutyRosterDocumentToFirestore(rosterDoc: DutyRosterDocument) {
  try {
    const cleaned = sanitizeForFirestore(rosterDoc);
    // If base64 fileData exceeds 600KB, omit fileData from Firestore payload
    if (cleaned.fileData && typeof cleaned.fileData === 'string' && cleaned.fileData.length > 600000) {
      delete cleaned.fileData;
    }
    await setDoc(doc(db, DUTY_ROSTER_COLLECTION, rosterDoc.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${DUTY_ROSTER_COLLECTION}/${rosterDoc.id}`);
  }
}

/**
 * Delete Duty Roster Document from Firestore
 */
export async function deleteDutyRosterDocumentFromFirestore(id: string) {
  try {
    await deleteDoc(doc(db, DUTY_ROSTER_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${DUTY_ROSTER_COLLECTION}/${id}`);
  }
}

/**
 * Real-time listener for Active Roster Personnel across all devices
 */
export function subscribeToActiveRosterPersonnel(
  onUpdate: (personnel: Record<'ALPHA' | 'BRAVO' | 'CHARLIE' | 'DELTA', RosterPersonnel[]>) => void,
  onError?: (error: Error) => void
) {
  const docRef = doc(db, ROSTER_CONFIG_COLLECTION, 'active_roster_personnel');
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        if (data && data.ALPHA && data.BRAVO && data.CHARLIE && data.DELTA) {
          onUpdate(data as Record<'ALPHA' | 'BRAVO' | 'CHARLIE' | 'DELTA', RosterPersonnel[]>);
        }
      }
    },
    (error) => {
      console.warn('Active roster personnel subscription notice:', error);
      if (onError) onError(error);
    }
  );
}

/**
 * Save / Broadcast Active Roster Personnel update to Firestore (syncs across all devices)
 */
export async function saveActiveRosterPersonnelToFirestore(
  personnel: Record<'ALPHA' | 'BRAVO' | 'CHARLIE' | 'DELTA', RosterPersonnel[]>
) {
  try {
    const docRef = doc(db, ROSTER_CONFIG_COLLECTION, 'active_roster_personnel');
    await setDoc(docRef, {
      ...personnel,
      updatedAt: new Date().toISOString()
    }, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ROSTER_CONFIG_COLLECTION}/active_roster_personnel`);
  }
}

/**
 * Local Storage key helper for Manual Monthly WSR
 */
const getManualWSRStorageKey = (year: number | string) => `whms_manual_wsr_${year}`;

/**
 * Get manual monthly WSR entries from localStorage cache
 */
export function getManualMonthlyWSRLocal(year: number | string): Record<number, ManualMonthlyWSREntry> | null {
  try {
    const raw = localStorage.getItem(getManualWSRStorageKey(year));
    if (raw) {
      return JSON.parse(raw);
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Save manual monthly WSR entries to localStorage cache
 */
export function saveManualMonthlyWSRLocal(year: number | string, entries: Record<number, ManualMonthlyWSREntry>): void {
  try {
    localStorage.setItem(getManualWSRStorageKey(year), JSON.stringify(entries));
  } catch {
    // ignore
  }
}

/**
 * Real-time listener for Manual Monthly WSR entries across all devices
 */
export function subscribeToManualMonthlyWSR(
  year: number | string,
  onUpdate: (entries: Record<number, ManualMonthlyWSREntry>) => void,
  onError?: (error: Error) => void
): () => void {
  const yStr = String(year);
  const docRef = doc(db, WHMS_SETTINGS_COLLECTION, `manual_wsr_${yStr}`);

  // Emit immediate cached local value if present
  const cached = getManualMonthlyWSRLocal(yStr);
  if (cached && Object.keys(cached).length > 0) {
    onUpdate(cached);
  }

  return onSnapshot(
    docRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        if (data && data.entries) {
          saveManualMonthlyWSRLocal(yStr, data.entries);
          onUpdate(data.entries as Record<number, ManualMonthlyWSREntry>);
        }
      }
    },
    (error) => {
      console.warn(`Manual monthly WSR subscription notice for year ${yStr}:`, error);
      if (onError) onError(error);
    }
  );
}

/**
 * Save / Broadcast Manual Monthly WSR entries to Firestore and local storage
 */
export async function saveManualMonthlyWSRToFirestore(
  year: number | string,
  entries: Record<number, ManualMonthlyWSREntry>,
  updatedBy: string = 'Petugas Unit WHU'
): Promise<void> {
  const yStr = String(year);
  const nowIso = new Date().toISOString();

  // 1. Immediately cache locally
  saveManualMonthlyWSRLocal(yStr, entries);

  // 2. Persist to Firestore
  try {
    const docRefSettings = doc(db, WHMS_SETTINGS_COLLECTION, `manual_wsr_${yStr}`);
    const payload = {
      id: `manual_wsr_${yStr}`,
      year: Number(year),
      entries,
      updatedAt: nowIso,
      updatedBy
    };

    await setDoc(docRefSettings, payload, { merge: true });

    // Also mirror to monthly_wsr_manual collection
    try {
      const docRefManual = doc(db, MANUAL_WSR_COLLECTION, yStr);
      await setDoc(docRefManual, payload, { merge: true });
    } catch {
      // ignore mirror error if main settings succeed
    }
  } catch (error) {
    console.error('Failed to save manual monthly WSR to Firestore:', error);
    handleFirestoreError(error, OperationType.UPDATE, `${WHMS_SETTINGS_COLLECTION}/manual_wsr_${yStr}`);
  }
}

/**
 * Clear manual monthly WSR entries for a specific year
 */
export async function clearManualMonthlyWSRFromFirestore(year: number | string): Promise<void> {
  const yStr = String(year);
  try {
    localStorage.removeItem(getManualWSRStorageKey(yStr));
  } catch {
    // ignore
  }

  try {
    const docRefSettings = doc(db, WHMS_SETTINGS_COLLECTION, `manual_wsr_${yStr}`);
    await deleteDoc(docRefSettings);
  } catch (error) {
    console.warn('Error deleting manual monthly WSR settings doc:', error);
  }

  try {
    const docRefManual = doc(db, MANUAL_WSR_COLLECTION, yStr);
    await deleteDoc(docRefManual);
  } catch {
    // ignore
  }
}

const EXEC_REPORT_CONFIG_DOC_ID = 'executive_report_config';
const EXEC_REPORT_CONFIG_LOCAL_KEY = 'whms_cache_executive_report_config_v1';

function syncExecutiveTextRules(config?: Partial<import('../types').ExecutiveReportConfig> | null): void {
  if (!config) return;
  if (typeof config.acuanRegulasi === 'string') {
    setRuntimeAcuanRegulasi(config.acuanRegulasi);
  }
  if (typeof config.kopNamaDivisi === 'string') {
    setRuntimeKopNamaDivisi(config.kopNamaDivisi);
  }
}

export function getLocalExecutiveReportConfig(): import('../types').ExecutiveReportConfig | null {
  try {
    const raw = localStorage.getItem(EXEC_REPORT_CONFIG_LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as import('../types').ExecutiveReportConfig;
      syncExecutiveTextRules(parsed);
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveLocalExecutiveReportConfig(
  config: import('../types').ExecutiveReportConfig
): void {
  syncExecutiveTextRules(config);
  try {
    localStorage.setItem(EXEC_REPORT_CONFIG_LOCAL_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
}

export function subscribeToExecutiveReportConfig(
  onUpdate: (config: import('../types').ExecutiveReportConfig) => void,
  onError?: (error: Error) => void
): () => void {
  const cached = getLocalExecutiveReportConfig();
  if (cached) {
    syncExecutiveTextRules(cached);
    onUpdate(cached);
  }

  const docRef = doc(db, WHMS_SETTINGS_COLLECTION, EXEC_REPORT_CONFIG_DOC_ID);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as import('../types').ExecutiveReportConfig;
        if (data && data.id === EXEC_REPORT_CONFIG_DOC_ID) {
          saveLocalExecutiveReportConfig(data);
          onUpdate(data);
        }
      }
    },
    (error) => {
      console.warn('Executive report config subscription notice:', error);
      if (onError) onError(error);
    }
  );
}

export async function saveExecutiveReportConfigToFirestore(
  config: import('../types').ExecutiveReportConfig,
  updatedBy: string = 'Administrator WHU'
): Promise<void> {
  const payload: import('../types').ExecutiveReportConfig = {
    ...config,
    id: EXEC_REPORT_CONFIG_DOC_ID,
    updatedAt: new Date().toISOString(),
    updatedBy
  };

  saveLocalExecutiveReportConfig(payload);

  try {
    const docRef = doc(db, WHMS_SETTINGS_COLLECTION, EXEC_REPORT_CONFIG_DOC_ID);
    await setDoc(docRef, sanitizeForFirestore(payload), { merge: true });
  } catch (error) {
    console.error('Failed to save executive report config to Firestore:', error);
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `${WHMS_SETTINGS_COLLECTION}/${EXEC_REPORT_CONFIG_DOC_ID}`
    );
  }
}

const ZONE_CONFIG_LOCAL_KEY = 'whms_cache_zone_config_active';

export function getLocalZoneConfig(): ZoneConfigDocument {
  try {
    const raw = localStorage.getItem(ZONE_CONFIG_LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ZoneConfigDocument;
      if (parsed && Array.isArray(parsed.zones) && parsed.zones.length > 0) {
        const upgraded = upsertOfficialZones1To3(parsed);
        if (upgraded.changed) {
          saveLocalZoneConfig(upgraded.config);
        }
        return upgraded.config;
      }
    }
  } catch {
    // ignore
  }
  return cloneDefaultZoneConfig();
}

export function saveLocalZoneConfig(config: ZoneConfigDocument): void {
  try {
    localStorage.setItem(ZONE_CONFIG_LOCAL_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

/**
 * Real-time listener for WOR Zone 1-6 Configuration (`zone_config/active`)
 * Emits cached/seeded config immediately for offline resilience.
 */
export function subscribeToZoneConfig(
  onUpdate: (config: ZoneConfigDocument) => void,
  onError?: (error: Error) => void,
  isAdmin = false
): () => void {
  const localInitial = getLocalZoneConfig();
  onUpdate(localInitial);

  const docRef = doc(db, ZONE_CONFIG_COLLECTION, ZONE_CONFIG_DOC_ID);
  return onSnapshot(
    docRef,
    async (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as ZoneConfigDocument;
        if (data && Array.isArray(data.zones) && data.zones.length > 0) {
          const upgraded = upsertOfficialZones1To3(data);
          saveLocalZoneConfig(upgraded.config);
          onUpdate(upgraded.config);
          if (isAdmin && upgraded.changed) {
            try {
              const nextDoc: ZoneConfigDocument = {
                ...upgraded.config,
                id: ZONE_CONFIG_DOC_ID,
                updatedAt: new Date().toISOString(),
                updatedBy: upgraded.config.updatedBy || 'Sistem WHU CGK (Zona 1-3)'
              };
              await setDoc(docRef, sanitizeForFirestore(nextDoc));
            } catch (upgradeErr) {
              if (!isFirestoreQuotaError(upgradeErr)) {
                console.warn('Notice upgrading zone_config Zona 1-3:', upgradeErr);
              }
            }
          }
        }
      } else {
        const seeded = cloneDefaultZoneConfig();
        saveLocalZoneConfig(seeded);
        onUpdate(seeded);
        if (isAdmin) {
          try {
            await setDoc(docRef, sanitizeForFirestore(seeded));
          } catch (seedErr) {
            if (!isFirestoreQuotaError(seedErr)) {
              console.warn('Notice seeding initial zone_config:', seedErr);
            }
          }
        }
      }
    },
    (error) => {
      if (isFirestoreQuotaError(error)) {
        console.warn('Firestore quota exceeded on zone_config. Using local cache.');
      } else {
        console.warn('zone_config subscription fallback to local cache:', error);
      }
      if (onError) {
        onError(error instanceof Error ? error : new Error(String(error)));
      }
    }
  );
}

/**
 * Persist updated WOR Zone Configuration (`zone_config/active`) with auto-incremented version.
 */
export async function saveZoneConfigToFirestore(
  config: ZoneConfigDocument,
  updatedBy: string = 'Administrator WHU'
): Promise<ZoneConfigDocument> {
  const nextDoc: ZoneConfigDocument = {
    ...config,
    id: ZONE_CONFIG_DOC_ID,
    version: Math.max(1, Number(config.version || 0) + 1),
    zones: [...config.zones].sort((a, b) => a.urutan - b.urutan || a.id - b.id),
    updatedAt: new Date().toISOString(),
    updatedBy
  };

  saveLocalZoneConfig(nextDoc);

  try {
    const docRef = doc(db, ZONE_CONFIG_COLLECTION, ZONE_CONFIG_DOC_ID);
    await setDoc(docRef, sanitizeForFirestore(nextDoc));
  } catch (error) {
    if (!isFirestoreQuotaError(error)) {
      handleFirestoreError(error, OperationType.UPDATE, `${ZONE_CONFIG_COLLECTION}/${ZONE_CONFIG_DOC_ID}`);
    }
  }

  return nextDoc;
}

// ============================================================================
// USER ALLOWLIST & AUDIT LOGS (FIREBASE ZERO-TRUST RBAC)
// ============================================================================

export async function getAllowlistProfileByEmail(email: string): Promise<AllowlistUserEntry | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const snap = await getDoc(doc(db, ALLOWLIST_COLLECTION, normalized));
  if (!snap.exists()) return null;
  return snap.data() as AllowlistUserEntry;
}

export function subscribeToAllowlistUsers(
  onUpdate: (users: AllowlistUserEntry[]) => void,
  onError?: (error: Error) => void
): () => void {
  const colRef = collection(db, ALLOWLIST_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const list: AllowlistUserEntry[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as AllowlistUserEntry;
        if (d && d.email) list.push(d);
      });
      list.sort((a, b) => a.email.localeCompare(b.email));
      onUpdate(list);
    },
    (error) => handleListenerError(error, ALLOWLIST_COLLECTION, onError)
  );
}

export async function saveAllowlistUserToFirestore(entry: AllowlistUserEntry): Promise<void> {
  const normalizedEmail = entry.email.trim().toLowerCase();
  const payload = sanitizeForFirestore({
    email: normalizedEmail,
    fullName: entry.fullName.trim(),
    role: entry.role,
    nip: entry.nip ? entry.nip.trim() : null,
    jabatan: entry.jabatan ? entry.jabatan.trim() : null,
    pleton: entry.pleton ? entry.pleton.trim() : null,
    assignedAirports: entry.assignedAirports && entry.assignedAirports.length > 0 ? entry.assignedAirports : ['WIII'],
    isActive: Boolean(entry.isActive),
    isTestAccount: Boolean(entry.isTestAccount),
    ...(entry.bahasa === 'id' || entry.bahasa === 'en' ? { bahasa: entry.bahasa } : {}),
    createdAt: entry.createdAt || new Date().toISOString(),
    createdBy: entry.createdBy || 'Administrator',
    updatedAt: entry.updatedAt || new Date().toISOString(),
    updatedBy: entry.updatedBy || 'Administrator'
  });

  await setDoc(doc(db, ALLOWLIST_COLLECTION, normalizedEmail), payload, { merge: true });
}

export async function deleteAllowlistUserFromFirestore(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  await deleteDoc(doc(db, ALLOWLIST_COLLECTION, normalized));
}

export function subscribeToFirestoreAuditLogs(
  onUpdate: (entries: AuditLogEntry[]) => void,
  onError?: (error: Error) => void
): () => void {
  const qRef = query(
    collection(db, AUDIT_LOGS_COLLECTION),
    orderBy('timestamp', 'desc'),
    limit(150)
  );
  return onSnapshot(
    qRef,
    (snapshot) => {
      const items: AuditLogEntry[] = [];
      snapshot.forEach((docSnap) => {
        const raw = docSnap.data() as any;
        items.push({
          id: String(raw.id || docSnap.id),
          timestamp: String(raw.timestamp || new Date().toISOString()),
          actorUserId: String(raw.actorUid || '-'),
          actorEmail: String(raw.actorEmail || '-'),
          actorRole: String(raw.actorRole || '-'),
          actorIp: 'Client',
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'Browser',
          action: String(raw.action || 'UNKNOWN'),
          entityType: String(raw.entityType || 'SYSTEM'),
          entityId: String(raw.entityId || '-'),
          airportId: 'WIII',
          beforeValues: null,
          afterValues: null,
          details: raw.details ? String(raw.details) : undefined,
          result: raw.result === 'DENIED' || raw.result === 'FAILED' ? raw.result : 'SUCCESS',
          correlationId: String(raw.id || docSnap.id),
          previousHash: 'firestore-immutable',
          rowHash: 'firestore-verified',
          source: 'FIRESTORE'
        });
      });
      onUpdate(items);
    },
    (error) => handleListenerError(error, AUDIT_LOGS_COLLECTION, onError)
  );
}

// ============================================================================
// I18N OVERRIDES, SPECIES ENGLISH NAMES, TRANSLATION AUDIT LOGS & MIGRATION
// ============================================================================

function generateFirestoreSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export interface TranslationActorMeta {
  uid: string;
  email: string;
  name: string;
}

export async function logTranslationAuditToFirestore(params: {
  key: string;
  targetType: 'TRANSLATION_OVERRIDE' | 'SPECIES_ENGLISH_NAME';
  lang: AppLanguage | 'species';
  oldValue: string;
  newValue: string;
  actor: TranslationActorMeta;
}): Promise<void> {
  const id = generateFirestoreSafeId('taudit');
  const nowIso = new Date().toISOString();
  const payload = sanitizeForFirestore({
    id,
    key: params.key.slice(0, 160),
    targetType: params.targetType,
    lang: params.lang,
    oldValue: String(params.oldValue ?? '').slice(0, 2000),
    newValue: String(params.newValue ?? '').slice(0, 2000),
    actorUid: params.actor.uid,
    actorEmail: params.actor.email.trim().toLowerCase(),
    actorName: (params.actor.name || params.actor.email || 'Admin').slice(0, 160),
    timestamp: nowIso,
    createdAt: serverTimestamp()
  });

  try {
    await setDoc(doc(db, TRANSLATION_AUDIT_LOGS_COLLECTION, id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${TRANSLATION_AUDIT_LOGS_COLLECTION}/${id}`);
  }
}

export async function saveTranslationOverrideToFirestore(params: {
  key: string;
  lang: AppLanguage;
  oldValue: string;
  newValue: string;
  existingOverride?: TranslationOverrideDoc;
  markReviewed?: boolean;
  actor: TranslationActorMeta;
}): Promise<void> {
  const safeId = toSafeFirestoreKeyId(params.key);
  const nowIso = new Date().toISOString();
  const nextDoc: Record<string, unknown> = {
    id: safeId,
    key: params.key,
    idText: params.lang === 'id' ? params.newValue : (params.existingOverride?.idText ?? null),
    enText: params.lang === 'en' ? params.newValue : (params.existingOverride?.enText ?? null),
    needsReview: params.markReviewed === true ? false : (params.existingOverride?.needsReview ?? true),
    reviewedBy: params.markReviewed === true
      ? (params.actor.name || params.actor.email)
      : (params.existingOverride?.reviewedBy ?? null),
    reviewedAt: params.markReviewed === true
      ? nowIso
      : (params.existingOverride?.reviewedAt ?? null),
    updatedAt: nowIso,
    updatedBy: params.actor.name || params.actor.email
  };

  try {
    await setDoc(doc(db, I18N_OVERRIDES_COLLECTION, safeId), sanitizeForFirestore(nextDoc));
    await logTranslationAuditToFirestore({
      key: params.key,
      targetType: 'TRANSLATION_OVERRIDE',
      lang: params.lang,
      oldValue: params.oldValue,
      newValue: params.newValue,
      actor: params.actor
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${I18N_OVERRIDES_COLLECTION}/${safeId}`);
  }
}

export async function saveSpeciesEnglishOverrideToFirestore(params: {
  speciesId: string;
  oldValue: string;
  newValue: string;
  actor: TranslationActorMeta;
}): Promise<void> {
  const safeId = params.speciesId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const nowIso = new Date().toISOString();
  const cleanValue = params.newValue.trim().slice(0, 160);
  const payload: SpeciesOverrideDoc = {
    id: safeId,
    speciesId: params.speciesId,
    nama_inggris: cleanValue,
    updatedAt: nowIso,
    updatedBy: params.actor.name || params.actor.email
  };

  try {
    await setDoc(doc(db, SPECIES_OVERRIDES_COLLECTION, safeId), sanitizeForFirestore(payload));
    await logTranslationAuditToFirestore({
      key: `species.${params.speciesId}.nama_inggris`,
      targetType: 'SPECIES_ENGLISH_NAME',
      lang: 'species',
      oldValue: params.oldValue,
      newValue: cleanValue,
      actor: params.actor
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${SPECIES_OVERRIDES_COLLECTION}/${safeId}`);
  }
}

export function subscribeToTranslationAuditLogs(
  onUpdate: (logs: TranslationAuditLogDoc[]) => void,
  onError?: (error: Error) => void
): () => void {
  const qRef = query(
    collection(db, TRANSLATION_AUDIT_LOGS_COLLECTION),
    orderBy('timestamp', 'desc'),
    limit(150)
  );
  return onSnapshot(
    qRef,
    (snapshot) => {
      const items: TranslationAuditLogDoc[] = [];
      snapshot.forEach((docSnap) => {
        items.push(docSnap.data() as TranslationAuditLogDoc);
      });
      onUpdate(items);
    },
    (error) => handleListenerError(error, TRANSLATION_AUDIT_LOGS_COLLECTION, onError)
  );
}

export async function fetchCollectionSnapshotRaw<T = Record<string, any>>(
  collectionName: string
): Promise<Array<{ id: string; data: T }>> {
  const snap = await getDocs(collection(db, collectionName));
  const rows: Array<{ id: string; data: T }> = [];
  snap.forEach((d) => {
    rows.push({ id: d.id, data: d.data() as T });
  });
  return rows;
}

export async function saveMigrationSnapshotToFirestore(snapshotDoc: {
  id: string;
  actorEmail: string;
  createdAt: string;
  summary: Record<string, number | string>;
  unknownReport?: string[];
}): Promise<void> {
  const safeId = snapshotDoc.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  await setDoc(
    doc(db, MIGRATION_SNAPSHOTS_COLLECTION, safeId),
    sanitizeForFirestore({
      ...snapshotDoc,
      id: safeId
    })
  );
}

export async function overwriteDocumentForMigration(
  collectionName: string,
  docId: string,
  payload: Record<string, any>
): Promise<void> {
  await setDoc(doc(db, collectionName, docId), sanitizeForFirestore(payload));
}

// ============================================================================
// LAPORAN KEGIATAN HARIAN & DATA MASTER HARIAN
// ============================================================================

const DAILY_MASTER_CONFIG_LOCAL_KEY = 'whms_cache_daily_master_config_active';

export function getLocalDailyMasterConfig(): DailyMasterConfig {
  try {
    const raw = localStorage.getItem(DAILY_MASTER_CONFIG_LOCAL_KEY);
    if (raw) {
      return normalizeDailyMasterConfig(JSON.parse(raw) as Partial<DailyMasterConfig>);
    }
  } catch {
    // ignore storage read error
  }
  return cloneDefaultDailyMasterConfig();
}

export function saveLocalDailyMasterConfig(config: DailyMasterConfig): void {
  try {
    localStorage.setItem(DAILY_MASTER_CONFIG_LOCAL_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota error
  }
}

export function subscribeToDailyMasterConfig(
  onUpdate: (config: DailyMasterConfig) => void,
  onError?: (error: Error) => void,
  isAdmin = false
): () => void {
  const initialLocal = getLocalDailyMasterConfig();
  onUpdate(initialLocal);

  const docRef = doc(db, DAILY_MASTER_CONFIG_COLLECTION, DAILY_MASTER_CONFIG_DOC_ID);
  return onSnapshot(
    docRef,
    async (snapshot) => {
      if (snapshot.exists()) {
        const normalized = normalizeDailyMasterConfig(snapshot.data() as Partial<DailyMasterConfig>);
        saveLocalDailyMasterConfig(normalized);
        onUpdate(normalized);
      } else {
        const seeded = cloneDefaultDailyMasterConfig();
        saveLocalDailyMasterConfig(seeded);
        onUpdate(seeded);
        if (isAdmin) {
          try {
            await setDoc(docRef, sanitizeForFirestore(seeded));
          } catch (seedErr) {
            if (!isFirestoreQuotaError(seedErr)) {
              console.warn('Notice seeding initial daily_master_config:', seedErr);
            }
          }
        }
      }
    },
    (error) => {
      if (!isFirestoreQuotaError(error)) {
        console.warn('daily_master_config subscription fallback to local cache:', error);
      }
      if (onError) {
        onError(error instanceof Error ? error : new Error(String(error)));
      }
    }
  );
}

export async function saveDailyMasterConfigToFirestore(
  config: DailyMasterConfig,
  updatedBy: string = 'Administrator WHU'
): Promise<DailyMasterConfig> {
  const normalized = normalizeDailyMasterConfig({
    ...config,
    id: DAILY_MASTER_CONFIG_DOC_ID,
    version: Math.max(1, Number(config.version || 0) + 1),
    updatedAt: new Date().toISOString(),
    updatedBy
  });

  saveLocalDailyMasterConfig(normalized);

  try {
    const docRef = doc(db, DAILY_MASTER_CONFIG_COLLECTION, DAILY_MASTER_CONFIG_DOC_ID);
    await setDoc(docRef, sanitizeForFirestore(normalized));
  } catch (error) {
    if (!isFirestoreQuotaError(error)) {
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        `${DAILY_MASTER_CONFIG_COLLECTION}/${DAILY_MASTER_CONFIG_DOC_ID}`
      );
    }
  }

  return normalized;
}

export function subscribeToDailyReports(
  onUpdate: (reports: DailyActivityReport[]) => void,
  onError?: (error: Error) => void,
  scopeUid?: string
): () => void {
  const cached = readCollectionCache<DailyActivityReport[]>(DAILY_REPORTS_COLLECTION, scopeUid);
  if (cached && cached.length > 0) {
    onUpdate(cached);
  }

  const colRef = collection(db, DAILY_REPORTS_COLLECTION);
  const qRef = scopeUid ? query(colRef, where('createdByUid', '==', scopeUid)) : colRef;
  return onSnapshot(
    qRef,
    (snapshot) => {
      const reports: DailyActivityReport[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as DailyActivityReport;
        if (d && d.id) {
          reports.push(d);
        }
      });
      reports.sort((a, b) => {
        const dateCmp = (b.tanggal || '').localeCompare(a.tanggal || '');
        if (dateCmp !== 0) return dateCmp;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
      writeCollectionCache(DAILY_REPORTS_COLLECTION, reports, scopeUid);
      onUpdate(reports);
    },
    (error) => handleListenerError(error, DAILY_REPORTS_COLLECTION, onError)
  );
}

export async function saveDailyReportToFirestore(report: DailyActivityReport): Promise<void> {
  try {
    const cleaned = await prepareReportPayloadForFirestore(report);
    await setDoc(doc(db, DAILY_REPORTS_COLLECTION, report.id), cleaned);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${DAILY_REPORTS_COLLECTION}/${report.id}`);
  }
}

export async function deleteDailyReportFromFirestore(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, DAILY_REPORTS_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${DAILY_REPORTS_COLLECTION}/${id}`);
  }
}

// ============================================================================
// STRIKE RATE: MOVEMENTS AUDIT, DAMAGE STATUS AUDIT & PROPOSAL WORKFLOW
// ============================================================================

export async function updateAircraftMovementsWithAudit(params: {
  nextConfig: ExecutiveReportConfig;
  auditEntry: Omit<StrikeDamageAuditEntry, 'id' | 'changedAt'>;
}): Promise<ExecutiveReportConfig> {
  const nowIso = new Date().toISOString();
  const auditRecord: StrikeDamageAuditEntry = {
    id: generateFirestoreSafeId('mvaud'),
    changedAt: nowIso,
    ...params.auditEntry
  };

  const docRef = doc(db, WHMS_SETTINGS_COLLECTION, EXEC_REPORT_CONFIG_DOC_ID);
  let existsInFirestore = false;
  let baseConfig = params.nextConfig;
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      existsInFirestore = true;
      const existingCfg = normalizeExecutiveReportConfig(snap.data() as Partial<ExecutiveReportConfig>);
      baseConfig = {
        ...existingCfg,
        monthlyAircraftMovements: params.nextConfig.monthlyAircraftMovements,
        monthlyMovementDetails: params.nextConfig.monthlyMovementDetails,
        periodMovementTotals: params.nextConfig.periodMovementTotals,
        movementAuditHistory: existingCfg.movementAuditHistory || []
      };
    }
  } catch {
    // proceed with local/provided config
  }

  const normalized = normalizeExecutiveReportConfig({
    ...(baseConfig || createDefaultExecutiveReportConfig()),
    monthlyAircraftMovements: params.nextConfig.monthlyAircraftMovements,
    monthlyMovementDetails: params.nextConfig.monthlyMovementDetails,
    periodMovementTotals: params.nextConfig.periodMovementTotals,
    movementAuditHistory: [
      auditRecord,
      ...(params.nextConfig.movementAuditHistory || baseConfig.movementAuditHistory || [])
    ].slice(0, 100),
    updatedAt: nowIso,
    updatedBy: params.auditEntry.changedByName
  });

  saveLocalExecutiveReportConfig(normalized);

  try {
    if (existsInFirestore) {
      await setDoc(
        docRef,
        sanitizeForFirestore({
          monthlyAircraftMovements: normalized.monthlyAircraftMovements,
          monthlyMovementDetails: normalized.monthlyMovementDetails,
          periodMovementTotals: normalized.periodMovementTotals,
          movementAuditHistory: normalized.movementAuditHistory,
          updatedAt: normalized.updatedAt,
          updatedBy: normalized.updatedBy
        }),
        { merge: true }
      );
    } else {
      await setDoc(docRef, sanitizeForFirestore(normalized));
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `${WHMS_SETTINGS_COLLECTION}/${EXEC_REPORT_CONFIG_DOC_ID}`
    );
  }

  await recordAuditEvent({
    action: 'AIRCRAFT_MOVEMENT_UPDATED',
    entityType: 'EXECUTIVE_REPORT_CONFIG',
    entityId: EXEC_REPORT_CONFIG_DOC_ID,
    actorRole: params.auditEntry.changedByRole,
    details: `${params.auditEntry.field}: ${params.auditEntry.oldValue} -> ${params.auditEntry.newValue} | Alasan: ${params.auditEntry.reason}`
  });

  return normalized;
}

export async function updateStrikeDamageStatusWithAudit(params: {
  report: WildlifeStrikeReport;
  damageStatus: StrikeDamageCategory;
  damageConfirmationSource?: DamageConfirmationSource;
  damageConfirmationDate?: string;
  damageConfirmationNote?: string;
  strikeCost?: StrikeCostBreakdown;
  actor: {
    uid?: string;
    name: string;
    role: string;
  };
  reason: string;
}): Promise<WildlifeStrikeReport> {
  const nowIso = new Date().toISOString();
  const prevCategory = resolveStrikeDamageCategory(params.report);
  const legacyDamage = mapDamageCategoryToLegacyIndication(params.damageStatus);
  const auditRecord: StrikeDamageAuditEntry = {
    id: generateFirestoreSafeId('dmaud'),
    changedAt: nowIso,
    changedByUid: params.actor.uid,
    changedByName: params.actor.name,
    changedByRole: params.actor.role,
    field: 'damageStatus',
    oldValue: prevCategory,
    newValue: params.damageStatus,
    reason: params.reason.trim().slice(0, 500)
  };

  const nextAuditHistory = [
    auditRecord,
    ...(Array.isArray(params.report.damageAuditHistory) ? params.report.damageAuditHistory : [])
  ].slice(0, 80);

  const patch = {
    indikasiKerusakan: legacyDamage,
    indikasiKerusakanCode:
      legacyDamage === 'Ada'
        ? 'DAMAGE_YES'
        : legacyDamage === 'Tidak ada'
          ? 'DAMAGE_NO'
          : 'DAMAGE_UNKNOWN',
    damageStatus: params.damageStatus,
    damageConfirmationSource:
      params.damageStatus === 'Damage Unknown' ? null : (params.damageConfirmationSource || null),
    damageConfirmationDate:
      params.damageStatus === 'Damage Unknown' ? null : (params.damageConfirmationDate || null),
    damageConfirmationNote:
      params.damageStatus === 'Damage Unknown' ? null : (params.damageConfirmationNote || null),
    strikeCost: params.strikeCost !== undefined ? params.strikeCost : (params.report.strikeCost || null),
    damageAuditHistory: nextAuditHistory,
    updatedAt: nowIso
  };

  try {
    await setDoc(doc(db, STRIKE_COLLECTION, params.report.id), sanitizeForFirestore(patch), {
      merge: true
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${STRIKE_COLLECTION}/${params.report.id}`);
  }

  await recordAuditEvent({
    action: 'STRIKE_DAMAGE_UPDATED',
    entityType: 'STRIKE_REPORT',
    entityId: params.report.id,
    actorRole: params.actor.role,
    details: `${params.report.reportNumber}: ${prevCategory} -> ${params.damageStatus} | Alasan: ${params.reason}`
  });

  return {
    ...params.report,
    indikasiKerusakan: legacyDamage,
    indikasiKerusakanCode: patch.indikasiKerusakanCode,
    damageStatus: params.damageStatus,
    damageConfirmationSource:
      params.damageStatus === 'Damage Unknown' ? undefined : params.damageConfirmationSource,
    damageConfirmationDate:
      params.damageStatus === 'Damage Unknown' ? undefined : params.damageConfirmationDate,
    damageConfirmationNote:
      params.damageStatus === 'Damage Unknown' ? undefined : params.damageConfirmationNote,
    strikeCost: params.strikeCost !== undefined ? params.strikeCost : params.report.strikeCost,
    damageAuditHistory: nextAuditHistory,
    updatedAt: nowIso
  };
}

export function subscribeToStrikeRateProposals(
  onUpdate: (proposals: StrikeRateProposal[]) => void,
  onError?: (error: Error) => void,
  scopeUid?: string
): () => void {
  const cached = readCollectionCache<StrikeRateProposal[]>(STRIKE_RATE_PROPOSALS_COLLECTION, scopeUid);
  if (cached && cached.length > 0) {
    onUpdate(cached);
  }

  const colRef = collection(db, STRIKE_RATE_PROPOSALS_COLLECTION);
  const qRef = scopeUid ? query(colRef, where('submittedByUid', '==', scopeUid)) : colRef;
  return onSnapshot(
    qRef,
    (snapshot) => {
      const items: StrikeRateProposal[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as StrikeRateProposal;
        if (d && d.id) items.push(d);
      });
      items.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
      writeCollectionCache(STRIKE_RATE_PROPOSALS_COLLECTION, items, scopeUid);
      onUpdate(items);
    },
    (error) => handleListenerError(error, STRIKE_RATE_PROPOSALS_COLLECTION, onError)
  );
}

export async function submitStrikeRateProposalToFirestore(
  input: Omit<StrikeRateProposal, 'id' | 'status' | 'submittedAt'>
): Promise<StrikeRateProposal> {
  const id = generateFirestoreSafeId('srprop');
  const proposal: StrikeRateProposal = {
    ...input,
    id,
    status: 'PENDING',
    submittedAt: new Date().toISOString()
  };

  try {
    await setDoc(doc(db, STRIKE_RATE_PROPOSALS_COLLECTION, id), sanitizeForFirestore(proposal));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${STRIKE_RATE_PROPOSALS_COLLECTION}/${id}`);
  }

  await recordAuditEvent({
    action: 'STRIKE_RATE_PROPOSAL_SUBMITTED',
    entityType: 'STRIKE_RATE_PROPOSAL',
    entityId: id,
    actorRole: input.submittedByRole,
    details: `${input.type}: ${input.previousSummary} -> ${input.proposedSummary} | Alasan: ${input.reason}`
  });

  return proposal;
}

export async function reviewStrikeRateProposalInFirestore(params: {
  proposal: StrikeRateProposal;
  decision: 'APPROVED' | 'REJECTED';
  reviewer: {
    uid: string;
    name: string;
    role: string;
  };
  reviewNote?: string;
  currentExecConfig?: ExecutiveReportConfig;
  currentStrikeReports?: WildlifeStrikeReport[];
}): Promise<void> {
  const nowIso = new Date().toISOString();
  const { proposal, decision, reviewer, reviewNote } = params;

  if (decision === 'APPROVED') {
    if (
      (proposal.type === 'AIRCRAFT_MOVEMENT_MONTHLY' || proposal.type === 'AIRCRAFT_MOVEMENT_PERIOD') &&
      proposal.targetYear
    ) {
      const cfg = normalizeExecutiveReportConfig(params.currentExecConfig || getLocalExecutiveReportConfig());
      const year = proposal.targetYear;
      if (proposal.type === 'AIRCRAFT_MOVEMENT_MONTHLY' && proposal.monthIndex !== undefined) {
        const mIdx = Math.max(0, Math.min(11, Math.round(proposal.monthIndex)));
        const arrivals = Math.max(0, Math.round(Number(proposal.proposedPayload.arrivals) || 0));
        const departures = Math.max(0, Math.round(Number(proposal.proposedPayload.departures) || 0));
        const total = arrivals + departures;
        const source = (proposal.proposedPayload.source || 'Data Management–AOCC, Key Facts').trim();

        const nextDetails = { ...(cfg.monthlyMovementDetails || {}) };
        const arrDetails = Array.from({ length: 12 }, (_, idx) => ({
          ...(nextDetails[year]?.[idx] || { arrivals: 0, departures: 0, total: 0, source: 'Data Management–AOCC, Key Facts' })
        }));
        arrDetails[mIdx] = {
          arrivals,
          departures,
          total,
          source,
          updatedAt: nowIso,
          updatedBy: `${proposal.submittedByName} (disetujui ${reviewer.name})`
        };
        nextDetails[year] = arrDetails;

        const nextMovements = { ...(cfg.monthlyAircraftMovements || {}) };
        nextMovements[year] = arrDetails.map((d) => d.total);

        await updateAircraftMovementsWithAudit({
          nextConfig: {
            ...cfg,
            monthlyAircraftMovements: nextMovements,
            monthlyMovementDetails: nextDetails
          },
          auditEntry: {
            changedByUid: reviewer.uid,
            changedByName: `${reviewer.name} (usulan ${proposal.submittedByName})`,
            changedByRole: reviewer.role,
            field: `Pergerakan ${year} bulan #${mIdx + 1}`,
            oldValue: proposal.previousSummary,
            newValue: proposal.proposedSummary,
            reason: `Disetujui dari usulan: ${proposal.reason}${reviewNote ? ` — Catatan: ${reviewNote}` : ''}`
          }
        });
      } else if (proposal.type === 'AIRCRAFT_MOVEMENT_PERIOD') {
        const totalMovements = Math.max(0, Math.round(Number(proposal.proposedPayload.totalMovements) || 0));
        const arrivals = proposal.proposedPayload.arrivals !== undefined
          ? Math.max(0, Math.round(Number(proposal.proposedPayload.arrivals) || 0))
          : undefined;
        const departures = proposal.proposedPayload.departures !== undefined
          ? Math.max(0, Math.round(Number(proposal.proposedPayload.departures) || 0))
          : undefined;
        const source = (proposal.proposedPayload.source || 'Data Management–AOCC, Key Facts').trim();
        const nextPeriodTotals = {
          ...(cfg.periodMovementTotals || {}),
          [year]: {
            year,
            totalMovements: (arrivals || 0) + (departures || 0) > 0 ? (arrivals || 0) + (departures || 0) : totalMovements,
            arrivals,
            departures,
            source,
            label: 'tanpa rincian bulan',
            updatedAt: nowIso,
            updatedBy: `${proposal.submittedByName} (disetujui ${reviewer.name})`
          }
        };
        await updateAircraftMovementsWithAudit({
          nextConfig: {
            ...cfg,
            periodMovementTotals: nextPeriodTotals
          },
          auditEntry: {
            changedByUid: reviewer.uid,
            changedByName: `${reviewer.name} (usulan ${proposal.submittedByName})`,
            changedByRole: reviewer.role,
            field: `Total Periode ${year} (tanpa rincian bulan)`,
            oldValue: proposal.previousSummary,
            newValue: proposal.proposedSummary,
            reason: `Disetujui dari usulan: ${proposal.reason}${reviewNote ? ` — Catatan: ${reviewNote}` : ''}`
          }
        });
      }
    } else if (proposal.type === 'STRIKE_DAMAGE_STATUS' && proposal.strikeReportId) {
      let targetReport = params.currentStrikeReports?.find((r) => r.id === proposal.strikeReportId);
      if (!targetReport) {
        const snap = await getDoc(doc(db, STRIKE_COLLECTION, proposal.strikeReportId));
        if (snap.exists()) {
          targetReport = snap.data() as WildlifeStrikeReport;
        }
      }
      if (targetReport && proposal.proposedPayload.damageStatus) {
        await updateStrikeDamageStatusWithAudit({
          report: targetReport,
          damageStatus: proposal.proposedPayload.damageStatus,
          damageConfirmationSource: proposal.proposedPayload.damageConfirmationSource,
          damageConfirmationDate: proposal.proposedPayload.damageConfirmationDate,
          damageConfirmationNote: proposal.proposedPayload.damageConfirmationNote,
          strikeCost: proposal.proposedPayload.strikeCost,
          actor: {
            uid: reviewer.uid,
            name: `${reviewer.name} (usulan ${proposal.submittedByName})`,
            role: reviewer.role
          },
          reason: `Disetujui dari usulan: ${proposal.reason}${reviewNote ? ` — Catatan: ${reviewNote}` : ''}`
        });
      }
    }
  }

  try {
    await setDoc(
      doc(db, STRIKE_RATE_PROPOSALS_COLLECTION, proposal.id),
      sanitizeForFirestore({
        status: decision,
        reviewedByUid: reviewer.uid,
        reviewedByName: reviewer.name,
        reviewedAt: nowIso,
        reviewNote: reviewNote ? reviewNote.trim().slice(0, 1000) : null
      }),
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `${STRIKE_RATE_PROPOSALS_COLLECTION}/${proposal.id}`
    );
  }

  await recordAuditEvent({
    action: decision === 'APPROVED' ? 'STRIKE_RATE_PROPOSAL_APPROVED' : 'STRIKE_RATE_PROPOSAL_REJECTED',
    entityType: 'STRIKE_RATE_PROPOSAL',
    entityId: proposal.id,
    actorRole: reviewer.role,
    details: `${proposal.type} (${proposal.proposedSummary}) -> ${decision}${reviewNote ? ` | Catatan: ${reviewNote}` : ''}`
  });
}

/**
 * Allocate official sequential report number via Firestore transaction (`report_counters`)
 * with deterministic fallback to local sequential numbering if offline.
 */
export async function allocateSequentialReportNumber(
  type: 'WOR' | 'WHR' | 'WSR',
  existingReports: Array<{ id?: string; reportNumber: string; createdAt?: string }> = [],
  createdAtOrDate?: string | Date,
  actorEmail?: string
): Promise<string> {
  const { year, monthStr } = parseReportDate(createdAtOrDate);
  const counterId = `${type}_${year}_${monthStr}`;
  const periodPrefix = `WHU/${type}/${year}/${monthStr}/`;

  // Local max sequential number across existing reports of same period
  let localMaxSeq = 0;
  for (const r of existingReports) {
    const parsed = parseExistingDocNumber(r.reportNumber);
    if (
      parsed.isValid &&
      parsed.year === year &&
      parsed.month === monthStr &&
      parsed.seq !== undefined &&
      parsed.seq < 1000 &&
      parsed.seq > localMaxSeq
    ) {
      localMaxSeq = parsed.seq;
    }
  }

  try {
    const counterRef = doc(db, REPORT_COUNTERS_COLLECTION, counterId);
    const allocatedSeq = await runTransaction(db, async (tx) => {
      const snap = await tx.get(counterRef);
      const currentLast = snap.exists() ? Number(snap.data()?.lastSeq || 0) : 0;
      const nextSeq = Math.max(currentLast, localMaxSeq) + 1;
      tx.set(
        counterRef,
        sanitizeForFirestore({
          id: counterId,
          type,
          year,
          month: monthStr,
          lastSeq: nextSeq,
          updatedAt: new Date().toISOString(),
          updatedBy: actorEmail ? actorEmail.slice(0, 160) : 'system'
        })
      );
      return nextSeq;
    });
    return `${periodPrefix}${String(allocatedSeq).padStart(4, '0')}`;
  } catch (err) {
    console.warn(`[report_counters] Transactional allocation failed for ${counterId}, using deterministic fallback:`, err);
    return generateSequentialReportNumber(type, existingReports, createdAtOrDate);
  }
}

export function buildFormalRevisionFields(params: {
  previousRevisionNumber?: number;
  previousHistory?: ReportRevisionEntry[];
  reason: string;
  editorName: string;
  editorEmail?: string;
  editorRole?: string;
  changes?: ReportRevisionChange[];
}): {
  revisionNumber: number;
  alasanRevisi: string;
  revisionHistory: ReportRevisionEntry[];
} {
  const nextRevisionNumber = (params.previousRevisionNumber || 0) + 1;
  const trimmedReason = params.reason.trim().slice(0, 1000);
  const entry: ReportRevisionEntry = {
    revisionNumber: nextRevisionNumber,
    revisedAt: new Date().toISOString(),
    revisedBy: params.editorName,
    revisedByEmail: params.editorEmail,
    revisedByRole: params.editorRole,
    reason: trimmedReason,
    changes: params.changes || []
  };
  const nextHistory = [entry, ...(params.previousHistory || [])].slice(0, 50);
  return {
    revisionNumber: nextRevisionNumber,
    alasanRevisi: trimmedReason,
    revisionHistory: nextHistory
  };
}


