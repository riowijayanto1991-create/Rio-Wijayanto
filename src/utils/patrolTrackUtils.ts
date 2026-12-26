import { PatrolTrackData, PatrolTrackPoint } from '../types';
import { AppLanguage } from '../i18n/types';
import { calculateHaversineDistanceKm } from './geoUtils';
import { CGK_RUNWAYS } from './airsideGeoData';

const MIN_DISTANCE_METERS_FOR_APPEND = 4;
const MAX_ACCURACY_METERS_FOR_APPEND = 80;
const MAX_INITIAL_ACCURACY_METERS = 150;
const MAX_REALISTIC_SPEED_KMH = 140;

/**
 * Formats a duration in seconds as HH:MM:SS for Strava-style live telemetry readouts.
 */
export function formatTrackDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return [
    String(hours).padStart(2, '0'),
    String(minutes).padStart(2, '0'),
    String(seconds).padStart(2, '0')
  ].join(':');
}

/**
 * Formats a short human-readable duration string compatible with the WOR `durasi` field.
 */
export function formatShortDurationLabel(totalSeconds: number, lang: AppLanguage = 'id'): string {
  const safeSeconds = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const totalMinutes = Math.max(1, Math.round(safeSeconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;

  if (lang === 'en') {
    if (hours === 0) return `${mins} mins`;
    if (mins === 0) return `${hours} hr${hours > 1 ? 's' : ''}`;
    return `${hours} hr ${mins} mins`;
  }

  if (hours === 0) return `${mins} menit`;
  if (mins === 0) return `${hours} jam`;
  return `${hours} jam ${mins} menit`;
}

/**
 * Formats a Unix timestamp (ms) into HH:MM using 24-hour clock.
 */
export function formatTimeHHMM(timestampMs: number): string {
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) return '';
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Formats a Unix timestamp (ms) into YYYY-MM-DD local date string.
 */
export function formatLocalDateYMD(timestampMs: number): string {
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) return '';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Determines whether a new GPS fix should be appended to the active patrol track,
 * filtering out coarse GPS noise and stationary jitter.
 */
export function shouldAppendTrackPoint(
  lastPoint: PatrolTrackPoint | undefined,
  candidate: PatrolTrackPoint,
  options?: {
    minDistanceMeters?: number;
    maxAccuracyMeters?: number;
  }
): boolean {
  if (!candidate || !Number.isFinite(candidate.lat) || !Number.isFinite(candidate.lng)) {
    return false;
  }
  if (candidate.lat < -90 || candidate.lat > 90 || candidate.lng < -180 || candidate.lng > 180) {
    return false;
  }

  const maxAcc = options?.maxAccuracyMeters ?? (lastPoint ? MAX_ACCURACY_METERS_FOR_APPEND : MAX_INITIAL_ACCURACY_METERS);
  if (
    typeof candidate.accuracyM === 'number' &&
    Number.isFinite(candidate.accuracyM) &&
    candidate.accuracyM > maxAcc
  ) {
    return false;
  }

  if (!lastPoint) {
    return true;
  }

  const distKm = calculateHaversineDistanceKm(lastPoint.lat, lastPoint.lng, candidate.lat, candidate.lng);
  const distMeters = distKm * 1000;
  const minDistMeters = options?.minDistanceMeters ?? MIN_DISTANCE_METERS_FOR_APPEND;
  if (distMeters < minDistMeters) {
    return false;
  }

  const deltaHours = Math.max((candidate.timestamp - lastPoint.timestamp) / 3_600_000, 1 / 3600);
  const impliedSpeedKmh = distKm / deltaHours;
  if (candidate.timestamp > lastPoint.timestamp && impliedSpeedKmh > MAX_REALISTIC_SPEED_KMH && distMeters > 100) {
    return false;
  }

  return true;
}

/**
 * Computes total distance (km), average speed (km/h), and peak speed (km/h)
 * from recorded GPS breadcrumbs and active elapsed duration (seconds).
 */
export function computeTrackMetrics(
  points: PatrolTrackPoint[],
  durationSeconds: number
): {
  distanceKm: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  pointsCount: number;
} {
  if (!Array.isArray(points) || points.length === 0) {
    return { distanceKm: 0, avgSpeedKmh: 0, maxSpeedKmh: 0, pointsCount: 0 };
  }

  let totalDistanceKm = 0;
  let maxSpeedKmh = 0;

  for (let i = 0; i < points.length; i++) {
    const curr = points[i];
    if (typeof curr.speedKmh === 'number' && Number.isFinite(curr.speedKmh) && curr.speedKmh >= 0) {
      maxSpeedKmh = Math.max(maxSpeedKmh, curr.speedKmh);
    }
    if (i > 0) {
      const prev = points[i - 1];
      const segKm = calculateHaversineDistanceKm(prev.lat, prev.lng, curr.lat, curr.lng);
      totalDistanceKm += segKm;

      const dtHours = (curr.timestamp - prev.timestamp) / 3_600_000;
      if (dtHours > 0) {
        const segSpeed = segKm / dtHours;
        if (segSpeed <= MAX_REALISTIC_SPEED_KMH) {
          maxSpeedKmh = Math.max(maxSpeedKmh, segSpeed);
        }
      }
    }
  }

  const roundedDistanceKm = Number(totalDistanceKm.toFixed(2));
  const avgSpeedKmh =
    durationSeconds > 0 && totalDistanceKm > 0
      ? Number(((totalDistanceKm / durationSeconds) * 3600).toFixed(1))
      : 0;

  return {
    distanceKm: roundedDistanceKm,
    avgSpeedKmh,
    maxSpeedKmh: Number(maxSpeedKmh.toFixed(1)),
    pointsCount: points.length
  };
}

/**
 * Downsamples a high-frequency GPS breadcrumb list while preserving the first and last
 * points so Firestore document payloads stay compact under the 1 MB limit.
 */
export function downsampleTrackPoints(
  points: PatrolTrackPoint[],
  maxPoints: number = 200
): PatrolTrackPoint[] {
  if (!Array.isArray(points) || points.length <= maxPoints || maxPoints < 2) {
    return points ? [...points] : [];
  }

  const sampled: PatrolTrackPoint[] = [points[0]];
  const interiorTarget = maxPoints - 2;
  const interiorCount = points.length - 2;

  for (let i = 1; i <= interiorTarget; i++) {
    const srcIndex = Math.min(
      points.length - 2,
      Math.max(1, Math.round((i / (interiorTarget + 1)) * interiorCount))
    );
    const candidate = points[srcIndex];
    if (sampled[sampled.length - 1] !== candidate) {
      sampled.push(candidate);
    }
  }

  sampled.push(points[points.length - 1]);
  return sampled;
}

/**
 * Computes minimum distance (in km) from point P to line segment AB.
 */
function distancePointToSegmentKm(
  pLat: number,
  pLng: number,
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number
): number {
  const dx = bLng - aLng;
  const dy = bLat - aLat;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return calculateHaversineDistanceKm(pLat, pLng, aLat, aLng);
  }
  const t = Math.max(0, Math.min(1, ((pLng - aLng) * dx + (pLat - aLat) * dy) / lenSq));
  const projLat = aLat + t * dy;
  const projLng = aLng + t * dx;
  return calculateHaversineDistanceKm(pLat, pLng, projLat, projLng);
}

/**
 * Evaluates which operational WHU zones (Zona 1-6 at CGK/WIII) were traversed by the GPS track.
 */
export function detectCrossedZonesFromTrack(points: PatrolTrackPoint[]): {
  zoneIds: number[];
  zoneLabels: string[];
} {
  if (!Array.isArray(points) || points.length === 0) {
    return { zoneIds: [], zoneLabels: [] };
  }

  const detectedIds = new Set<number>();
  const labelSet = new Set<string>();

  const rwy1 = CGK_RUNWAYS.find((r) => r.id === 'rwy-07r-25l');
  const rwy2 = CGK_RUNWAYS.find((r) => r.id === 'rwy-07l-25r');
  const rwy3 = CGK_RUNWAYS.find((r) => r.id === 'rwy-06-24');

  for (const pt of points) {
    // Zona 1: Runway 1 (07R/25L) & Strip within 0.35 km
    if (rwy1) {
      const d1 = distancePointToSegmentKm(
        pt.lat,
        pt.lng,
        rwy1.coordinates[0][0],
        rwy1.coordinates[0][1],
        rwy1.coordinates[1][0],
        rwy1.coordinates[1][1]
      );
      if (d1 <= 0.35) {
        detectedIds.add(1);
        labelSet.add('Zona 1 (RWY 1 07R/25L)');
      }
    }

    // Zona 2: Runway 2 (07L/25R) & Strip within 0.35 km
    if (rwy2) {
      const d2 = distancePointToSegmentKm(
        pt.lat,
        pt.lng,
        rwy2.coordinates[0][0],
        rwy2.coordinates[0][1],
        rwy2.coordinates[1][0],
        rwy2.coordinates[1][1]
      );
      if (d2 <= 0.35) {
        detectedIds.add(2);
        labelSet.add('Zona 2 (RWY 2 07L/25R)');
      }
    }

    // Zona 3: Runway 3 (06/24) & Strip within 0.35 km
    if (rwy3) {
      const d3 = distancePointToSegmentKm(
        pt.lat,
        pt.lng,
        rwy3.coordinates[0][0],
        rwy3.coordinates[0][1],
        rwy3.coordinates[1][0],
        rwy3.coordinates[1][1]
      );
      if (d3 <= 0.35) {
        detectedIds.add(3);
        labelSet.add('Zona 3 (RWY 3 06/24)');
      }
    }

    // Zona 4: Taxiway West & East cross-taxiway corridors
    const distWestTwy = distancePointToSegmentKm(pt.lat, pt.lng, -6.139, 106.643, -6.112, 106.645);
    const distEastTwy = distancePointToSegmentKm(pt.lat, pt.lng, -6.129, 106.670, -6.107, 106.669);
    if (distWestTwy <= 0.35 || distEastTwy <= 0.35) {
      detectedIds.add(4);
      labelSet.add('Zona 4 (Taxiway West/East)');
    }

    // Zona 5: MFS, Apron J, GMF, GSO, Asset, TOD M1 & Pertamina (south/southwest & east support belt)
    if (
      pt.lat <= -6.117 &&
      pt.lat >= -6.148 &&
      ((pt.lng >= 106.630 && pt.lng <= 106.651) || (pt.lng >= 106.669 && pt.lng <= 106.685))
    ) {
      detectedIds.add(5);
      labelSet.add('Zona 5 (MFS / GMF / TOD)');
    }

    // Zona 6: Terminal 1-3, Apron A-I, Kargo, Golf & VVIP central corridor
    if (pt.lat <= -6.115 && pt.lat >= -6.134 && pt.lng >= 106.648 && pt.lng <= 106.671) {
      detectedIds.add(6);
      labelSet.add('Zona 6 (Terminal / Apron A-I / Kargo)');
    }
  }

  return {
    zoneIds: Array.from(detectedIds).sort((a, b) => a - b),
    zoneLabels: Array.from(labelSet)
  };
}

/**
 * Builds a concise textual GPS summary suitable for appending to `rutePatroli`.
 */
export function buildStravaTrackRouteNote(
  track: PatrolTrackData,
  lang: AppLanguage = 'id'
): string {
  const durationLabel = formatTrackDuration(track.durationSeconds);
  const zonesText =
    track.zonesCrossed && track.zonesCrossed.length > 0
      ? ` | Zona: ${track.zonesCrossed.join(', ')}`
      : '';
  if (lang === 'en') {
    return `[GPS Track] Distance: ${track.distanceKm.toFixed(2)} km | Duration: ${durationLabel} | Avg Speed: ${track.avgSpeedKmh.toFixed(1)} km/h | ${track.pointsCount} pts${zonesText}`;
  }
  return `[GPS Track] Jarak: ${track.distanceKm.toFixed(2)} km | Durasi: ${durationLabel} | Kec. Rata-rata: ${track.avgSpeedKmh.toFixed(1)} km/j | ${track.pointsCount} titik${zonesText}`;
}
