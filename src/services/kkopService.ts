import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  setDoc,
  writeBatch
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isFirestoreQuotaError,
  OperationType
} from '../lib/firebase';
import {
  KkopConfigDocument,
  KkopDocumentSource,
  KkopSurface,
  KkopSurfaceTypeConfig,
  KkopVersionRecord
} from '../types/kkop';
import { cloneDefaultKkopConfig } from '../config/defaultKkopConfig';
import {
  firestoreToGeoJsonGeometry,
  geoJsonToFirestoreGeometry
} from '../utils/kkopGeoUtils';

const KKOP_SURFACES_COLLECTION = 'kkop_surfaces';
const KKOP_CONFIG_COLLECTION = 'kkop_config';
const KKOP_CONFIG_DOC_ID = 'active';
const KKOP_VERSIONS_COLLECTION = 'kkop_versions';

const CACHE_KEYS = {
  surfaces: 'whms_cache_kkop_surfaces_v1',
  surfacesMeta: 'whms_cache_kkop_surfaces_meta_v1',
  config: 'whms_cache_kkop_config_v1',
  versions: 'whms_cache_kkop_versions_v1'
};

export interface KkopLayerSnapshot {
  surfaces: KkopSurface[];
  config: KkopConfigDocument;
  isFromCache: boolean;
  isStaleOrOffline: boolean;
  cachedAt: string | null;
}

function sanitizeForFirestore(obj: any): any {
  if (obj === undefined) return null;
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeForFirestore);
  const out: Record<string, any> = {};
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (val !== undefined) {
      out[key] = sanitizeForFirestore(val);
    }
  }
  return out;
}

export function getCachedKkopSurfaces(): { surfaces: KkopSurface[]; cachedAt: string | null } {
  try {
    const raw = localStorage.getItem(CACHE_KEYS.surfaces);
    const metaRaw = localStorage.getItem(CACHE_KEYS.surfacesMeta);
    const parsed = raw ? (JSON.parse(raw) as KkopSurface[]) : [];
    const meta = metaRaw ? (JSON.parse(metaRaw) as { cachedAt?: string }) : {};
    return {
      surfaces: Array.isArray(parsed) ? parsed : [],
      cachedAt: meta?.cachedAt || null
    };
  } catch {
    return { surfaces: [], cachedAt: null };
  }
}

function writeCachedKkopSurfaces(surfaces: KkopSurface[], cachedAt: string): void {
  try {
    localStorage.setItem(CACHE_KEYS.surfaces, JSON.stringify(surfaces));
    localStorage.setItem(CACHE_KEYS.surfacesMeta, JSON.stringify({ cachedAt }));
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedKkopConfig(): KkopConfigDocument {
  try {
    const raw = localStorage.getItem(CACHE_KEYS.config);
    if (raw) {
      const parsed = JSON.parse(raw) as KkopConfigDocument;
      if (parsed && Array.isArray(parsed.surfaceTypes) && parsed.surfaceTypes.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return cloneDefaultKkopConfig();
}

function writeCachedKkopConfig(config: KkopConfigDocument): void {
  try {
    localStorage.setItem(CACHE_KEYS.config, JSON.stringify(config));
  } catch {
    // ignore
  }
}

export function getCachedKkopVersions(): KkopVersionRecord[] {
  try {
    const raw = localStorage.getItem(CACHE_KEYS.versions);
    const parsed = raw ? (JSON.parse(raw) as KkopVersionRecord[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeCachedKkopVersions(versions: KkopVersionRecord[]): void {
  try {
    localStorage.setItem(CACHE_KEYS.versions, JSON.stringify(versions));
  } catch {
    // ignore
  }
}

function deserializeSurfaceDoc(raw: any): KkopSurface {
  return {
    id: String(raw.id || ''),
    jenisKawasanId: String(raw.jenisKawasanId || ''),
    jenisKawasan: String(raw.jenisKawasan || ''),
    runwayTerkait: raw.runwayTerkait || 'UMUM',
    geometry: firestoreToGeoJsonGeometry(raw.geometry),
    batasKetinggian: {
      nilai: Number(raw.batasKetinggian?.nilai ?? 0),
      satuan: 'm',
      datum: raw.batasKetinggian?.datum === 'AGL' ? 'AGL' : 'MSL'
    },
    sumberDokumen: {
      nomor: String(raw.sumberDokumen?.nomor || ''),
      tanggal: String(raw.sumberDokumen?.tanggal || '')
    },
    versi: Number(raw.versi ?? 1),
    aktif: raw.aktif !== false,
    keterangan: typeof raw.keterangan === 'string' ? raw.keterangan : undefined
  };
}

/**
 * Subscribe lazy/real-time ke koleksi `kkop_surfaces` & `kkop_config`.
 * Selalu mempertahankan cache terakhir di localStorage agar tetap tampil saat offline/sinyal buruk.
 */
export function subscribeToKkopLayer(
  onUpdate: (snapshot: KkopLayerSnapshot) => void,
  onError?: (error: Error) => void
): () => void {
  const initialSurfaces = getCachedKkopSurfaces();
  let latestSurfaces: KkopSurface[] = initialSurfaces.surfaces;
  let latestConfig: KkopConfigDocument = getCachedKkopConfig();
  let cachedAt: string | null = initialSurfaces.cachedAt;
  let isFromCache = latestSurfaces.length > 0;
  let isStaleOrOffline = typeof navigator !== 'undefined' ? !navigator.onLine : false;

  const emit = () => {
    onUpdate({
      surfaces: latestSurfaces,
      config: latestConfig,
      isFromCache,
      isStaleOrOffline,
      cachedAt
    });
  };

  // Emit cache immediately for instant mobile rendering
  emit();

  const handleOnlineChange = () => {
    isStaleOrOffline = typeof navigator !== 'undefined' ? !navigator.onLine : false;
    emit();
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnlineChange);
    window.addEventListener('offline', handleOnlineChange);
  }

  const unsubSurfaces = onSnapshot(
    collection(db, KKOP_SURFACES_COLLECTION),
    { includeMetadataChanges: true },
    (snap) => {
      const items: KkopSurface[] = [];
      snap.forEach((d) => {
        try {
          items.push(deserializeSurfaceDoc(d.data()));
        } catch (err) {
          console.warn('Skip malformed KKOP surface doc:', d.id, err);
        }
      });
      latestSurfaces = items;
      isFromCache = snap.metadata.fromCache;
      isStaleOrOffline =
        snap.metadata.fromCache || (typeof navigator !== 'undefined' ? !navigator.onLine : false);
      if (!snap.metadata.fromCache) {
        cachedAt = new Date().toISOString();
        writeCachedKkopSurfaces(items, cachedAt);
      } else if (items.length > 0 && !cachedAt) {
        cachedAt = new Date().toISOString();
      }
      emit();
    },
    (error) => {
      isFromCache = true;
      isStaleOrOffline = true;
      if (!isFirestoreQuotaError(error)) {
        try {
          handleFirestoreError(error, OperationType.GET, KKOP_SURFACES_COLLECTION);
        } catch {
          // keep cached data live without crashing snapshot callback
        }
      }
      emit();
      if (onError) onError(error instanceof Error ? error : new Error(String(error)));
    }
  );

  const configRef = doc(db, KKOP_CONFIG_COLLECTION, KKOP_CONFIG_DOC_ID);
  const unsubConfig = onSnapshot(
    configRef,
    async (snap) => {
      if (snap.exists()) {
        const data = snap.data() as KkopConfigDocument;
        if (data && Array.isArray(data.surfaceTypes) && data.surfaceTypes.length > 0) {
          latestConfig = data;
          writeCachedKkopConfig(data);
          emit();
        }
      } else {
        const seeded = cloneDefaultKkopConfig();
        latestConfig = seeded;
        writeCachedKkopConfig(seeded);
        emit();
      }
    },
    (error) => {
      if (!isFirestoreQuotaError(error)) {
        console.warn('KKOP config listener notice:', error);
      }
    }
  );

  return () => {
    unsubSurfaces();
    unsubConfig();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleOnlineChange);
      window.removeEventListener('offline', handleOnlineChange);
    }
  };
}

/**
 * Subscribe ke riwayat versi publikasi GeoJSON KKOP (`kkop_versions`).
 */
export function subscribeToKkopVersions(
  onUpdate: (versions: KkopVersionRecord[]) => void,
  onError?: (error: Error) => void
): () => void {
  const cached = getCachedKkopVersions();
  if (cached.length > 0) {
    onUpdate(cached);
  }

  return onSnapshot(
    collection(db, KKOP_VERSIONS_COLLECTION),
    (snap) => {
      const list: KkopVersionRecord[] = [];
      snap.forEach((d) => {
        list.push(d.data() as KkopVersionRecord);
      });
      list.sort((a, b) => Number(b.versi) - Number(a.versi));
      writeCachedKkopVersions(list);
      onUpdate(list);
    },
    (error) => {
      if (!isFirestoreQuotaError(error)) {
        console.warn('kkop_versions subscription notice:', error);
      }
      if (onError) onError(error instanceof Error ? error : new Error(String(error)));
    }
  );
}

/**
 * Publish versi baru KKOP GeoJSON (Administrator-only).
 * Mengganti permukaan aktif secara atomik (delete existing -> write new) + mencatat `kkop_versions` dan `kkop_config/active`.
 */
export async function publishKkopGeoJsonVersion(params: {
  surfaces: KkopSurface[];
  sumberDokumen: KkopDocumentSource;
  currentConfig: KkopConfigDocument;
  uploadedBy: string;
  notes?: string;
}): Promise<{ config: KkopConfigDocument; versionRecord: KkopVersionRecord; surfaces: KkopSurface[] }> {
  const previousVersion = Number(params.currentConfig.activeVersion || 0);
  const nextVersion = previousVersion + 1;
  const nowIso = new Date().toISOString();

  const normalizedSurfaces: KkopSurface[] = params.surfaces.map((s, idx) => ({
    ...s,
    id: (s.id || `kkop-v${nextVersion}-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120),
    versi: nextVersion,
    sumberDokumen: params.sumberDokumen,
    aktif: s.aktif !== false
  }));

  const nextConfig: KkopConfigDocument = {
    ...params.currentConfig,
    id: KKOP_CONFIG_DOC_ID,
    activeVersion: nextVersion,
    sumberDokumen: params.sumberDokumen,
    updatedAt: nowIso,
    updatedBy: params.uploadedBy,
    notes: params.notes || ''
  };

  const versionId = `kkop-ver-${nextVersion}-${Date.now()}`;
  const versionRecord: KkopVersionRecord = {
    id: versionId,
    versi: nextVersion,
    previousVersion,
    sumberDokumen: params.sumberDokumen,
    surfaceCount: normalizedSurfaces.length,
    uploadedBy: params.uploadedBy,
    uploadedAt: nowIso,
    notes: params.notes || '',
    surfacesSummary: normalizedSurfaces.map((s) => ({
      id: s.id,
      jenisKawasan: s.jenisKawasan,
      runwayTerkait: s.runwayTerkait,
      batasKetinggian: s.batasKetinggian
    }))
  };

  // Update local cache immediately
  writeCachedKkopSurfaces(normalizedSurfaces, nowIso);
  writeCachedKkopConfig(nextConfig);
  const prevVersions = getCachedKkopVersions();
  writeCachedKkopVersions([versionRecord, ...prevVersions.filter((v) => v.id !== versionId)]);

  try {
    const existingSnap = await getDocs(collection(db, KKOP_SURFACES_COLLECTION));
    const batch = writeBatch(db);
    const newIdSet = new Set(normalizedSurfaces.map((s) => s.id));

    existingSnap.forEach((docSnap) => {
      if (!newIdSet.has(docSnap.id)) {
        batch.delete(doc(db, KKOP_SURFACES_COLLECTION, docSnap.id));
      }
    });

    for (const surface of normalizedSurfaces) {
      const firestorePayload = sanitizeForFirestore({
        ...surface,
        geometry: geoJsonToFirestoreGeometry(surface.geometry)
      });
      batch.set(doc(db, KKOP_SURFACES_COLLECTION, surface.id), firestorePayload);
    }

    batch.set(doc(db, KKOP_CONFIG_COLLECTION, KKOP_CONFIG_DOC_ID), sanitizeForFirestore(nextConfig));
    batch.set(doc(db, KKOP_VERSIONS_COLLECTION, versionId), sanitizeForFirestore(versionRecord));

    await batch.commit();
  } catch (error) {
    if (!isFirestoreQuotaError(error)) {
      handleFirestoreError(error, OperationType.WRITE, KKOP_SURFACES_COLLECTION);
    }
  }

  return { config: nextConfig, versionRecord, surfaces: normalizedSurfaces };
}

/**
 * Simpan perubahan daftar jenis kawasan KKOP yang dikonfigurasi Administrator.
 */
export async function saveKkopSurfaceTypesConfig(
  currentConfig: KkopConfigDocument,
  surfaceTypes: KkopSurfaceTypeConfig[],
  updatedBy: string
): Promise<KkopConfigDocument> {
  const nextConfig: KkopConfigDocument = {
    ...currentConfig,
    id: KKOP_CONFIG_DOC_ID,
    surfaceTypes: [...surfaceTypes].sort((a, b) => a.urutan - b.urutan),
    updatedAt: new Date().toISOString(),
    updatedBy
  };

  writeCachedKkopConfig(nextConfig);

  try {
    await setDoc(doc(db, KKOP_CONFIG_COLLECTION, KKOP_CONFIG_DOC_ID), sanitizeForFirestore(nextConfig));
  } catch (error) {
    if (!isFirestoreQuotaError(error)) {
      handleFirestoreError(error, OperationType.UPDATE, `${KKOP_CONFIG_COLLECTION}/${KKOP_CONFIG_DOC_ID}`);
    }
  }

  return nextConfig;
}
